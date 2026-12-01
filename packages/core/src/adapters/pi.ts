import { SESSION_SCHEMA, type Session, type SessionEvent, type ToolEvent, type LlmEvent } from '../model';
import type { Adapter } from './types';
import { parseJsonl, toMs, contentToText, classifyTool, filesFromInput, projectFromCwd, firstLine } from '../util';
import { toolTitle } from './claude';
import { basename } from '../source';

/**
 * Pi coding agent: ~/.pi/agent/sessions/--<sanitized cwd>--/<timestamp>_<uuid>.jsonl
 * Line 1 = session header {type:"session", version, id, timestamp, cwd}; following entries
 * carry id/parentId forming a tree (branches). We render the active branch: the path
 * from the last entry back to the root, and report the number of branch points.
 */
export function piLinesToSession(lines: any[], path: string): Session | null {
  const header = lines.find((l) => l.type === 'session') ?? {};
  const entries = lines.filter((l) => l !== header && l.type);
  const byId = new Map<string, any>();
  for (const e of entries) if (e.id) byId.set(e.id, e);
  const hasTree = entries.some((e) => 'parentId' in e);
  let chain: any[] = entries;
  let branches = 0;
  if (hasTree && entries.length) {
    const children = new Map<string, number>();
    for (const e of entries) if (e.parentId) children.set(e.parentId, (children.get(e.parentId) ?? 0) + 1);
    branches = [...children.values()].filter((n) => n > 1).length;
    const leaf = entries[entries.length - 1];
    chain = [];
    const seen = new Set<string>();
    for (let cur = leaf; cur && !seen.has(cur.id); cur = byId.get(cur.parentId)) {
      seen.add(cur.id);
      chain.push(cur);
    }
    chain.reverse();
  }

  const events: SessionEvent[] = [];
  const meta: any = { models: [] as string[], cwd: header.cwd, branches: branches || undefined, formatVersion: header.version };
  const tools = new Map<string, ToolEvent>();
  let lastTs = toMs(header.timestamp);
  meta.startedAt = lastTs;

  for (const e of chain) {
    const ts = toMs(e.timestamp ?? e.message?.timestamp);
    if (ts) {
      meta.startedAt ??= ts;
      meta.endedAt = ts;
    }
    if (e.type === 'compaction') {
      events.push({ id: e.id, ts, type: 'compaction', summary: e.summary, tokensBefore: e.tokensBefore });
      continue;
    }
    if (e.type === 'branch_summary') {
      events.push({ id: e.id, ts, type: 'system', level: 'info', text: `Branch summary: ${e.summary ?? ''}`, subtype: 'branch_summary' });
      continue;
    }
    if (e.type === 'model_change') {
      events.push({ id: e.id, ts, type: 'system', level: 'info', text: `Model → ${e.provider ? e.provider + '/' : ''}${e.modelId ?? e.model ?? ''}`, subtype: 'model_change' });
      continue;
    }
    if (e.type !== 'message' || !e.message) continue;
    const m = e.message;
    const content = Array.isArray(m.content) ? m.content : [{ type: 'text', text: String(m.content ?? '') }];
    if (m.role === 'user') {
      const text = content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim();
      const images = content.filter((c: any) => c.type === 'image').length;
      if (text || images) events.push({ id: e.id, ts, type: 'user', text, images: images || undefined });
      lastTs = ts;
    } else if (m.role === 'assistant') {
      const model = m.model ? (m.provider ? `${m.model}` : m.model) : undefined;
      if (model && !meta.models.includes(model)) meta.models.push(model);
      const u = m.usage;
      const llm: LlmEvent = {
        id: e.id,
        ts: lastTs ?? ts,
        end: ts,
        type: 'llm',
        model,
        stopReason: m.stopReason,
        usage: u ? { input: u.input ?? 0, output: u.output ?? 0, cacheRead: u.cacheRead ?? 0, cacheWrite: u.cacheWrite ?? 0 } : undefined,
        reportedCost: typeof u?.cost?.total === 'number' ? u.cost.total : undefined,
      };
      events.push(llm);
      for (const c of content) {
        if (c.type === 'text') llm.text = (llm.text ? llm.text + '\n' : '') + c.text;
        else if (c.type === 'thinking') llm.thinking = (llm.thinking ? llm.thinking + '\n' : '') + (c.thinking ?? c.text ?? '');
        else if (c.type === 'toolCall' || c.type === 'tool_use') {
          const args = c.arguments ?? c.input;
          const t: ToolEvent = { id: c.id, ts, type: 'tool', callId: c.id, name: c.name, kind: classifyTool(c.name), title: toolTitle(c.name, args), input: args, status: 'pending', files: filesFromInput(args), llmId: llm.id };
          if (c.name === 'edit' && args?.path) t.diffs = [{ path: args.path, oldText: args.oldText, newText: args.newText }];
          if (c.name === 'write' && args?.path) t.diffs = [{ path: args.path, newText: args.content }];
          tools.set(c.id, t);
          events.push(t);
        }
      }
      if (m.stopReason === 'error' && m.errorMessage) events.push({ id: e.id + ':err', ts, type: 'system', level: 'error', text: m.errorMessage });
      if (m.stopReason === 'aborted') events.push({ id: e.id + ':abort', ts, type: 'system', level: 'warn', text: 'Aborted by user', subtype: 'interrupt' });
      lastTs = ts;
    } else if (m.role === 'toolResult' || m.role === 'tool') {
      const t = tools.get(m.toolCallId);
      if (t) {
        t.output = contentToText(content);
        t.end = ts;
        t.status = m.isError ? 'failed' : 'completed';
        const ec = m.details?.exitCode;
        if (typeof ec === 'number') t.exitCode = ec;
        if (m.details?.diff && t.diffs?.[0]) t.diffs[0].patch = m.details.diff;
      }
      lastTs = ts;
    } else if (m.role === 'bashExecution') {
      events.push({ id: e.id, ts, type: 'tool', callId: e.id, name: 'bash (user)', kind: 'execute', title: `! ${m.command ?? ''}`, input: { command: m.command }, output: m.output, status: m.exitCode ? 'failed' : 'completed', exitCode: m.exitCode });
    }
  }
  if (!events.length) return null;
  const id = header.id ?? basename(path).replace(/\.jsonl$/, '');
  const firstUser = events.find((e) => e.type === 'user') as any;
  return {
    schema: SESSION_SCHEMA,
    id: 'pi:' + id,
    agent: 'pi',
    title: firstUser ? firstLine(firstUser.text, 100) : id,
    meta: { ...meta, project: projectFromCwd(meta.cwd), sourcePath: path },
    events,
  };
}

export const piAdapter: Adapter = {
  id: 'pi',
  accepts: (p) => p.endsWith('.jsonl') && (/(^|\/)--.*--\//.test(p) || /(^|\/)\.?pi\/agent\/sessions\//.test(p)),
  sniff: (chunk) => /^\s*\{[^\n]*"type"\s*:\s*"session"/.test(chunk) && /"cwd"/.test(chunk),
  async parse(files) {
    const out: Session[] = [];
    for (const f of files) {
      const s = piLinesToSession(parseJsonl(await f.text()), f.path);
      if (s) out.push(s);
    }
    return out;
  },
};
