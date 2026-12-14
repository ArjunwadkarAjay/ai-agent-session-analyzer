import { describe, it, expect } from 'vitest';
import { canonicalCall, liveChecks, LIVE_CHECKS_VERSION, SESSION_SCHEMA, type LlmEvent, type Session, type SessionEvent, type ToolEvent } from '../src';

const tool = (id: string, name: string, kind: ToolEvent['kind'], input: unknown, extra: Partial<ToolEvent> = {}): ToolEvent => ({
  type: 'tool', id, callId: id, name, kind, input, status: 'completed', ...extra,
});
const bash = (id: string, command: string, extra: Partial<ToolEvent> = {}) => tool(id, 'Bash', 'execute', { command }, extra);
const edit = (id: string, file: string, extra: Partial<ToolEvent> = {}) => tool(id, 'Edit', 'edit', { file_path: file, old_string: 'a', new_string: id }, { files: [file], ...extra });
const reply = (id: string, stopReason?: string, text = 'Done.'): LlmEvent => ({ type: 'llm', id, text, stopReason });
const session = (events: SessionEvent[]): Session => ({ schema: SESSION_SCHEMA, id: 's', agent: 'claude-code', title: 't', meta: { models: [] }, events });

describe('repeated_failure', () => {
  it('fires at three failures of the same call, with every failure as evidence', () => {
    const s = liveChecks(session([
      bash('b1', 'npm run build', { status: 'failed' }),
      bash('b2', 'npm  run build', { exitCode: 1 }), // whitespace differs, same call
      bash('b3', 'npm run build', { status: 'failed' }),
    ]));
    const f = s.findings.filter((x) => x.check === 'repeated_failure');
    expect(f).toHaveLength(1);
    expect(f[0].eventIds).toEqual(['b1', 'b2', 'b3']);
    expect(f[0].call).toBe('npm run build');
    expect(f[0].changedBetween).toBe(false);
    expect(s.worstFailureCount).toBe(3);
  });

  it('does not fire on two failures, or on successful repeats', () => {
    const s = liveChecks(session([
      bash('a', 'make', { status: 'failed' }),
      bash('b', 'make', { status: 'failed' }),
      bash('c', 'ls'), bash('d', 'ls'), bash('e', 'ls'),
    ]));
    expect(s.findings).toEqual([]);
    expect(s.worstFailureCount).toBe(2);
  });

  it('notes whether a file changed between the failures', () => {
    const s = liveChecks(session([
      bash('t1', 'pytest', { status: 'failed' }),
      edit('e1', 'src/a.py'),
      bash('t2', 'pytest', { status: 'failed' }),
      bash('t3', 'pytest', { status: 'failed' }),
    ]));
    expect(s.findings.find((x) => x.check === 'repeated_failure')?.changedBetween).toBe(true);
  });

  it('ignores calls that were denied or never finished', () => {
    const s = liveChecks(session([bash('a', 'x', { status: 'denied' }), bash('b', 'x', { status: 'denied' }), bash('c', 'x', { status: 'pending' })]));
    expect(s.findings).toEqual([]);
  });

  it('ignores the free-text description when matching calls', () => {
    expect(canonicalCall({ command: 'ls', description: 'one' })).toBe(canonicalCall({ description: 'two', command: 'ls' }));
  });
});

describe('unverified_edits', () => {
  it('fires when the turn ends after code edits with no test or build after them', () => {
    const s = liveChecks(session([bash('t0', 'npm test'), edit('e1', 'src/a.ts'), edit('e2', 'src/b.ts'), reply('r', 'end_turn')]));
    const f = s.findings.find((x) => x.check === 'unverified_edits')!;
    expect(f.eventIds).toEqual(['e1', 'e2']);
    expect(f.files).toEqual(['src/a.ts', 'src/b.ts']);
    expect(f.lastVerifyEventId).toBe('t0');
    expect(s.turnEnded).toBe(true);
  });

  it('only counts while the agent is still working', () => {
    const s = liveChecks(session([edit('e1', 'src/a.ts'), reply('r', 'tool_use', ''), tool('x', 'Read', 'read', { file_path: 'a' })]));
    expect(s.findings).toEqual([]);
    expect(s.editsSinceVerify).toBe(1);
    expect(s.turnEnded).toBe(false);
  });

  it('fires on a finished session even if the last turn is open', () => {
    const s = liveChecks(session([edit('e1', 'src/a.ts')]), { ended: true });
    expect(s.findings.map((f) => f.check)).toEqual(['unverified_edits']);
  });

  it('is cleared by a test or build run, even a failing one', () => {
    for (const cmd of ['pnpm vitest run', 'tsc --noEmit', 'cargo check']) {
      const s = liveChecks(session([edit('e1', 'src/a.ts'), bash('v', cmd, { exitCode: 1 }), reply('r', 'end_turn')]));
      expect(s.findings.filter((f) => f.check === 'unverified_edits')).toEqual([]);
    }
  });

  it('skips edits that only touch prose files, and failed edits', () => {
    const s = liveChecks(session([edit('e1', 'README.md'), edit('e2', 'src/a.ts', { status: 'failed' }), reply('r', 'end_turn')]));
    expect(s.findings).toEqual([]);
  });

  it('keeps the same key while the same edits stay unverified', () => {
    const a = liveChecks(session([edit('e1', 'a.ts'), reply('r1', 'end_turn')])).findings[0];
    const b = liveChecks(session([edit('e1', 'a.ts'), reply('r1', 'end_turn'), edit('e2', 'b.ts'), reply('r2', 'end_turn')])).findings[0];
    expect(a.key).toBe(b.key);
    expect(b.eventIds).toEqual(['e1', 'e2']);
  });
});

it('reports its version', () => {
  expect(liveChecks(session([])).version).toBe(LIVE_CHECKS_VERSION);
});
