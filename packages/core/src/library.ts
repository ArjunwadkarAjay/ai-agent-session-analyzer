import type { EvalResult, Session, SessionEvent } from './model';

/**
 * Merging loaded sessions into the local library.
 *
 * Session ids are content-derived (`claude:<id>`, `cursor:<composerId>`, ...), so loading the same
 * transcript again, whether through the bridge, a folder, a file pick or an import, must never add
 * a second copy. The incoming copy replaces the stored one, because the transcript may have grown
 * since the last load. Only the user's own analysis (evals and insights) carries over.
 */

export interface LoadDelta {
  /** ids that were not in the library before */
  added: string[];
  /** ids already in the library whose content changed (new turns, tokens, ...) */
  updated: string[];
  /** ids already in the library with the same content */
  unchanged: string[];
  /** ids dropped because their source no longer returns them (replace mode only) */
  removed: string[];
}

export interface LibraryState {
  sessions: Record<string, Session>;
  /** session id -> id of the source that owns it */
  owner: Record<string, string>;
}

function countEvents(events: SessionEvent[]): number {
  let n = 0;
  for (const e of events) {
    n++;
    if (e.type === 'subagent') n += countEvents(e.events);
  }
  return n;
}

function lastTs(events: SessionEvent[]): number {
  let t = 0;
  for (const e of events) {
    if ((e.ts ?? 0) > t) t = e.ts!;
    if (e.type === 'subagent') t = Math.max(t, lastTs(e.events));
  }
  return t;
}

/** Cheap content fingerprint: enough to tell "same transcript" from "the transcript grew". */
export function sessionFingerprint(s: Session): string {
  return [s.title, countEvents(s.events), lastTs(s.events), s.meta.endedAt ?? 0, s.meta.models.join(',')].join('|');
}

/** The incoming copy wins; evals and insights from the stored copy are kept. */
export function mergeSession(prev: Session | undefined, next: Session): Session {
  if (!prev) return next;
  const merged: Session = { ...next };
  const evals = mergeById(prev.evals, next.evals);
  const insights = mergeById(prev.insights, next.insights);
  if (evals) merged.evals = evals;
  if (insights) merged.insights = insights;
  return merged;
}

function mergeById<T extends { id: string }>(a: T[] | undefined, b: T[] | undefined): T[] | undefined {
  if (!a?.length) return b;
  if (!b?.length) return a;
  const seen = new Set(a.map((x) => x.id));
  return [...a, ...b.filter((x) => !seen.has(x.id))];
}

/** The session ends after the eval was made, so the judge did not see its latest turns. */
export function evalIsStale(ev: EvalResult, s: Session): boolean {
  const end = Math.max(s.meta.endedAt ?? 0, lastTs(s.events));
  return end > ev.createdAt;
}

/**
 * Merge `incoming` into the library under `sourceId`.
 * With `replace`, sessions this source owned before and no longer returns are removed
 * (a folder rescan or a bridge reload reflects what is on disk now).
 */
export function mergeIntoLibrary(state: LibraryState, incoming: Session[], sourceId: string, opts: { replace?: boolean } = {}): LibraryState & LoadDelta {
  const sessions = { ...state.sessions };
  const owner = { ...state.owner };
  const delta: LoadDelta = { added: [], updated: [], unchanged: [], removed: [] };
  const batch = new Map<string, Session>();
  for (const s of incoming) batch.set(s.id, s); // last copy in a batch wins
  for (const [id, s] of batch) {
    const prev = sessions[id];
    if (!prev) delta.added.push(id);
    else if (sessionFingerprint(prev) === sessionFingerprint(s)) delta.unchanged.push(id);
    else delta.updated.push(id);
    sessions[id] = mergeSession(prev, s);
    owner[id] = sourceId;
  }
  if (opts.replace) {
    for (const [id, src] of Object.entries(state.owner)) {
      if (src === sourceId && !batch.has(id)) {
        delete sessions[id];
        delete owner[id];
        delta.removed.push(id);
      }
    }
  }
  return { sessions, owner, ...delta };
}

/**
 * Recount every source from the ownership map, and drop sources that own nothing any more
 * unless `keep` says otherwise (connected folders stay, so they can be rescanned).
 */
export function reconcileSources<T extends { id: string; sessionCount: number }>(sources: T[], owner: Record<string, string>, sessions: Record<string, unknown>, keep: (s: T) => boolean = () => false): T[] {
  const counts = new Map<string, number>();
  for (const [id, src] of Object.entries(owner)) if (sessions[id]) counts.set(src, (counts.get(src) ?? 0) + 1);
  const seen = new Set<string>();
  const out: T[] = [];
  for (const s of sources) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const n = counts.get(s.id) ?? 0;
    if (n === 0 && !keep(s)) continue;
    out.push(s.sessionCount === n ? s : { ...s, sessionCount: n });
  }
  return out;
}
