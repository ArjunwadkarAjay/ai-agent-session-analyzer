import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { FileTail, ClaudeLiveWatch, claudeProjectSlug, listClaudeSessions } from '../lib/tail.mjs';

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const line = (o) => JSON.stringify(o) + '\n';

test('FileTail returns complete lines and holds back a partial one', () => {
  const f = path.join(tmp('asa-tail-'), 's.jsonl');
  fs.writeFileSync(f, line({ a: 1 }) + '{"b":');
  const t = new FileTail(f);
  assert.deepEqual(t.poll().lines, ['{"a":1}']);
  assert.deepEqual(t.poll().lines, []);
  fs.appendFileSync(f, '2}\n' + line({ c: 3 }));
  assert.deepEqual(t.poll().lines, ['{"b":2}', '{"c":3}']);
});

test('FileTail keeps a split UTF-8 character until its line is complete', () => {
  const f = path.join(tmp('asa-tail-'), 's.jsonl');
  const bytes = Buffer.from(line({ t: 'é✓' }));
  fs.writeFileSync(f, bytes.subarray(0, 9)); // cuts inside a multi-byte character
  const t = new FileTail(f);
  assert.deepEqual(t.poll().lines, []);
  fs.appendFileSync(f, bytes.subarray(9));
  assert.deepEqual(t.poll().lines.map(JSON.parse), [{ t: 'é✓' }]);
});

test('FileTail starts over when the file shrinks', () => {
  const f = path.join(tmp('asa-tail-'), 's.jsonl');
  fs.writeFileSync(f, line({ a: 1 }) + line({ a: 2 }));
  const t = new FileTail(f);
  t.poll();
  fs.writeFileSync(f, line({ z: 1 }));
  const r = t.poll();
  assert.equal(r.reset, true);
  assert.deepEqual(r.lines, ['{"z":1}']);
});

test('FileTail reads only the end of a very large file, dropping the cut line', () => {
  const f = path.join(tmp('asa-tail-'), 's.jsonl');
  fs.writeFileSync(f, line({ n: 'x'.repeat(50) }) + line({ n: 1 }) + line({ n: 2 }));
  const t = new FileTail(f, { maxInitialBytes: 20 }); // cuts inside the long first line
  assert.deepEqual(t.poll().lines, ['{"n":1}', '{"n":2}']);
  const exact = new FileTail(f, { maxInitialBytes: 16 }); // cut falls on a line boundary
  assert.deepEqual(exact.poll().lines, ['{"n":1}', '{"n":2}']);
});

test('claudeProjectSlug matches how Claude Code names project folders', () => {
  assert.equal(claudeProjectSlug('/home/user/ai-agent-session-analyzer'), '-home-user-ai-agent-session-analyzer');
  assert.equal(claudeProjectSlug('/Users/dev/my.app'), '-Users-dev-my-app');
});

function claudeRoot() {
  const root = path.join(tmp('asa-claude-'), 'projects');
  const mk = (project, id, content, mtime) => {
    fs.mkdirSync(path.join(root, project), { recursive: true });
    const f = path.join(root, project, `${id}.jsonl`);
    fs.writeFileSync(f, content);
    if (mtime) fs.utimesSync(f, mtime / 1000, mtime / 1000);
    return f;
  };
  return { root, mk };
}

test('listClaudeSessions lists main transcripts newest first, optionally for one project', () => {
  const { root, mk } = claudeRoot();
  mk('-a', 'old', line({}), Date.now() - 60_000);
  mk('-a', 'new', line({}), Date.now());
  mk('-b', 'other', line({}), Date.now() - 30_000);
  fs.mkdirSync(path.join(root, '-a', 'new', 'subagents'), { recursive: true });
  fs.writeFileSync(path.join(root, '-a', 'new', 'subagents', 'agent-1.jsonl'), line({}));
  assert.deepEqual(listClaudeSessions(root).map((s) => s.sessionId), ['new', 'other', 'old']);
  assert.deepEqual(listClaudeSessions(root, { project: '-b' }).map((s) => s.sessionId), ['other']);
});

test('ClaudeLiveWatch streams the main file and sub-agent files, and follows a newer session', () => {
  const { root, mk } = claudeRoot();
  const first = mk('-p', 's1', line({ i: 1 }), Date.now() - 10_000);
  const w = new ClaudeLiveWatch(root, { project: '-p' });
  let b = w.tick();
  assert.equal(b.session, 'projects/-p/s1.jsonl');
  assert.equal(b.reset, true);
  assert.deepEqual(b.files, [{ path: 'projects/-p/s1.jsonl', lines: ['{"i":1}'], reset: false }]);
  assert.equal(w.tick(), null);

  fs.mkdirSync(path.join(root, '-p', 's1', 'subagents'), { recursive: true });
  fs.writeFileSync(path.join(root, '-p', 's1', 'subagents', 'agent-x.jsonl'), line({ sub: 1 }));
  fs.appendFileSync(first, line({ i: 2 }));
  fs.utimesSync(first, Date.now() / 1000 - 5, Date.now() / 1000 - 5);
  b = w.tick();
  assert.equal(b.reset, false);
  assert.deepEqual(b.files.map((f) => [f.path, f.lines]), [
    ['projects/-p/s1.jsonl', ['{"i":2}']],
    ['projects/-p/s1/subagents/agent-x.jsonl', ['{"sub":1}']],
  ]);

  mk('-p', 's2', line({ j: 1 }), Date.now());
  b = w.tick();
  assert.equal(b.session, 'projects/-p/s2.jsonl');
  assert.equal(b.reset, true);
  assert.deepEqual(b.files, [{ path: 'projects/-p/s2.jsonl', lines: ['{"j":1}'], reset: false }]);
});

test('ClaudeLiveWatch on a chosen file does not follow newer sessions', () => {
  const { root, mk } = claudeRoot();
  const f = mk('-p', 'pick', line({ a: 1 }), Date.now() - 10_000);
  const w = new ClaudeLiveWatch(root, { file: f });
  w.tick();
  mk('-p', 'newer', line({}), Date.now());
  assert.equal(w.tick(), null);
  assert.equal(w.main, f);
});

test('the bridge streams a live Claude Code session over the socket', async () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const home = tmp('asa-home-');
  const cwd = tmp('asa-proj-');
  const project = path.join(home, '.claude', 'projects', claudeProjectSlug(cwd));
  fs.mkdirSync(project, { recursive: true });
  const file = path.join(project, 'live1.jsonl');
  fs.writeFileSync(file, line({ type: 'user', n: 1 }));

  const net = await import('node:net');
  const port = await new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
  const proc = spawn('node', [path.join(here, '../bin/bridge.mjs'), '--port', String(port), '--token', 'secret', '--no-record'], {
    cwd, env: (({ CLAUDE_CONFIG_DIR, ...e }) => ({ ...e, ASA_HOME: home }))(process.env),
  });
  try {
    await new Promise((res) => proc.stdout.on('data', (d) => d.toString().includes('listening') && setTimeout(res, 50)));
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    ws.on('message', (raw) => inbox.push(JSON.parse(raw)));
    const until = async (pred) => { for (let i = 0; i < 100; i++) { const m = inbox.find(pred); if (m) return m; await new Promise((r) => setTimeout(r, 50)); } throw new Error('timeout: ' + JSON.stringify(inbox)); };
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'hello', token: 'secret' }));
    await until((m) => m.type === 'ready');

    ws.send(JSON.stringify({ type: 'live-sessions', id: 'l', agent: 'claude-code' }));
    const list = await until((m) => m.id === 'l');
    assert.equal(list.project, claudeProjectSlug(cwd));
    assert.equal(list.sessions[0].path, `projects/${claudeProjectSlug(cwd)}/live1.jsonl`);

    ws.send(JSON.stringify({ type: 'live-watch', id: 'w', agent: 'claude-code', path: '../../etc/passwd' }));
    assert.match((await until((m) => m.id === 'w' && m.type === 'error')).message, /Not a Claude Code session path/);
    inbox.length = 0;

    ws.send(JSON.stringify({ type: 'live-watch', id: 'w2', agent: 'claude-code' }));
    const first = await until((m) => m.id === 'w2' && m.type === 'live');
    assert.equal(first.reset, true);
    assert.deepEqual(first.files[0].lines.map(JSON.parse), [{ type: 'user', n: 1 }]);
    fs.appendFileSync(file, line({ type: 'assistant', n: 2 }));
    const next = await until((m) => m.id === 'w2' && m.type === 'live' && !m.reset);
    assert.deepEqual(next.files[0].lines.map(JSON.parse), [{ type: 'assistant', n: 2 }]);

    ws.send(JSON.stringify({ type: 'live-stop', id: 'w2' }));
    await until((m) => m.id === 'w2' && m.type === 'done');
    ws.close();
  } finally {
    proc.kill();
  }
});
