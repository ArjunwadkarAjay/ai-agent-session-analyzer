import { describe, it, expect } from 'vitest';
import { parseAgentFiles, computeMetrics, buildSpanTree, sniffAgent, walkEvents, type ToolEvent } from '../src';
import { loadDir, load, loadSqlJs } from './helpers';

describe('claude code adapter', () => {
  it('parses sessions, pairs tool results, dedupes split assistant messages and links sub-agents', async () => {
    const { sessions, warnings } = await parseAgentFiles('claude-code', loadDir('claude-code'));
    expect(warnings).toEqual([]);
    expect(sessions).toHaveLength(2);
    const s = sessions.find((x) => x.meta.project === 'shop-api')!;
    expect(s.title).toBe('Add rate limiting to the login endpoint');
    expect(s.meta.gitBranch).toBe('feat/login-rate-limit');
    const tools = s.events.filter((e): e is ToolEvent => e.type === 'tool');
    expect(tools.every((t) => t.status !== 'pending')).toBe(true);
    expect(tools.find((t) => t.callId === 'toolu_10')!.status).toBe('failed');
    expect(tools.find((t) => t.callId === 'toolu_10')!.exitCode).toBe(1);
    const sub = s.events.find((e) => e.type === 'subagent');
    expect(sub && sub.type === 'subagent' && sub.parentCallId).toBe('toolu_06');
    expect(s.meta.models).toContain('claude-haiku-4-5-20251001');
    const m = computeMetrics(s);
    expect(m.userPrompts).toBe(2);
    expect(m.testRuns).toBe(3);
    expect(m.testFailures).toBe(1);
    expect(m.corrections).toBe(1); // "Actually, use the Redis client…"
    expect(m.verifiedAfterLastEdit).toBe(true);
    expect(m.subagents).toBe(1);
    expect(m.planUpdates).toBe(2);
    // usage counted once per message id, not per content block
    expect(m.llmCalls).toBeLessThan(tools.length + 6);
  });

  it('detects loops, denials, interruptions and corrections', async () => {
    const { sessions } = await parseAgentFiles('claude-code', loadDir('claude-code'));
    const s = sessions.find((x) => x.meta.project === 'dashboard-ui')!;
    const m = computeMetrics(s);
    expect(m.loops[0]?.count).toBe(3);
    expect(m.maxRepeat).toBe(3);
    expect(m.toolDenied).toBe(1);
    expect(m.interruptions).toBe(1);
    expect(m.corrections).toBeGreaterThanOrEqual(2);
    expect(m.scores.autonomy).toBeLessThan(70);
    expect(m.scores.overall).toBeLessThan(computeMetrics((sessions.find((x) => x.meta.project === 'shop-api'))!).scores.overall);
  });
});

describe('codex adapter', () => {
  it('parses rollout with token_count usage, apply_patch files and compaction', async () => {
    const { sessions } = await parseAgentFiles('codex', loadDir('codex'));
    expect(sessions).toHaveLength(1);
    const s = sessions[0];
    expect(s.meta.cwd).toBe('/home/dev/projects/pyetl');
    expect(s.meta.models).toEqual(['gpt-5.1-codex']);
    expect(s.events.filter((e) => e.type === 'user')).toHaveLength(2); // env context deduped via event_msg
    const m = computeMetrics(s);
    expect(m.filesEdited.sort()).toEqual(['pyetl/io/csv_loader.py', 'tests/test_csv_bom.py']);
    expect(m.compactions).toBe(1);
    expect(m.usage.cacheRead).toBeGreaterThan(0);
    expect(m.toolErrors).toBe(1);
    expect(m.cost).toBeGreaterThan(0);
    expect(s.events.some((e) => e.type === 'plan')).toBe(true);
  });
});

describe('pi adapter', () => {
  it('follows the active branch of the session tree', async () => {
    const { sessions } = await parseAgentFiles('pi', loadDir('pi'));
    const s = sessions[0];
    expect(s.meta.branches).toBe(1);
    const users = s.events.filter((e) => e.type === 'user');
    expect(users).toHaveLength(2);
    const tools = s.events.filter((e) => e.type === 'tool') as ToolEvent[];
    // abandoned branch (tc2, tc3) excluded
    expect(tools.map((t) => t.callId)).toEqual(['tc1', 'tc4', 'tc5']);
    const m = computeMetrics(s);
    expect(m.costSource).toBe('reported');
  });
});

describe('opencode adapter', () => {
  it('reads the sqlite db including frames only present in the WAL, and nests sub-sessions', async () => {
    const { sessions, warnings } = await parseAgentFiles('opencode', loadDir('opencode'), { loadSqlJs });
    expect(warnings).toEqual([]);
    expect(sessions).toHaveLength(1);
    const s = sessions[0];
    expect(s.title).toBe('Add --json output flag');
    const tools = [...walkEvents(s.events)].map((x) => x.ev).filter((e): e is ToolEvent => e.type === 'tool');
    // call_o4..o6 only exist in the WAL
    expect(tools.map((t) => t.callId)).toEqual(expect.arrayContaining(['call_o4', 'call_o5', 'call_o6', 'call_s1']));
    expect(tools.find((t) => t.callId === 'call_o4')!.status).toBe('failed');
    expect(s.events.some((e) => e.type === 'subagent')).toBe(true);
    const m = computeMetrics(s);
    expect(m.costSource).toBe('reported');
    expect(m.llmCalls).toBe(4);
  });
});

describe('copilot cli, vscode and acp adapters', () => {
  it('copilot cli', async () => {
    const { sessions } = await parseAgentFiles('copilot-cli', loadDir('copilot-cli'));
    expect(sessions).toHaveLength(1);
    const m = computeMetrics(sessions[0]);
    expect(m.toolCalls).toBe(3);
    expect(m.llmCalls).toBe(4);
    expect(m.usage.output).toBe(620);
    expect(sessions[0].meta.gitBranch).toBe('main');
  });
  it('vscode copilot chat', async () => {
    const { sessions } = await parseAgentFiles('vscode-copilot', loadDir('vscode-copilot'));
    expect(sessions).toHaveLength(1);
    const m = computeMetrics(sessions[0]);
    expect(m.userPrompts).toBe(2);
    expect(m.toolsByKind.edit).toBe(1);
    expect(m.toolsByKind.read).toBe(1);
  });
  it('acp recording', async () => {
    const { sessions } = await parseAgentFiles('acp', loadDir('acp'));
    expect(sessions).toHaveLength(1);
    const s = sessions[0];
    const tools = s.events.filter((e) => e.type === 'tool') as ToolEvent[];
    expect(tools.map((t) => t.kind)).toEqual(['search', 'edit']);
    expect(tools[1].diffs?.[0].path).toBe('src/api.ts');
  });
});

describe('sniffing & spans', () => {
  it('sniffs agent type from content', async () => {
    expect(await sniffAgent(load('codex/sessions/2026/11/21/rollout-2026-11-21T11-12-00-0199a7e2-31c4-7d10-b5c3-8f2e1d0c9a03.jsonl'))).toBe('codex');
    expect(await sniffAgent(load('claude-code/projects/-Users-dev-code-dashboard-ui/c4d1e9b2-7a3f-4e21-8b0d-5f9e3c2a7d02.jsonl'))).toBe('claude-code');
    expect(await sniffAgent(load('acp/recording-2026-11-26.acp.jsonl'))).toBe('acp');
  });
  it('builds a span tree with tools nested under llm calls', async () => {
    const { sessions } = await parseAgentFiles('claude-code', loadDir('claude-code'));
    const root = buildSpanTree(sessions[0]);
    expect(root.children.length).toBeGreaterThanOrEqual(2);
    const llm = root.children[0].children.find((c) => c.kind === 'llm' && c.children.length)!;
    expect(llm.children[0].kind).toBe('tool');
    expect(root.usage!.output).toBeGreaterThan(0);
  });
});
