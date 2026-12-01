import { SESSION_SCHEMA, type Session, type SessionEvent, type ToolEvent, type LlmEvent } from '../model';
import type { Adapter } from './types';
import { parseJsonl, toMs, contentToText, classifyTool, filesFromInput, firstLine, tryJson } from '../util';
import { basename } from '../source';

/**
 * VS Code Copilot Chat:
 *   <Code user dir>/User/workspaceStorage/<hash>/chatSessions/<id>.json
 *   <Code user dir>/User/globalStorage/emptyWindowChatSessions/<id>.json
 * Newer builds write <id>.jsonl as an append-only patch log: {kind:0,v:state} then
 * {kind:1,k:[path],v} (set) / {kind:2,k:[path],v:[items]} (push) / {kind:3,k:[path]} (delete).
 */
export function replayPatchLog(lines: any[]): any {
  let state: any = {};
  for (const l of lines) {
    if (l.kind === 0) {
      state = l.v;
      continue;
    }
    const path: (string | number)[] = l.k ?? [];
    if (!path.length) continue;
    let obj = state;
    for (let i = 0; i < path.length - 1; i++) {
      obj[path[i]] ??= typeof path[i + 1] === 'number' ? [] : {};
      obj = obj[path[i]];
    }
    const last = path[path.length - 1];
    if (l.kind === 1) obj[last] = l.v;
    else if (l.kind === 2) {
      obj[last] ??= [];
      if (typeof l.i === 'number') obj[last].splice(l.i);
      obj[last].push(...(Array.isArray(l.v) ? l.v : [l.v]));
    } else if (l.kind === 3) delete obj[last];
  }
  return state;
}

function respText(r: any): string {
  if (r == null) return '';
  if (typeof r.value === 'string') return r.value;
  if (r.content?.value) return r.content.value;
  return '';
}

export function vscodeChatToSession(doc: any, path: string): Session | null {
  if (!doc || !Array.isArray(doc.requests)) return null;
  const events: SessionEvent[] = [];
  const meta: any = { models: [] as string[], startedAt: toMs(doc.creationDate), endedAt: toMs(doc.lastMessageDate) };
  for (const req of doc.requests) {
    const ts = toMs(req.timestamp);
    const text = req.message?.text ?? contentToText(req.message?.parts);
    events.push({ id: req.requestId ?? `u_${events.length}`, ts, type: 'user', text: String(text ?? '').trim() });
    const model = req.modelId ?? req.result?.details?.split('•')[0]?.trim();
    if (model && !meta.models.includes(model)) meta.models.push(model);
    const total = req.result?.timings?.totalElapsed;
    const end = ts && total ? ts + total : undefined;
    const md = req.result?.metadata ?? {};
    const results = md.toolCallResults ?? {};
    const rounds: any[] = md.toolCallRounds ?? [];
    if (rounds.length) {
      rounds.forEach((round, i) => {
        const llm: LlmEvent = { id: `${req.requestId}:r${i}`, ts, type: 'llm', model, text: round.response || undefined, thinking: round.thinking?.text };
        events.push(llm);
        for (const tc of round.toolCalls ?? []) {
          const input = tryJson(tc.arguments);
          const res = results[tc.id];
          const out = contentToText(res?.content ?? res);
          events.push({ id: tc.id, ts, type: 'tool', callId: tc.id, name: tc.name, kind: classifyTool(tc.name), title: `${tc.name}`, input, output: out, status: res ? (/error|failed/i.test(out.slice(0, 40)) ? 'failed' : 'completed') : 'pending', files: filesFromInput(input), llmId: llm.id } as ToolEvent);
        }
      });
      const last = events[events.length - 1];
      if (last.type === 'llm') last.end = end;
    } else {
      // Fall back to the rendered response stream
      const llm: LlmEvent = { id: `${req.requestId}:r`, ts, end, type: 'llm', model };
      events.push(llm);
      const texts: string[] = [];
      for (const r of req.response ?? []) {
        const k = r.kind;
        if (!k || k === 'markdownContent' || k === 'markdownVuln') texts.push(respText(r));
        else if (k === 'thinking') llm.thinking = (llm.thinking ?? '') + respText(r);
        else if (k === 'toolInvocationSerialized' || k === 'toolInvocation') {
          const name = r.toolId ?? 'tool';
          const msg = contentToText(r.pastTenseMessage ?? r.invocationMessage);
          events.push({ id: r.toolCallId ?? `t_${events.length}`, ts, type: 'tool', callId: r.toolCallId ?? `t_${events.length}`, name, kind: classifyTool(name), title: msg || name, input: r.toolSpecificData ?? r.resultDetails?.input, output: contentToText(r.resultDetails?.output ?? r.resultDetails), status: r.isConfirmed === false ? 'denied' : r.isComplete === false ? 'pending' : 'completed', llmId: llm.id } as ToolEvent);
        } else if (k === 'textEditGroup') {
          const p = r.uri?.path ?? r.uri?.fsPath ?? '';
          events.push({ id: `edit_${events.length}`, ts, type: 'tool', callId: `edit_${events.length}`, name: 'textEdit', kind: 'edit', title: `edit: ${basename(p)}`, input: { path: p }, files: p ? [p] : [], status: 'completed', llmId: llm.id } as ToolEvent);
        }
      }
      llm.text = texts.join('').trim() || undefined;
    }
    if (req.result?.errorDetails) events.push({ id: `${req.requestId}:err`, ts: end, type: 'system', level: 'error', text: req.result.errorDetails.message ?? 'error' });
    if (req.isCanceled) events.push({ id: `${req.requestId}:c`, ts: end, type: 'system', level: 'warn', text: 'Request cancelled', subtype: 'interrupt' });
    if (end) meta.endedAt = Math.max(meta.endedAt ?? 0, end);
  }
  if (!events.length) return null;
  const id = doc.sessionId ?? basename(path).replace(/\.jsonl?$/, '');
  const firstUser = events.find((e) => e.type === 'user') as any;
  const ws = path.match(/workspaceStorage\/([^/]+)\//)?.[1];
  return {
    schema: SESSION_SCHEMA,
    id: 'vscode:' + id,
    agent: 'vscode-copilot',
    title: doc.customTitle ?? (firstUser ? firstLine(firstUser.text, 100) : id),
    meta: { ...meta, project: ws ? `workspace ${ws.slice(0, 8)}` : 'global', sourcePath: path, responder: doc.responderUsername },
    events,
  };
}

export const vscodeCopilotAdapter: Adapter = {
  id: 'vscode-copilot',
  accepts: (p) => /(^|\/)(chatSessions|emptyWindowChatSessions)\/[^/]+\.jsonl?$/.test(p),
  sniff: (chunk) => /"requests"\s*:/.test(chunk) && /"(requesterUsername|responderUsername|sessionId)"/.test(chunk) || /^\{"kind":0,"v":\{/.test(chunk),
  async parse(files) {
    const out: Session[] = [];
    for (const f of files) {
      const text = await f.text();
      let doc: any;
      if (f.path.endsWith('.jsonl')) doc = replayPatchLog(parseJsonl(text));
      else {
        try {
          doc = JSON.parse(text);
        } catch {
          continue;
        }
      }
      const s = vscodeChatToSession(doc, f.path);
      if (s) out.push(s);
    }
    return out;
  },
};
