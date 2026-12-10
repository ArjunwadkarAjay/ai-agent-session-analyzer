// Cursor chat history, read on the bridge side.
//
// Cursor keeps every chat (IDE agent, composer, chat) in one SQLite file,
// <User>/globalStorage/state.vscdb, table cursorDiskKV:
// The row layout and the conversion are in cursor-shared.mjs, which the web app uses too.
// Workspace folders map conversations to projects through
// <User>/workspaceStorage/<hash>/state.vscdb (ItemTable, key "composer.composerData") and workspace.json.
//
// The format is undocumented and changes between Cursor versions, so every field is optional here.
// The database can grow to tens of GB, far too large to send to a browser, so this reads it with
// Node's built-in SQLite (read-only, index range scans) and sends one small JSON file per conversation.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cursorExports, parseValue, prefixRange } from './cursor-shared.mjs';

export { CURSOR_EXPORT_VERSION } from './cursor-shared.mjs';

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
      const data = row && parseValue(row.value);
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
    const query = db.prepare('SELECT key, value FROM cursorDiskKV WHERE key >= ? AND key < ?');
    const out = [];
    let total = 0;
    for (const x of cursorExports((prefix) => query.all(...prefixRange(prefix)), { projects, limit })) {
      const body = Buffer.from(JSON.stringify(x));
      if (total + body.length > maxBytes) break;
      total += body.length;
      out.push({ path: `cursor/${x.composerId}.cursor.json`, b64: body.toString('base64') });
    }
    return out;
  } finally {
    db.close();
  }
}
