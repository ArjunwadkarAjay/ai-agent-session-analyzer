/**
 * End-of-session report (phase 2, docs/approach/01-live-tracing.md, "watch live, recommend at the end").
 *
 * Two outputs, kept apart on purpose:
 * - findings: what the live checks found in this session (session-level, with evidence);
 * - recommendations: a reusable change (an instruction-file line), only when the same check
 *   fired in at least `minSessions` sessions of the same project, because one session can mislead.
 *
 * Nothing is applied: a recommendation is text for a person to review, with the sessions and
 * events behind it. The instruction text is written for the agent, so it stays in English, like
 * SKILL.md files.
 */
import { walkEvents, type Session } from './model';
import { commandOf, verifyKindOf } from './metrics';
import { liveChecks, LIVE_CHECKS_VERSION, type LiveCheckId, type LiveFinding } from './live';

export interface ReportRecommendation {
  id: 'verify-after-edits' | 'stop-repeating-failures';
  check: LiveCheckId;
  /** a line to add to CLAUDE.md / AGENTS.md, for a person to review */
  instruction: string;
  /** the sessions where the check fired (this one included), each with its evidence events */
  sessions: { sessionId: string; title: string; eventIds: string[] }[];
}

export interface SessionReport {
  version: number;
  sessionId: string;
  findings: LiveFinding[];
  recommendations: ReportRecommendation[];
  /** how many earlier sessions of the same project were compared */
  compared: number;
  minSessions: number;
}

export interface ReportOptions {
  /** sessions a check must fire in (this one included) before a reusable change is suggested; default 3 */
  minSessions?: number;
  minFailures?: number;
}

/** Sessions belong to the same project when their working folder (or project name) matches. */
export function sameProject(a: Session, b: Session): boolean {
  const key = (s: Session) => s.meta.cwd ?? s.meta.project;
  return !!key(a) && key(a) === key(b);
}

/** The test command that passed most often in these sessions, to name in the instruction. */
function usualTestCommand(sessions: Session[]): string | undefined {
  const counts = new Map<string, number>();
  for (const s of sessions)
    for (const { ev } of walkEvents(s.events)) {
      if (ev.type !== 'tool' || ev.kind !== 'execute' || ev.status === 'failed' || (ev.exitCode ?? 0) !== 0) continue;
      const cmd = commandOf(ev).trim();
      if (cmd && cmd.length <= 80 && verifyKindOf(cmd) === 'tests') counts.set(cmd, (counts.get(cmd) ?? 0) + 1);
    }
  return [...counts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
}

const INSTRUCTION = {
  'verify-after-edits': (cmd?: string) =>
    `After editing code, run the tests${cmd ? ` (\`${cmd}\`)` : ''} or the build before you report the work as done, and say what you ran.`,
  'stop-repeating-failures': () =>
    'If the same command fails twice with no change in between, stop retrying it: read the error, change something, or ask.',
};

export function sessionReport(session: Session, history: Session[] = [], opts: ReportOptions = {}): SessionReport {
  const minSessions = opts.minSessions ?? 3;
  const findings = liveChecks(session, { ended: true, minFailures: opts.minFailures }).findings;
  const peers = history.filter((h) => h.id !== session.id && sameProject(h, session));

  const fired = (check: LiveCheckId, own: LiveFinding[]) => {
    const out: ReportRecommendation['sessions'] = [];
    const ids = (fs: LiveFinding[]) => fs.filter((f) => f.check === check).flatMap((f) => f.eventIds);
    const mine = ids(own);
    if (!mine.length) return out; // only recommend when this session shows the problem too
    out.push({ sessionId: session.id, title: session.title, eventIds: mine });
    for (const p of peers) {
      // repeated_failure needs no turn end; unverified_edits uses the finished-session rule
      const theirs = ids(liveChecks(p, { ended: true, minFailures: opts.minFailures }).findings);
      if (theirs.length) out.push({ sessionId: p.id, title: p.title, eventIds: theirs });
    }
    return out;
  };

  const recommendations: ReportRecommendation[] = [];
  const unverified = fired('unverified_edits', findings);
  if (unverified.length >= minSessions)
    recommendations.push({ id: 'verify-after-edits', check: 'unverified_edits', instruction: INSTRUCTION['verify-after-edits'](usualTestCommand([session, ...peers])), sessions: unverified });
  const repeated = fired('repeated_failure', findings);
  if (repeated.length >= minSessions)
    recommendations.push({ id: 'stop-repeating-failures', check: 'repeated_failure', instruction: INSTRUCTION['stop-repeating-failures'](), sessions: repeated });

  return { version: LIVE_CHECKS_VERSION, sessionId: session.id, findings, recommendations, compared: peers.length, minSessions };
}
