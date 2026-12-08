// Cursor chat history, read on the bridge side.
//
// Cursor keeps every chat (IDE agent, composer, chat) in one SQLite file,
// <User>/globalStorage/state.vscdb, table cursorDiskKV:
//   composerData:<composerId>             conversation metadata and the ordered bubble headers
//   bubbleId:<composerId>:<bubbleId>      one message as JSON
// Workspace folders map conversations to projects through
// <User>/workspaceStorage/<hash>/state.vscdb (ItemTable, key "composer.composerData") and workspace.json.
//
// The format is undocumented and changes between Cursor versions, so every field is optional here.
// The database can grow to tens of GB, far too large to send to a browser, so this reads it with
// Node's built-in SQLite (read-only, index range scans) and sends one small JSON file per conversation.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CURSOR_EXPORT_VERSION = 1;
const MAX_TOOL_RESULT = 20_000;
const MAX_TEXT = 200_000;

/** Cursor's "User" folder for this OS (CURSOR_USER_DIR overrides it). */
export function cursorUserDir(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.CURSOR_USER_DIR) return env.CURSOR_USER_DIR;
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Cursor', 'User');
  if (platform === 'win32') return path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Cursor', 'User');
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'Cursor', 'User');
}

async function openDb(file) {
  let sqlite;
  try {
    sqlite = await import('node:sqlite');
  } catch {
    throw new Error(`Reading Cursor history needs Node 22.5 or newer (this bridge runs on ${process.version}).`);
  }
  return new sqlite.DatabaseSync(file, { readOnly: true });
}

const asText = (v) => (v == null ? '' : typeof v === 'string' ? v : Buffer.from(v).toString('utf8'));
const parse = (v) => {
  try {
    return JSON.parse(asText(v));
  } catch {
    return null;
  }
};
const cut = (s, n) => (typeof s === 'string' && s.length > n ? `${s.slice(0, n)}\n… [truncated ${s.length - n} chars]` : s);

/** Rows whose key starts with `prefix`, as an index range scan (LIKE would scan the whole table). */
function* byPrefix(db, table, prefix) {
  // The character after the last one in the prefix bounds the range: "a:" → "a;".
  const end = prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1);
  yield* db.prepare(`SELECT key, value FROM ${table} WHERE key >= ? AND key < ?`).iterate(prefix, end);
}

/** composerId → project folder, from each workspace's own state.vscdb. */
async function workspaceProjects(userDir) {
  const out = new Map();
  const root = path.join(userDir, 'workspaceStorage');
  let dirs = [];
  try {
    dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory());
  } catch {
    return out;
  }
  for (const d of dirs) {
    const dir = path.join(root, d.name);
    let folder;
    try {
      const ws = JSON.parse(fs.readFileSync(path.join(dir, 'workspace.json'), 'utf8'));
      folder = ws.folder ?? ws.workspace ?? ws.configuration;
    } catch {
      continue;
    }
    if (typeof folder !== 'string') continue;
    try {
      folder = decodeURIComponent(folder.replace(/^file:\/\//, ''));
      if (/^\/[A-Za-z]:\//.test(folder)) folder = folder.slice(1);
    } catch {
      /* keep the raw value */
    }
    const dbFile = path.join(dir, 'state.vscdb');
    if (!fs.existsSync(dbFile)) continue;
    let db;
    try {
      db = await openDb(dbFile);
      const row = db.prepare(`SELECT value FROM ItemTable WHERE key = 'composer.composerData'`).get();
      const data = row && parse(row.value);
      for (const c of data?.allComposers ?? []) if (c?.composerId) out.set(c.composerId, folder);
    } catch {
      /* skip unreadable workspace databases */
    } finally {
      try {
        db?.close();
      } catch {
        /* ignore */
      }
    }
  }
  return out;
}

/** Keep only the bubble fields the analyzer reads, so a conversation stays small. */
function slimBubble(b, key) {
  const t = b.toolFormerData;
  return {
    bubbleId: b.bubbleId ?? key.split(':').pop(),
    type: b.type,
    text: cut(b.text, MAX_TEXT),
    thinking: cut(typeof b.thinking === 'string' ? b.thinking : b.thinking?.text, MAX_TEXT),
    createdAt: b.createdAt ?? b.timingInfo?.clientStartTime,
    endedAt: b.timingInfo?.clientEndTime ?? b.timingInfo?.clientSettleTime,
    model: b.modelInfo?.modelName ?? b.modelType,
    tokenCount: b.tokenCount,
    tool: t && (t.name || t.tool)
      ? {
          name: t.name ?? String(t.tool),
          callId: t.toolCallId,
          status: t.status,
          params: cut(t.params ?? t.rawArgs, MAX_TOOL_RESULT),
          result: cut(typeof t.result === 'string' ? t.result : t.result == null ? undefined : JSON.stringify(t.result), MAX_TOOL_RESULT),
          error: t.error ? cut(typeof t.error === 'string' ? t.error : JSON.stringify(t.error), 4000) : undefined,
        }
      : undefined,
  };
}

/**
 * Read Cursor conversations, newest first.
 * @returns {Promise<{path: string, b64: string}[]>} one `<composerId>.cursor.json` per conversation
 */
export async function exportCursorSessions({ userDir = cursorUserDir(), limit = 300, maxBytes = 400 * 1024 * 1024 } = {}) {
  const dbFile = path.join(userDir, 'globalStorage', 'state.vscdb');
  if (!fs.existsSync(dbFile)) return [];
  const projects = await workspaceProjects(userDir);
  const db = await openDb(dbFile);
  try {
    const composers = [];
    for (const row of byPrefix(db, 'cursorDiskKV', 'composerData:')) {
      const c = parse(row.value);
      if (!c) continue;
      const id = c.composerId ?? row.key.slice('composerData:'.length);
      const headers = Array.isArray(c.fullConversationHeadersOnly) ? c.fullConversationHeadersOnly.map((h) => h?.bubbleId).filter(Boolean) : [];
      // Older versions kept the messages inline in composerData.conversation.
      const inline = Array.isArray(c.conversation) && c.conversation.length ? c.conversation : null;
      if (!headers.length && !inline) continue;
      composers.push({ id, name: c.name, createdAt: c.createdAt, lastUpdatedAt: c.lastUpdatedAt ?? c.createdAt, mode: c.unifiedMode ?? c.forceMode, headers, inline });
    }
    composers.sort((a, b) => (b.lastUpdatedAt ?? 0) - (a.lastUpdatedAt ?? 0));

    const out = [];
    let total = 0;
    for (const c of composers.slice(0, limit)) {
      let bubbles;
      if (c.inline) bubbles = c.inline.map((b, i) => slimBubble(b, `inline:${i}`));
      else {
        const byId = new Map();
        for (const row of byPrefix(db, 'cursorDiskKV', `bubbleId:${c.id}:`)) {
          const b = parse(row.value);
          if (b) byId.set(b.bubbleId ?? row.key.split(':').pop(), slimBubble(b, row.key));
        }
        // Follow the conversation's own order; keep any bubble it does not list at the end, by time.
        bubbles = c.headers.map((h) => byId.get(h)).filter(Boolean);
        const listed = new Set(c.headers);
        const rest = [...byId.entries()].filter(([k]) => !listed.has(k)).map(([, b]) => b);
        rest.sort((a, b) => new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime());
        bubbles.push(...rest);
      }
      if (!bubbles.length) continue;
      const body = Buffer.from(
        JSON.stringify({ cursorExport: CURSOR_EXPORT_VERSION, composerId: c.id, name: c.name, createdAt: c.createdAt, lastUpdatedAt: c.lastUpdatedAt, mode: c.mode, project: projects.get(c.id), bubbles }),
      );
      if (total + body.length > maxBytes) break;
      total += body.length;
      out.push({ path: `cursor/${c.id}.cursor.json`, b64: body.toString('base64') });
    }
    return out;
  } finally {
    db.close();
  }
}
