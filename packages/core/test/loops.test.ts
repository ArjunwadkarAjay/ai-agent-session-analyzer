import { describe, it, expect } from 'vitest';
import { computeMetrics, SESSION_SCHEMA, type Session, type ToolEvent } from '../src';

const tool = (id: string, name: string, kind: ToolEvent['kind'], input: unknown, files?: string[]): ToolEvent => ({
  type: 'tool',
  id,
  callId: id,
  name,
  kind,
  input,
  status: 'completed',
  files,
});

const session = (events: ToolEvent[]): Session => ({
  schema: SESSION_SCHEMA,
  id: 's1',
  agent: 'claude-code',
  title: 'loop triage',
  meta: { models: [] },
  events,
});

describe('loop findings keep the ends of the loop and the file-changing calls', () => {
  it('reports the first and last call, and only the calls that changed a file', () => {
    const edit = { file_path: 'src/a.ts', old_string: 'x', new_string: 'y' };
    const read = { file_path: 'src/a.ts' };
    const m = computeMetrics(
      session([
        tool('r1', 'Read', 'read', read, ['src/a.ts']),
        tool('r2', 'Read', 'read', read, ['src/a.ts']),
        tool('r3', 'Read', 'read', read, ['src/a.ts']),
        tool('e1', 'Edit', 'edit', edit, ['src/a.ts']),
        tool('e2', 'Edit', 'edit', edit, ['src/a.ts']),
        tool('e3', 'Edit', 'edit', edit, ['src/a.ts']),
      ]),
    );
    const readLoop = m.loops.find((l) => l.tool === 'Read')!;
    const editLoop = m.loops.find((l) => l.tool === 'Edit')!;
    expect(readLoop.eventIds).toEqual(['r1', 'r2', 'r3']);
    expect(readLoop.editEventIds).toEqual([]);
    expect(editLoop.eventIds).toEqual(['e1', 'e2', 'e3']);
    expect(editLoop.editEventIds).toEqual(['e1', 'e2', 'e3']);
    expect(editLoop.files).toEqual(['src/a.ts']);
  });

  it('ignores loops shorter than three repeats', () => {
    const m = computeMetrics(session([tool('a', 'Edit', 'edit', { file_path: 'b.ts' }, ['b.ts']), tool('b', 'Edit', 'edit', { file_path: 'b.ts' }, ['b.ts'])]));
    expect(m.loops).toEqual([]);
  });
});
