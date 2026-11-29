import { SESSION_SCHEMA, type Session, type SessionEvent, type ToolEvent, type LlmEvent, type ToolStatus } from '../model';
import type { Adapter, ParseContext } from './types';
import { toMs, contentToText, classifyTool, filesFromInput, projectFromCwd, firstLine, stringify, tryJson } from '../util';
import { applyWal } from '../sqlite-wal';
import { toolTitle } from './claude';
import { basename, type SourceFile } from '../source';

/**
 * OpenCode
 *  - current:  ~/.local/share/opencode/opencode.db (SQLite, WAL) tables session/message/part, JSON in `data`
 *  - legacy:   ~/.local/share/opencode/storage/{session,message,part}/** /*.json
 */
interface OcSession { id: string; parentID?: string; title?: string; directory?: string; version?: string; time?: { created?: number; updated?: number }; projectID?: string }
interface OcMessage { id: string; sessionID: string; role: string; time?: { created?: number; completed?: number }; modelID?: string; providerID?: string; tokens?: any; cost?: number; error?: any; path?: { cwd?: string } }
interface OcPart { id: string; messageID: string; sessionID?: string; type: string; [k: string]: any }

function kindFor(tool: string) {
  switch (tool) {
    case 'read': return 'read' as const;
    case 'edit': case 'write': case 'patch': case 'multiedit': return 'edit' as const;
    case 'bash': return 'execute' as const;
    case 'grep': case 'glob': case 'list': case 'codesearch': return 'search' as const;
    case 'webfetch': case 'websearch': return 'fetch' as const;
    case 'todowrite': case 'todoread': return 'think' as const;
    case 'task': return 'other' as const;
  }
  return classifyTool(tool);
}

function buildEvents(msgs: OcMessage[], partsByMsg: Map<string, OcPart[]>, meta: any): SessionEvent[] {
  const events: SessionEvent[] = [];
  msgs.sort((a, b) => (a.time?.created ?? 0) - (b.time?.created ?? 0) || a.id.localeCompare(b.id));
  let lastTs: number | undefined;
  for (const m of msgs) {
    const ts = toMs(m.time?.created);
    if (ts) {
      meta.startedAt ??= ts;
      meta.endedAt = Math.max(meta.endedAt ?? 0, toMs(m.time?.completed) ?? ts);
    }
    meta.cwd ??= m.path?.cwd;
    const parts = (partsByMsg.get(m.id) ?? []).sort((a, b) => a.id.localeCompare(b.id));
    if (m.role === 'user') {
      const text = parts.filter((p) => p.type === 'text' && !p.synthetic).map((p) => p.text).join('\n').trim();
      const files = parts.filter((p) => p.type === 'file').length;
      if (parts.some((p) => p.type === 'compaction')) events.push({ id: m.id, ts, type: 'compaction' });
      else if (text || files) events.push({ id: m.id, ts, type: 'user', text: text || `[${files} attached file(s)]`, images: files || undefined });
      lastTs = ts;
      continue;
    }
    if (m.modelID && !meta.models.includes(m.modelID)) meta.models.push(m.modelID);
    // An assistant message may contain several steps (step-start … step-finish), each = one LLM call
    let llm: LlmEvent | null = null;
    let steps = 0;
    const newLlm = (pts?: number) => {
      llm = { id: `${m.id}:${steps++}`, ts: pts ?? lastTs ?? ts, type: 'llm', model: m.modelID };
      events.push(llm);
      return llm;
    };
    for (const p of parts) {
      const pts = toMs(p.time?.start) ?? ts;
      switch (p.type) {
        case 'step-start':
          newLlm(pts);
          break;
        case 'step-finish': {
          const l = llm ?? newLlm(pts);
          const t = p.tokens;
          if (t) l.usage = { input: t.input ?? 0, output: t.output ?? 0, reasoning: t.reasoning ?? 0, cacheRead: t.cache?.read ?? 0, cacheWrite: t.cache?.write ?? 0 };
          if (typeof p.cost === 'number') l.reportedCost = p.cost;
          l.stopReason = p.reason;
          l.end = toMs(p.time?.end) ?? lastTs;
          llm = null;
          break;
        }
        case 'text': {
          const l = llm ?? newLlm(pts);
          if (!p.synthetic) l.text = (l.text ? l.text + '\n' : '') + (p.text ?? '');
          l.end = toMs(p.time?.end) ?? l.end;
          break;
        }
        case 'reasoning': {
          const l = llm ?? newLlm(pts);
          l.thinking = (l.thinking ? l.thinking + '\n' : '') + (p.text ?? '');
          break;
        }
        case 'tool': {
          const l = llm ?? newLlm(pts);
          const st = p.state ?? {};
          const status: ToolStatus = st.status === 'completed' ? 'completed' : st.status === 'error' ? (/rejected|denied|permission/i.test(String(st.error)) ? 'denied' : 'failed') : st.status === 'running' ? 'in_progress' : 'pending';
          const input = st.input;
          const t: ToolEvent = {
            id: p.id,
            ts: toMs(st.time?.start) ?? pts,
            end: toMs(st.time?.end),
            type: 'tool',
            callId: p.callID ?? p.id,
            name: p.tool,
            kind: kindFor(p.tool),
            title: st.title ? `${p.tool}: ${st.title}` : toolTitle(p.tool, input),
            input,
            output: st.status === 'error' ? String(st.error ?? '') : typeof st.output === 'string' ? st.output : stringify(st.output),
            status,
            files: filesFromInput(input),
            llmId: l.id,
          };
          const md = st.metadata ?? {};
          if (typeof md.exit === 'number') t.exitCode = md.exit;
          if (md.diff && t.files?.[0]) t.diffs = [{ path: t.files[0], patch: md.diff }];
          else if (p.tool === 'edit' && input?.filePath) t.diffs = [{ path: input.filePath, oldText: input.oldString, newText: input.newString }];
          else if (p.tool === 'write' && input?.filePath) t.diffs = [{ path: input.filePath, newText: input.content }];
          if (md.sessionId) (t as any).childSessionId = md.sessionId;
          events.push(t);
          if (p.tool === 'todowrite' && Array.isArray(input?.todos)) events.push({ id: p.id + ':plan', ts: t.ts, type: 'plan', entries: input.todos.map((x: any) => ({ content: x.content, status: x.status === 'cancelled' ? 'completed' : x.status ?? 'pending' })) });
          break;
        }
        case 'patch':
          break;
        case 'compaction':
          events.push({ id: p.id, ts: pts, type: 'compaction' });
          break;
      }
    }
    if (!steps && !parts.length) newLlm(ts);
    // message-level tokens when no step-finish parts were recorded
    const lastLlm = [...events].reverse().find((e) => e.type === 'llm' && e.id.startsWith(m.id + ':')) as LlmEvent | undefined;
    if (lastLlm && !lastLlm.usage && m.tokens) {
      const t = m.tokens;
      lastLlm.usage = { input: t.input ?? 0, output: t.output ?? 0, reasoning: t.reasoning ?? 0, cacheRead: t.cache?.read ?? 0, cacheWrite: t.cache?.write ?? 0 };
      lastLlm.reportedCost ??= m.cost;
    }
    if (lastLlm) lastLlm.end ??= toMs(m.time?.completed);
    if (m.error) events.push({ id: m.id + ':err', ts: toMs(m.time?.completed) ?? ts, type: 'system', level: 'error', text: contentToText(m.error.data?.message ?? m.error.name ?? m.error) });
    lastTs = toMs(m.time?.completed) ?? ts;
  }
  return events;
}

function assemble(sessions: OcSession[], messages: OcMessage[], parts: OcPart[], sourcePath: string): Session[] {
  const msgsBySession = new Map<string, OcMessage[]>();
  for (const m of messages) {
    const a = msgsBySession.get(m.sessionID) ?? [];
    a.push(m);
    msgsBySession.set(m.sessionID, a);
  }
  const partsByMsg = new Map<string, OcPart[]>();
  for (const p of parts) {
    const a = partsByMsg.get(p.messageID) ?? [];
    a.push(p);
    partsByMsg.set(p.messageID, a);
  }
  const byId = new Map(sessions.map((s) => [s.id, s]));
  for (const sid of msgsBySession.keys()) if (!byId.has(sid)) byId.set(sid, { id: sid });

  const built = new Map<string, { s: OcSession; events: SessionEvent[]; meta: any }>();
  for (const s of byId.values()) {
    const meta: any = { models: [], cwd: s.directory, agentVersion: s.version };
    const events = buildEvents(msgsBySession.get(s.id) ?? [], partsByMsg, meta);
    meta.startedAt ??= toMs(s.time?.created);
    meta.endedAt ??= toMs(s.time?.updated);
    built.set(s.id, { s, events, meta });
  }
  // attach child sessions (task tool) as sub-agents
  for (const { s, events, meta } of built.values()) {
    if (!s.parentID) continue;
    const parent = built.get(s.parentID);
    if (!parent) continue;
    const tasks = parent.events.filter((e): e is ToolEvent => e.type === 'tool' && e.name === 'task');
    const tool = tasks.find((t) => (t as any).childSessionId === s.id) ?? tasks.find((t) => (t.ts ?? 0) <= (meta.startedAt ?? Infinity) && !(t as any)._sub);
    if (tool) (tool as any)._sub = true;
    const sub: SessionEvent = { id: 'sub_' + s.id, ts: meta.startedAt, end: meta.endedAt, type: 'subagent', title: s.title ?? 'Sub-agent', agentType: (tool?.input as any)?.subagent_type, parentCallId: tool?.callId, events };
    const idx = tool ? parent.events.indexOf(tool) + 1 : parent.events.length;
    parent.events.splice(idx, 0, sub);
    for (const m of meta.models) if (!parent.meta.models.includes(m)) parent.meta.models.push(m);
  }
  const out: Session[] = [];
  for (const { s, events, meta } of built.values()) {
    if (s.parentID && built.has(s.parentID)) continue;
    if (!events.length) continue;
    for (const e of events) if (e.type === 'tool') delete (e as any)._sub;
    const firstUser = events.find((e) => e.type === 'user') as any;
    out.push({
      schema: SESSION_SCHEMA,
      id: 'opencode:' + s.id,
      agent: 'opencode',
      title: s.title && !/^New session/i.test(s.title) ? s.title : firstUser ? firstLine(firstUser.text, 100) : s.id,
      meta: { ...meta, project: projectFromCwd(meta.cwd), sourcePath },
      events,
    });
  }
  return out;
}

function rowsOf(db: any, table: string): any[] {
  try {
    const res = db.exec(`SELECT * FROM "${table}"`);
    if (!res.length) return [];
    const { columns, values } = res[0];
    return values.map((v: any[]) => Object.fromEntries(columns.map((c: string, i: number) => [c, v[i]])));
  } catch {
    return [];
  }
}

function camel(row: any): any {
  const o: any = {};
  for (const [k, v] of Object.entries(row)) o[k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())] = v;
  return o;
}

export async function parseOpencodeDb(dbBytes: Uint8Array, walBytes: Uint8Array | null, ctx: ParseContext, path: string): Promise<Session[]> {
  if (!ctx.loadSqlJs) throw new Error('OpenCode database support needs sql.js (loadSqlJs not provided)');
  const SQL = await ctx.loadSqlJs();
  const db = new SQL.Database(applyWal(dbBytes, walBytes));
  try {
    const sessions: OcSession[] = rowsOf(db, 'session').map((r) => {
      const c = camel(r);
      const data = (tryJson(c.data) as any) ?? {};
      return { ...data, id: c.id, parentID: c.parentId ?? data.parentID, title: c.title ?? data.title, directory: c.directory ?? data.directory, version: c.version ?? data.version, time: { created: c.timeCreated ?? data.time?.created, updated: c.timeUpdated ?? data.time?.updated } };
    });
    const messages: OcMessage[] = rowsOf(db, 'message').map((r) => {
      const c = camel(r);
      const data = (tryJson(c.data) as any) ?? {};
      return { ...data, id: c.id ?? data.id, sessionID: c.sessionId ?? data.sessionID, time: data.time ?? { created: c.timeCreated } };
    });
    const parts: OcPart[] = rowsOf(db, 'part').map((r) => {
      const c = camel(r);
      const data = (tryJson(c.data) as any) ?? {};
      return { ...data, id: c.id ?? data.id, messageID: c.messageId ?? data.messageID, sessionID: c.sessionId ?? data.sessionID };
    });
    return assemble(sessions, messages, parts, path);
  } finally {
    db.close();
  }
}

export const opencodeAdapter: Adapter = {
  id: 'opencode',
  accepts: (p) => /(^|\/)opencode\.db(-wal)?$/.test(p) || /(^|\/)storage\/(session|message|part)\/.*\.json$/.test(p),
  sniff: (chunk, path) => /opencode\.db$/.test(path) || (/"sessionID"/.test(chunk) && /"messageID"|"role"/.test(chunk)),
  async parse(files, ctx) {
    const out: Session[] = [];
    const dbs = files.filter((f) => /\.db$/.test(f.path));
    for (const f of dbs) {
      const wal = files.find((w) => w.path === f.path + '-wal');
      out.push(...(await parseOpencodeDb(await f.bytes(), wal ? await wal.bytes() : null, ctx, f.path)));
    }
    const jsons = files.filter((f) => f.path.endsWith('.json'));
    if (jsons.length) {
      const sessions: OcSession[] = [];
      const messages: OcMessage[] = [];
      const parts: OcPart[] = [];
      for (const f of jsons) {
        let o: any;
        try {
          o = JSON.parse(await f.text());
        } catch {
          continue;
        }
        if (Array.isArray(o)) continue;
        if (o.messageID && o.type) parts.push(o);
        else if (o.sessionID && o.role) messages.push(o);
        else if (o.id && (/^ses_/.test(o.id) || /\/session\//.test(f.path))) sessions.push(o);
      }
      if (messages.length) out.push(...assemble(sessions, messages, parts, jsons[0].path.replace(/\/storage\/.*/, '/storage')));
    }
    return out;
  },
};

export function isOpencodeFile(f: SourceFile) {
  return basename(f.path).startsWith('opencode.db');
}
