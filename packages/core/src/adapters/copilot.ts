import { SESSION_SCHEMA, type Session, type SessionEvent, type ToolEvent, type LlmEvent } from '../model';
import type { Adapter } from './types';
import { parseJsonl, toMs, contentToText, classifyTool, filesFromInput, projectFromCwd, firstLine, tryJson, stringify } from '../util';
import { toolTitle } from './claude';
import { basename, dirname } from '../source';

/**
 * GitHub Copilot CLI: ~/.copilot/session-state/<uuid>/events.jsonl  (legacy: <uuid>.jsonl)
 * The event log is undocumented; this parser is tolerant: it keys on dotted event
 * types (session.start, user.message, assistant.message, tool.execution_start/complete,
 * assistant.usage …) and also accepts OpenAI-style chat messages ({role, content, tool_calls}).
 */
export function copilotLinesToSession(lines: any[], path: string): Session | null {
  const events: SessionEvent[] = [];
  const meta: any = { models: [] as string[] };
  const tools = new Map<string, ToolEvent>();
  let id = basename(path) === 'events.jsonl' ? basename(dirname(path)) : basename(path).replace(/\.jsonl$/, '');
  let llm: LlmEvent | null = null;
  let lastTs: number | undefined;
  let model: string | undefined;
  let title: string | undefined;

  const newLlm = (ts?: number, mid?: string) => {
    llm = { id: mid ?? `llm_${events.length}`, ts: lastTs ?? ts, end: ts, type: 'llm', model };
    events.push(llm);
    return llm;
  };
  const addTool = (callId: string, name: string, args: unknown, ts?: number) => {
    if (tools.has(callId)) return tools.get(callId)!;
    const input = tryJson(args);
    const t: ToolEvent = { id: callId, ts, type: 'tool', callId, name, kind: classifyTool(name), title: toolTitle(name, input), input, status: 'pending', files: filesFromInput(input), llmId: (llm as LlmEvent | null)?.id };
    tools.set(callId, t);
    events.push(t);
    return t;
  };

  for (const l of lines) {
    const ts = toMs(l.timestamp ?? l.time ?? l.data?.timestamp);
    if (ts) {
      meta.startedAt ??= ts;
      meta.endedAt = ts;
    }
    const type: string = l.type ?? l.kind ?? '';
    const d = l.data ?? l.payload ?? l;

    // OpenAI-style chat message lines (legacy)
    if (!type && l.role) {
      if (l.role === 'user') {
        llm = null;
        events.push({ id: `u_${events.length}`, ts, type: 'user', text: contentToText(l.content) });
      } else if (l.role === 'assistant') {
        const m = newLlm(ts);
        m.text = contentToText(l.content) || undefined;
        for (const tc of l.tool_calls ?? []) addTool(tc.id, tc.function?.name ?? tc.name, tc.function?.arguments ?? tc.arguments, ts);
      } else if (l.role === 'tool') {
        const t = tools.get(l.tool_call_id);
        if (t) {
          t.output = contentToText(l.content);
          t.status = 'completed';
          t.end = ts;
        }
      }
      lastTs = ts;
      continue;
    }

    switch (type) {
      case 'session.start':
      case 'session.resume':
      case 'session_start':
        id = d.sessionId ?? id;
        meta.agentVersion = d.copilotVersion ?? d.version ?? meta.agentVersion;
        meta.cwd = d.context?.cwd ?? d.cwd ?? meta.cwd;
        meta.gitBranch = d.context?.branch ?? d.context?.gitBranch ?? meta.gitBranch;
        if (d.selectedModel || d.model) model = d.selectedModel ?? d.model;
        break;
      case 'session.info':
      case 'session.title':
        title = d.title ?? title;
        break;
      case 'session.model_change':
        model = d.newModel ?? d.model ?? model;
        events.push({ id: `sys_${events.length}`, ts, type: 'system', level: 'info', text: `Model → ${model}`, subtype: 'model_change' });
        break;
      case 'session.error':
        events.push({ id: `sys_${events.length}`, ts, type: 'system', level: 'error', text: d.message ?? stringify(d) });
        break;
      case 'session.compaction_complete':
      case 'session.truncation':
        events.push({ id: `cmp_${events.length}`, ts, type: 'compaction', summary: d.summary, tokensBefore: d.preCompactionTokens ?? d.tokensBefore });
        break;
      case 'user.message':
        llm = null;
        events.push({ id: l.id ?? `u_${events.length}`, ts, type: 'user', text: String(d.content ?? d.transformedContent ?? d.message ?? '').trim(), images: d.attachments?.length || undefined });
        lastTs = ts;
        break;
      case 'assistant.turn_start':
        llm = null;
        break;
      case 'assistant.reasoning': {
        const m = (llm as LlmEvent | null) ?? newLlm(ts);
        m.thinking = (m.thinking ? m.thinking + '\n' : '') + (d.content ?? d.text ?? '');
        break;
      }
      case 'assistant.message': {
        const cur = llm as LlmEvent | null;
        const m = cur && !cur.text ? cur : newLlm(ts, d.messageId);
        m.text = String(d.content ?? '') || undefined;
        m.end = ts;
        if (d.reasoningText) m.thinking = d.reasoningText;
        for (const tr of d.toolRequests ?? []) addTool(tr.toolCallId ?? tr.id, tr.name, tr.arguments, ts);
        llm = null;
        break;
      }
      case 'assistant.usage': {
        const target = [...events].reverse().find((e) => e.type === 'llm') as LlmEvent | undefined;
        model = d.model ?? model;
        if (target) {
          target.model ??= model;
          target.usage = { input: d.inputTokens ?? 0, output: d.outputTokens ?? 0, cacheRead: d.cacheReadTokens ?? 0, cacheWrite: d.cacheWriteTokens ?? 0 };
          if (typeof d.cost === 'number') target.reportedCost = d.cost;
        }
        break;
      }
      case 'tool.execution_start': {
        const t = addTool(d.toolCallId, d.toolName ?? d.name, d.arguments, ts);
        t.status = 'in_progress';
        break;
      }
      case 'tool.execution_complete':
      case 'tool.execution_end': {
        const t = tools.get(d.toolCallId) ?? addTool(d.toolCallId, d.toolName ?? 'tool', undefined, ts);
        t.end = ts;
        t.output = contentToText(d.result?.content ?? d.result ?? d.error?.message ?? d.error);
        t.status = d.success === false || d.error ? (/denied|rejected/i.test(t.output) ? 'denied' : 'failed') : 'completed';
        lastTs = ts;
        break;
      }
      case 'abort':
      case 'session.abort':
        events.push({ id: `sys_${events.length}`, ts, type: 'system', level: 'warn', text: 'Aborted by user', subtype: 'interrupt' });
        break;
    }
    if (model && !meta.models.includes(model)) meta.models.push(model);
  }
  for (const e of events) if (e.type === 'llm' && !e.model) e.model = model;
  if (!events.some((e) => e.type === 'user' || e.type === 'llm')) return null;
  const firstUser = events.find((e) => e.type === 'user') as any;
  return {
    schema: SESSION_SCHEMA,
    id: 'copilot:' + id,
    agent: 'copilot-cli',
    title: title ?? (firstUser ? firstLine(firstUser.text, 100) : id),
    meta: { ...meta, project: projectFromCwd(meta.cwd), sourcePath: path },
    events,
  };
}

export const copilotCliAdapter: Adapter = {
  id: 'copilot-cli',
  accepts: (p) => /(^|\/)session-state\/[^/]+(\/events)?\.jsonl$/.test(p) || /(^|\/)events\.jsonl$/.test(p),
  sniff: (chunk) => /"type"\s*:\s*"(session\.start|user\.message|assistant\.message|tool\.execution_start)"/.test(chunk),
  async parse(files) {
    const out: Session[] = [];
    for (const f of files) {
      const s = copilotLinesToSession(parseJsonl(await f.text()), f.path);
      if (s) out.push(s);
    }
    return out;
  },
};
