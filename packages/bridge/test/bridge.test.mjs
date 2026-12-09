import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { runPrompt, AcpChat } from '../lib/acp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const stub = ['node', path.join(here, 'stub-agent.mjs')];
const BIN = path.join(here, '../bin/bridge.mjs');

/** Start the bridge in `cwd` with a fake HOME; resolves once it is listening. */
/** Ask the OS for a free port (random picks occasionally collided between bridges). */
async function freePort() {
  const net = await import('node:net');
  return new Promise((res) => {
    const srv = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => res(port));
    });
  });
}

async function startBridge({ cwd, home, extra = [], env = {} }) {
  const port = await freePort();
  const proc = spawn('node', [BIN, '--port', String(port), '--token', 'secret', '--no-record', '--no-open', ...extra], {
    cwd,
    env: { ...process.env, ASA_HOME: home, ASA_ACP_CLAUDE_CODE: stub.join(' '), ...env },
  });
  let out = '';
  await new Promise((res, rej) => {
    proc.stdout.on('data', (d) => {
      out += d.toString();
      if (out.includes('listening')) setTimeout(res, 50);
    });
    proc.on('exit', () => rej(new Error('bridge exited: ' + out)));
  });
  return { port, proc, output: () => out };
}

function client(port, origin) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, origin ? { origin } : undefined);
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    inbox.push(m);
    for (const w of [...waiters]) if (w.pred(m)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.res(m);
    }
  });
  const wait = (pred) => new Promise((res) => {
    const hit = inbox.find(pred);
    if (hit) res(hit);
    else waiters.push({ pred, res });
  });
  const open = new Promise((res, rej) => {
    ws.on('open', res);
    ws.on('error', rej);
  });
  const closed = new Promise((res) => ws.on('close', (code) => res(code)));
  return { ws, inbox, wait, open, closed, send: (m) => ws.send(JSON.stringify(m)) };
}

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const addSkill = (base, rel) => {
  fs.mkdirSync(path.join(base, rel, 'asa-run-job'), { recursive: true });
  fs.writeFileSync(path.join(base, rel, 'asa-run-job', 'SKILL.md'), '---\nname: asa-run-job\n---\n');
};

test('runPrompt collects agent message chunks over ACP', async () => {
  const updates = [];
  const r = await runPrompt(stub, 'judge this', { cwd: here, onUpdate: (u) => updates.push(u.sessionUpdate) });
  assert.equal(r.text, '{"overall": 80, "verdict": "success"}');
  assert.equal(r.stopReason, 'end_turn');
  assert.deepEqual(updates, ['agent_thought_chunk', 'tool_call', 'agent_message_chunk', 'agent_message_chunk']);
});

test('AcpChat keeps one agent session across turns', async () => {
  const chat = new AcpChat(stub, { cwd: here });
  await chat.open();
  try {
    assert.equal((await chat.send('chat: hello')).text, `turn 1 in ${here}: hello`);
    assert.equal((await chat.send('chat: again')).text, `turn 2 in ${here}: again`);
  } finally {
    chat.close();
  }
});

test('bridge authenticates, reports its folder and runs jobs and chats there', async () => {
  const project = tmp('asa-proj-');
  const home = tmp('asa-home-');
  const b = await startBridge({ cwd: project, home });
  try {
    assert.match(b.output(), /No analysis skills are visible/);
    const bad = client(b.port);
    await bad.open;
    bad.send({ type: 'hello', token: 'wrong' });
    assert.equal((await bad.wait(() => true)).type, 'unauthorized');

    const c = client(b.port, 'http://localhost:5173');
    await c.open;
    c.send({ type: 'hello', token: 'secret' });
    const ready = await c.wait((m) => m.type === 'ready');
    assert.equal(ready.protocol, 3);
    assert.equal(fs.realpathSync(ready.cwd), fs.realpathSync(project));
    assert.ok(ready.agents.some((a) => a.id === 'claude-code' && a.available));
    assert.equal(ready.skills['claude-code'].visible, false);

    c.send({ type: 'run', id: 'j1', agent: 'claude-code', prompt: 'hi' });
    const done = await c.wait((m) => m.type === 'done' && m.id === 'j1');
    assert.match(done.text, /verdict/);
    assert.ok(c.inbox.some((m) => m.type === 'update' && m.id === 'j1' && m.update.sessionUpdate === 'tool_call'));

    c.send({ type: 'chat-open', id: 'o1', agent: 'claude-code' });
    const opened = await c.wait((m) => m.id === 'o1');
    assert.equal(opened.type, 'done');
    c.send({ type: 'chat-send', id: 's1', chatId: opened.chatId, text: 'chat: first' });
    const r1 = await c.wait((m) => m.id === 's1' && m.type === 'done');
    c.send({ type: 'chat-send', id: 's2', chatId: opened.chatId, text: 'chat: second' });
    const r2 = await c.wait((m) => m.id === 's2' && m.type === 'done');
    assert.match(r1.text, /^turn 1 in .*: first$/);
    assert.match(r2.text, /^turn 2 in .*: second$/);
    assert.equal(fs.realpathSync(r2.text.match(/in (.*):/)[1]), fs.realpathSync(project), 'agent runs in the bridge folder');
    c.send({ type: 'chat-close', id: 'c1', chatId: opened.chatId });
    await c.wait((m) => m.id === 'c1');
    bad.ws.close();
    c.ws.close();
  } finally {
    b.proc.kill();
  }
});

test('job-status returns every step of a multi-step job, and "unknown" for jobs it never ran', async () => {
  const project = tmp('asa-proj-');
  const home = tmp('asa-home-');
  const b = await startBridge({ cwd: project, home });
  try {
    const c = client(b.port, 'http://localhost:5173');
    await c.open;
    c.send({ type: 'hello', token: 'secret' });
    await c.wait((m) => m.type === 'ready');

    // Two steps of one job, as the app sends them: one request id per session.
    c.send({ type: 'run', id: 'jm:0', agent: 'claude-code', prompt: 'first session' });
    await c.wait((m) => m.type === 'done' && m.id === 'jm:0');
    c.send({ type: 'run', id: 'jm:1', agent: 'claude-code', prompt: 'second session' });
    await c.wait((m) => m.type === 'done' && m.id === 'jm:1');

    c.send({ type: 'job-status', id: 'st1', jobId: 'jm' });
    const status = await c.wait((m) => m.id === 'st1');
    assert.equal(status.type, 'done');
    assert.equal(status.state, 'done');
    assert.equal(status.steps.length, 2, 'both steps are kept, not just the last one');
    assert.deepEqual(status.steps.map((s) => s.requestId), ['jm:0', 'jm:1']);
    assert.ok(status.steps.every((s) => s.state === 'done' && /verdict/.test(s.text)));

    c.send({ type: 'job-status', id: 'st2', jobId: 'never-ran' });
    const unknown = await c.wait((m) => m.id === 'st2');
    assert.equal(unknown.type, 'done', 'an unknown job is a normal answer, not an error');
    assert.equal(unknown.state, 'unknown');
    c.ws.close();
  } finally {
    b.proc.kill();
  }
});

test('a batch job keeps running after its socket closes, and a reconnect collects the result', async () => {
  const project = tmp('asa-proj-');
  const home = tmp('asa-home-');
  const b = await startBridge({ cwd: project, home });
  try {
    // Socket A starts the job, then the page "reloads" and the socket closes straight away.
    const a = client(b.port, 'http://localhost:5173');
    await a.open;
    a.send({ type: 'hello', token: 'secret' });
    await a.wait((m) => m.type === 'ready');
    a.send({ type: 'run', id: 'jr:0', agent: 'claude-code', prompt: 'session one' });
    a.ws.close();

    // Socket B is the reloaded page. It asks for the job and waits until the bridge reports it done.
    const c = client(b.port, 'http://localhost:5173');
    await c.open;
    c.send({ type: 'hello', token: 'secret' });
    await c.wait((m) => m.type === 'ready');
    let status;
    for (let i = 0; i < 100; i++) {
      const id = `poll${i}`;
      c.send({ type: 'job-status', id, jobId: 'jr' });
      status = await c.wait((m) => m.id === id);
      if (status.state !== 'running') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(status.state, 'done', 'the bridge finished the job without the first socket');
    assert.match(status.steps[0].text, /verdict/);
    c.ws.close();
  } finally {
    b.proc.kill();
  }
});

test('job-start runs every step inside the bridge even if the socket closes after sending it', async () => {
  const project = tmp('asa-proj-');
  const home = tmp('asa-home-');
  const b = await startBridge({ cwd: project, home });
  try {
    const a = client(b.port, 'http://localhost:5173');
    await a.open;
    a.send({ type: 'hello', token: 'secret' });
    await a.wait((m) => m.type === 'ready');
    a.send({ type: 'job-start', id: 'js', jobId: 'js', agent: 'claude-code', prompts: ['one', 'two', 'three'] });
    a.ws.close();

    const c = client(b.port, 'http://localhost:5173');
    await c.open;
    c.send({ type: 'hello', token: 'secret' });
    await c.wait((m) => m.type === 'ready');
    let status;
    for (let i = 0; i < 200; i++) {
      c.send({ type: 'job-status', id: `p${i}`, jobId: 'js' });
      status = await c.wait((m) => m.id === `p${i}`);
      if (status.state !== 'running') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(status.state, 'done');
    assert.equal(status.steps.length, 3, 'all steps ran without the first socket');
    // Re-sending a known job attaches instead of running it again.
    c.send({ type: 'job-start', id: 'js2', jobId: 'js', agent: 'claude-code', prompts: ['one', 'two', 'three'] });
    assert.equal((await c.wait((m) => m.id === 'js2')).type, 'done');
    c.send({ type: 'job-status', id: 'again', jobId: 'js' });
    assert.equal((await c.wait((m) => m.id === 'again')).steps.length, 3);
    c.ws.close();
  } finally {
    b.proc.kill();
  }
});

test('bridge refuses unknown browser origins unless allowed', async () => {
  const home = tmp('asa-home-');
  const b = await startBridge({ cwd: here, home, extra: ['--origin', 'https://example.org'] });
  try {
    const evil = client(b.port, 'https://evil.example');
    const code = await Promise.race([evil.closed, evil.open.then(() => evil.closed)]).catch(() => 'rejected');
    assert.ok(code === 1008 || code === 'rejected', `expected refusal, got ${code}`);
    for (const origin of ['https://example.org', 'https://arjunwadkarajay.github.io', 'http://127.0.0.1:4173']) {
      const ok = client(b.port, origin);
      await ok.open;
      ok.send({ type: 'hello', token: 'secret' });
      assert.equal((await ok.wait(() => true)).type, 'ready', origin);
      ok.ws.close();
    }
  } finally {
    b.proc.kill();
  }
});

test('skills visibility: project skills only from that folder, global skills from anywhere', async () => {
  const project = tmp('asa-proj-');
  fs.mkdirSync(path.join(project, '.git'));
  addSkill(project, '.claude/skills');
  const sub = path.join(project, 'src');
  fs.mkdirSync(sub);
  const elsewhere = tmp('asa-other-');
  const home = tmp('asa-home-');

  const hello = async (cwd, h) => {
    const b = await startBridge({ cwd, home: h });
    try {
      const c = client(b.port);
      await c.open;
      c.send({ type: 'hello', token: 'secret' });
      const r = await c.wait((m) => m.type === 'ready');
      c.ws.close();
      return r.skills;
    } finally {
      b.proc.kill();
    }
  };

  let s = await hello(project, home);
  assert.ok(s['claude-code'].project?.endsWith(path.join('.claude', 'skills')));
  assert.equal(s.codex.visible, false, 'codex reads .agents/skills, not .claude/skills');
  s = await hello(sub, home);
  assert.equal(s['claude-code'].visible, true, 'subfolders of the project still see project skills');
  s = await hello(elsewhere, home);
  assert.equal(s['claude-code'].visible, false, 'another folder does not see project skills');

  addSkill(home, '.claude/skills');
  addSkill(home, '.agents/skills');
  s = await hello(elsewhere, home);
  assert.equal(s['claude-code'].project, null);
  assert.ok(s['claude-code'].global);
  assert.ok(s.codex.global);
});

test('bridge listens on IPv4 and IPv6 loopback so "localhost" works either way', async (t) => {
  const net = await import('node:net');
  const v6 = await new Promise((res) => { const srv = net.createServer().listen(0, '::1', () => srv.close(() => res(true))).on('error', () => res(false)); });
  const b = await startBridge({ cwd: here, home: tmp('asa-home-') });
  try {
    assert.match(b.output(), new RegExp(`listening on ws://localhost:${b.port} \\(127\\.0\\.0\\.1${v6 ? ', \\[::1\\]' : ''}\\)`));
    for (const host of v6 ? ['127.0.0.1', '[::1]'] : ['127.0.0.1']) {
      const ws = new WebSocket(`ws://${host}:${b.port}`);
      await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
      ws.send(JSON.stringify({ type: 'hello', token: 'secret' }));
      const m = await new Promise((res) => ws.once('message', (raw) => res(JSON.parse(raw))));
      assert.equal(m.type, 'ready', host);
      ws.close();
    }
    if (!v6) t.diagnostic('IPv6 unavailable here; checked 127.0.0.1 only');
  } finally {
    b.proc.kill();
  }
});

test('default ACP adapters use the maintained @agentclientprotocol packages', () => {
  const src = fs.readFileSync(BIN, 'utf8');
  assert.match(src, /@agentclientprotocol\/claude-agent-acp/);
  assert.match(src, /@agentclientprotocol\/codex-acp/);
  assert.doesNotMatch(src, /@zed-industries\/(claude-code|codex)-acp/);
});

test('Cursor CLI runs over its native ACP server (`cursor-agent acp`)', { skip: process.platform === 'win32' }, async () => {
  const project = tmp('asa-proj-');
  const home = tmp('asa-home-');
  // A fake `cursor-agent` on PATH that hands its arguments to the stub ACP agent.
  const bin = tmp('asa-bin-');
  fs.writeFileSync(path.join(bin, 'cursor-agent'), `#!/bin/sh\nexec ${stub.join(' ')} "$@"\n`, { mode: 0o755 });
  const b = await startBridge({ cwd: project, home, env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` } });
  try {
    const c = client(b.port, 'http://localhost:5173');
    await c.open;
    c.send({ type: 'hello', token: 'secret' });
    const ready = await c.wait((m) => m.type === 'ready');
    const cursor = ready.agents.find((a) => a.id === 'cursor');
    assert.ok(cursor?.available);
    assert.equal(cursor.command, 'cursor-agent acp');
    assert.ok('cursor' in ready.skills);
    c.send({ type: 'run', id: 'cur1', agent: 'cursor', prompt: 'hi' });
    const done = await c.wait((m) => m.id === 'cur1' && (m.type === 'done' || m.type === 'error'));
    assert.equal(done.type, 'done', done.message);
  } finally {
    b.proc.kill();
  }
});

test('pairing link is printed, not opened, by default; --open opts in', async () => {
  const { execFileSync } = await import('node:child_process');
  const help = execFileSync('node', [BIN, '--help'], { encoding: 'utf8' });
  assert.match(help, /--open\s+Open the pairing link/);
  assert.match(help, /press o \+ Enter/);
  const src = fs.readFileSync(BIN, 'utf8');
  assert.match(src, /const OPEN = args\.includes\('--open'\)/);
});
