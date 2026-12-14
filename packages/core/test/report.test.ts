import { describe, it, expect } from 'vitest';
import { sessionReport, SESSION_SCHEMA, type Session, type SessionEvent, type ToolEvent } from '../src';

const bash = (id: string, command: string, extra: Partial<ToolEvent> = {}): ToolEvent => ({ type: 'tool', id, callId: id, name: 'Bash', kind: 'execute', input: { command }, status: 'completed', ...extra });
const edit = (id: string, file = 'src/a.ts'): ToolEvent => ({ type: 'tool', id, callId: id, name: 'Edit', kind: 'edit', input: { file_path: file }, status: 'completed', files: [file] });
const session = (id: string, events: SessionEvent[], cwd = '/repo'): Session => ({ schema: SESSION_SCHEMA, id, agent: 'claude-code', title: id, meta: { models: [], cwd }, events });
const unverified = (id: string, cwd?: string) => session(id, [edit(`${id}-e`)], cwd);

describe('sessionReport', () => {
  it('reports findings for the session but no reusable change from one session', () => {
    const r = sessionReport(unverified('s1'));
    expect(r.findings.map((f) => f.check)).toEqual(['unverified_edits']);
    expect(r.recommendations).toEqual([]);
  });

  it('suggests an instruction once the check fired in three sessions of the same project', () => {
    const history = [unverified('h1'), unverified('h2'), session('h3', [edit('h3-e'), bash('h3-t', 'pnpm test')]), unverified('other', '/elsewhere')];
    const r = sessionReport(unverified('s1'), history);
    expect(r.compared).toBe(3);
    expect(r.recommendations).toHaveLength(1);
    const rec = r.recommendations[0];
    expect(rec.id).toBe('verify-after-edits');
    expect(rec.sessions.map((s) => s.sessionId)).toEqual(['s1', 'h1', 'h2']);
    expect(rec.sessions[0].eventIds).toEqual(['s1-e']);
    // names the test command that passed in this project
    expect(rec.instruction).toContain('`pnpm test`');
  });

  it('does not recommend when this session is clean, however often others failed', () => {
    const clean = session('s1', [edit('e'), bash('t', 'pnpm test')]);
    expect(sessionReport(clean, [unverified('h1'), unverified('h2'), unverified('h3')]).recommendations).toEqual([]);
  });

  it('recommends stopping repeated failures across sessions', () => {
    const failing = (id: string) => session(id, [1, 2, 3].map((n) => bash(`${id}-${n}`, 'make', { status: 'failed' })));
    const r = sessionReport(failing('s1'), [failing('h1'), failing('h2')]);
    expect(r.recommendations.map((x) => x.id)).toEqual(['stop-repeating-failures']);
  });

  it('respects a custom threshold', () => {
    expect(sessionReport(unverified('s1'), [unverified('h1')], { minSessions: 2 }).recommendations).toHaveLength(1);
  });
});
