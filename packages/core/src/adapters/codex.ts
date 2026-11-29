import { SESSION_SCHEMA, type Session, type SessionEvent, type ToolEvent, type LlmEvent } from '../model';
import type { Adapter } from './types';
import { parseJsonl, toMs, contentToText, classifyTool, filesFromInput, filesFromPatch, projectFromCwd, firstLine, tryJson } from '../util';
import { basename } from '../source';

/**
 * Codex CLI rollouts: ~/.codex/sessions/YYYY/MM/DD/rollout-<ts>-<uuid>.jsonl
 * New format: {timestamp, type: session_meta|response_item|event_msg|turn_context|compacted, payload}
 * Legacy format (≤ 2025-08): first line is {id,timestamp,instructions,git}, then raw response items.
 */
const INJECTED = /^(<environment_context>|<user_instructions>|# AGENTS\.md instructions|<permissions instructions>|<user_shell_command>)/;

function codexKind(name: string) {
  if (name === 'shell' || name === 'exec_command' || name === 'local_shell' || name === 'container.exec' || name === 'write_stdin' || name === 'unified_exec') return 'execute' as const;
  if (name === 'apply_patch') return 'edit' as const;
  if (name === 'update_plan') return 'think' as const;
  if (name === 'view_image') return 'read' as const;
  if (name === 'web_search' || name === 'web_search_call') return 'fetch' as const;
  return classifyTool(name);
}

function commandOf(args: any): string | undefined {
  const c = args?.command ?? args?.cmd;
  if (Array.isArray(c)) {
    if ((c[0] === 'bash' || c[0] === 'sh' || c[0] === 'zsh') && c[1] === '-lc') return c.slice(2).join(' ');
    return c.join(' ');
  }
  return typeof c === 'string' ? c : undefined;
}

function parseOutput(raw: unknown): { text: string; exitCode?: number } {
  const o = tryJson(raw) as any;
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    const text = typeof o.output === 'string' ? o.output : contentToText(o);
    return { text, exitCode: o.metadata?.exit_code ?? o.exit_code };
  }
  if (Array.isArray(o)) return { text: contentToText(o) };
  const s = String(raw ?? '');
  const m = s.match(/^Exit code: (-?\d+)/m) ?? s.match(/Process exited with code (-?\d+)/);
  return { text: s, exitCode: m ? Number(m[1]) : undefined };
}

export function codexLinesToSession(lines: any[], path: string): Session | null {
  const events: SessionEvent[] = [];
  const meta: any = { models: [] as string[] };
  const tools = new Map<string, ToolEvent>();
  let llm: LlmEvent | null = null;
  let id = basename(path).replace(/\.jsonl$/, '');
  let sawEventUser = false;
  let model: string | undefined;

  // detect format
  const isNew = lines.some((l) => l.payload !== undefined && typeof l.type === 'string');
  const items: { ts?: number; kind: string; p: any }[] = [];
  if (isNew) {
    for (const l of lines) items.push({ ts: toMs(l.timestamp), kind: l.type, p: l.payload });
  } else {
    for (const l of lines) {
      if (l.record_type) continue;
      if (l.instructions !== undefined && l.id && !l.type) items.push({ ts: toMs(l.timestamp), kind: 'session_meta', p: l });
      else items.push({ ts: toMs(l.timestamp), kind: 'response_item', p: l });
    }
  }
  sawEventUser = items.some((i) => i.kind === 'event_msg' && i.p?.type === 'user_message');
  let lastTs: number | undefined;

  const ensureLlm = (ts?: number) => {
    if (!llm) {
      llm = { id: `llm_${events.length}_${ts ?? ''}`, ts: lastTs ?? ts, end: ts, type: 'llm', model };
      events.push(llm);
    }
    llm.end = ts ?? llm.end;
    return llm;
  };

  for (const { ts, kind, p } of items) {
    if (ts) {
      meta.startedAt ??= ts;
      meta.endedAt = ts;
    }
    if (!p) continue;
    if (kind === 'session_meta') {
      id = p.id ?? id;
      meta.cwd = p.cwd ?? meta.cwd;
      meta.agentVersion = p.cli_version ?? meta.agentVersion;
      meta.gitBranch = p.git?.branch ?? meta.gitBranch;
      meta.originator = p.originator;
      continue;
    }
    if (kind === 'turn_context') {
      model = p.model ?? model;
      if (model && !meta.models.includes(model)) meta.models.push(model);
      meta.cwd ??= p.cwd;
      continue;
    }
    if (kind === 'compacted') {
      llm = null;
      events.push({ id: `cmp_${events.length}`, ts, type: 'compaction', summary: p.message });
      continue;
    }
    if (kind === 'event_msg') {
      switch (p.type) {
        case 'user_message': {
          llm = null;
          const text = String(p.message ?? '').trim();
          if (text) events.push({ id: `u_${events.length}`, ts, type: 'user', text, images: p.images?.length || undefined });
          lastTs = ts;
          break;
        }
        case 'token_count': {
          const last = p.info?.last_token_usage;
          if (last) {
            const target: LlmEvent | null = llm ?? ([...events].reverse().find((e) => e.type === 'llm') as LlmEvent | undefined) ?? null;
            if (target && !target.usage) {
              const cached = last.cached_input_tokens ?? 0;
              target.usage = { input: Math.max(0, (last.input_tokens ?? 0) - cached), output: last.output_tokens ?? 0, cacheRead: cached, cacheWrite: 0, reasoning: last.reasoning_output_tokens ?? 0 };
              target.end = ts ?? target.end;
            }
          }
          if (p.info?.model_context_window) meta.contextWindow = p.info.model_context_window;
          llm = null;
          lastTs = ts;
          break;
        }
        case 'turn_aborted':
          events.push({ id: `sys_${events.length}`, ts, type: 'system', level: 'warn', text: `Turn aborted: ${p.reason ?? 'interrupted'}`, subtype: 'interrupt' });
          llm = null;
          break;
        case 'error':
        case 'stream_error':
          events.push({ id: `sys_${events.length}`, ts, type: 'system', level: 'error', text: String(p.message ?? 'error'), subtype: p.type });
          break;
        case 'exec_command_end': {
          const t = tools.get(p.call_id);
          if (t && typeof p.exit_code === 'number') {
            t.exitCode = p.exit_code;
            if (p.exit_code !== 0) t.status = 'failed';
          }
          break;
        }
      }
      continue;
    }
    if (kind !== 'response_item') continue;

    switch (p.type) {
      case 'message': {
        const text = contentToText(p.content).trim();
        if (p.role === 'user') {
          if (sawEventUser) break; // event_msg.user_message is the clean copy
          llm = null;
          if (text) events.push({ id: `u_${events.length}`, ts, type: 'user', text, meta: INJECTED.test(text) || undefined });
          lastTs = ts;
        } else if (p.role === 'assistant') {
          const l = ensureLlm(ts);
          l.text = (l.text ? l.text + '\n' : '') + text;
        }
        break;
      }
      case 'reasoning': {
        const l = ensureLlm(ts);
        const s = (p.summary ?? []).map((x: any) => x.text).filter(Boolean).join('\n') || contentToText(p.content);
        l.thinking = (l.thinking ? l.thinking + '\n' : '') + (s || '[encrypted reasoning]');
        break;
      }
      case 'function_call':
      case 'custom_tool_call':
      case 'local_shell_call':
      case 'web_search_call': {
        const l = ensureLlm(ts);
        const name = p.name ?? p.type.replace(/_call$/, '');
        const args = p.type === 'custom_tool_call' ? p.input : p.type === 'local_shell_call' ? p.action : p.type === 'web_search_call' ? p.action : tryJson(p.arguments);
        const callId = p.call_id ?? p.id ?? `call_${events.length}`;
        const patch = name === 'apply_patch' ? (typeof args === 'string' ? args : args?.input ?? '') : '';
        const cmd = commandOf(args);
        let files = patch ? filesFromPatch(patch) : filesFromInput(args);
        // shell-invoked apply_patch (older codex)
        if (cmd && /apply_patch/.test(cmd)) files = filesFromPatch(cmd);
        const t: ToolEvent = {
          id: callId,
          ts,
          type: 'tool',
          callId,
          name,
          kind: cmd && /apply_patch/.test(cmd) ? 'edit' : codexKind(name),
          title: cmd ? `${name}: ${firstLine(cmd, 90)}` : patch ? `apply_patch: ${files.join(', ')}` : name === 'web_search' ? `web_search: ${args?.query ?? ''}` : name,
          input: args,
          status: p.type === 'web_search_call' ? 'completed' : 'pending',
          files,
          diffs: patch ? files.map((f) => ({ path: f, patch })) : undefined,
          llmId: l.id,
        };
        tools.set(callId, t);
        events.push(t);
        if (name === 'update_plan' && Array.isArray(args?.plan)) {
          events.push({ id: callId + ':plan', ts, type: 'plan', entries: args.plan.map((x: any) => ({ content: x.step, status: x.status ?? 'pending' })) });
        }
        break;
      }
      case 'function_call_output':
      case 'custom_tool_call_output':
      case 'local_shell_call_output': {
        const t = tools.get(p.call_id);
        if (!t) break;
        const { text, exitCode } = parseOutput(p.output);
        t.output = text;
        t.end = ts;
        if (exitCode != null) t.exitCode = exitCode;
        const failed = (exitCode != null && exitCode !== 0) || /^(error|failed|apply_patch verification failed)/i.test(text);
        t.status = /rejected by user|declined/i.test(text) ? 'denied' : failed ? 'failed' : 'completed';
        lastTs = ts;
        break;
      }
    }
  }
  if (!events.some((e) => e.type === 'user' || e.type === 'llm')) return null;
  const firstUser = events.find((e) => e.type === 'user' && !e.meta) as any;
  return {
    schema: SESSION_SCHEMA,
    id: 'codex:' + id,
    agent: 'codex',
    title: firstUser ? firstLine(firstUser.text, 100) : id,
    meta: { ...meta, project: projectFromCwd(meta.cwd), sourcePath: path },
    events,
  };
}

export const codexAdapter: Adapter = {
  id: 'codex',
  accepts: (p) => /rollout-.*\.jsonl$/.test(p) || /(^|\/)(sessions|archived_sessions)\/.*\.jsonl$/.test(p),
  sniff: (chunk) => /"type"\s*:\s*"(session_meta|response_item|event_msg|turn_context)"/.test(chunk) || (/"instructions"/.test(chunk) && /"git"/.test(chunk)),
  async parse(files) {
    const out: Session[] = [];
    for (const f of files) {
      const s = codexLinesToSession(parseJsonl(await f.text()), f.path);
      if (s) out.push(s);
    }
    return out;
  },
};
