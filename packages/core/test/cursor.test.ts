import { describe, it, expect, test } from 'vitest';
import { CURSOR_BROWSER_MAX_BYTES, computeMetrics, memoryFile, parseAgentFiles, sniffAgent, type LlmEvent, type ToolEvent } from '../src';

const exportFile = (bubbles: unknown[], extra: Record<string, unknown> = {}) =>
  memoryFile('cursor/c1.cursor.json', JSON.stringify({ cursorExport: 1, composerId: 'c1', name: 'Fix the parser', project: '/home/me/app', createdAt: 1_700_000_000_000, lastUpdatedAt: 1_700_000_100_000, bubbles, ...extra }));

const chat = [
  { bubbleId: 'b1', type: 1, text: 'Please fix the parser', createdAt: '2023-11-14T22:13:20.000Z' },
  { bubbleId: 'b2', type: 2, text: 'Reading the file first.', model: 'gpt-5' },
  { bubbleId: 'b3', type: 2, tool: { name: 'read_file', callId: 't1', status: 'completed', params: '{"target_file":"src/parser.ts"}', result: '{"contents":"export const x = 1;"}' } },
  { bubbleId: 'b4', type: 2, tool: { name: 'edit_file', callId: 't2', status: 'completed', params: '{"target_file":"src/parser.ts","code_edit":"x"}' } },
  { bubbleId: 'b5', type: 2, tool: { name: 'run_terminal_cmd', callId: 't3', status: 'error', params: '{"command":"npm test"}', result: '{"output":"1 failed","exitCode":1}' } },
  { bubbleId: 'b6', type: 2, text: 'All tests pass now.' },
];

describe('cursor adapter', () => {
  it('turns bubbles into user, model and tool events in order', async () => {
    const { sessions, warnings } = await parseAgentFiles('cursor', [exportFile(chat)]);
    expect(warnings).toEqual([]);
    const s = sessions[0];
    expect(s.id).toBe('cursor:c1');
    expect(s.agent).toBe('cursor');
    expect(s.title).toBe('Fix the parser');
    expect(s.meta.project).toBe('app');
    expect(s.meta.models).toEqual(['gpt-5']);
    const types = s.events.map((e) => e.type);
    expect(types).toEqual(['system', 'user', 'llm', 'tool', 'llm', 'tool', 'llm', 'tool', 'llm']);
    const tools = s.events.filter((e): e is ToolEvent => e.type === 'tool');
    expect(tools.map((t) => t.kind)).toEqual(['read', 'edit', 'execute']);
    expect(tools[0].files).toEqual(['src/parser.ts']);
    expect(tools[0].output).toBe('export const x = 1;');
    expect(tools[2]).toMatchObject({ status: 'failed', exitCode: 1, output: '1 failed' });
  });

  it('estimates tokens from text when Cursor stored none, and says so', async () => {
    const s = (await parseAgentFiles('cursor', [exportFile(chat)])).sessions[0];
    expect(s.meta.tokenSource).toBe('estimated');
    expect(s.events[0]).toMatchObject({ type: 'system', subtype: 'estimate' });
    const calls = s.events.filter((e): e is LlmEvent => e.type === 'llm');
    // later calls re-read the conversation so far, so their context keeps growing
    expect(calls[0].usage!.input).toBeGreaterThan(0);
    expect(calls[3].usage!.cacheRead).toBeGreaterThan(calls[1].usage!.cacheRead);
    expect(computeMetrics(s).totalTokens).toBeGreaterThan(0);
  });

  it('uses token counts Cursor did record', async () => {
    const bubbles = [chat[0], { bubbleId: 'b2', type: 2, text: 'Done.', tokenCount: { inputTokens: 1200, outputTokens: 40 } }];
    const s = (await parseAgentFiles('cursor', [exportFile(bubbles)])).sessions[0];
    expect(s.meta.tokenSource).toBe('reported');
    expect(s.events.some((e) => e.type === 'system')).toBe(false);
    expect((s.events.find((e) => e.type === 'llm') as LlmEvent).usage).toMatchObject({ input: 1200, output: 40 });
  });

  it('feeds the claim check: "tests pass" after a failed run is flagged', async () => {
    const s = (await parseAgentFiles('cursor', [exportFile(chat)])).sessions[0];
    expect(computeMetrics(s).unverifiedClaims).toMatchObject([{ claim: 'tests', kind: 'last_run_failed' }]);
  });

  it('warns about files that are not Cursor exports and is found by sniffing', async () => {
    const bad = memoryFile('x.cursor.json', '{"hello":1}');
    expect((await parseAgentFiles('cursor', [bad])).warnings[0]).toMatch(/not a Cursor export/);
    expect(await sniffAgent(exportFile(chat))).toBe('cursor');
  });
});

test('reads state.vscdb directly, and sends an oversized one to the bridge', async () => {
  const SQL = await (await import('sql.js')).default();
  const db = new SQL.Database();
  db.run('CREATE TABLE cursorDiskKV (key TEXT UNIQUE, value BLOB)');
  const put = (k: string, v: unknown) => db.run('INSERT INTO cursorDiskKV VALUES (?, ?)', [k, JSON.stringify(v)]);
  put('composerData:c1', { composerId: 'c1', fullConversationHeadersOnly: [] });
  put('composerConvHeaders:c1:000000', [{ bubbleId: 'b1' }, { bubbleId: 'b2' }]);
  put('bubbleId:c1:b1', { bubbleId: 'b1', type: 1, text: 'Read it' });
  put('bubbleId:c1:b2', { bubbleId: 'b2', type: 2, toolFormerData: { name: 'read_file_v2', status: 'completed', params: '{"targetFile":"a.ts"}' } });
  const file = memoryFile('globalStorage/state.vscdb', db.export());
  db.close();

  const { sessions, warnings } = await parseAgentFiles('cursor', [file], { loadSqlJs: async () => SQL });
  expect(warnings).toEqual([]);
  expect(sessions.map((s) => s.id)).toEqual(['cursor:c1']);
  expect(sessions[0].events.find((e) => e.type === 'tool')).toMatchObject({ kind: 'read', title: 'read_file_v2: a.ts', files: ['a.ts'] });

  const big = { ...file, size: CURSOR_BROWSER_MAX_BYTES + 1 };
  const r = await parseAgentFiles('cursor', [big], { loadSqlJs: async () => SQL });
  expect(r.sessions).toEqual([]);
  expect(r.warnings[0]).toContain('local bridge');
});
