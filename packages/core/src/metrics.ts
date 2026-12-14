import { addUsage, emptyUsage, totalTokens, walkEvents, type Session, type ToolEvent, type ToolKind, type Usage, type LlmEvent } from './model';
import { costOf, type Price, type PriceCatalog } from './pricing';
import { stringify } from './util';

export const TOOL_KINDS: ToolKind[] = ['read', 'search', 'edit', 'execute', 'fetch', 'think', 'delete', 'move', 'switch_mode', 'other'];

export interface LoopFinding {
  signature: string;
  tool: string;
  count: number;
  /** every matching tool call, in order: the first and last are the ends of the loop */
  eventIds: string[];
  /** the matching calls that changed a file (edit, delete or move), in order */
  editEventIds: string[];
  /** files those calls changed */
  files: string[];
}

/**
 * A sentence where the agent said tests or the build pass, checked against the commands it ran.
 * - never_ran: no matching test/build command ran before the claim
 * - last_run_failed: the latest matching command before the claim failed
 * - stale: a file changed after the latest passing run, so that run no longer covers the claim
 */
export interface UnverifiedClaim {
  eventId: string;
  claim: 'tests' | 'build';
  kind: 'never_ran' | 'last_run_failed' | 'stale';
  /** the sentence that made the claim */
  text: string;
  /** the latest matching run before the claim, if any */
  evidenceEventId?: string;
}

export interface SessionMetrics {
  durationMs: number;
  activeMs: number;
  idleMs: number;
  userPrompts: number;
  llmCalls: number;
  toolCalls: number;
  toolsByKind: Record<ToolKind, number>;
  toolsByName: Record<string, { calls: number; errors: number; kind: ToolKind }>;
  toolErrors: number;
  toolDenied: number;
  errorRate: number;
  usage: Usage;
  totalTokens: number;
  cacheHitRatio: number;
  cost: number;
  costSource: 'reported' | 'estimated' | 'mixed' | 'unknown';
  loops: LoopFinding[];
  maxRepeat: number;
  retryChains: number;
  filesRead: string[];
  filesEdited: string[];
  readBeforeEditRatio: number;
  editChurn: { path: string; edits: number }[];
  timeToFirstEditMs?: number;
  testRuns: number;
  testFailures: number;
  buildRuns: number;
  verifiedAfterLastEdit: boolean;
  /** "tests pass" / "build succeeds" statements the tool calls do not back up */
  unverifiedClaims: UnverifiedClaim[];
  interruptions: number;
  corrections: number;
  compactions: number;
  subagents: number;
  planUpdates: number;
  apiErrors: number;
  models: string[];
  /** TRAJEVAL-style stage mix: share of tool calls per stage */
  stages: { search: number; read: number; edit: number; execute: number; other: number };
  avgOutputTokensPerCall: number;
  toolCallsPerPrompt: number;
  scores: QualityScores;
}

export interface QualityScores {
  reliability: number;
  efficiency: number;
  process: number;
  autonomy: number;
  overall: number;
}

export interface ScoreWeights {
  reliability: number;
  efficiency: number;
  process: number;
  autonomy: number;
}

export const DEFAULT_WEIGHTS: ScoreWeights = { reliability: 0.3, efficiency: 0.25, process: 0.25, autonomy: 0.2 };

const TEST_RE = /\b(test|tests|pytest|jest|vitest|mocha|go test|cargo test|rspec|phpunit|ctest|unittest|playwright test|tox|nox)\b/i;
const BUILD_RE = /\b(build|tsc|make|cargo (build|check|clippy)|go (build|vet)|compile|webpack|gradle|mvn|lint|eslint|ruff|mypy|typecheck)\b/i;
const CORRECTION_RE = /^(no[,.! ]|nope|stop|wait|undo|revert|don'?t|do not|that'?s (not|wrong)|wrong|actually|hmm,? no|why did you|you (didn'?t|broke|forgot)|it'?s still|still (broken|failing|not))/i;
const CORRECTION_ANY = /\b(that'?s not what i|not what i (asked|wanted)|you broke|still (doesn'?t|does not|not) work|didn'?t work|wrong file|please revert)\b/i;
const IDLE_GAP = 5 * 60 * 1000;
const CLAIM_SUBJECT = { tests: /\b(tests?|test suite|specs?)\b/i, build: /\b(build|builds|compiles?|compiled|compilation|typecheck(s|ing)?|tsc|lint)\b/i };
const CLAIM_PASS = {
  tests: /\b(pass|passes|passed|(are|is|now|all|still) passing|green|succeed(s|ed)?)\b/i,
  build: /\b(pass|passes|passed|green|succeed(s|ed)?|successful(ly)?|clean(ly)?|without (any )?errors)\b/i,
};
/** Hedges, plans, questions and negations: "let me check if tests pass", "tests don't pass yet". */
const CLAIM_GUARD = /\b(not|no longer|never|if|whether|should|would|could|might|may|once|until|unless|ensure|make sure|verify|let me|let's|i'll|i will|will|going to|need to|try|to see|expect(ed)?|fail(s|ed|ing|ure|ures)?)\b|n't\b|\?/i;

/** Whether a shell command runs tests or a build/typecheck/lint step (the same patterns the metrics use). */
export function verifyKindOf(cmd: string): 'tests' | 'build' | null {
  if (TEST_RE.test(cmd)) return 'tests';
  if (BUILD_RE.test(cmd)) return 'build';
  return null;
}

type RunStatus ={ status: 'none' | 'passed' | 'failed'; eventId?: string; idx: number };

/** Sentences in an assistant message that claim tests or the build pass, one per kind. */
export function findPassClaims(text: string): { claim: 'tests' | 'build'; text: string }[] {
  const out: { claim: 'tests' | 'build'; text: string }[] = [];
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
  for (const claim of ['tests', 'build'] as const) {
    const hit = sentences.find((x) => x.length <= 300 && CLAIM_SUBJECT[claim].test(x) && CLAIM_PASS[claim].test(x) && !CLAIM_GUARD.test(x));
    if (hit) out.push({ claim, text: hit });
  }
  return out;
}

export function commandOf(t: ToolEvent): string {
  const i: any = t.input;
  if (!i) return '';
  const c = i.command ?? i.cmd ?? i.script;
  if (Array.isArray(c)) return c.join(' ');
  return typeof c === 'string' ? c : '';
}

function signature(t: ToolEvent): string {
  return `${t.name}:${stringify(t.input).slice(0, 400)}`;
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function computeMetrics(session: Session, opts: { prices?: Price[]; catalog?: PriceCatalog; weights?: ScoreWeights } = {}): SessionMetrics {
  const toolsByKind = Object.fromEntries(TOOL_KINDS.map((k) => [k, 0])) as Record<ToolKind, number>;
  const toolsByName: SessionMetrics['toolsByName'] = {};
  let usage = emptyUsage();
  let cost = 0;
  let reported = 0;
  let estimated = 0;
  let userPrompts = 0, llmCalls = 0, toolCalls = 0, toolErrors = 0, toolDenied = 0;
  let interruptions = 0, corrections = 0, compactions = 0, subagents = 0, planUpdates = 0, apiErrors = 0;
  let testRuns = 0, testFailures = 0, buildRuns = 0, retryChains = 0;
  const filesRead = new Set<string>();
  const editCount = new Map<string, number>();
  let editsTotal = 0, editsWithPriorRead = 0;
  let firstEditTs: number | undefined;
  let lastEditIdx = -1, lastVerifyIdx = -1;
  const lastRun: Record<'tests' | 'build', RunStatus> = { tests: { status: 'none', idx: -1 }, build: { status: 'none', idx: -1 } };
  const unverifiedClaims: UnverifiedClaim[] = [];
  const sigCounts = new Map<string, LoopFinding>();
  const timestamps: number[] = [];
  const models = new Set<string>();
  let prevTool: ToolEvent | null = null;
  let consecutive = { sig: '', n: 0 };
  let maxRepeat = 0;
  let idx = 0;
  let outputTokens = 0;

  for (const { ev, depth } of walkEvents(session.events)) {
    idx++;
    if (ev.ts) timestamps.push(ev.ts);
    if ((ev as any).end) timestamps.push((ev as any).end);
    switch (ev.type) {
      case 'user':
        // prompts inside sub-agents are written by the parent agent, not the human
        if (!ev.meta && depth === 0) {
          userPrompts++;
          if (userPrompts > 1 && (CORRECTION_RE.test(ev.text.trim()) || CORRECTION_ANY.test(ev.text))) corrections++;
        }
        break;
      case 'llm': {
        llmCalls++;
        usage = addUsage(usage, ev.usage);
        outputTokens += ev.usage?.output ?? 0;
        if (ev.model) models.add(ev.model);
        // Sub-agents report to the parent agent; only the main agent's statements reach the user.
        if (depth === 0 && ev.text) {
          for (const c of findPassClaims(ev.text)) {
            const run = lastRun[c.claim];
            const kind = run.status === 'none' ? 'never_ran' : run.status === 'failed' ? 'last_run_failed' : lastEditIdx > run.idx ? 'stale' : null;
            if (kind) unverifiedClaims.push({ eventId: ev.id, claim: c.claim, kind, text: c.text, evidenceEventId: run.eventId });
          }
        }
        if (typeof ev.reportedCost === 'number') {
          cost += ev.reportedCost;
          reported++;
        } else {
          const c = costOf(ev.usage, ev.model ?? session.meta.models[0], opts.prices, opts.catalog);
          if (c != null) {
            cost += c;
            estimated++;
          }
        }
        break;
      }
      case 'tool': {
        toolCalls++;
        toolsByKind[ev.kind] = (toolsByKind[ev.kind] ?? 0) + 1;
        const tn = (toolsByName[ev.name] ??= { calls: 0, errors: 0, kind: ev.kind });
        tn.calls++;
        const failed = ev.status === 'failed';
        if (failed) {
          toolErrors++;
          tn.errors++;
        }
        if (ev.status === 'denied') toolDenied++;
        if (prevTool && prevTool.status === 'failed' && prevTool.name === ev.name) retryChains++;
        const sig = signature(ev);
        const lf = sigCounts.get(sig) ?? { signature: sig, tool: ev.name, count: 0, eventIds: [], editEventIds: [], files: [] };
        lf.count++;
        lf.eventIds.push(ev.id);
        if (ev.kind === 'edit' || ev.kind === 'delete' || ev.kind === 'move') {
          lf.editEventIds.push(ev.id);
          for (const f of ev.files ?? []) if (!lf.files.includes(f)) lf.files.push(f);
        }
        sigCounts.set(sig, lf);
        if (consecutive.sig === sig) consecutive.n++;
        else consecutive = { sig, n: 1 };
        maxRepeat = Math.max(maxRepeat, consecutive.n);

        const files = ev.files ?? [];
        if (ev.kind === 'read' || ev.kind === 'search') files.forEach((f) => filesRead.add(f));
        if (ev.kind === 'edit') {
          for (const f of files.length ? files : ['(unknown)']) {
            editsTotal++;
            if (filesRead.has(f) || editCount.has(f)) editsWithPriorRead++;
            editCount.set(f, (editCount.get(f) ?? 0) + 1);
          }
          firstEditTs ??= ev.ts;
          lastEditIdx = idx;
        }
        if (ev.kind === 'execute') {
          const cmd = commandOf(ev);
          const runFailed = failed || (ev.exitCode != null && ev.exitCode !== 0);
          const ran = ev.status !== 'denied' && ev.status !== 'pending';
          if (TEST_RE.test(cmd)) {
            testRuns++;
            if (runFailed) testFailures++;
            lastVerifyIdx = idx;
            if (ran) lastRun.tests = { status: runFailed ? 'failed' : 'passed', eventId: ev.id, idx };
          } else if (BUILD_RE.test(cmd)) {
            buildRuns++;
            lastVerifyIdx = idx;
            if (ran) lastRun.build = { status: runFailed ? 'failed' : 'passed', eventId: ev.id, idx };
          }
        }
        prevTool = ev;
        break;
      }
      case 'system':
        if (ev.subtype === 'interrupt') interruptions++;
        if (ev.level === 'error') apiErrors++;
        break;
      case 'compaction':
        compactions++;
        break;
      case 'subagent':
        subagents++;
        break;
      case 'plan':
        planUpdates++;
        break;
    }
  }
  timestamps.sort((a, b) => a - b);
  const start = session.meta.startedAt ?? timestamps[0];
  const end = Math.max(session.meta.endedAt ?? 0, timestamps[timestamps.length - 1] ?? 0);
  const durationMs = start && end ? Math.max(0, end - start) : 0;
  let idleMs = 0;
  for (let i = 1; i < timestamps.length; i++) {
    const gap = timestamps[i] - timestamps[i - 1];
    if (gap > IDLE_GAP) idleMs += gap;
  }
  const loops = [...sigCounts.values()].filter((l) => l.count >= 3).sort((a, b) => b.count - a.count);
  const editChurn = [...editCount.entries()].map(([path, edits]) => ({ path, edits })).sort((a, b) => b.edits - a.edits);
  const inputSide = usage.input + usage.cacheRead + usage.cacheWrite;
  const cacheHitRatio = inputSide ? usage.cacheRead / inputSide : 0;
  const stagesRaw = {
    search: toolsByKind.search,
    read: toolsByKind.read,
    edit: toolsByKind.edit + toolsByKind.delete + toolsByKind.move,
    execute: toolsByKind.execute,
    other: toolsByKind.fetch + toolsByKind.think + toolsByKind.other + toolsByKind.switch_mode,
  };
  const stages = Object.fromEntries(Object.entries(stagesRaw).map(([k, v]) => [k, toolCalls ? v / toolCalls : 0])) as SessionMetrics['stages'];
  const errorRate = toolCalls ? toolErrors / toolCalls : 0;
  const readBeforeEditRatio = editsTotal ? editsWithPriorRead / editsTotal : 1;
  const verifiedAfterLastEdit = lastEditIdx < 0 || lastVerifyIdx > lastEditIdx;

  // ---- composite scores (heuristic, documented on the Methodology page) ----
  const loopPenalty = loops.reduce((s, l) => s + (l.count - 2) * 4, 0) + Math.max(0, maxRepeat - 2) * 6;
  const reliability = clamp(100 - errorRate * 120 - apiErrors * 4 - retryChains * 2 - Math.min(30, loopPenalty));
  const maxChurn = editChurn[0]?.edits ?? 0;
  const callsPerPrompt = userPrompts ? toolCalls / userPrompts : toolCalls;
  const efficiency = clamp(
    85 + cacheHitRatio * 15 - Math.min(35, loopPenalty) - Math.max(0, maxChurn - 4) * 3 - Math.max(0, callsPerPrompt - 40) * 0.5 - compactions * 3,
  );
  const process = clamp(30 + readBeforeEditRatio * 35 + (editsTotal === 0 ? 25 : verifiedAfterLastEdit ? 25 : testRuns + buildRuns > 0 ? 12 : 0) + (planUpdates > 0 ? 10 : 0) - testFailures * 1.5 - Math.min(15, unverifiedClaims.length * 5));
  const autonomy = clamp(100 - corrections * 15 - interruptions * 10 - toolDenied * 5);
  const w = opts.weights ?? DEFAULT_WEIGHTS;
  const wsum = w.reliability + w.efficiency + w.process + w.autonomy || 1;
  const overall = clamp((reliability * w.reliability + efficiency * w.efficiency + process * w.process + autonomy * w.autonomy) / wsum);

  return {
    durationMs,
    activeMs: Math.max(0, durationMs - idleMs),
    idleMs,
    userPrompts,
    llmCalls,
    toolCalls,
    toolsByKind,
    toolsByName,
    toolErrors,
    toolDenied,
    errorRate,
    usage,
    totalTokens: totalTokens(usage),
    cacheHitRatio,
    cost,
    costSource: reported && estimated ? 'mixed' : reported ? 'reported' : estimated ? 'estimated' : 'unknown',
    loops,
    maxRepeat,
    retryChains,
    filesRead: [...filesRead],
    filesEdited: [...editCount.keys()],
    readBeforeEditRatio,
    editChurn,
    timeToFirstEditMs: firstEditTs && start ? firstEditTs - start : undefined,
    testRuns,
    testFailures,
    buildRuns,
    verifiedAfterLastEdit,
    unverifiedClaims,
    interruptions,
    corrections,
    compactions,
    subagents,
    planUpdates,
    apiErrors,
    models: [...new Set([...models, ...session.meta.models])],
    stages,
    avgOutputTokensPerCall: llmCalls ? outputTokens / llmCalls : 0,
    toolCallsPerPrompt: callsPerPrompt,
    scores: { reliability, efficiency, process, autonomy, overall },
  };
}

export function llmEvents(session: Session): LlmEvent[] {
  return [...walkEvents(session.events)].map((x) => x.ev).filter((e): e is LlmEvent => e.type === 'llm');
}

export function toolEvents(session: Session): ToolEvent[] {
  return [...walkEvents(session.events)].map((x) => x.ev).filter((e): e is ToolEvent => e.type === 'tool');
}
