import { describe, expect, it } from 'vitest';
import { parseAgentFiles, mergeIntoLibrary, reconcileSources, evalIsStale, type EvalResult, type Session } from '../src';
import { loadDir } from './helpers';

const empty = { sessions: {} as Record<string, Session>, owner: {} as Record<string, string> };

const ev = (createdAt: number, id = 'e1'): EvalResult => ({ id, createdAt, judge: 'test', overall: 80, verdict: 'success', summary: '', criteria: [], failureModes: [] });

function grow(s: Session): Session {
  const last = Math.max(...s.events.map((e) => e.ts ?? 0));
  return { ...s, events: [...s.events, { id: 'new-turn', type: 'user', text: 'one more thing', ts: last + 60_000 }] };
}

describe('loading the same sessions again', () => {
  it('never adds a second copy when the same files are loaded twice', async () => {
    const a = (await parseAgentFiles('claude-code', loadDir('claude-code'))).sessions;
    const b = (await parseAgentFiles('claude-code', loadDir('claude-code'))).sessions;
    const first = mergeIntoLibrary(empty, a, 'bridge:claude-code');
    const second = mergeIntoLibrary(first, b, 'bridge:claude-code');
    expect(first.added).toHaveLength(a.length);
    expect(Object.keys(second.sessions)).toHaveLength(a.length);
    expect(second.added).toEqual([]);
    expect(second.updated).toEqual([]);
    expect(second.unchanged).toHaveLength(a.length);
  });

  it('replaces a stored session with the newer transcript and keeps its evals', async () => {
    const [s] = (await parseAgentFiles('claude-code', loadDir('claude-code'))).sessions;
    const judged = { ...s, evals: [ev(Date.now() + 1e12)], insights: [{ id: 'i1', createdAt: 1, source: 'x', kind: 'summary', markdown: 'hi' }] };
    const lib = mergeIntoLibrary(empty, [judged], 'import-1');
    const next = mergeIntoLibrary(lib, [grow(s)], 'bridge:claude-code');
    expect(next.updated).toEqual([s.id]);
    expect(Object.keys(next.sessions)).toHaveLength(1);
    const merged = next.sessions[s.id];
    expect(merged.events.at(-1)?.id).toBe('new-turn');
    expect(merged.evals).toHaveLength(1);
    expect(merged.insights).toHaveLength(1);
    expect(next.owner[s.id]).toBe('bridge:claude-code');
  });

  it('flags an eval made before the session gained new turns', async () => {
    const [s] = (await parseAgentFiles('claude-code', loadDir('claude-code'))).sessions;
    const end = Math.max(...s.events.map((e) => e.ts ?? 0), s.meta.endedAt ?? 0);
    const e = ev(end + 1000);
    expect(evalIsStale(e, s)).toBe(false);
    expect(evalIsStale(e, grow(s))).toBe(true);
  });

  it('drops sessions a source no longer returns in replace mode, and keeps others', () => {
    const mk = (id: string): Session => ({ schema: 'asa.session/1', id, agent: 'claude-code', title: id, meta: { models: [] }, events: [] });
    let lib = mergeIntoLibrary(empty, [mk('a'), mk('b')], 'bridge:x');
    lib = mergeIntoLibrary(lib, [mk('c')], 'folder');
    lib = mergeIntoLibrary(lib, [mk('a')], 'bridge:x', { replace: true });
    expect(lib.removed).toEqual(['b']);
    expect(Object.keys(lib.sessions).sort()).toEqual(['a', 'c']);
  });

  it('recounts sources from ownership and prunes ones that own nothing', () => {
    const mk = (id: string): Session => ({ schema: 'asa.session/1', id, agent: 'claude-code', title: id, meta: { models: [] }, events: [] });
    let lib = mergeIntoLibrary(empty, [mk('a'), mk('b')], 'old-bridge');
    lib = mergeIntoLibrary(lib, [mk('a'), mk('b')], 'bridge:claude-code');
    const sources = [
      { id: 'old-bridge', kind: 'bridge', sessionCount: 2 },
      { id: 'bridge:claude-code', kind: 'bridge', sessionCount: 2 },
      { id: 'dir', kind: 'directory', sessionCount: 5 },
      { id: 'bridge:claude-code', kind: 'bridge', sessionCount: 9 },
    ];
    const out = reconcileSources(sources, lib.owner, lib.sessions, (s) => s.kind === 'directory');
    expect(out).toEqual([
      { id: 'bridge:claude-code', kind: 'bridge', sessionCount: 2 },
      { id: 'dir', kind: 'directory', sessionCount: 0 },
    ]);
  });
});
