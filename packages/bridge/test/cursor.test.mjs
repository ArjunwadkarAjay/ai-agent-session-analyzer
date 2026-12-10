import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cursorUserDir, exportCursorSessions } from '../lib/cursor.mjs';

const hasSqlite = await import('node:sqlite').then(() => true, () => false);

/** A small Cursor "User" folder: global chat database plus one workspace that owns the chat. */
async function fakeCursor() {
  const { DatabaseSync } = await import('node:sqlite');
  const user = fs.mkdtempSync(path.join(os.tmpdir(), 'asa-cursor-'));
  fs.mkdirSync(path.join(user, 'globalStorage'));
  const g = new DatabaseSync(path.join(user, 'globalStorage', 'state.vscdb'));
  g.exec('CREATE TABLE cursorDiskKV (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)');
  const put = g.prepare('INSERT INTO cursorDiskKV (key, value) VALUES (?, ?)');
  const kv = (k, v) => put.run(k, JSON.stringify(v));
  kv('composerData:c1', { composerId: 'c1', name: 'Fix the parser', createdAt: 1_700_000_000_000, lastUpdatedAt: 1_700_000_100_000, fullConversationHeadersOnly: [{ bubbleId: 'b1', type: 1 }, { bubbleId: 'b2', type: 2 }, { bubbleId: 'b3', type: 2 }] });
  kv('bubbleId:c1:b2', { bubbleId: 'b2', type: 2, text: '', toolFormerData: { name: 'run_terminal_cmd', toolCallId: 't1', status: 'completed', params: '{"command":"npm test"}', result: '{"output":"1 passed","exitCode":0}' }, tokenCount: { inputTokens: 0, outputTokens: 0 } });
  kv('bubbleId:c1:b1', { bubbleId: 'b1', type: 1, text: 'Please fix the parser', createdAt: '2023-11-14T22:13:20.000Z' });
  kv('bubbleId:c1:b3', { bubbleId: 'b3', type: 2, text: 'Done, all tests pass.', tokenCount: { inputTokens: 1200, outputTokens: 40 }, modelInfo: { modelName: 'claude-4-sonnet' } });
  // Newer Cursor leaves the header list empty, keeps it in chunks and records the workspace itself.
  kv('composerData:c3', { composerId: 'c3', createdAt: 1_600_000_000_000, fullConversationHeadersOnly: [], workspaceIdentifier: { uri: { fsPath: '/home/me/new' } } });
  kv('composerConvHeaders:c3:000000', [{ bubbleId: 'z', type: 1, createdAt: '2020-09-13T12:26:40.000Z' }, { bubbleId: 'a', type: 2, completedAtMs: 1_600_000_002_000 }]);
  kv('bubbleId:c3:a', { bubbleId: 'a', type: 2, text: 'Hello' });
  kv('bubbleId:c3:z', { bubbleId: 'z', type: 1, text: 'Hi' });
  // An empty draft and an unrelated key must be ignored.
  kv('composerData:c2', { composerId: 'c2', fullConversationHeadersOnly: [] });
  kv('checkpointId:c1:x', { any: 1 });
  g.close();

  const ws = path.join(user, 'workspaceStorage', 'abc123');
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, 'workspace.json'), JSON.stringify({ folder: 'file:///home/me/my%20app' }));
  const w = new DatabaseSync(path.join(ws, 'state.vscdb'));
  w.exec('CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)');
  w.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)').run('composer.composerData', JSON.stringify({ allComposers: [{ composerId: 'c1' }] }));
  w.close();
  return user;
}

test('cursorUserDir follows each OS and the override', () => {
  assert.equal(cursorUserDir({}, 'linux', '/h'), path.join('/h', '.config', 'Cursor', 'User'));
  assert.equal(cursorUserDir({}, 'darwin', '/h'), path.join('/h', 'Library', 'Application Support', 'Cursor', 'User'));
  assert.equal(cursorUserDir({ APPDATA: 'C:/R' }, 'win32', '/h'), path.join('C:/R', 'Cursor', 'User'));
  assert.equal(cursorUserDir({ CURSOR_USER_DIR: '/x' }, 'linux', '/h'), '/x');
});

test('exports each Cursor chat as one ordered file with its project', { skip: !hasSqlite }, async () => {
  const files = await exportCursorSessions({ userDir: await fakeCursor() });
  assert.deepEqual(files.map((f) => f.path), ['cursor/c1.cursor.json', 'cursor/c3.cursor.json']);
  const y = JSON.parse(Buffer.from(files[1].b64, 'base64').toString());
  assert.equal(y.project, '/home/me/new');
  assert.deepEqual(y.bubbles.map((b) => b.bubbleId), ['z', 'a']);
  assert.equal(y.bubbles[1].endedAt, 1_600_000_002_000);
  const x = JSON.parse(Buffer.from(files[0].b64, 'base64').toString());
  assert.equal(x.cursorExport, 1);
  assert.equal(x.name, 'Fix the parser');
  assert.equal(x.project, '/home/me/my app');
  assert.deepEqual(x.bubbles.map((b) => b.bubbleId), ['b1', 'b2', 'b3']);
  assert.equal(x.bubbles[1].tool.name, 'run_terminal_cmd');
  assert.equal(x.bubbles[2].model, 'claude-4-sonnet');
  assert.deepEqual(x.bubbles[2].tokenCount, { inputTokens: 1200, outputTokens: 40 });
});

test('a missing Cursor folder yields no files', { skip: !hasSqlite }, async () => {
  assert.deepEqual(await exportCursorSessions({ userDir: path.join(os.tmpdir(), 'asa-no-cursor-here') }), []);
});
