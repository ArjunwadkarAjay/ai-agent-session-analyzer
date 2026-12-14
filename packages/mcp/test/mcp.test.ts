import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { McpServer, createServer, defaultSkills, loadSkills, SessionStore, claudeProjectSlug, parseArgs } from '../src/entry';

const here = path.dirname(new URL(import.meta.url).pathname);
const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const line = (o: unknown) => JSON.stringify(o) + '\n';

/** A Claude Code home with one project and two sessions, one of which trips both checks. */
function claudeHome() {
  const home = tmp('asa-mcp-home-');
  const cwd = '/work/shop';
  const dir = path.join(home, '.claude', 'projects', claudeProjectSlug(cwd));
  fs.mkdirSync(dir, { recursive: true });
  let t = 0;
  const ts = () => new Date(Date.UTC(2026, 11, 14, 5, 0, t++)).toISOString();
  const write = (sid: string, failing: boolean, mtime: number) => {
    const L: any[] = [{ type: 'user', sessionId: sid, uuid: `${sid}-u0`, timestamp: ts(), cwd, message: { role: 'user', content: 'Fix the build. My key is sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ012345' } }];
    const a = (mid: string, content: any[], stop: string) => L.push({ type: 'assistant', sessionId: sid, uuid: `${sid}-${L.length}`, timestamp: ts(), cwd, message: { id: `${sid}-${mid}`, role: 'assistant', model: 'claude-sonnet-4-5', content, stop_reason: stop, usage: { input_tokens: 10, output_tokens: 5 } } });
    const r = (id: string, err: boolean) => L.push({ type: 'user', sessionId: sid, uuid: `${sid}-${L.length}`, timestamp: ts(), cwd, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: err ? 'error TS2304' : 'ok', is_error: err }] } });
    if (failing) for (let i = 0; i < 3; i++) (a(`b${i}`, [{ type: 'tool_use', id: `${sid}_b${i}`, name: 'Bash', input: { command: 'npm run build' } }], 'tool_use'), r(`${sid}_b${i}`, true));
    a('e', [{ type: 'tool_use', id: `${sid}_e`, name: 'Edit', input: { file_path: `${cwd}/src/a.ts`, old_string: 'x', new_string: 'y' } }], 'tool_use');
    r(`${sid}_e`, false);
    if (!failing) (a('t', [{ type: 'tool_use', id: `${sid}_t`, name: 'Bash', input: { command: 'npm test' } }], 'tool_use'), r(`${sid}_t`, false));
    a('done', [{ type: 'text', text: 'Done.' }], 'end_turn');
    const f = path.join(dir, `${sid}.jsonl`);
    fs.writeFileSync(f, L.map((x) => JSON.stringify(x)).join('\n') + '\n');
    fs.utimesSync(f, mtime, mtime);
  };
  write('clean-1', false, Date.now() / 1000 - 100);
  write('stuck-2', true, Date.now() / 1000);
  return { home, cwd };
}

async function rpc(server: McpServer, method: string, params: any = {}) {
  const r = await server.handle({ jsonrpc: '2.0', id: 1, method, params });
  if (r?.error) throw new Error(r.error.message);
  return r!.result;
}
const call = async (server: McpServer, name: string, args: any = {}) => {
  const r: any = await rpc(server, 'tools/call', { name, arguments: args });
  return { ...r, json: r.isError ? undefined : (() => { try { return JSON.parse(r.content[0].text); } catch { return r.content[0].text; } })() };
};

describe('protocol', () => {
  const s = new McpServer({ name: 't', version: '1' }, 'hello')
    .tool({ name: 'echo', description: 'e', inputSchema: { type: 'object', properties: { x: { type: 'string' } }, required: ['x'] }, readOnly: true, handler: (a) => ({ x: a.x }) })
    .tool({ name: 'boom', description: 'b', inputSchema: { type: 'object' }, handler: () => { throw new Error('nope'); } });

  it('negotiates the protocol version and sends instructions', async () => {
    const r: any = await rpc(s, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'c', version: '1' } });
    expect(r.protocolVersion).toBe('2025-03-26');
    expect(r.instructions).toBe('hello');
    expect((await rpc(s, 'initialize', { protocolVersion: '1999-01-01' }) as any).protocolVersion).toBe('2025-06-18');
  });

  it('lists and calls tools, and reports tool failures as results', async () => {
    const list: any = await rpc(s, 'tools/list');
    expect(list.tools[0]).toMatchObject({ name: 'echo', annotations: { readOnlyHint: true } });
    expect((await call(s, 'echo', { x: 'hi' })).structuredContent).toEqual({ x: 'hi' });
    expect((await call(s, 'echo', {})).isError).toBe(true);
    const boom = await call(s, 'boom');
    expect(boom.isError).toBe(true);
    expect(boom.content[0].text).toBe('nope');
  });

  it('answers unknown methods with a JSON-RPC error and ignores notifications', async () => {
    expect((await s.handle({ jsonrpc: '2.0', id: 7, method: 'nope' }))?.error?.code).toBe(-32601);
    expect(await s.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeUndefined();
  });

  it('serves newline-delimited JSON over streams', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    let out = '';
    output.on('data', (d) => (out += d));
    const done = s.serve(input, output);
    input.write(line({ jsonrpc: '2.0', id: 1, method: 'ping' }) + 'not json\n');
    input.end(line({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'echo', arguments: { x: 'a' } } }));
    await done;
    await new Promise((r) => setTimeout(r, 20));
    const msgs = out.trim().split('\n').map((l) => JSON.parse(l));
    expect(msgs.find((m) => m.id === 1).result).toEqual({});
    expect(msgs.find((m) => m.id === null).error.code).toBe(-32700);
    expect(msgs.find((m) => m.id === 2).result.structuredContent).toEqual({ x: 'a' });
  });
});

describe('skills', () => {
  it('serves every default skill from the repo', () => {
    const names = defaultSkills().map((s) => s.name);
    const repo = fs.readdirSync(path.resolve(here, '../../../skills')).sort();
    expect(names).toEqual(repo);
    for (const s of defaultSkills()) {
      expect(s.description.length).toBeGreaterThan(20);
      expect(s.body).not.toMatch(/^---/);
    }
  });

  it('adds or replaces skills from extra folders', () => {
    const dir = tmp('asa-skills-');
    fs.mkdirSync(path.join(dir, 'asa-session-judge'));
    fs.writeFileSync(path.join(dir, 'asa-session-judge', 'SKILL.md'), '---\nname: asa-session-judge\ndescription: my judge\n---\nBe strict.');
    fs.mkdirSync(path.join(dir, 'team-review'));
    fs.writeFileSync(path.join(dir, 'team-review', 'SKILL.md'), '---\nname: team-review\ndescription: "team rules"\n---\nCheck it.');
    const all = loadSkills([dir]);
    expect(all.find((s) => s.name === 'asa-session-judge')?.description).toBe('my judge');
    expect(all.find((s) => s.name === 'team-review')?.description).toBe('team rules');
    expect(all.length).toBe(defaultSkills().length + 1);
    expect(loadSkills([dir], { defaults: false }).map((s) => s.name)).toEqual(['asa-session-judge', 'team-review']);
  });
});

describe('analyzer server', () => {
  let server: McpServer;
  let cwd: string;
  beforeAll(() => {
    const h = claudeHome();
    cwd = h.cwd;
    server = createServer({ store: new SessionStore({ home: h.home }), skills: defaultSkills(), cwd });
  });

  it('exposes read-only tools, and the default skills as prompts and resources', async () => {
    const tools: any = await rpc(server, 'tools/list');
    expect(tools.tools.map((t: any) => t.name)).toEqual(['list_sessions', 'session_metrics', 'session_checks', 'current_session_checks', 'session_report', 'get_events', 'list_skills', 'get_skill']);
    expect(tools.tools.every((t: any) => t.annotations?.readOnlyHint)).toBe(true);
    const names = defaultSkills().map((s) => s.name);
    expect(((await rpc(server, 'prompts/list')) as any).prompts.map((p: any) => p.name)).toEqual(names);
    expect(((await rpc(server, 'resources/list')) as any).resources.map((r: any) => r.uri)).toEqual(names.map((n) => `skill://${n}/SKILL.md`));
    const res: any = await rpc(server, 'resources/read', { uri: 'skill://asa-session-judge/SKILL.md' });
    expect(res.contents[0].text).toContain('name: asa-session-judge');
    const prompt: any = await rpc(server, 'prompts/get', { name: 'asa-session-judge', arguments: { session_id: 'stuck-2' } });
    expect(prompt.messages[0].content.text).toContain('Work on session stuck-2');
    expect((await call(server, 'list_skills')).json.skills).toHaveLength(names.length);
    expect((await call(server, 'get_skill', { name: 'asa-skill-recommender' })).json).toContain('name: asa-skill-recommender');
  });

  it('lists sessions newest first, and filters them', async () => {
    const r = (await call(server, 'list_sessions')).json;
    expect(r.sessions.map((s: any) => s.id)).toEqual(['claude:stuck-2', 'claude:clean-1']);
    expect((await call(server, 'list_sessions', { project: '/elsewhere' })).json.total).toBe(0);
  });

  it('runs the checks and the report with event IDs as evidence', async () => {
    // the bare transcript id works as well as the listed id
    const checks = (await call(server, 'session_checks', { session_id: 'stuck-2' })).json;
    expect((await call(server, 'session_checks', { session_id: 'claude:stuck-2' })).json.findings).toHaveLength(2);
    expect(checks.findings.map((f: any) => f.check).sort()).toEqual(['repeated_failure', 'unverified_edits']);
    expect(checks.findings.find((f: any) => f.check === 'repeated_failure').eventIds).toEqual(['stuck-2_b0', 'stuck-2_b1', 'stuck-2_b2']);
    expect((await call(server, 'session_checks', { session_id: 'claude-code:clean-1' })).json.findings).toEqual([]);
    const current = (await call(server, 'current_session_checks')).json;
    expect(current.session.id).toBe('claude:stuck-2');
    expect(current.turnEnded).toBe(true);
    const report = (await call(server, 'session_report', { session_id: 'stuck-2', min_sessions: 1 })).json;
    expect(report.recommendations.map((r: any) => r.id).sort()).toEqual(['stop-repeating-failures', 'verify-after-edits']);
    expect(report.recommendations.find((r: any) => r.id === 'verify-after-edits').instruction).toContain('`npm test`');
  });

  it('returns events clipped and redacted', async () => {
    const r = (await call(server, 'get_events', { session_id: 'stuck-2', types: ['user'], limit: 1 })).json;
    expect(r.events[0].text).toContain('Fix the build');
    expect(r.events[0].text).not.toContain('sk-ant-api03-ABCDEFGHIJ');
    const ev = (await call(server, 'get_events', { session_id: 'stuck-2', event_ids: ['stuck-2_b1'] })).json;
    expect(ev.events).toMatchObject([{ id: 'stuck-2_b1', name: 'Bash', status: 'failed' }]);
  });

  it('explains unknown sessions instead of failing the protocol', async () => {
    const r = await call(server, 'session_metrics', { session_id: 'nope' });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/list_sessions/);
  });
});

describe('command line', () => {
  it('parses options and rejects unknown ones', () => {
    const o = parseArgs(['--agents', 'claude-code,codex', '--root', 'codex=/x', '--no-redact', '--skills-dir', '/s']);
    expect(o.agents).toEqual(['claude-code', 'codex']);
    expect(o.roots.codex).toEqual(['/x']);
    expect(o.redact).toBe(false);
    expect(() => parseArgs(['--agents', 'cursor'])).toThrow(/Unknown agent/);
    expect(() => parseArgs(['--bogus'])).toThrow(/Unknown option/);
  });

  it('the built server answers over stdio with the default skills embedded', async () => {
    execFileSync('node', [path.join(here, '../build.mjs')], { stdio: 'ignore' });
    const { home, cwd } = claudeHome();
    // Run from an empty folder so the repo's skills folder can't be the source: they must be embedded.
    const p = spawn('node', [path.join(here, '../bin/asa-mcp.mjs'), '--cwd', cwd], { cwd: tmp('asa-run-'), env: { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: '' } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    const send = (m: any) => p.stdin.write(line(m));
    const waitFor = async (id: number) => {
      for (let i = 0; i < 200; i++) {
        const m = out.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((x) => x.id === id);
        if (m) return m;
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error('no answer: ' + out);
    };
    try {
      send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
      expect((await waitFor(1)).result.serverInfo.name).toBe('ai-agent-session-analyzer');
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'prompts/list' });
      expect((await waitFor(2)).result.prompts.length).toBe(defaultSkills().length);
      send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'current_session_checks', arguments: {} } });
      const r = await waitFor(3);
      expect(r.result.isError).toBeFalsy();
      expect(r.result.structuredContent.session.id).toBe('claude:stuck-2');
    } finally {
      p.kill();
    }
  });
});
