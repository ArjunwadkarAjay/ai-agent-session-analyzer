/**
 * Live checks: repeated failure and unverified edits (design: ADR 0022, docs/approach/01).
 *
 * They are deterministic, read only the normalized events, and work the same on a session
 * that is still being written and on a finished one. Every finding names the event IDs behind it.
 * They only observe: nothing here changes or messages the agent.
 *
 * - repeated_failure: the same call (tool + canonical input) failed `minFailures` times or more.
 * - unverified_edits: code was edited and no test or build command ran after the last edit,
 *   at a point where the agent had handed control back (turn end, or the end of the session).
 */
import { walkEvents, type LlmEvent, type Session, type SessionEvent, type ToolEvent } from './model';
import { commandOf, verifyKindOf } from './metrics';

/** Bump when a check's logic or default threshold changes, so stored results can be told apart. */
export const LIVE_CHECKS_VERSION = 1;

export type LiveCheckId = 'repeated_failure' | 'unverified_edits';

export interface LiveFinding {
  check: LiveCheckId;
  /** stable key for one finding, so the app can keep user feedback across re-parses */
  key: string;
  /** the evidence: the calls that failed, or the edits nobody verified */
  eventIds: string[];
  /** repeated_failure: tool name and a short form of the call */
  tool?: string;
  call?: string;
  /** repeated_failure: whether any file changed between the first and the last failure */
  changedBetween?: boolean;
  /** unverified_edits: the files edited after the last verification */
  files?: string[];
  /** unverified_edits: the latest test/build run before those edits, if any */
  lastVerifyEventId?: string;
}

export interface LiveCheckOptions {
  /** repeated_failure fires at this many failures of one call (default 3, as in loop detection) */
  minFailures?: number;
  /** treat the session as finished: unverified_edits fires even if the last turn is still open */
  ended?: boolean;
}

export interface LiveStatus {
  version: number;
  findings: LiveFinding[];
  /** edits since the last test/build run, shown as a running count before any finding fires */
  editsSinceVerify: number;
  /** failures of the most-failed call so far */
  worstFailureCount: number;
  /** whether the agent's last top-level event is a reply with no tool call after it */
  turnEnded: boolean;
}

/** Files whose edits don't need a test run: prose and notes. */
const PROSE_RE = /\.(md|mdx|markdown|txt|rst|adoc)$/i;

/** Canonical JSON: sorted keys and collapsed whitespace in strings, so trivially different calls match. */
export function canonicalCall(input: unknown): string {
  const norm = (v: unknown): unknown => {
    if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim();
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(v as object).sort()) {
        // descriptions are free text the agent writes for people; they don't change what runs
        if (k === 'description') continue;
        o[k] = norm((v as Record<string, unknown>)[k]);
      }
      return o;
    }
    return v;
  };
  return JSON.stringify(norm(input) ?? null);
}

const failedCall = (t: ToolEvent) => t.status === 'failed' || (t.exitCode != null && t.exitCode !== 0);
const changesFiles = (t: ToolEvent) => t.kind === 'edit' || t.kind === 'delete' || t.kind === 'move';

function shortCall(t: ToolEvent): string {
  const cmd = commandOf(t);
  const s = cmd || canonicalCall(t.input);
  return s.length > 160 ? s.slice(0, 157) + '…' : s;
}

export function liveChecks(session: Session, opts: LiveCheckOptions = {}): LiveStatus {
  const minFailures = opts.minFailures ?? 3;
  const failures = new Map<string, { tool: ToolEvent; ids: string[]; changeIdxAtFirst: number }>();
  let changes = 0; // running count of file-changing calls
  const changeCountAt = new Map<string, number>();

  let pending: ToolEvent[] = []; // code edits since the last verification
  let lastVerify: ToolEvent | undefined;

  for (const { ev } of walkEvents(session.events)) {
    if (ev.type !== 'tool') continue;
    if (ev.status === 'pending' || ev.status === 'denied') {
      // not run (or not finished): neither a failure nor a change yet
      continue;
    }
    if (changesFiles(ev) && ev.status !== 'failed') changes++;
    if (failedCall(ev)) {
      const sig = `${ev.name}:${canonicalCall(ev.input)}`;
      const f = failures.get(sig) ?? { tool: ev, ids: [], changeIdxAtFirst: changes };
      f.ids.push(ev.id);
      changeCountAt.set(ev.id, changes);
      failures.set(sig, f);
    }
    if (ev.kind === 'edit' && ev.status !== 'failed') {
      const files = ev.files ?? [];
      if (!files.length || files.some((p) => !PROSE_RE.test(p))) pending.push(ev);
    }
    if (ev.kind === 'execute' && verifyKindOf(commandOf(ev))) {
      // a failing run still counts as verification: the agent looked
      pending = [];
      lastVerify = ev;
    }
  }

  const findings: LiveFinding[] = [];
  let worstFailureCount = 0;
  for (const [sig, f] of failures) {
    worstFailureCount = Math.max(worstFailureCount, f.ids.length);
    if (f.ids.length < minFailures) continue;
    const last = f.ids[f.ids.length - 1];
    findings.push({
      check: 'repeated_failure',
      key: `repeated_failure:${sig}`,
      eventIds: f.ids,
      tool: f.tool.name,
      call: shortCall(f.tool),
      changedBetween: (changeCountAt.get(last) ?? 0) > f.changeIdxAtFirst,
    });
  }

  const turnEnded = isTurnEnded(session.events);
  if (pending.length && (turnEnded || opts.ended)) {
    const files = [...new Set(pending.flatMap((t) => t.files ?? []))];
    findings.push({
      check: 'unverified_edits',
      // keyed by the first unverified edit: a new finding only after a verification resets it
      key: `unverified_edits:${pending[0].id}`,
      eventIds: pending.map((t) => t.id),
      files,
      lastVerifyEventId: lastVerify?.id,
    });
  }

  return { version: LIVE_CHECKS_VERSION, findings, editsSinceVerify: pending.length, worstFailureCount, turnEnded };
}

/** The agent has handed control back: its last top-level event is a reply that requested no tools. */
function isTurnEnded(events: SessionEvent[]): boolean {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (ev.type === 'system' || ev.type === 'plan' || ev.type === 'compaction') continue;
    if (ev.type !== 'llm') return false;
    const llm = ev as LlmEvent;
    if (llm.stopReason) return llm.stopReason === 'end_turn' || llm.stopReason === 'stop_sequence';
    // without a stop reason, a reply with text and no tool call after it is the best signal
    return !!llm.text;
  }
  return false;
}
