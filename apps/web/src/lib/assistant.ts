import { create } from 'zustand';
import { useEffect } from 'react';
import Anthropic from '@anthropic-ai/sdk';
import i18n from 'i18next';
import { transcriptForLlm, aggregate, redactSession, type Session } from '@asa/core';
import { useStore, getMetrics } from './store';
import { useConnection } from './connection';
import { bridge } from './bridge';
import { kvDel, kvEntries, kvGet, kvSet, lsGet, lsSet } from './db';

/**
 * In-app AI assistant (MLflow-style side panel). Pages publish what is on screen as the
 * assistant's context; answers stream from the user's API key or from their local coding
 * agent through the bridge.
 */
export type AssistantContext = { kind: 'session'; sessionId: string; spanId?: string } | { kind: 'sessions'; ids: string[]; label: 'compare' | 'selection' } | { kind: 'dashboard' };

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status?: 'streaming' | 'done' | 'error' | 'stopped';
  error?: string;
  /** tool / progress lines from the local agent */
  activity?: string[];
  engine?: string;
}

interface Thread {
  key: string;
  messages: ChatMessage[];
}

export interface AssistantBackup {
  threads: Record<string, ChatMessage[]>;
  open: boolean;
  width: number;
}

interface AssistantState {
  open: boolean;
  width: number;
  context: AssistantContext | null;
  /** context kinds the user removed from the current thread (chips) */
  muted: boolean;
  thread: Thread;
  busy: boolean;
  setOpen(v: boolean): void;
  toggle(): void;
  setWidth(w: number): void;
  setContext(c: AssistantContext | null): void;
  setMuted(v: boolean): void;
  send(text: string): Promise<void>;
  stop(): void;
  retry(): Promise<void>;
  clear(): void;
}

export function contextKey(c: AssistantContext | null, muted = false): string {
  if (!c || muted) return 'general';
  if (c.kind === 'session') return `session:${c.sessionId}`;
  if (c.kind === 'sessions') return `sessions:${[...c.ids].sort().join(',')}`;
  return 'dashboard';
}

const uid = () => Math.random().toString(36).slice(2, 10);
let controller: AbortController | null = null;
let bridgeChat: { key: string; chatId: string; agent: string } | null = null;
let bridgeRequestId: string | null = null;

/* ───────── context → prompt ───────── */

function prep(s: Session): Session {
  const r = useStore.getState().settings.redact;
  return Object.values(r).some(Boolean) ? redactSession(s, r) : s;
}

function metricLines(s: Session): string {
  const m = getMetrics(s);
  return [
    `agent=${s.agent} model=${m.models.join(', ') || 'unknown'} project=${s.meta.project ?? '-'} branch=${s.meta.gitBranch ?? '-'}`,
    `duration=${Math.round(m.durationMs / 1000)}s active=${Math.round(m.activeMs / 1000)}s prompts=${m.userPrompts} model_calls=${m.llmCalls} tool_calls=${m.toolCalls}`,
    `tokens=${m.totalTokens} cache_hit=${(m.cacheHitRatio * 100).toFixed(0)}% cost_usd=${m.cost != null ? m.cost.toFixed(4) : 'unknown'} (${m.costSource})`,
    `tool_errors=${m.toolErrors} denied=${m.toolDenied} loops=${m.loops.length} retry_chains=${m.retryChains} read_before_edit=${(m.readBeforeEditRatio * 100).toFixed(0)}% verified_after_last_edit=${m.verifiedAfterLastEdit}`,
    `corrections=${m.corrections} interruptions=${m.interruptions} compactions=${m.compactions} files_edited=${m.filesEdited.length}`,
    `scores: overall=${m.scores.overall} reliability=${m.scores.reliability} efficiency=${m.scores.efficiency} process=${m.scores.process} autonomy=${m.scores.autonomy}`,
  ].join('\n');
}

export function contextText(c: AssistantContext | null): string {
  const { sessions } = useStore.getState();
  if (!c) return '';
  if (c.kind === 'session') {
    const s = sessions[c.sessionId];
    if (!s) return '';
    return `## Session in view: "${s.title}" (id ${s.id})\n${metricLines(s)}\n${c.spanId && c.spanId !== 'root' ? `\nThe user has selected event [#${c.spanId}] in the trace.\n` : ''}\n### Transcript (event ids in [#…])\n${transcriptForLlm(prep(s), 90_000)}`;
  }
  if (c.kind === 'sessions') {
    const list = c.ids.map((id) => sessions[id]).filter(Boolean).slice(0, 4);
    const per = Math.floor(80_000 / Math.max(1, list.length));
    return `## ${list.length} sessions the user is ${c.label === 'compare' ? 'comparing' : 'looking at'}\n` + list.map((s, i) => `### ${i + 1}. "${s.title}" (id ${s.id})\n${metricLines(s)}\n\n${transcriptForLlm(prep(s), per)}`).join('\n\n');
  }
  const all = Object.values(sessions);
  const agg = aggregate(all, new Map(all.map((s) => [s.id, getMetrics(s)])));
  const worst = [...all].sort((a, b) => getMetrics(a).scores.overall - getMetrics(b).scores.overall).slice(0, 8);
  return `## Dashboard: ${all.length} sessions\n\`\`\`json\n${JSON.stringify(agg, (_k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)).slice(0, 30_000)}\n\`\`\`\n### Lowest-scoring sessions\n${worst.map((s) => `- "${s.title}" (id ${s.id}): ${metricLines(s).split('\n').pop()}`).join('\n')}`;
}

function systemPrompt(lang: string): string {
  const extra = useStore.getState().settings.systemPrompts.assistant;
  return [
    'You are the analysis assistant inside "AI Agent Session Analyzer", a tool for inspecting coding-agent session traces (Claude Code, Codex, OpenCode, Pi, Copilot).',
    'Help the user understand what happened in their sessions, why the scores are what they are, and how to make their agents faster, cheaper and more reliable (prompts, CLAUDE.md / AGENTS.md, tool config, skills).',
    'Base every claim on the context provided. When you refer to specific events, cite them inline exactly as [#<event id>] using ids from the transcript, so the user can click through.',
    'Score rules: reliability starts at 100 and loses points for failed tool calls, API errors, retry chains and loops; efficiency starts at 85, gains up to 15 for cache hits and loses points for loops, edit churn, very long tool chains and compactions; process starts at 30 and gains points for reading before editing, verifying after the last edit and keeping a plan; autonomy starts at 100 and loses points for user corrections, interruptions and denied permissions.',
    'Be concise: short paragraphs and bullet lists in Markdown. Do not modify files.',
    `Reply in the user's language (UI language: ${lang}).`,
    extra ? `Additional user instructions:\n${extra}` : '',
  ].join('\n');
}

/* ───────── engines ───────── */

type History = { role: 'user' | 'assistant'; content: string }[];

async function streamApi(system: string, history: History, onText: (t: string) => void, signal: AbortSignal): Promise<string> {
  const { apiKey, settings } = useStore.getState();
  if (!apiKey) throw new Error(i18n.t('errors.noApiKeyChat'));
  let full = '';
  if (settings.provider === 'anthropic') {
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    try {
      const stream = client.beta.messages.stream(
        {
          model: settings.model,
          max_tokens: 16000,
          system,
          messages: history,
          output_config: { effort: 'medium' },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        } as any,
        { signal },
      );
      stream.on('text', (d: string) => {
        full += d;
        onText(full);
      });
      const msg: any = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') throw new Error(i18n.t('errors.refused'));
      return full;
    } catch (e) {
      if (signal.aborted) return full;
      if (e instanceof Anthropic.AuthenticationError) throw new Error(i18n.t('errors.badKey'));
      if (e instanceof Anthropic.RateLimitError) throw new Error(i18n.t('errors.rateLimited'));
      if (e instanceof Anthropic.APIError) throw new Error(i18n.t('errors.apiError', { provider: 'Anthropic', status: e.status, message: e.message }));
      throw e;
    }
  }
  const url = settings.provider === 'openai'
    ? 'https://api.openai.com/v1/chat/completions'
    : settings.provider === 'gemini'
      ? 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
      : 'https://openrouter.ai/api/v1/chat/completions';
  const res = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}`, ...(settings.provider === 'openrouter' ? { 'X-Title': 'Agent Session Analyzer' } : {}) },
    body: JSON.stringify({ model: settings.model, stream: true, messages: [{ role: 'system', content: system }, ...history] }),
  });
  if (!res.ok || !res.body) throw new Error(i18n.t('errors.apiError', { provider: settings.provider, status: res.status, message: (await res.text()).slice(0, 300) }));
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return full;
        try {
          const delta = JSON.parse(data).choices?.[0]?.delta?.content;
          if (delta) {
            full += delta;
            onText(full);
          }
        } catch {
          /* keep-alive or partial line */
        }
      }
    }
  } catch (e) {
    if (signal.aborted) return full;
    throw e;
  }
  return full;
}

async function streamBridge(key: string, firstTurn: string, text: string, onText: (t: string) => void, onActivity: (a: string) => void): Promise<string> {
  const conn = useConnection.getState();
  if (conn.status !== 'connected') throw new Error(i18n.t('errors.bridgeNotConnected'));
  let first = false;
  if (!bridgeChat || bridgeChat.key !== key || bridgeChat.agent !== conn.agent) {
    if (bridgeChat) bridge.chatClose(bridgeChat.chatId);
    const chatId = await bridge.chatOpen(conn.agent);
    bridgeChat = { key, chatId, agent: conn.agent };
    first = true;
  }
  let full = '';
  bridgeRequestId = uid();
  const r = await bridge.chatSend(
    bridgeChat.chatId,
    first ? `${firstTurn}\n\n---\nUser question: ${text}` : text,
    (u) => {
      if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') {
        full += u.content.text;
        onText(full);
      } else if (u?.sessionUpdate === 'tool_call') onActivity(u.title ?? u.kind ?? 'tool');
    },
    bridgeRequestId,
  );
  bridgeRequestId = null;
  return r.text || full;
}

/* ───────── store ───────── */

async function loadThread(key: string): Promise<Thread> {
  return { key, messages: (await kvGet<ChatMessage[]>(`chat:${key}`)) ?? [] };
}
function persist(t: Thread) {
  void kvSet(
    `chat:${t.key}`,
    t.messages.filter((m) => m.status !== 'streaming').slice(-60),
  );
}

export async function exportAssistantData(): Promise<AssistantBackup> {
  const rows = await kvEntries<ChatMessage[]>('chat:');
  return {
    threads: Object.fromEntries(rows),
    open: lsGet('asa-assistant-open', false),
    width: lsGet('asa-assistant-width', 400),
  };
}

export async function importAssistantData(data: unknown) {
  const value = data as Partial<AssistantBackup> | null;
  if (!value || !value.threads || typeof value.threads !== 'object') return;
  const existing = await kvEntries<ChatMessage[]>('chat:');
  const nextKeys = new Set(Object.keys(value.threads));
  for (const [key] of existing) if (!nextKeys.has(key)) await kvDel(key);
  for (const [key, messages] of Object.entries(value.threads)) {
    if (Array.isArray(messages)) await kvSet(key, messages);
  }
  if (typeof value.open === 'boolean') lsSet('asa-assistant-open', value.open);
  if (typeof value.width === 'number') lsSet('asa-assistant-width', value.width);
  const current = useAssistant.getState().thread;
  const messages = current.key && value.threads[current.key];
  if (messages) useAssistant.setState({ thread: { key: current.key, messages } });
}

export const useAssistant = create<AssistantState>((set, get) => {
  const switchThread = async (key: string) => {
    if (get().thread.key === key) return;
    const t = await loadThread(key);
    set({ thread: t });
  };
  const update = (id: string, patch: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>)) => {
    const t = get().thread;
    set({ thread: { ...t, messages: t.messages.map((m) => (m.id === id ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m)) } });
  };

  return {
    open: lsGet('asa-assistant-open', false),
    width: lsGet('asa-assistant-width', 400),
    context: null,
    muted: false,
    thread: { key: '', messages: [] },
    busy: false,
    setOpen(open) {
      lsSet('asa-assistant-open', open);
      set({ open });
      if (open && !get().thread.key) void switchThread(contextKey(get().context, get().muted));
    },
    toggle() {
      get().setOpen(!get().open);
    },
    setWidth(w) {
      const width = Math.round(Math.min(720, Math.max(320, w)));
      lsSet('asa-assistant-width', width);
      set({ width });
    },
    setContext(context) {
      const prev = get().context;
      if (JSON.stringify(prev) === JSON.stringify(context)) return;
      set({ context, muted: false });
      if (!get().busy) void switchThread(contextKey(context));
    },
    setMuted(muted) {
      set({ muted });
      if (!get().busy) void switchThread(contextKey(get().context, muted));
    },
    async send(text) {
      const q = text.trim();
      if (!q || get().busy) return;
      const { context, muted } = get();
      const key = contextKey(context, muted);
      await switchThread(key);
      const user: ChatMessage = { id: uid(), role: 'user', content: q, status: 'done' };
      const { engine } = useConnection.getState();
      const engineLabel = engine === 'bridge' ? `${useConnection.getState().agent} (bridge)` : `${useStore.getState().settings.provider}:${useStore.getState().settings.model}`;
      const reply: ChatMessage = { id: uid(), role: 'assistant', content: '', status: 'streaming', engine: engineLabel, activity: [] };
      const history: History = [...get().thread.messages.filter((m) => m.status === 'done' && m.content), user].map((m) => ({ role: m.role, content: m.content }));
      set({ busy: true, thread: { key, messages: [...get().thread.messages, user, reply] } });
      controller = new AbortController();
      const lang = i18n.language || 'en';
      const ctx = muted ? '' : contextText(context);
      const system = systemPrompt(lang) + (ctx ? `\n\n# Context\n${ctx}` : '');
      try {
        const out =
          engine === 'bridge'
            ? await streamBridge(key, system, q, (c) => update(reply.id, { content: c }), (a) => update(reply.id, (m) => ({ activity: [...(m.activity ?? []), a].slice(-6) })))
            : await streamApi(system, history, (c) => update(reply.id, { content: c }), controller.signal);
        update(reply.id, { content: out, status: controller.signal.aborted ? 'stopped' : 'done' });
      } catch (e: any) {
        update(reply.id, (m) => ({ status: 'error', error: e?.message ?? String(e), content: m.content }));
      } finally {
        controller = null;
        set({ busy: false });
        persist(get().thread);
      }
    },
    stop() {
      controller?.abort();
      if (bridgeRequestId) bridge.cancel(bridgeRequestId);
    },
    async retry() {
      const msgs = get().thread.messages;
      const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
      if (!lastUser || get().busy) return;
      const idx = msgs.lastIndexOf(lastUser);
      set({ thread: { ...get().thread, messages: msgs.slice(0, idx) } });
      await get().send(lastUser.content);
    },
    clear() {
      if (bridgeChat) bridge.chatClose(bridgeChat.chatId);
      bridgeChat = null;
      const t = { key: get().thread.key, messages: [] };
      set({ thread: t });
      persist(t);
    },
  };
});

/** Publish what a page shows as the assistant's context (cleared when the page unmounts). */
export function useAssistantContext(c: AssistantContext | null) {
  const json = JSON.stringify(c);
  useEffect(() => {
    useAssistant.getState().setContext(c);
    return () => useAssistant.getState().setContext(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [json]);
}
