import { SESSION_SCHEMA, type Session, type SessionEvent, type ToolEvent, type LlmEvent, type ToolStatus } from '../model';
import type { Adapter } from './types';
import { parseJsonl, toMs, contentToText, classifyTool, firstLine, stringify } from '../util';
import { basename } from '../source';

/**
 * Agent Client Protocol recordings: a JSONL (or JSON array) of JSON-RPC messages, e.g.
 * captured by the local bridge. We consume `session/update` notifications:
 *   user_message_chunk | agent_message_chunk | agent_thought_chunk | tool_call |
 *   tool_call_update | plan | (v2) usage_update
 * ACP v2 (draft) removes `tool_call`; the first `tool_call_update` creates the call.
 */
const STATUS: Record<string, ToolStatus> = { pending: 'pending', in_progress: 'in_progress', completed: 'completed', failed: 'failed' };

export function acpMessagesToSessions(msgs: any[], path: string): Session[] {
  const bySession = new Map<string, { events: SessionEvent[]; tools: Map<string, ToolEvent>; llm: LlmEvent | null; lastKind?: string; meta: any }>();
  const get = (sid: string) => {
    let s = bySession.get(sid);
    if (!s) {
      s = { events: [], tools: new Map(), llm: null, meta: { models: [] } };
      bySession.set(sid, s);
    }
    return s;
  };
  for (const raw of msgs) {
    const m = raw.message ?? raw; // bridge wraps {ts, dir, message}
    const ts = toMs(raw.ts ?? raw.timestamp) ?? undefined;
    if (m.method === 'session/prompt' && m.params) {
      const s = get(m.params.sessionId);
      s.llm = null;
      s.events.push({ id: `u_${s.events.length}`, ts, type: 'user', text: contentToText(m.params.prompt) });
      s.lastKind = 'user';
      continue;
    }
    if (m.method === 'session/new' && m.params) {
      (raw.meta ??= {}).cwd = m.params.cwd;
      continue;
    }
    if (m.method !== 'session/update' || !m.params?.update) continue;
    const s = get(m.params.sessionId ?? 'default');
    if (ts) {
      s.meta.startedAt ??= ts;
      s.meta.endedAt = ts;
    }
    const u = m.params.update;
    const text = u.content?.type === 'text' ? u.content.text : '';
    switch (u.sessionUpdate) {
      case 'user_message_chunk': {
        const last = s.events[s.events.length - 1];
        if (s.lastKind === 'user' && last?.type === 'user') last.text += text;
        else s.events.push({ id: `u_${s.events.length}`, ts, type: 'user', text });
        s.llm = null;
        s.lastKind = 'user';
        break;
      }
      case 'agent_message_chunk':
      case 'agent_thought_chunk': {
        if (!s.llm || s.lastKind === 'tool') {
          s.llm = { id: `llm_${s.events.length}`, ts, type: 'llm' };
          s.events.push(s.llm);
        }
        if (u.sessionUpdate === 'agent_message_chunk') s.llm.text = (s.llm.text ?? '') + text;
        else s.llm.thinking = (s.llm.thinking ?? '') + text;
        s.llm.end = ts;
        s.lastKind = 'llm';
        break;
      }
      case 'tool_call':
      case 'tool_call_update': {
        let t = s.tools.get(u.toolCallId);
        if (!t) {
          const name = u.title ?? u.kind ?? 'tool';
          t = { id: u.toolCallId, ts, type: 'tool', callId: u.toolCallId, name: u._meta?.toolName ?? name, kind: u.kind ?? classifyTool(name), title: u.title, status: 'pending', llmId: s.llm?.id };
          s.tools.set(u.toolCallId, t);
          s.events.push(t);
        }
        if (u.title) t.title = u.title;
        if (u.kind) t.kind = u.kind;
        if (u.status) t.status = STATUS[u.status] ?? t.status;
        if (u.rawInput !== undefined) t.input = u.rawInput;
        if (u.locations) t.files = u.locations.map((l: any) => l.path);
        if (Array.isArray(u.content)) {
          const diffs = u.content.filter((c: any) => c.type === 'diff');
          if (diffs.length) t.diffs = diffs.map((d: any) => ({ path: d.path, oldText: d.oldText ?? undefined, newText: d.newText }));
          const out = u.content.filter((c: any) => c.type === 'content').map((c: any) => contentToText(c.content)).join('\n');
          if (out) t.output = out;
        }
        if (u.rawOutput !== undefined && !t.output) t.output = stringify(u.rawOutput);
        if (t.status === 'completed' || t.status === 'failed') t.end = ts;
        s.lastKind = 'tool';
        break;
      }
      case 'plan':
        s.events.push({ id: `plan_${s.events.length}`, ts, type: 'plan', entries: (u.entries ?? []).map((e: any) => ({ content: e.content, status: e.status })) });
        break;
      case 'usage_update': {
        const target = s.llm ?? ([...s.events].reverse().find((e) => e.type === 'llm') as LlmEvent | undefined);
        if (target && u.usage) target.usage = { input: u.usage.inputTokens ?? 0, output: u.usage.outputTokens ?? 0, cacheRead: u.usage.cachedReadTokens ?? 0, cacheWrite: u.usage.cachedWriteTokens ?? 0 };
        break;
      }
      case 'current_mode_update':
        s.events.push({ id: `sys_${s.events.length}`, ts, type: 'system', level: 'info', text: `Mode → ${u.currentModeId}`, subtype: 'mode' });
        break;
    }
  }
  const out: Session[] = [];
  for (const [sid, s] of bySession) {
    if (!s.events.length) continue;
    const firstUser = s.events.find((e) => e.type === 'user') as any;
    out.push({ schema: SESSION_SCHEMA, id: 'acp:' + sid, agent: 'acp', title: firstUser ? firstLine(firstUser.text, 100) : sid, meta: { ...s.meta, sourcePath: path }, events: s.events });
  }
  return out;
}

export const acpAdapter: Adapter = {
  id: 'acp',
  accepts: (p) => /\.acp\.jsonl?$/.test(p),
  sniff: (chunk) => /"sessionUpdate"\s*:/.test(chunk) || /"method"\s*:\s*"session\/update"/.test(chunk),
  async parse(files) {
    const out: Session[] = [];
    for (const f of files) {
      const t = await f.text();
      let msgs: any[];
      try {
        const j = JSON.parse(t);
        msgs = Array.isArray(j) ? j : [j];
      } catch {
        msgs = parseJsonl(t);
      }
      out.push(...acpMessagesToSessions(msgs, f.path || basename(f.path)));
    }
    return out;
  },
};
