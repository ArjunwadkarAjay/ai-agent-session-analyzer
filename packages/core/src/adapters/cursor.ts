import { SESSION_SCHEMA, type Session, type SessionEvent, type ToolEvent, type LlmEvent, type ToolStatus } from '../model';
import type { Adapter, ParseContext } from './types';
import type { SourceFile } from '../source';
import { applyWal } from '../sqlite-wal';
import { cursorExports, prefixRange } from '../../../bridge/lib/cursor-shared.mjs';
import { toMs, classifyTool, filesFromInput, projectFromCwd, firstLine, tryJson, stringify } from '../util';
import { toolTitle } from './claude';

/**
 * Cursor chat history, from its `state.vscdb` database or as exported by the local bridge:
 * one `<composerId>.cursor.json` per conversation, holding the bubbles of Cursor's
 * `cursorDiskKV` table in order (see packages/bridge/lib/cursor-shared.mjs). The format is undocumented, so every field is optional.
 *
 * Bubble `type` 1 is the user, 2 the assistant; an assistant bubble with `tool` is a tool call.
 * Recent Cursor versions store `tokenCount` as zeros. Then tokens are estimated from text length
 * (about 4 characters per token) and the session says so.
 */
const CHARS_PER_TOKEN = 4;

/** sql.js holds the whole database in memory, so larger ones go through the bridge. */
export const CURSOR_BROWSER_MAX_BYTES = 300 * 1024 * 1024;
const isDb = (p: string) => /(^|\/)state\.vscdb(-wal)?$/.test(p) && !/(^|\/)workspaceStorage\//.test(p);

/** Why these files cannot be read in the browser, or null if they can. */
export function cursorTooBig(files: SourceFile[]): string | null {
  const size = files.filter((f) => isDb(f.path)).reduce((n, f) => n + (f.size ?? 0), 0);
  if (size <= CURSOR_BROWSER_MAX_BYTES) return null;
  const mb = (n: number) => Math.round(n / (1024 * 1024));
  return `Cursor's database is ${mb(size)} MB, over the ${mb(CURSOR_BROWSER_MAX_BYTES)} MB the browser can load. Use the local bridge instead (Agent Lab), which reads it in place.`;
}

async function parseDb(files: SourceFile[], ctx: ParseContext): Promise<Session[]> {
  const dbFile = files.find((f) => f.path.endsWith('state.vscdb'));
  if (!dbFile) return [];
  const tooBig = cursorTooBig(files);
  if (tooBig) throw new Error(tooBig);
  if (!ctx.loadSqlJs) throw new Error('Cursor database support needs sql.js (loadSqlJs not provided)');
  const SQL = await ctx.loadSqlJs();
  const wal = files.find((f) => f.path === `${dbFile.path}-wal`);
  const db = new SQL.Database(applyWal(await dbFile.bytes(), wal ? await wal.bytes() : null));
  try {
    const rows = (prefix: string) => {
      const q = db.prepare('SELECT key, value FROM cursorDiskKV WHERE key >= ? AND key < ?');
      const out: { key: string; value: unknown }[] = [];
      try {
        q.bind(prefixRange(prefix));
        while (q.step()) out.push(q.getAsObject());
      } finally {
        q.free();
      }
      return out;
    };
    return [...cursorExports(rows)].map((x) => cursorExportToSession(x, dbFile.path)).filter((s): s is Session => !!s);
  } finally {
    db.close();
  }
}

interface CursorBubble {
  bubbleId?: string;
  type?: number;
  text?: string;
  thinking?: string;
  createdAt?: string | number;
  endedAt?: string | number;
  model?: string;
  tokenCount?: { inputTokens?: number; outputTokens?: number };
  tool?: { name: string; callId?: string; status?: string; params?: string; result?: string; error?: string };
}

interface CursorExport {
  cursorExport: number;
  composerId: string;
  name?: string;
  createdAt?: number;
  lastUpdatedAt?: number;
  mode?: string;
  project?: string;
  bubbles: CursorBubble[];
}

function toolStatus(s?: string, error?: string): ToolStatus {
  if (/reject|cancel|abort|denied/i.test(s ?? '')) return 'denied';
  if (error || /error|fail/i.test(s ?? '')) return 'failed';
  if (/pending|loading|running/i.test(s ?? '')) return 'in_progress';
  return 'completed';
}

/** Result payloads are JSON in recent versions; show their text, not the wrapper. */
function resultText(result?: string): { output?: string; exitCode?: number } {
  if (result == null) return {};
  const r: any = tryJson(result);
  if (!r || typeof r !== 'object') return { output: result };
  const exitCode = typeof r.exitCode === 'number' ? r.exitCode : typeof r.exitCodeV2 === 'number' ? r.exitCodeV2 : undefined;
  const text = r.output ?? r.contents ?? r.content ?? r.stdout ?? r.text;
  return { output: typeof text === 'string' ? text : stringify(r), exitCode };
}

const chars = (...xs: (string | undefined)[]) => xs.reduce((n, x) => n + (x?.length ?? 0), 0);

export function cursorExportToSession(x: CursorExport, path: string): Session | null {
  const events: SessionEvent[] = [];
  const models: string[] = [];
  let llm: LlmEvent | null = null;
  let reported = false;
  // Text the model has seen so far, and text added since its last call, for the estimate.
  let seen = 0;
  let fresh = 0;
  const estimated: LlmEvent[] = [];

  const ensureLlm = (b: CursorBubble, ts?: number) => {
    if (llm) return llm;
    llm = { id: `llm_${b.bubbleId ?? events.length}`, ts, type: 'llm', model: b.model };
    events.push(llm);
    estimated.push(llm);
    // Each new model call reads the whole conversation so far; count the new part as uncached input.
    llm.usage = { input: Math.round(fresh / CHARS_PER_TOKEN), output: 0, cacheRead: Math.round(seen / CHARS_PER_TOKEN), cacheWrite: 0 };
    seen += fresh;
    fresh = 0;
    return llm;
  };

  for (const [i, b] of x.bubbles.entries()) {
    const ts = toMs(b.createdAt);
    const end = toMs(b.endedAt);
    if (b.model && !models.includes(b.model)) models.push(b.model);
    if (b.type === 1) {
      llm = null;
      if (b.text?.trim()) events.push({ id: b.bubbleId ?? `u_${i}`, ts, type: 'user', text: b.text });
      fresh += chars(b.text);
      continue;
    }
    const m = ensureLlm(b, ts);
    if (b.model) m.model ??= b.model;
    if (end) m.end = end;
    const tc = b.tokenCount;
    if (tc && ((tc.inputTokens ?? 0) > 0 || (tc.outputTokens ?? 0) > 0)) {
      reported = true;
      m.usage = { input: tc.inputTokens ?? 0, output: tc.outputTokens ?? 0, cacheRead: 0, cacheWrite: 0 };
      const k = estimated.indexOf(m);
      if (k >= 0) estimated.splice(k, 1);
    }
    if (b.text?.trim()) m.text = m.text ? `${m.text}\n\n${b.text}` : b.text;
    if (b.thinking?.trim()) m.thinking = m.thinking ? `${m.thinking}\n\n${b.thinking}` : b.thinking;
    if (estimated.includes(m) && m.usage) m.usage.output += Math.round(chars(b.text, b.thinking, b.tool?.params) / CHARS_PER_TOKEN);
    seen += chars(b.text, b.thinking, b.tool?.params);

    if (b.tool) {
      const input = tryJson(b.tool.params);
      const { output, exitCode } = resultText(b.tool.result);
      const callId = b.tool.callId ?? b.bubbleId ?? `t_${i}`;
      const t: ToolEvent = {
        id: `tool_${callId}`,
        ts,
        end,
        type: 'tool',
        callId,
        name: b.tool.name,
        // Newer tools carry a version suffix: read_file_v2, run_terminal_command_v2.
        kind: classifyTool(b.tool.name.replace(/_v\d+$/, '')),
        // Newer tools use camelCase keys that the shared title helper does not know.
        title: toolTitle(b.tool.name, input && typeof input === 'object' ? { path: (input as any).targetFile ?? (input as any).globPattern, ...input } : input),
        input,
        output: output ?? b.tool.error,
        status: toolStatus(b.tool.status, b.tool.error),
        exitCode,
        files: filesFromInput(input),
        llmId: m.id,
      };
      events.push(t);
      // The tool result goes back to the model, which answers in a new call.
      fresh += chars(t.output);
      llm = null;
    }
  }
  if (!events.some((e) => e.type === 'user' || e.type === 'llm')) return null;
  if (estimated.length) {
    const what = reported ? 'some model calls in this chat' : 'this chat';
    events.unshift({ id: 'cursor_tokens', type: 'system', level: 'info', subtype: 'estimate', text: `Cursor did not record token counts for ${what}; those tokens are estimated from text length (about 4 characters per token).` });
  }
  const times = events.map((e) => e.ts).filter((t): t is number => !!t);
  const firstUser = events.find((e) => e.type === 'user') as { text: string } | undefined;
  return {
    schema: SESSION_SCHEMA,
    id: 'cursor:' + x.composerId,
    agent: 'cursor',
    title: x.name?.trim() || (firstUser ? firstLine(firstUser.text, 100) : x.composerId),
    meta: {
      models,
      cwd: x.project,
      project: projectFromCwd(x.project),
      startedAt: toMs(x.createdAt) ?? times[0],
      endedAt: toMs(x.lastUpdatedAt) ?? times[times.length - 1],
      sourcePath: path,
      tokenSource: reported ? (estimated.length ? 'mixed' : 'reported') : 'estimated',
      mode: x.mode,
    },
    events,
  };
}

export const cursorAdapter: Adapter = {
  id: 'cursor',
  accepts: (p) => p.endsWith('.cursor.json') || isDb(p),
  sniff: (chunk, p) => p.endsWith('.cursor.json') || isDb(p) || /^\s*\{\s*"cursorExport"\s*:/.test(chunk),
  async parse(files, ctx) {
    const out: Session[] = await parseDb(files.filter((f) => isDb(f.path)), ctx ?? {});
    for (const f of files.filter((x) => !isDb(x.path))) {
      try {
        const x = JSON.parse(await f.text()) as CursorExport;
        if (!x || !Array.isArray(x.bubbles) || !x.composerId) {
          ctx?.onWarning?.(`${f.path}: not a Cursor export`);
          continue;
        }
        const s = cursorExportToSession(x, f.path);
        if (s) out.push(s);
      } catch (e: any) {
        ctx?.onWarning?.(`${f.path}: ${e?.message ?? e}`);
      }
    }
    return out;
  },
};
