import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { runPrompt } from '../lib/acp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const stub = ['node', path.join(here, 'stub-agent.mjs')];

test('runPrompt collects agent message chunks over ACP', async () => {
  const updates = [];
  const r = await runPrompt(stub, 'judge this', { cwd: here, onUpdate: (u) => updates.push(u.sessionUpdate) });
  assert.equal(r.text, '{"overall": 80, "verdict": "success"}');
  assert.equal(r.stopReason, 'end_turn');
  assert.deepEqual(updates, ['agent_thought_chunk', 'tool_call', 'agent_message_chunk', 'agent_message_chunk']);
});

test('bridge authenticates, lists agents and runs a job end-to-end', async () => {
  const port = 47000 + Math.floor(Math.random() * 900);
  const proc = spawn('node', [path.join(here, '../bin/bridge.mjs'), '--port', String(port), '--token', 'secret', '--no-record'], {
    env: { ...process.env, ASA_ACP_CLAUDE_CODE: stub.join(' ') },
  });
  try {
    await new Promise((res) => proc.stdout.on('data', (d) => d.toString().includes('listening') && res()));
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const msgs = [];
    const next = (pred) => new Promise((res) => { const h = (raw) => { const m = JSON.parse(raw); msgs.push(m); if (pred(m)) { ws.off('message', h); res(m); } }; ws.on('message', h); });
    await new Promise((res) => ws.on('open', res));
    ws.send(JSON.stringify({ type: 'hello', token: 'wrong' }));
    assert.equal((await next(() => true)).type, 'unauthorized');
    const ws2 = new WebSocket(`ws://127.0.0.1:${port}`);
    await new Promise((res) => ws2.on('open', res));
    const got = [];
    const wait = (pred) => new Promise((res) => ws2.on('message', (raw) => { const m = JSON.parse(raw); got.push(m); if (pred(m)) res(m); }));
    const ready = wait((m) => m.type === 'ready');
    ws2.send(JSON.stringify({ type: 'hello', token: 'secret' }));
    const r = await ready;
    assert.ok(r.agents.some((a) => a.id === 'claude-code'));
    const done = wait((m) => m.type === 'done');
    ws2.send(JSON.stringify({ type: 'run', id: 'j1', agent: 'claude-code', prompt: 'hi' }));
    const d = await done;
    assert.match(d.text, /verdict/);
    assert.ok(got.some((m) => m.type === 'update' && m.update.sessionUpdate === 'tool_call'));
    ws.close();
    ws2.close();
  } finally {
    proc.kill();
  }
});
