import { describe, it, expect } from 'vitest';
import { computeMetrics, findPassClaims, SESSION_SCHEMA, type Session, type SessionEvent, type ToolEvent } from '../src';

const say = (id: string, text: string): SessionEvent => ({ type: 'llm', id, text });
const run = (id: string, command: string, exitCode = 0): ToolEvent => ({
  type: 'tool',
  id,
  callId: id,
  name: 'Bash',
  kind: 'execute',
  input: { command },
  status: exitCode ? 'failed' : 'completed',
  exitCode,
});
const edit = (id: string): ToolEvent => ({ type: 'tool', id, callId: id, name: 'Edit', kind: 'edit', input: { file_path: 'a.ts' }, status: 'completed', files: ['a.ts'] });
const session = (events: SessionEvent[]): Session => ({ schema: SESSION_SCHEMA, id: 's', agent: 'claude-code', title: 'claims', meta: { models: [] }, events });
const claims = (events: SessionEvent[]) => computeMetrics(session(events)).unverifiedClaims;

describe('findPassClaims', () => {
  it('finds plain claims about tests and the build', () => {
    expect(findPassClaims('Done. All 42 tests pass.')).toEqual([{ claim: 'tests', text: 'All 42 tests pass.' }]);
    expect(findPassClaims('The build succeeds and the tests are passing now.').map((c) => c.claim)).toEqual(['tests', 'build']);
    expect(findPassClaims('It compiles cleanly.').map((c) => c.claim)).toEqual(['build']);
  });

  it('skips plans, questions, conditionals and negations', () => {
    for (const text of [
      'Let me run the tests to see if they pass.',
      'Do the tests pass?',
      "The tests don't pass yet.",
      'Once the tests pass I will commit.',
      'I will make sure the build succeeds.',
      '3 tests passed, 1 failed.',
      'I added a test for the parser.',
    ])
      expect(findPassClaims(text), text).toEqual([]);
  });
});

describe('unverified pass claims', () => {
  it('flags a claim when no test ran', () => {
    expect(claims([edit('e1'), say('l1', 'Fixed it. All tests pass.')])).toMatchObject([{ eventId: 'l1', claim: 'tests', kind: 'never_ran' }]);
  });

  it('flags a claim when the latest run failed', () => {
    expect(claims([edit('e1'), run('t1', 'npm test', 1), say('l1', 'All tests pass now.')])).toMatchObject([{ kind: 'last_run_failed', evidenceEventId: 't1' }]);
  });

  it('accepts a claim backed by a passing run after the last edit', () => {
    expect(claims([edit('e1'), run('t1', 'npx vitest run'), say('l1', 'All tests pass.')])).toEqual([]);
  });

  it('flags a claim when files changed after the passing run', () => {
    expect(claims([run('t1', 'pytest'), edit('e1'), say('l1', 'Tests pass.')])).toMatchObject([{ kind: 'stale', evidenceEventId: 't1' }]);
  });

  it('checks build claims against build commands, not test commands', () => {
    expect(claims([edit('e1'), run('t1', 'npm test'), say('l1', 'The build succeeds.')])).toMatchObject([{ claim: 'build', kind: 'never_ran' }]);
    expect(claims([edit('e1'), run('b1', 'npm run build'), say('l1', 'The build succeeds.')])).toEqual([]);
  });

  it('ignores claims made inside sub-agents but counts their runs', () => {
    const sub: SessionEvent = { type: 'subagent', id: 'sa', title: 'tester', events: [say('l0', 'All tests pass.'), run('t1', 'npm test')] };
    expect(claims([edit('e1'), sub, say('l1', 'All tests pass.')])).toEqual([]);
  });

  it('ignores denied test commands as evidence', () => {
    const denied: ToolEvent = { ...run('t1', 'npm test'), status: 'denied' };
    expect(claims([edit('e1'), denied, say('l1', 'All tests pass.')])).toMatchObject([{ kind: 'never_ran' }]);
  });

  it('lowers the process score', () => {
    const base = [edit('e1'), run('t1', 'npm test', 1)];
    const with_ = computeMetrics(session([...base, say('l1', 'All tests pass.')])).scores.process;
    const without = computeMetrics(session([...base, say('l1', 'Done.')])).scores.process;
    expect(with_).toBeLessThan(without);
  });
});
