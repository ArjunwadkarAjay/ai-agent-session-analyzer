// Generates realistic sample sessions in each agent's on-disk format.
// Used by unit tests (packages/core/fixtures) and as demo data in the web app (apps/web/public/samples).
// Usage: node scripts/make-fixtures.mjs <outDir>
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const out = path.resolve(process.argv[2] ?? 'fixtures');
fs.rmSync(out, { recursive: true, force: true });
const T0 = Date.parse('2026-11-20T09:12:00Z');
let clock = T0;
const at = (sec) => (clock += sec * 1000);
const iso = (ms) => new Date(ms).toISOString();
const write = (rel, content) => {
  const p = path.join(out, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return rel;
};
const jsonl = (arr) => arr.map((x) => JSON.stringify(x)).join('\n') + '\n';
const manifest = [];

const RATE_LIMIT_SRC = `import { Router } from 'express';\nimport { verify } from '../auth';\n\nexport const router = Router();\n\nrouter.post('/login', async (req, res) => {\n  const ok = await verify(req.body.email, req.body.password);\n  res.status(ok ? 200 : 401).json({ ok });\n});\n`;
const RATE_LIMIT_NEW = `import { Router } from 'express';\nimport { verify } from '../auth';\nimport { rateLimit } from '../middleware/rateLimit';\n\nexport const router = Router();\n\nrouter.post('/login', rateLimit({ windowMs: 60_000, max: 5 }), async (req, res) => {\n  const ok = await verify(req.body.email, req.body.password);\n  res.status(ok ? 200 : 401).json({ ok });\n});\n`;

// ───────────────────────── Claude Code ─────────────────────────
function claudeSession({ sid, cwd, branch, version = '2.1.42', model = 'claude-sonnet-4-5-20250929', start, turns }) {
  clock = start;
  const lines = [];
  let parent = null;
  let n = 0;
  const base = () => ({ parentUuid: parent, isSidechain: false, userType: 'external', cwd, sessionId: sid, version, gitBranch: branch });
  const push = (o) => {
    const uuid = `${sid.slice(0, 8)}-${String(++n).padStart(4, '0')}`;
    lines.push({ ...base(), ...o, uuid, timestamp: iso(clock) });
    parent = uuid;
    return uuid;
  };
  let msgN = 0;
  for (const t of turns) {
    if (t.user) {
      at(t.wait ?? 20);
      push({ type: 'user', message: { role: 'user', content: t.user } });
    }
    if (t.interrupt) {
      at(2);
      push({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } });
    }
    if (t.compact) {
      at(3);
      push({ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', compactMetadata: { trigger: 'auto', preTokens: 158000 }, level: 'info' });
      push({ type: 'user', isCompactSummary: true, message: { role: 'user', content: 'This session is being continued from a previous conversation. Summary: implemented rate limiter, tests pending.' } });
    }
    for (const step of t.steps ?? []) {
      at(step.think ?? 6);
      const mid = `msg_${sid.slice(0, 6)}${++msgN}`;
      const usage = { input_tokens: step.in ?? 12, cache_creation_input_tokens: step.cw ?? 800, cache_read_input_tokens: step.cr ?? 18000 + msgN * 900, output_tokens: step.out ?? 220 };
      const content = [];
      if (step.thinking) content.push({ type: 'thinking', thinking: step.thinking, signature: 'sig' });
      if (step.text) content.push({ type: 'text', text: step.text });
      for (const tc of step.tools ?? []) content.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.input });
      // Claude Code writes one line per content block sharing message.id
      for (const c of content) push({ type: 'assistant', requestId: 'req_' + mid, message: { id: mid, type: 'message', role: 'assistant', model, content: [c], stop_reason: c.type === 'tool_use' ? 'tool_use' : 'end_turn', usage } });
      for (const tc of step.tools ?? []) {
        at(tc.dur ?? 2);
        push({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tc.id, content: tc.result, is_error: !!tc.error }] }, toolUseResult: tc.tur ?? (tc.exit != null ? { stdout: tc.result, stderr: '', exitCode: tc.exit, interrupted: false } : undefined) });
      }
    }
  }
  lines.push({ type: 'summary', summary: turns[0].title, leafUuid: parent });
  return lines;
}

{
  const sid = '7f3c2a10-5d4e-4b8a-9c11-2e6f0a9b1c01';
  const lines = claudeSession({
    sid,
    cwd: '/Users/dev/code/shop-api',
    branch: 'feat/login-rate-limit',
    start: T0,
    turns: [
      {
        title: 'Add rate limiting to the login endpoint',
        user: 'Add rate limiting to POST /api/login – max 5 attempts per minute per IP. Add tests.',
        steps: [
          { thinking: 'I should look at how routes and middleware are structured before changing anything.', text: "I'll start by exploring the auth routes and existing middleware.", tools: [{ id: 'toolu_01', name: 'Grep', input: { pattern: "router.post\\('/login'", path: 'src' }, result: 'src/routes/auth.ts:7:router.post(\'/login\', async (req, res) => {' }, { id: 'toolu_02', name: 'Glob', input: { pattern: 'src/middleware/**/*.ts' }, result: 'src/middleware/cors.ts\nsrc/middleware/logger.ts' }] },
          { tools: [{ id: 'toolu_03', name: 'Read', input: { file_path: '/Users/dev/code/shop-api/src/routes/auth.ts' }, result: RATE_LIMIT_SRC }, { id: 'toolu_04', name: 'Read', input: { file_path: '/Users/dev/code/shop-api/package.json' }, result: '{ "name": "shop-api", "scripts": { "test": "vitest run" } }' }] },
          { tools: [{ id: 'toolu_05', name: 'TodoWrite', input: { todos: [{ content: 'Create rate limit middleware', status: 'in_progress', activeForm: 'Creating middleware' }, { content: 'Apply to /login', status: 'pending', activeForm: 'Applying' }, { content: 'Write tests', status: 'pending', activeForm: 'Writing tests' }] }, result: 'Todos have been modified successfully.' }] },
          { text: 'Delegating a search for existing rate-limit helpers to a sub-agent.', tools: [{ id: 'toolu_06', name: 'Task', input: { description: 'Find existing rate limit utilities', prompt: 'Search the repo for any existing rate limiting or throttling helpers and report file paths.', subagent_type: 'Explore' }, result: 'No existing rate limiting helpers found. Redis client exists at src/lib/redis.ts.', dur: 25, tur: { agentId: 'a1b2c3', status: 'completed' } }] },
          { tools: [{ id: 'toolu_07', name: 'Write', input: { file_path: '/Users/dev/code/shop-api/src/middleware/rateLimit.ts', content: "import type { RequestHandler } from 'express';\n\nexport function rateLimit({ windowMs, max }: { windowMs: number; max: number }): RequestHandler {\n  const hits = new Map<string, { n: number; reset: number }>();\n  return (req, res, next) => {\n    const key = req.ip ?? 'unknown';\n    const now = Date.now();\n    const h = hits.get(key);\n    if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + windowMs }); return next(); }\n    if (++h.n > max) return res.status(429).json({ error: 'Too many requests' });\n    next();\n  };\n}\n" }, result: 'File created successfully at: /Users/dev/code/shop-api/src/middleware/rateLimit.ts' }] },
          { tools: [{ id: 'toolu_08', name: 'Edit', input: { file_path: '/Users/dev/code/shop-api/src/routes/auth.ts', old_string: "router.post('/login', async (req, res) => {", new_string: "router.post('/login', rateLimit({ windowMs: 60_000, max: 5 }), async (req, res) => {" }, result: 'The file /Users/dev/code/shop-api/src/routes/auth.ts has been updated.' }] },
          { tools: [{ id: 'toolu_09', name: 'Write', input: { file_path: '/Users/dev/code/shop-api/test/rateLimit.test.ts', content: "import { describe, it, expect } from 'vitest';\nimport request from 'supertest';\nimport { app } from '../src/app';\n\ndescribe('login rate limit', () => {\n  it('returns 429 after 5 attempts', async () => {\n    for (let i = 0; i < 5; i++) await request(app).post('/api/login').send({});\n    const r = await request(app).post('/api/login').send({});\n    expect(r.status).toBe(429);\n  });\n});\n" }, result: 'File created successfully at: /Users/dev/code/shop-api/test/rateLimit.test.ts' }] },
          { tools: [{ id: 'toolu_10', name: 'Bash', input: { command: 'npm test -- test/rateLimit.test.ts', description: 'Run rate limit tests' }, result: "FAIL test/rateLimit.test.ts\n  ✕ returns 429 after 5 attempts\n  ReferenceError: rateLimit is not defined\n    at src/routes/auth.ts:7:22", error: true, exit: 1, dur: 9 }] },
          { thinking: 'I forgot the import in auth.ts.', text: 'The import is missing – fixing.', tools: [{ id: 'toolu_11', name: 'Edit', input: { file_path: '/Users/dev/code/shop-api/src/routes/auth.ts', old_string: "import { verify } from '../auth';", new_string: "import { verify } from '../auth';\nimport { rateLimit } from '../middleware/rateLimit';" }, result: 'The file /Users/dev/code/shop-api/src/routes/auth.ts has been updated.' }] },
          { tools: [{ id: 'toolu_12', name: 'Bash', input: { command: 'npm test', description: 'Run full test suite' }, result: ' ✓ test/rateLimit.test.ts (1)\n ✓ test/auth.test.ts (4)\n\n Test Files  2 passed (2)\n      Tests  5 passed (5)', exit: 0, dur: 12 }] },
          { tools: [{ id: 'toolu_13', name: 'TodoWrite', input: { todos: [{ content: 'Create rate limit middleware', status: 'completed', activeForm: 'x' }, { content: 'Apply to /login', status: 'completed', activeForm: 'x' }, { content: 'Write tests', status: 'completed', activeForm: 'x' }] }, result: 'Todos have been modified successfully.' }] },
          { text: 'Done. POST /api/login now allows 5 attempts per minute per IP and returns 429 afterwards.\n\n- `src/middleware/rateLimit.ts` – in-memory fixed-window limiter\n- `src/routes/auth.ts` – applied to `/login`\n- `test/rateLimit.test.ts` – new test (all 5 tests pass)\n\nNote: the in-memory store is per-process; use Redis (`src/lib/redis.ts`) if you run multiple instances.', out: 180 },
        ],
      },
      {
        user: "Actually, use the Redis client instead of the Map so it works across instances.",
        wait: 95,
        steps: [
          { tools: [{ id: 'toolu_14', name: 'Read', input: { file_path: '/Users/dev/code/shop-api/src/lib/redis.ts' }, result: "import { createClient } from 'redis';\nexport const redis = createClient({ url: process.env.REDIS_URL });" }] },
          { tools: [{ id: 'toolu_15', name: 'Edit', input: { file_path: '/Users/dev/code/shop-api/src/middleware/rateLimit.ts', old_string: 'const hits = new Map', new_string: 'const hits = redis /* INCR + PEXPIRE */ as any; // new Map' }, result: 'The file has been updated.' }] },
          { tools: [{ id: 'toolu_16', name: 'Bash', input: { command: 'npm test', description: 'Run tests' }, result: ' ✓ test/rateLimit.test.ts (1)\n ✓ test/auth.test.ts (4)\n Tests  5 passed (5)', exit: 0, dur: 11 }] },
          { text: 'Switched the limiter to Redis `INCR` + `PEXPIRE`, so the limit is shared across instances. All tests still pass.' },
        ],
      },
    ],
  });
  write('claude-code/projects/-Users-dev-code-shop-api/' + sid + '.jsonl', jsonl(lines));
  // sub-agent transcript (newer Claude Code layout)
  clock = T0 + 60_000;
  const sub = [
    { parentUuid: null, isSidechain: true, agentId: 'a1b2c3', sessionId: sid, cwd: '/Users/dev/code/shop-api', type: 'user', uuid: 'sub-1', timestamp: iso(at(1)), message: { role: 'user', content: 'Search the repo for any existing rate limiting or throttling helpers and report file paths.' } },
    { parentUuid: 'sub-1', isSidechain: true, agentId: 'a1b2c3', sessionId: sid, type: 'assistant', uuid: 'sub-2', timestamp: iso(at(4)), message: { id: 'msg_sub1', role: 'assistant', model: 'claude-haiku-4-5-20251001', content: [{ type: 'tool_use', id: 'toolu_s1', name: 'Grep', input: { pattern: 'rate.?limit|throttle', path: '.' } }], usage: { input_tokens: 8, cache_creation_input_tokens: 2000, cache_read_input_tokens: 4000, output_tokens: 60 } } },
    { parentUuid: 'sub-2', isSidechain: true, agentId: 'a1b2c3', sessionId: sid, type: 'user', uuid: 'sub-3', timestamp: iso(at(2)), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_s1', content: 'No matches found' }] } },
    { parentUuid: 'sub-3', isSidechain: true, agentId: 'a1b2c3', sessionId: sid, type: 'assistant', uuid: 'sub-4', timestamp: iso(at(3)), message: { id: 'msg_sub2', role: 'assistant', model: 'claude-haiku-4-5-20251001', content: [{ type: 'text', text: 'No existing rate limiting helpers found. Redis client exists at src/lib/redis.ts.' }], usage: { input_tokens: 8, cache_creation_input_tokens: 100, cache_read_input_tokens: 6000, output_tokens: 40 } } },
  ];
  write(`claude-code/projects/-Users-dev-code-shop-api/${sid}/subagents/agent-a1b2c3.jsonl`, jsonl(sub));
  manifest.push({ agent: 'claude-code', files: ['claude-code/projects/-Users-dev-code-shop-api/' + sid + '.jsonl', `claude-code/projects/-Users-dev-code-shop-api/${sid}/subagents/agent-a1b2c3.jsonl`] });
}

{
  // A messier Claude session: loop on a failing command, user corrections, interruption
  const sid = 'c4d1e9b2-7a3f-4e21-8b0d-5f9e3c2a7d02';
  const failing = { name: 'Bash', input: { command: 'pnpm build', description: 'Build the project' }, result: "src/components/Chart.tsx(42,7): error TS2322: Type 'string' is not assignable to type 'number'.", error: true, exit: 2, dur: 14 };
  const lines = claudeSession({
    sid,
    cwd: '/Users/dev/code/dashboard-ui',
    branch: 'main',
    model: 'claude-opus-4-5-20251101',
    start: T0 + 86400000 * 2 + 3600000,
    turns: [
      {
        title: 'Fix the dashboard build',
        user: 'pnpm build is failing, fix it',
        steps: [
          { tools: [{ id: 'b1', ...failing }] },
          { text: 'Let me retry the build to confirm.', tools: [{ id: 'b2', ...failing }] },
          { tools: [{ id: 'b3', ...failing }] },
          { tools: [{ id: 'b4', name: 'Edit', input: { file_path: '/Users/dev/code/dashboard-ui/src/components/Chart.tsx', old_string: 'width: props.width', new_string: 'width: props.width as any' }, result: 'The file has been updated.' }] },
          { tools: [{ id: 'b5', name: 'Bash', input: { command: 'pnpm build', description: 'Build' }, result: 'vite v6 building for production...\n✓ built in 8.2s', exit: 0, dur: 15 }] },
          { text: 'Fixed – the build passes now.' },
        ],
      },
      { user: "No, don't cast to any. Fix the actual type of the width prop.", wait: 40, interrupt: false, steps: [
        { tools: [{ id: 'b6', name: 'Read', input: { file_path: '/Users/dev/code/dashboard-ui/src/components/Chart.tsx' }, result: 'export function Chart(props: { width: string }) { ... }' }] },
        { tools: [{ id: 'b7', name: 'Edit', input: { file_path: '/Users/dev/code/dashboard-ui/src/components/Chart.tsx', old_string: 'width: string', new_string: 'width: number' }, result: 'The file has been updated.' }, { id: 'b8', name: 'Edit', input: { file_path: '/Users/dev/code/dashboard-ui/src/components/Chart.tsx', old_string: 'width: props.width as any', new_string: 'width: props.width' }, result: 'The file has been updated.' }] },
        { tools: [{ id: 'b9', name: 'Bash', input: { command: 'rm -rf node_modules && pnpm install', description: 'Reinstall deps' }, result: 'The user doesn\'t want to proceed with this tool use. The tool use was rejected.', error: true }] },
      ] },
      { interrupt: true, user: 'stop, just run the build', wait: 5, steps: [
        { tools: [{ id: 'b10', name: 'Bash', input: { command: 'pnpm build', description: 'Build' }, result: '✓ built in 7.9s', exit: 0, dur: 14 }] },
        { text: 'Changed `width` to `number` in Chart props and removed the cast. Build passes.' },
      ] },
    ],
  });
  write('claude-code/projects/-Users-dev-code-dashboard-ui/' + sid + '.jsonl', jsonl(lines));
  manifest.push({ agent: 'claude-code', files: ['claude-code/projects/-Users-dev-code-dashboard-ui/' + sid + '.jsonl'] });
}

// ───────────────────────── Codex ─────────────────────────
{
  clock = T0 + 86400000 + 7200000;
  const id = '0199a7e2-31c4-7d10-b5c3-8f2e1d0c9a03';
  const L = [];
  const p = (type, payload, sec = 1) => L.push({ timestamp: iso(at(sec)), type, payload });
  const usage = (i, c, o, r) => ({ input_tokens: i, cached_input_tokens: c, output_tokens: o, reasoning_output_tokens: r, total_tokens: i + o });
  let total = usage(0, 0, 0, 0);
  const tok = (u) => {
    total = usage(total.input_tokens + u.input_tokens, total.cached_input_tokens + u.cached_input_tokens, total.output_tokens + u.output_tokens, total.reasoning_output_tokens + u.reasoning_output_tokens);
    p('event_msg', { type: 'token_count', info: { total_token_usage: total, last_token_usage: u, model_context_window: 272000 } }, 0);
  };
  p('session_meta', { id, timestamp: iso(clock), cwd: '/home/dev/projects/pyetl', originator: 'codex_cli_rs', cli_version: '0.63.0', instructions: null, git: { commit_hash: 'a1b2c3d', branch: 'main', repository_url: 'git@github.com:acme/pyetl.git' } }, 0);
  p('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<environment_context>\n  <cwd>/home/dev/projects/pyetl</cwd>\n  <approval_policy>on-request</approval_policy>\n</environment_context>' }] }, 0);
  p('turn_context', { cwd: '/home/dev/projects/pyetl', approval_policy: 'on-request', sandbox_policy: { mode: 'workspace-write' }, model: 'gpt-5.1-codex', effort: 'medium', summary: 'auto' }, 0);
  const ask = 'The CSV loader crashes on files with a UTF-8 BOM. Fix it and add a regression test.';
  p('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: ask }] }, 2);
  p('event_msg', { type: 'user_message', message: ask, images: [] }, 0);
  const call = (cid, cmd, out, exit = 0, sec = 3) => {
    p('response_item', { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['bash', '-lc', cmd], workdir: '/home/dev/projects/pyetl', timeout_ms: 120000 }), call_id: cid }, sec);
    p('event_msg', { type: 'exec_command_end', call_id: cid, exit_code: exit, duration: { secs: 1, nanos: 0 } }, 1);
    p('response_item', { type: 'function_call_output', call_id: cid, output: JSON.stringify({ output: out, metadata: { exit_code: exit, duration_seconds: 0.8 } }) }, 0);
  };
  p('event_msg', { type: 'agent_reasoning', text: '**Locating the CSV loader**' }, 3);
  p('response_item', { type: 'reasoning', summary: [{ type: 'summary_text', text: '**Locating the CSV loader**\n\nI need to find where CSV files are opened.' }], encrypted_content: 'gAAAA…' }, 0);
  call('call_a1', 'rg -n "def load_csv" -S', 'pyetl/io/csv_loader.py:14:def load_csv(path: str) -> list[dict]:');
  tok(usage(9800, 0, 320, 192));
  call('call_a2', "sed -n '1,60p' pyetl/io/csv_loader.py", "import csv\n\n\ndef load_csv(path: str) -> list[dict]:\n    with open(path, newline='', encoding='utf-8') as f:\n        return list(csv.DictReader(f))\n");
  tok(usage(1400, 9600, 210, 64));
  p('response_item', { type: 'reasoning', summary: [{ type: 'summary_text', text: "**Using utf-8-sig**\n\nOpening with encoding='utf-8-sig' strips the BOM." }] }, 4);
  const patch = "*** Begin Patch\n*** Update File: pyetl/io/csv_loader.py\n@@\n-    with open(path, newline='', encoding='utf-8') as f:\n+    with open(path, newline='', encoding='utf-8-sig') as f:\n*** Add File: tests/test_csv_bom.py\n+from pyetl.io.csv_loader import load_csv\n+\n+def test_bom(tmp_path):\n+    p = tmp_path / 'bom.csv'\n+    p.write_bytes('\\ufeffid,name\\n1,a\\n'.encode('utf-8'))\n+    assert load_csv(str(p))[0]['id'] == '1'\n*** End Patch";
  p('response_item', { type: 'custom_tool_call', status: 'completed', call_id: 'call_a3', name: 'apply_patch', input: patch }, 2);
  p('response_item', { type: 'custom_tool_call_output', call_id: 'call_a3', output: JSON.stringify({ output: 'Success. Updated the following files:\nM pyetl/io/csv_loader.py\nA tests/test_csv_bom.py\n', metadata: { exit_code: 0, duration_seconds: 0.1 } }) }, 1);
  tok(usage(900, 11000, 540, 120));
  call('call_a4', 'pytest -q tests/test_csv_bom.py', 'ModuleNotFoundError: No module named pyetl', 1, 2);
  tok(usage(700, 11800, 90, 40));
  call('call_a5', 'pip install -e . -q && pytest -q', '........                                                                 [100%]\n8 passed in 0.41s', 0, 3);
  tok(usage(600, 12500, 80, 30));
  p('event_msg', { type: 'agent_message', message: 'Fixed the BOM crash.' }, 2);
  p('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: "Fixed: `load_csv` now opens files with `encoding='utf-8-sig'`, which transparently strips a UTF-8 BOM.\n\n- `pyetl/io/csv_loader.py` – encoding change\n- `tests/test_csv_bom.py` – regression test\n\n`pytest -q` → 8 passed." }] }, 0);
  tok(usage(500, 13000, 160, 20));
  // second turn with compaction
  const ask2 = 'Great. Now also handle Latin-1 encoded files by falling back when utf-8 decoding fails.';
  p('event_msg', { type: 'user_message', message: ask2, images: [] }, 70);
  p('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: ask2 }] }, 0);
  p('compacted', { message: 'Summary: fixed BOM handling in pyetl/io/csv_loader.py with utf-8-sig; tests pass.' }, 1);
  p('response_item', { type: 'function_call', name: 'update_plan', arguments: JSON.stringify({ plan: [{ step: 'Add latin-1 fallback', status: 'in_progress' }, { step: 'Test fallback', status: 'pending' }] }), call_id: 'call_b0' }, 2);
  p('response_item', { type: 'function_call_output', call_id: 'call_b0', output: 'Plan updated' }, 0);
  const patch2 = "*** Begin Patch\n*** Update File: pyetl/io/csv_loader.py\n@@\n-def load_csv(path: str) -> list[dict]:\n-    with open(path, newline='', encoding='utf-8-sig') as f:\n-        return list(csv.DictReader(f))\n+def load_csv(path: str) -> list[dict]:\n+    try:\n+        with open(path, newline='', encoding='utf-8-sig') as f:\n+            return list(csv.DictReader(f))\n+    except UnicodeDecodeError:\n+        with open(path, newline='', encoding='latin-1') as f:\n+            return list(csv.DictReader(f))\n*** End Patch";
  p('response_item', { type: 'custom_tool_call', status: 'completed', call_id: 'call_b1', name: 'apply_patch', input: patch2 }, 5);
  p('response_item', { type: 'custom_tool_call_output', call_id: 'call_b1', output: JSON.stringify({ output: 'Success. Updated the following files:\nM pyetl/io/csv_loader.py\n', metadata: { exit_code: 0 } }) }, 1);
  tok(usage(4000, 6000, 420, 200));
  call('call_b2', 'pytest -q', '.........                                                                [100%]\n9 passed in 0.44s', 0, 3);
  tok(usage(400, 10000, 60, 10));
  p('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Added a latin-1 fallback when UTF-8 decoding fails. All 9 tests pass.' }] }, 2);
  tok(usage(300, 10400, 50, 0));
  const rel = 'codex/sessions/2026/11/21/rollout-2026-11-21T11-12-00-' + id + '.jsonl';
  write(rel, jsonl(L));
  manifest.push({ agent: 'codex', files: [rel] });
}

// ───────────────────────── Pi (session tree with a branch) ─────────────────────────
{
  clock = T0 + 86400000 * 3;
  const id = '5e8d1c2b-0a9f-4c3e-b7d6-1a2b3c4d5e04';
  const L = [{ type: 'session', version: 3, id, timestamp: iso(clock), cwd: '/home/dev/projects/go-cache' }];
  let last = null;
  let n = 0;
  const e = (o, parent = last, sec = 3) => {
    const eid = (++n).toString(16).padStart(8, '0');
    L.push({ id: eid, parentId: parent, timestamp: iso(at(sec)), ...o });
    last = eid;
    return eid;
  };
  const usage = (i, o, cr) => ({ input: i, output: o, cacheRead: cr, cacheWrite: 0, totalTokens: i + o + cr, cost: { input: i * 3e-6, output: o * 15e-6, cacheRead: cr * 3e-7, cacheWrite: 0, total: i * 3e-6 + o * 15e-6 + cr * 3e-7 } });
  const asst = (content, u, stop = 'toolUse') => ({ type: 'message', message: { role: 'assistant', content, api: 'anthropic-messages', provider: 'anthropic', model: 'claude-sonnet-4-5', usage: u, stopReason: stop, timestamp: clock } });
  const res = (callId, name, text, isError = false, details) => ({ type: 'message', message: { role: 'toolResult', toolCallId: callId, toolName: name, content: [{ type: 'text', text }], isError, details, timestamp: clock } });
  e({ type: 'model_change', provider: 'anthropic', modelId: 'claude-sonnet-4-5' }, null, 0);
  e({ type: 'message', message: { role: 'user', content: [{ type: 'text', text: 'Add TTL expiry to the in-memory cache in cache.go' }], timestamp: clock } });
  e(asst([{ type: 'thinking', thinking: 'Read cache.go first.' }, { type: 'toolCall', id: 'tc1', name: 'read', arguments: { path: 'cache.go' } }], usage(2400, 80, 0)));
  e(res('tc1', 'read', 'package cache\n\ntype Cache struct { m map[string]string }\n\nfunc (c *Cache) Get(k string) (string, bool) { v, ok := c.m[k]; return v, ok }'));
  const branchPoint = last;
  e(asst([{ type: 'toolCall', id: 'tc2', name: 'edit', arguments: { path: 'cache.go', oldText: 'type Cache struct { m map[string]string }', newText: 'type entry struct { v string; exp time.Time }\n\ntype Cache struct { m map[string]entry; ttl time.Duration }' } }], usage(300, 200, 2400)));
  e(res('tc2', 'edit', 'Successfully replaced text in cache.go.', false, { diff: '-type Cache struct { m map[string]string }\n+type entry struct { v string; exp time.Time }\n+\n+type Cache struct { m map[string]entry; ttl time.Duration }' }));
  e(asst([{ type: 'toolCall', id: 'tc3', name: 'bash', arguments: { command: 'go test ./...' } }], usage(200, 40, 2700)));
  e(res('tc3', 'bash', './cache.go:9:44: undefined: time\nFAIL\tgo-cache [build failed]', true, { exitCode: 1 }));
  // user rewinds to branch point and asks differently (tree branch)
  last = branchPoint;
  e({ type: 'branch_summary', summary: 'Abandoned first attempt (missing import).' }, branchPoint, 20);
  e({ type: 'message', message: { role: 'user', content: [{ type: 'text', text: 'Use a background janitor goroutine and remember to import time. Keep Get O(1).' }], timestamp: clock } });
  e(asst([{ type: 'toolCall', id: 'tc4', name: 'write', arguments: { path: 'cache.go', content: 'package cache\n\nimport (\n\t"sync"\n\t"time"\n)\n\ntype entry struct{ v string; exp time.Time }\n\ntype Cache struct {\n\tmu sync.RWMutex\n\tm  map[string]entry\n}\n\nfunc New(ttl, every time.Duration) *Cache { c := &Cache{m: map[string]entry{}}; go c.janitor(every); return c }\n' } }], usage(500, 600, 2600)));
  e(res('tc4', 'write', 'Successfully wrote 412 bytes to cache.go'));
  e(asst([{ type: 'toolCall', id: 'tc5', name: 'bash', arguments: { command: 'go vet ./... && go test ./...' } }], usage(200, 50, 3300)));
  e(res('tc5', 'bash', 'ok  \tgo-cache\t0.012s', false, { exitCode: 0 }));
  e(asst([{ type: 'text', text: 'Added TTL support with a janitor goroutine that evicts expired entries every `every` interval. `Get` stays O(1) and checks expiry inline. `go vet` and tests pass.' }], usage(150, 90, 3400), 'stop'));
  const rel = 'pi/agent/sessions/--home-dev-projects-go-cache--/2026-11-23T09-12-00-000Z_' + id + '.jsonl';
  write(rel, jsonl(L));
  manifest.push({ agent: 'pi', files: [rel] });
}

// ───────────────────────── Copilot CLI ─────────────────────────
{
  clock = T0 + 86400000 * 4 + 1800000;
  const id = '9b0e4f6a-2c1d-4e8b-a3f5-7d6c5b4a3e05';
  const L = [];
  let n = 0;
  const ev = (type, data, sec = 2) => L.push({ type, data, id: `ev${++n}`, timestamp: iso(at(sec)), parentId: n > 1 ? `ev${n - 1}` : null });
  ev('session.start', { sessionId: id, version: 1, producer: 'copilot-agent', copilotVersion: '0.0.363', startTime: iso(clock), context: { cwd: '/Users/dev/code/blog', gitRoot: '/Users/dev/code/blog', branch: 'main' }, selectedModel: 'claude-sonnet-4.5' }, 0);
  ev('user.message', { content: 'Add an RSS feed at /rss.xml listing the 20 latest posts', attachments: [] });
  ev('assistant.turn_start', { turnId: '0' }, 1);
  ev('assistant.message', { messageId: 'm1', content: "I'll check how posts are loaded.", toolRequests: [{ toolCallId: 'c1', name: 'view', arguments: { path: '/Users/dev/code/blog/src/lib/posts.ts' } }] }, 4);
  ev('assistant.usage', { model: 'claude-sonnet-4.5', inputTokens: 14200, outputTokens: 90, cacheReadTokens: 12000, cacheWriteTokens: 0 }, 0);
  ev('tool.execution_start', { toolCallId: 'c1', toolName: 'view', arguments: { path: '/Users/dev/code/blog/src/lib/posts.ts' } }, 0);
  ev('tool.execution_complete', { toolCallId: 'c1', success: true, result: { content: 'export async function getPosts() { /* reads content/*.md */ }' } }, 1);
  ev('assistant.message', { messageId: 'm2', content: '', toolRequests: [{ toolCallId: 'c2', name: 'create', arguments: { path: '/Users/dev/code/blog/src/pages/rss.xml.ts', file_text: "import { getPosts } from '../lib/posts';\nexport async function GET() { /* build rss */ }" } }] }, 6);
  ev('assistant.usage', { model: 'claude-sonnet-4.5', inputTokens: 1500, outputTokens: 420, cacheReadTokens: 14000 }, 0);
  ev('tool.execution_start', { toolCallId: 'c2', toolName: 'create', arguments: { path: '/Users/dev/code/blog/src/pages/rss.xml.ts' } }, 0);
  ev('tool.execution_complete', { toolCallId: 'c2', success: true, result: { content: 'Created file /Users/dev/code/blog/src/pages/rss.xml.ts' } }, 1);
  ev('assistant.message', { messageId: 'm3', content: '', toolRequests: [{ toolCallId: 'c3', name: 'bash', arguments: { command: 'npm run build', description: 'build site' } }] }, 3);
  ev('assistant.usage', { model: 'claude-sonnet-4.5', inputTokens: 600, outputTokens: 40, cacheReadTokens: 15500 }, 0);
  ev('tool.execution_start', { toolCallId: 'c3', toolName: 'bash', arguments: { command: 'npm run build', description: 'build site' } }, 0);
  ev('tool.execution_complete', { toolCallId: 'c3', success: true, result: { content: 'build complete: 42 pages, /rss.xml generated' } }, 18);
  ev('assistant.message', { messageId: 'm4', content: 'Added `src/pages/rss.xml.ts`, which renders the 20 most recent posts as RSS 2.0. The build succeeds and emits `/rss.xml`.', toolRequests: [] }, 4);
  ev('assistant.usage', { model: 'claude-sonnet-4.5', inputTokens: 300, outputTokens: 70, cacheReadTokens: 16000 }, 0);
  const rel = `copilot-cli/session-state/${id}/events.jsonl`;
  write(rel, jsonl(L));
  manifest.push({ agent: 'copilot-cli', files: [rel] });
}

// ───────────────────────── VS Code Copilot Chat ─────────────────────────
{
  const start = T0 + 86400000 * 5;
  const doc = {
    version: 3,
    requesterUsername: 'dev',
    responderUsername: 'GitHub Copilot',
    sessionId: 'vs-6a7b8c9d',
    creationDate: start,
    lastMessageDate: start + 240000,
    requests: [
      {
        requestId: 'request_1',
        timestamp: start + 1000,
        modelId: 'copilot/gpt-5',
        message: { text: 'Why does useEffect in Profile.tsx run twice?', parts: [] },
        response: [{ value: 'In development, React 18 **StrictMode** intentionally mounts components twice to surface side-effects. It does not happen in production builds.' }],
        result: { timings: { firstProgress: 900, totalElapsed: 5200 }, metadata: { toolCallRounds: [{ response: '', toolCalls: [{ name: 'read_file', arguments: '{"filePath":"/Users/dev/code/app/src/Profile.tsx","startLine":1,"endLine":80}', id: 'tc_v1' }] }, { response: 'In development, React 18 **StrictMode** intentionally mounts components twice to surface side-effects. It does not happen in production builds.', toolCalls: [] }], toolCallResults: { tc_v1: { content: [{ value: 'useEffect(() => { fetchProfile() }, [])' }] } } } },
      },
      {
        requestId: 'request_2',
        timestamp: start + 120000,
        modelId: 'copilot/gpt-5',
        message: { text: 'Make the fetch idempotent with an AbortController', parts: [] },
        response: [],
        result: { timings: { firstProgress: 1200, totalElapsed: 21000 }, metadata: { toolCallRounds: [{ response: "I'll update the effect.", toolCalls: [{ name: 'replace_string_in_file', arguments: '{"filePath":"/Users/dev/code/app/src/Profile.tsx","oldString":"useEffect(() => { fetchProfile() }, [])","newString":"useEffect(() => { const ac = new AbortController(); fetchProfile(ac.signal); return () => ac.abort() }, [])"}', id: 'tc_v2' }] }, { response: 'Updated the effect to create an `AbortController` and abort on cleanup, so the duplicate StrictMode mount cancels the first request.', toolCalls: [] }], toolCallResults: { tc_v2: { content: [{ value: 'The file was updated successfully.' }] } } } },
      },
    ],
  };
  const rel = 'vscode-copilot/workspaceStorage/3f2a1b0c9d8e7f6a/chatSessions/vs-6a7b8c9d.json';
  write(rel, JSON.stringify(doc, null, 1));
  manifest.push({ agent: 'vscode-copilot', files: [rel] });
}

// ───────────────────────── OpenCode (SQLite + WAL) ─────────────────────────
{
  const dir = path.join(out, 'opencode');
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, 'tmp.db');
  const db = new Database(tmp);
  db.pragma('journal_mode = WAL');
  db.pragma('wal_autocheckpoint = 0');
  db.exec(`CREATE TABLE project (id TEXT PRIMARY KEY, worktree TEXT, time_created INTEGER);
CREATE TABLE session (id TEXT PRIMARY KEY, project_id TEXT, parent_id TEXT, slug TEXT, directory TEXT, title TEXT, version TEXT, time_created INTEGER, time_updated INTEGER);
CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT);
CREATE TABLE part (id TEXT PRIMARY KEY, message_id TEXT, session_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT);`);
  db.pragma('wal_checkpoint(TRUNCATE)'); // schema lands in the main file
  clock = T0 + 86400000 * 6;
  const sid = 'ses_4f1a2b3c4d5eAbCdEfGh01';
  const sub = 'ses_4f1a2b3c4d5eAbCdEfGh02';
  const cwd = '/home/dev/projects/rust-cli';
  db.prepare('INSERT INTO session VALUES (?,?,?,?,?,?,?,?,?)').run(sid, 'prj1', null, 'brave-otter', cwd, 'Add --json output flag', '1.0.120', clock, clock + 300000);
  db.prepare('INSERT INTO session VALUES (?,?,?,?,?,?,?,?,?)').run(sub, 'prj1', sid, 'sub', cwd, 'Survey output formatting code (@explore subagent)', '1.0.120', clock + 20000, clock + 50000);
  let mn = 0, pn = 0;
  const msg = (session, data) => {
    const id = `msg_${String(++mn).padStart(4, '0')}`;
    db.prepare('INSERT INTO message VALUES (?,?,?,?,?)').run(id, session, data.time.created, data.time.completed ?? data.time.created, JSON.stringify({ id, sessionID: session, ...data }));
    return id;
  };
  const part = (session, mid, data) => {
    const id = `prt_${String(++pn).padStart(4, '0')}`;
    db.prepare('INSERT INTO part VALUES (?,?,?,?,?,?)').run(id, mid, session, clock, clock, JSON.stringify({ id, messageID: mid, sessionID: session, ...data }));
  };
  const tokens = (i, o, r, cr) => ({ input: i, output: o, reasoning: r, cache: { read: cr, write: 0 } });
  const u1 = msg(sid, { role: 'user', time: { created: at(0) } });
  part(sid, u1, { type: 'text', text: 'Add a --json flag to the `list` subcommand that prints machine-readable output.' });
  const a1 = msg(sid, { role: 'assistant', time: { created: at(2), completed: at(40) }, modelID: 'gpt-5.1', providerID: 'openai', mode: 'build', path: { cwd, root: cwd }, cost: 0.021, tokens: tokens(9000, 700, 300, 4000) });
  part(sid, a1, { type: 'step-start' });
  part(sid, a1, { type: 'reasoning', text: 'Need to see the CLI arg parser and the list command.', time: { start: clock - 38000, end: clock - 36000 } });
  part(sid, a1, { type: 'tool', callID: 'call_o1', tool: 'task', state: { status: 'completed', input: { description: 'Survey output formatting', prompt: 'Find how list output is printed', subagent_type: 'explore' }, output: 'Output printed in src/commands/list.rs via println!; clap derive in src/cli.rs', title: 'Survey output formatting', metadata: { sessionId: sub }, time: { start: clock - 36000, end: clock - 6000 } } });
  part(sid, a1, { type: 'step-finish', reason: 'tool-calls', tokens: tokens(6000, 300, 200, 2000), cost: 0.009 });
  part(sid, a1, { type: 'step-start' });
  part(sid, a1, { type: 'tool', callID: 'call_o2', tool: 'read', state: { status: 'completed', input: { filePath: `${cwd}/src/cli.rs` }, output: '#[derive(Parser)] struct ListArgs { #[arg(long)] all: bool }', title: 'src/cli.rs', metadata: {}, time: { start: clock - 5000, end: clock - 4900 } } });
  part(sid, a1, { type: 'tool', callID: 'call_o3', tool: 'edit', state: { status: 'completed', input: { filePath: `${cwd}/src/cli.rs`, oldString: 'struct ListArgs { #[arg(long)] all: bool }', newString: 'struct ListArgs { #[arg(long)] all: bool, #[arg(long)] json: bool }' }, output: '', title: 'src/cli.rs', metadata: { diff: '-struct ListArgs { #[arg(long)] all: bool }\n+struct ListArgs { #[arg(long)] all: bool, #[arg(long)] json: bool }' }, time: { start: clock - 4000, end: clock - 3900 } } });
  part(sid, a1, { type: 'step-finish', reason: 'tool-calls', tokens: tokens(3000, 400, 100, 2000), cost: 0.012 });
  // sub-agent session messages
  const su = msg(sub, { role: 'user', time: { created: T0 + 86400000 * 6 + 20000 } });
  part(sub, su, { type: 'text', text: 'Find how list output is printed' });
  const sa = msg(sub, { role: 'assistant', time: { created: T0 + 86400000 * 6 + 21000, completed: T0 + 86400000 * 6 + 49000 }, modelID: 'gpt-5.1-mini', providerID: 'openai', cost: 0.001, tokens: tokens(3000, 150, 0, 1000) });
  part(sub, sa, { type: 'tool', callID: 'call_s1', tool: 'grep', state: { status: 'completed', input: { pattern: 'println!', path: 'src' }, output: 'src/commands/list.rs:22: println!("{}", item.name);', title: 'println!', metadata: {}, time: { start: T0 + 86400000 * 6 + 22000, end: T0 + 86400000 * 6 + 23000 } } });
  part(sub, sa, { type: 'text', text: 'Output printed in src/commands/list.rs via println!; clap derive in src/cli.rs' });
  // --- everything after this point is only in the WAL ---
  const a2 = msg(sid, { role: 'assistant', time: { created: at(5), completed: at(50) }, modelID: 'gpt-5.1', providerID: 'openai', mode: 'build', path: { cwd, root: cwd }, cost: 0.018, tokens: tokens(2500, 800, 150, 9000) });
  part(sid, a2, { type: 'step-start' });
  part(sid, a2, { type: 'tool', callID: 'call_o4', tool: 'bash', state: { status: 'error', input: { command: 'cargo test', description: 'Run tests' }, error: 'error[E0063]: missing field `json` in initializer of `ListArgs`', title: 'Run tests', metadata: { exit: 101 }, time: { start: clock - 40000, end: clock - 30000 } } });
  part(sid, a2, { type: 'tool', callID: 'call_o5', tool: 'edit', state: { status: 'completed', input: { filePath: `${cwd}/tests/list.rs`, oldString: 'ListArgs { all: false }', newString: 'ListArgs { all: false, json: false }' }, output: '', title: 'tests/list.rs', metadata: {}, time: { start: clock - 25000, end: clock - 24000 } } });
  part(sid, a2, { type: 'tool', callID: 'call_o6', tool: 'bash', state: { status: 'completed', input: { command: 'cargo test', description: 'Run tests' }, output: 'test result: ok. 12 passed; 0 failed', title: 'Run tests', metadata: { exit: 0 }, time: { start: clock - 20000, end: clock - 8000 } } });
  part(sid, a2, { type: 'text', text: '`rust-cli list --json` now prints a JSON array via serde_json. Tests updated and passing (12/12).' });
  part(sid, a2, { type: 'step-finish', reason: 'stop', tokens: tokens(2500, 800, 150, 9000), cost: 0.018 });
  // Snapshot while the WAL holds the latest frames (as on a live machine)
  fs.copyFileSync(tmp, path.join(dir, 'opencode.db'));
  fs.copyFileSync(tmp + '-wal', path.join(dir, 'opencode.db-wal'));
  db.close();
  for (const f of ['tmp.db', 'tmp.db-wal', 'tmp.db-shm']) fs.rmSync(path.join(dir, f), { force: true });
  manifest.push({ agent: 'opencode', files: ['opencode/opencode.db', 'opencode/opencode.db-wal'] });
}

// ───────────────────────── ACP recording ─────────────────────────
{
  clock = T0 + 86400000 * 6 + 7200000;
  const L = [];
  const m = (message, sec = 1) => L.push({ ts: iso(at(sec)), dir: 'out', message });
  const up = (update, sec = 1) => m({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 'acp-sess-1', update } }, sec);
  m({ jsonrpc: '2.0', id: 1, method: 'session/prompt', params: { sessionId: 'acp-sess-1', prompt: [{ type: 'text', text: 'Rename the function getUser to fetchUser across the repo' }] } }, 0);
  up({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Find usages first.' } });
  up({ sessionUpdate: 'tool_call', toolCallId: 'acp_t1', title: 'grep getUser', kind: 'search', status: 'pending', rawInput: { pattern: 'getUser' } });
  up({ sessionUpdate: 'tool_call_update', toolCallId: 'acp_t1', status: 'completed', content: [{ type: 'content', content: { type: 'text', text: 'src/api.ts:3\nsrc/page.tsx:10' } }] });
  up({ sessionUpdate: 'tool_call', toolCallId: 'acp_t2', title: 'Edit src/api.ts', kind: 'edit', status: 'in_progress', locations: [{ path: 'src/api.ts' }] });
  up({ sessionUpdate: 'tool_call_update', toolCallId: 'acp_t2', status: 'completed', content: [{ type: 'diff', path: 'src/api.ts', oldText: 'export function getUser', newText: 'export function fetchUser' }] });
  up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Renamed `getUser` → `fetchUser` in 2 files.' } }, 2);
  const rel = 'acp/recording-2026-11-26.acp.jsonl';
  write(rel, jsonl(L));
  manifest.push({ agent: 'acp', files: [rel] });
}

write('manifest.json', JSON.stringify({ generatedAt: new Date().toISOString(), entries: manifest }, null, 1));
console.log(`fixtures written to ${out}`);
