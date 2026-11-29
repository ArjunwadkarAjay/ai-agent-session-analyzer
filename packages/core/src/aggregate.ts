import type { Session, ToolKind } from './model';
import { computeMetrics, commandOf, toolEvents, type SessionMetrics } from './metrics';
import { walkEvents } from './model';

export interface WorkflowPattern {
  kind: 'command' | 'prompt' | 'tool-sequence' | 'error-tool' | 'file';
  key: string;
  count: number;
  sessions: string[];
  example?: string;
}

export interface SkillCandidate {
  name: string;
  why: string;
  evidence: WorkflowPattern[];
  draft: string;
}

export interface Aggregate {
  sessions: number;
  totals: { tokens: number; cost: number; toolCalls: number; durationMs: number; prompts: number };
  avgScore: number;
  byAgent: Record<string, number>;
  byProject: { project: string; sessions: number; cost: number; tokens: number }[];
  toolKinds: Record<ToolKind, number>;
  errorProneTools: { name: string; calls: number; errors: number; rate: number }[];
  patterns: WorkflowPattern[];
  candidates: SkillCandidate[];
  daily: { day: string; sessions: number; tokens: number; cost: number; score: number }[];
}

/** Normalise a shell command to its "verb" for frequency mining: `npm run test -- --watch` → `npm run test`. */
export function commandVerb(cmd: string): string {
  const first = cmd.split(/&&|\|\||;|\|/)[0].trim().replace(/^(cd \S+\s*&&\s*)/, '');
  const toks = first.split(/\s+/).filter((t) => t && !t.startsWith('-') && !/^['"]/.test(t));
  if (!toks.length) return '';
  const multi = ['npm', 'pnpm', 'yarn', 'bun', 'git', 'cargo', 'go', 'docker', 'kubectl', 'python', 'python3', 'uv', 'poetry', 'make', 'gh', 'npx', 'pip', 'dotnet', 'mvn', 'gradle'];
  if (multi.includes(toks[0])) {
    if ((toks[1] === 'run' || toks[1] === 'exec' || toks[1] === '-m') && toks[2]) return toks.slice(0, 3).join(' ');
    return toks.slice(0, 2).join(' ');
  }
  return toks[0];
}

export function aggregate(sessions: Session[], metrics?: Map<string, SessionMetrics>): Aggregate {
  const mm = metrics ?? new Map(sessions.map((s) => [s.id, computeMetrics(s)]));
  const byAgent: Record<string, number> = {};
  const proj = new Map<string, { project: string; sessions: number; cost: number; tokens: number }>();
  const toolKinds = {} as Record<ToolKind, number>;
  const toolStats = new Map<string, { calls: number; errors: number }>();
  const cmds = new Map<string, WorkflowPattern>();
  const prompts = new Map<string, WorkflowPattern>();
  const seqs = new Map<string, WorkflowPattern>();
  const files = new Map<string, WorkflowPattern>();
  const days = new Map<string, { day: string; sessions: number; tokens: number; cost: number; scoreSum: number }>();
  const totals = { tokens: 0, cost: 0, toolCalls: 0, durationMs: 0, prompts: 0 };
  let scoreSum = 0;
  const bump = (map: Map<string, WorkflowPattern>, kind: WorkflowPattern['kind'], key: string, sid: string, example?: string) => {
    if (!key) return;
    const p = map.get(key) ?? { kind, key, count: 0, sessions: [], example };
    p.count++;
    if (!p.sessions.includes(sid)) p.sessions.push(sid);
    map.set(key, p);
  };

  for (const s of sessions) {
    const m = mm.get(s.id)!;
    byAgent[s.agent] = (byAgent[s.agent] ?? 0) + 1;
    const pk = s.meta.project ?? '(none)';
    const pr = proj.get(pk) ?? { project: pk, sessions: 0, cost: 0, tokens: 0 };
    pr.sessions++;
    pr.cost += m.cost;
    pr.tokens += m.totalTokens;
    proj.set(pk, pr);
    totals.tokens += m.totalTokens;
    totals.cost += m.cost;
    totals.toolCalls += m.toolCalls;
    totals.durationMs += m.activeMs;
    totals.prompts += m.userPrompts;
    scoreSum += m.scores.overall;
    for (const [k, v] of Object.entries(m.toolsByKind)) toolKinds[k as ToolKind] = (toolKinds[k as ToolKind] ?? 0) + v;
    for (const [n, v] of Object.entries(m.toolsByName)) {
      const t = toolStats.get(n) ?? { calls: 0, errors: 0 };
      t.calls += v.calls;
      t.errors += v.errors;
      toolStats.set(n, t);
    }
    const day = s.meta.startedAt ? new Date(s.meta.startedAt).toISOString().slice(0, 10) : 'unknown';
    const d = days.get(day) ?? { day, sessions: 0, tokens: 0, cost: 0, scoreSum: 0 };
    d.sessions++;
    d.tokens += m.totalTokens;
    d.cost += m.cost;
    d.scoreSum += m.scores.overall;
    days.set(day, d);

    const tools = toolEvents(s);
    for (const t of tools) {
      if (t.kind === 'execute') {
        const c = commandOf(t);
        bump(cmds, 'command', commandVerb(c), s.id, c.slice(0, 200));
      }
      if (t.kind === 'edit') for (const f of t.files ?? []) bump(files, 'file', f, s.id);
    }
    // tool kind trigrams
    const kinds = tools.map((t) => t.kind);
    const seen = new Set<string>();
    for (let i = 0; i + 3 <= kinds.length; i++) {
      const key = kinds.slice(i, i + 3).join(' → ');
      if (seen.has(key)) continue;
      seen.add(key);
      bump(seqs, 'tool-sequence', key, s.id);
    }
    for (const { ev } of walkEvents(s.events)) {
      if (ev.type === 'user' && !ev.meta) {
        const t = ev.text.trim();
        const key = t.startsWith('/') ? t.split(/\s/)[0] : t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 4).join(' ');
        bump(prompts, 'prompt', key, s.id, t.slice(0, 200));
      }
    }
  }

  const multi = (m: Map<string, WorkflowPattern>, min = 2) => [...m.values()].filter((p) => p.sessions.length >= min).sort((a, b) => b.sessions.length - a.sessions.length || b.count - a.count);
  const errorProneTools = [...toolStats.entries()].map(([name, v]) => ({ name, ...v, rate: v.calls ? v.errors / v.calls : 0 })).filter((t) => t.errors > 0).sort((a, b) => b.errors - a.errors).slice(0, 12);
  const patterns = [...multi(cmds).slice(0, 15), ...multi(prompts).slice(0, 10), ...multi(seqs, 3).slice(0, 8), ...multi(files, 3).slice(0, 8)];

  return {
    sessions: sessions.length,
    totals,
    avgScore: sessions.length ? Math.round(scoreSum / sessions.length) : 0,
    byAgent,
    byProject: [...proj.values()].sort((a, b) => b.cost - a.cost || b.tokens - a.tokens),
    toolKinds,
    errorProneTools,
    patterns,
    candidates: skillCandidates(multi(cmds), multi(prompts), errorProneTools, sessions.length),
    daily: fillDays([...days.values()].filter((d) => d.day !== 'unknown').sort((a, b) => a.day.localeCompare(b.day)).map((d) => ({ day: d.day, sessions: d.sessions, tokens: d.tokens, cost: d.cost, score: Math.round(d.scoreSum / d.sessions) }))),
  };
}

/** Insert zero rows for missing days (up to 180) so time charts stay continuous. */
function fillDays(rows: Aggregate['daily']): Aggregate['daily'] {
  if (rows.length < 2) return rows;
  const out: Aggregate['daily'] = [];
  const by = new Map(rows.map((r) => [r.day, r]));
  const start = Date.parse(rows[0].day + 'T00:00:00Z');
  const end = Date.parse(rows[rows.length - 1].day + 'T00:00:00Z');
  if ((end - start) / 864e5 > 180) return rows;
  for (let t = start; t <= end; t += 864e5) {
    const day = new Date(t).toISOString().slice(0, 10);
    out.push(by.get(day) ?? { day, sessions: 0, tokens: 0, cost: 0, score: NaN });
  }
  return out;
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'skill';
}

/** Heuristic skill suggestions — a starting point that the connected agent refines. */
function skillCandidates(cmds: WorkflowPattern[], prompts: WorkflowPattern[], errorTools: Aggregate['errorProneTools'], n: number): SkillCandidate[] {
  const out: SkillCandidate[] = [];
  const testish = cmds.filter((c) => /test|pytest|jest|vitest|cargo test|go test/.test(c.key));
  if (testish.length) {
    out.push({
      name: 'run-project-tests',
      why: `Test commands were run in ${testish[0].sessions.length}/${n} sessions. A skill can pin the exact command, flags and how to read the failures.`,
      evidence: testish.slice(0, 3),
      draft: skillMd('run-project-tests', 'Run and interpret this project\'s test suite. Use after any code change and before claiming a task is done.', [
        `Run: \`${testish[0].example ?? testish[0].key}\``,
        'If tests fail, read the first failure fully before editing; fix the root cause rather than the assertion.',
        'Re-run only the failing test file first, then the full suite.',
      ]),
    });
  }
  const buildish = cmds.filter((c) => /build|tsc|lint|eslint|ruff|mypy|typecheck|clippy/.test(c.key));
  if (buildish.length) {
    out.push({
      name: 'verify-build-and-lint',
      why: `Build or lint commands recur across ${buildish[0].sessions.length} sessions.`,
      evidence: buildish.slice(0, 3),
      draft: skillMd('verify-build-and-lint', 'Type-check, lint and build the project in the canonical order.', buildish.slice(0, 3).map((b) => `Run \`${b.example ?? b.key}\``)),
    });
  }
  for (const p of prompts.filter((p) => p.sessions.length >= 3 && !p.key.startsWith('/')).slice(0, 3)) {
    out.push({
      name: slug(p.key),
      why: `The same kind of request ("${p.example?.slice(0, 80)}") was made in ${p.sessions.length} sessions. Turning it into a skill avoids re-explaining it each time.`,
      evidence: [p],
      draft: skillMd(slug(p.key), `Repeatable workflow for: ${p.example?.slice(0, 120)}`, ['Describe the inputs this workflow needs', 'List the exact steps the agent took in the best session', 'State the definition of done']),
    });
  }
  const others = cmds.filter((c) => !testish.includes(c) && !buildish.includes(c) && !/^(ls|cat|cd|echo|grep|rg|find|sed|head|tail|pwd|git status|git diff|git log)$/.test(c.key));
  for (const c of others.slice(0, 2)) {
    out.push({
      name: slug(c.key),
      why: `\`${c.key}\` was run ${c.count}× across ${c.sessions.length} sessions.`,
      evidence: [c],
      draft: skillMd(slug(c.key), `How and when to use \`${c.key}\` in this project.`, [`Canonical invocation: \`${c.example}\``, 'Document required env vars / flags', 'Document how to interpret the output']),
    });
  }
  for (const t of errorTools.filter((t) => t.errors >= 3 && t.rate > 0.2).slice(0, 2)) {
    out.push({
      name: `using-${slug(t.name)}`,
      why: `${t.name} failed ${t.errors}/${t.calls} times (${Math.round(t.rate * 100)}%). A short guide on correct usage can prevent repeated failures.`,
      evidence: [{ kind: 'error-tool', key: t.name, count: t.errors, sessions: [] }],
      draft: skillMd(`using-${slug(t.name)}`, `Guidelines for calling ${t.name} correctly in this repository.`, ['List common failure causes seen in sessions', 'Show a correct example call', 'Describe how to recover from errors']),
    });
  }
  return out;
}

export function skillMd(name: string, description: string, steps: string[]): string {
  return `---\nname: ${name}\ndescription: ${description.replace(/\n/g, ' ')}\n---\n\n# ${name}\n\n## When to use\n${description}\n\n## Steps\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n`;
}
