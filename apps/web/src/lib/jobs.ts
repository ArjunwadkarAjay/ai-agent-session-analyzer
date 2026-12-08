import i18n from 'i18next';
import {
  JOB_DIR,
  newJobId,
  JUDGE_SYSTEM,
  judgePrompt,
  SUMMARY_SYSTEM,
  summaryPrompt,
  OPTIMIZE_SYSTEM,
  optimizePrompt,
  RECOMMEND_SYSTEM,
  RECOMMEND_ACP_OUTPUT,
  recommendPrompt,
  EVAL_JSON_SCHEMA,
  aggregate,
  redactSession,
  normalizeEval,
  normalizeRecommendations,
  extractJson,
  type JobSpec,
  type JobType,
  type Session,
  type RecommendedSkill,
  type RedactOptions,
} from '@asa/core';
import { BUNDLED_SKILLS } from '@asa/skills';
import { writeFile, readFileText } from './fs';
import { getMetrics, useStore } from './store';
import { kvGet, kvSet } from './db';
import { bridge, BridgeError } from './bridge';
import { judgeSession, summarizeSession, optimizeSession, recommendSkills } from './llm';

export interface JobRecord {
  id: string;
  type: JobType;
  createdAt: number;
  sessionIds: string[];
  runner: 'file' | 'bridge' | 'api';
  state: 'waiting' | 'running' | 'done' | 'error' | 'cancelled';
  message?: string;
  finishedAt?: number;
  agent?: string;
  skills?: RecommendedSkill[];
  notes?: string;
  /** ACP output captured while the selected job is running. */
  liveOutput?: string;
  /** Human-readable ACP activity (thinking/tool calls) for progress visibility. */
  activity?: string[];
}

export const JOB_LABEL: Record<JobType, string> = {
  judge: 'LLM-as-judge evaluation',
  summarize: 'Summarize sessions',
  optimize: 'Optimization advice',
  'recommend-skills': 'Recommend skills (cross-session)',
};

export function systemFor(type: JobType) {
  return type === 'judge' ? JUDGE_SYSTEM : type === 'summarize' ? SUMMARY_SYSTEM : type === 'optimize' ? OPTIMIZE_SYSTEM : RECOMMEND_SYSTEM;
}

/** Per-session prompt text (judge/summarize/optimize) or one cross-session prompt (recommend). */
export function promptsFor(type: JobType, sessions: Session[]): { name: string; sessionId?: string; text: string }[] {
  if (type === 'recommend-skills') {
    const agg = aggregate(sessions, new Map(sessions.map((s) => [s.id, getMetrics(s)])));
    return [{ name: 'all-sessions.prompt.md', text: recommendPrompt(sessions, agg) }];
  }
  return sessions.map((s, i) => ({
    name: `${String(i + 1).padStart(2, '0')}.prompt.md`,
    sessionId: s.id,
    text: `<!-- session id: ${s.id} -->\n\n` + (type === 'judge' ? judgePrompt(s, getMetrics(s)) : type === 'summarize' ? summaryPrompt(s) : optimizePrompt(s, getMetrics(s))),
  }));
}

export async function installSkills(dir: FileSystemDirectoryHandle, targets: ('claude' | 'agents')[] = ['claude', 'agents']) {
  for (const sk of BUNDLED_SKILLS) {
    if (targets.includes('claude')) await writeFile(dir, `.claude/skills/${sk.name}/SKILL.md`, sk.content);
    if (targets.includes('agents')) await writeFile(dir, `.agents/skills/${sk.name}/SKILL.md`, sk.content);
  }
  await writeFile(dir, `${JOB_DIR}/README.md`, `# Agent Session Analyzer jobs\n\nThe Agent Session Analyzer web app writes analysis jobs here. Run your coding agent in this folder and ask it to run the \`asa-run-job\` skill.\nResults are written to \`<job>/output/result.json\`, and the web app picks them up automatically.\n\nYou can safely delete old job folders.\n`);
}

export async function installSkill(dir: FileSystemDirectoryHandle, name: string, content: string) {
  await writeFile(dir, `.claude/skills/${name}/SKILL.md`, content);
  await writeFile(dir, `.agents/skills/${name}/SKILL.md`, content);
}

/** Write a job into the workspace for the user's local agent to pick up. */
export async function createFileJob(dir: FileSystemDirectoryHandle, type: JobType, sessions: Session[], redact: RedactOptions): Promise<JobRecord> {
  const id = newJobId(type);
  const root = `${JOB_DIR}/${id}`;
  const prepared = sessions.map((s) => (Object.values(redact).some(Boolean) ? redactSession(s, redact) : s));
  const prompts = promptsFor(type, prepared);
  const inputFiles: string[] = [];
  for (const p of prompts) {
    await writeFile(dir, `${root}/input/${p.name}`, p.text);
    inputFiles.push(`input/${p.name}`);
  }
  const spec: JobSpec = {
    schema: 'asa.job/1',
    id,
    type,
    createdAt: Date.now(),
    sessionIds: sessions.map((s) => s.id),
    inputFiles,
    output: 'output/result.json',
    resultFormat: type === 'judge' || type === 'recommend-skills' ? 'json' : 'markdown',
    resultSchema: type === 'judge' ? EVAL_JSON_SCHEMA : undefined,
    systemPrompt: systemFor(type),
  };
  await writeFile(dir, `${root}/job.json`, JSON.stringify(spec, null, 2));
  // Self-contained instructions for agents without skill support
  await writeFile(
    dir,
    `${root}/prompt.md`,
    `# Job ${id} (${JOB_LABEL[type]})\n\nYou are running an AI Agent Session Analyzer job. This is read-only analysis: do not modify project files.\n\n## Instructions\n${spec.systemPrompt}\n\n## Inputs\nRead each of these files (relative to this folder): ${inputFiles.map((f) => '`' + f + '`').join(', ')}.\nEach judge/summarize/optimize input starts with \`<!-- session id: ... -->\`.\n\n## Output\nWrite \`output/result.json\` in this folder:\n\`\`\`json\n${type === 'recommend-skills' ? '{"schema":"asa.result/1","jobId":"' + id + '","type":"' + type + '","result":{"skills":[...],"notes":"..."}}' : type === 'judge' ? '{"schema":"asa.result/1","jobId":"' + id + '","type":"judge","results":{"<session id>": { ...judge JSON... }}}' : '{"schema":"asa.result/1","jobId":"' + id + '","type":"' + type + '","results":{"<session id>": {"markdown":"..."}}}'}\n\`\`\`\nThen write \`output/status.json\` with \`{"state":"done"}\`.\n`,
  );
  const rec: JobRecord = { id, type, createdAt: spec.createdAt, sessionIds: spec.sessionIds, runner: 'file', state: 'waiting' };
  await saveJob(rec);
  return rec;
}

export async function pollFileJob(dir: FileSystemDirectoryHandle, job: JobRecord): Promise<JobRecord> {
  const root = `${JOB_DIR}/${job.id}`;
  const result = await readFileText(dir, `${root}/output/result.json`);
  if (result) {
    try {
      const env = extractJson(result);
      return await applyResult(job, env);
    } catch (e: any) {
      return { ...job, state: 'error', message: i18n.t('errors.parseResult', { message: e.message }) };
    }
  }
  const status = await readFileText(dir, `${root}/output/status.json`);
  if (status) {
    try {
      const st = JSON.parse(status);
      return { ...job, state: st.state === 'error' ? 'error' : 'running', message: st.message };
    } catch {
      /* ignore */
    }
  }
  return job;
}

/** Import a result envelope (from file bridge, local bridge or API) into the store. */
export async function applyResult(job: JobRecord, env: any): Promise<JobRecord> {
  const st = useStore.getState();
  const judge = env.agent ? `${env.agent}${env.model ? ':' + env.model : ''}` : job.runner === 'file' ? 'local agent (file bridge)' : job.runner;
  if (job.type === 'recommend-skills') {
    const r = normalizeRecommendations(env.result ?? env);
    const done: JobRecord = { ...job, state: 'done', finishedAt: Date.now(), agent: judge, skills: r.skills, notes: r.notes };
    await saveJob(done);
    return done;
  }
  const results: Record<string, any> = env.results ?? (job.sessionIds.length === 1 ? { [job.sessionIds[0]]: env.result ?? env } : {});
  let n = 0;
  for (const [sid, val] of Object.entries(results)) {
    const id = st.sessions[sid] ? sid : job.sessionIds.find((x) => x.endsWith(sid) || sid.endsWith(x));
    if (!id) continue;
    if (job.type === 'judge') st.addEval(id, normalizeEval(val, judge));
    else st.addInsight(id, { id: `ins_${Date.now()}_${n}`, createdAt: Date.now(), source: judge, kind: job.type === 'summarize' ? 'Summary' : 'Optimization', markdown: typeof val === 'string' ? val : val.markdown ?? JSON.stringify(val, null, 2) });
    n++;
  }
  const done: JobRecord = { ...job, state: n ? 'done' : 'error', finishedAt: Date.now(), agent: judge, message: n ? i18n.t('jobs.status.imported', { count: n }) : i18n.t('errors.noResults') };
  await saveJob(done);
  return done;
}

export async function loadJobs(): Promise<JobRecord[]> {
  return (await kvGet<JobRecord[]>('jobs')) ?? [];
}

// Every write to the stored job list goes through this chain. Each save reads the list it is
// about to change, so two overlapping saves would otherwise overwrite each other's update.
let jobWrites: Promise<void> = Promise.resolve();
function queueJobWrite(write: () => Promise<void>): Promise<void> {
  const next = jobWrites.then(write);
  jobWrites = next.catch(() => undefined);
  return next;
}

export function saveJob(job: JobRecord): Promise<void> {
  return queueJobWrite(async () => {
    const jobs = await loadJobs();
    const i = jobs.findIndex((j) => j.id === job.id);
    if (i >= 0) jobs[i] = job;
    else jobs.unshift(job);
    await kvSet('jobs', jobs.slice(0, 50));
  });
}

export function restoreJobs(jobs: JobRecord[]): Promise<void> {
  return queueJobWrite(() => kvSet('jobs', jobs.slice(0, 50)));
}

/** Retry a previously recorded job with its original sessions. */
export async function retryJob(job: JobRecord, sessions: Session[], agent: string, redact: RedactOptions): Promise<JobRecord> {
  if (!sessions.length) throw new Error(i18n.t('errors.sessionsGone'));
  const next: JobRecord = {
    ...job,
    id: newJobId(job.type),
    createdAt: Date.now(),
    sessionIds: sessions.map((s) => s.id),
    state: job.runner === 'bridge' ? 'waiting' : 'running',
    finishedAt: undefined,
    message: undefined,
    skills: undefined,
    notes: undefined,
  };

  if (job.runner === 'bridge') return enqueueBridgeJob(next, agent, sessions, redact);
  if (job.runner === 'file') {
    const workspace = useStore.getState().workspace;
    if (!workspace) throw new Error(i18n.t('errors.needWorkspace'));
    return createFileJob(workspace, job.type, sessions, redact);
  }

  try {
    if (job.type === 'recommend-skills') {
      const r = await recommendSkills(sessions);
      const done = { ...next, state: 'done' as const, finishedAt: Date.now(), skills: r.skills, notes: r.notes, agent: `${useStore.getState().settings.provider}:${r.model}` };
      await saveJob(done);
      return done;
    }
    let n = 0;
    for (const session of sessions) {
      if (job.type === 'judge') useStore.getState().addEval(session.id, await judgeSession(session));
      else {
        const r = job.type === 'summarize' ? await summarizeSession(session) : await optimizeSession(session);
        useStore.getState().addInsight(session.id, { id: `ins_${Date.now()}_${n}`, createdAt: Date.now(), source: `${useStore.getState().settings.provider}:${r.model}`, kind: job.type === 'summarize' ? 'Summary' : 'Optimization', markdown: r.markdown });
      }
      n++;
    }
    const done = { ...next, state: 'done' as const, finishedAt: Date.now(), message: `${n}`, agent: useStore.getState().settings.provider };
    await saveJob(done);
    return done;
  } catch (e: any) {
    const failed = { ...next, state: 'error' as const, finishedAt: Date.now(), message: e?.message ?? String(e) };
    await saveJob(failed);
    return failed;
  }
}

// Bridge work lives outside React so navigating away from Agent Lab does not
// tear down the running job. A single queue also prevents concurrent ACP runs
// from fighting over the same connected agent process.
let bridgeQueue: Promise<void> = Promise.resolve();
const cancelledBridgeJobs = new Set<string>();
const bridgeRequestIds = new Map<string, string>();
/** Bridge jobs queued or running in this page. Reconciliation leaves them to their own runner. */
const activeBridgeJobs = new Set<string>();

async function saveAndReturn(job: JobRecord) {
  await saveJob(job);
  return job;
}

async function executeBridgeJob(job: JobRecord, agent: string, sessions: Session[], redact: RedactOptions): Promise<JobRecord> {
  if (cancelledBridgeJobs.has(job.id)) {
    cancelledBridgeJobs.delete(job.id);
    const cancelled = { ...job, state: 'cancelled' as const, finishedAt: Date.now(), message: i18n.t('jobs.status.cancelledBeforeStart') };
    await saveJob(cancelled);
    return cancelled;
  }
  const running = { ...job, state: 'running' as const, agent, message: i18n.t('jobs.status.working'), liveOutput: '', activity: [] as string[] };
  await saveJob(running);
  let persistChain: Promise<void> = Promise.resolve();
  try {
    if (!bridge.connected) throw new Error(i18n.t('errors.bridgeLostBeforeStart'));
    const input = sessions.map((s) => (Object.values(redact).some(Boolean) ? redactSession(s, redact) : s));
    const prompts = promptsFor(job.type, input);
    const results: Record<string, any> = {};
    let recResult: any;
    let liveOutput = '';
    let activity: string[] = [];
    let lastPersist = 0;
    const outputInstructions = job.type === 'recommend-skills' ? RECOMMEND_ACP_OUTPUT : 'Do not modify any files; answer directly.';
    const fullPrompts = prompts.map((p) => `${systemFor(job.type)}\n\n${outputInstructions}\n\n${p.text}`);
    const onUpdate = (u: any) => {
      const kind = u?.sessionUpdate;
      if (kind === 'agent_message_chunk' && u.content?.type === 'text') liveOutput += u.content.text ?? '';
      if (kind === 'agent_thought_chunk' && u.content?.type === 'text') activity = [...activity, `Thinking: ${u.content.text}`].slice(-80);
      if (kind === 'tool_call' || kind === 'tool_call_update') activity = [...activity, `${kind === 'tool_call' ? 'Tool' : 'Tool update'}: ${u.title ?? u.toolCall?.title ?? u.kind ?? 'working'}`].slice(-80);
      const now = Date.now();
      if (now - lastPersist > 250) {
        lastPersist = now;
        const snapshot = { ...running, message: i18n.t('jobs.status.working'), liveOutput, activity };
        persistChain = persistChain.then(() => saveJob(snapshot));
      }
    };
    if (bridge.runsJobs) {
      // The bridge runs every step itself; if this socket drops, reconcileBridgeJobs() collects the result.
      bridgeRequestIds.set(job.id, job.id);
      await bridge.startJob(agent, job.id, fullPrompts, onUpdate);
      bridgeRequestIds.delete(job.id);
      await persistChain;
      const done = await pollBridgeJob({ ...running, liveOutput, activity });
      // If the status request itself failed, the job stays running and reconcile finishes it later.
      return await saveAndReturn(done);
    }
    // Older bridges: send one step at a time.
    for (let i = 0; i < prompts.length; i++) {
      const p = prompts[i];
      await saveJob({ ...running, message: i18n.t('jobs.status.workingStep', { step: i + 1, total: prompts.length }) });
      const requestId = `${job.id}:${i}`;
      bridgeRequestIds.set(job.id, requestId);
      const r = await bridge.run(agent, fullPrompts[i], onUpdate, requestId);
      bridgeRequestIds.delete(job.id);
      if (job.type === 'recommend-skills') recResult = extractJson(r.text);
      else results[p.sessionId!] = job.type === 'judge' ? extractJson(r.text) : { markdown: r.text };
    }
    await persistChain;
    return await applyResult({ ...running, message: undefined, liveOutput, activity }, { agent: `${agent} (bridge)`, results, result: recResult });
  } catch (e: any) {
    await persistChain;
    bridgeRequestIds.delete(job.id);
    if (cancelledBridgeJobs.delete(job.id)) {
      const cancelled = { ...running, state: 'cancelled' as const, finishedAt: Date.now(), message: i18n.t('jobs.status.cancelled') };
      await saveJob(cancelled);
      return cancelled;
    }
    // The socket dropped mid-run. The bridge keeps the run going, so leave the job running and
    // let reconcileBridgeJobs() collect its result once the connection is back.
    if (e instanceof BridgeError && e.code === 'disconnected') {
      const waiting = { ...running, message: i18n.t('errors.reconnecting') };
      await saveJob(waiting);
      return waiting;
    }
    const failed = { ...running, state: 'error' as const, finishedAt: Date.now(), message: e?.message ?? String(e) };
    await saveJob(failed);
    return failed;
  }
}

/** Queue a local-agent job; its promise and execution survive Lab navigation. */
export function enqueueBridgeJob(job: JobRecord, agent: string, sessions: Session[], redact: RedactOptions): Promise<JobRecord> {
  const queued = { ...job, runner: 'bridge' as const, state: 'waiting' as const, agent, message: i18n.t('jobs.status.queued') };
  activeBridgeJobs.add(job.id);
  const task = bridgeQueue.then(async () => executeBridgeJob(queued, agent, sessions, redact));
  const release = () => void activeBridgeJobs.delete(job.id);
  void task.then(release, release);
  bridgeQueue = task.then(() => undefined, () => undefined);
  void saveJob(queued);
  return task;
}

/** Create and queue a bridge job for actions started from a session view. */
export function enqueueAgentJob(type: JobType, session: Session, agent: string, redact: RedactOptions): Promise<JobRecord> {
  const job: JobRecord = {
    id: newJobId(type),
    type,
    createdAt: Date.now(),
    sessionIds: [session.id],
    runner: 'bridge',
    state: 'waiting',
  };
  return enqueueBridgeJob(job, agent, [session], redact);
}

export async function cancelBridgeJob(id: string): Promise<JobRecord | null> {
  const jobs = await loadJobs();
  const job = jobs.find((j) => j.id === id);
  if (!job || job.runner !== 'bridge' || (job.state !== 'waiting' && job.state !== 'running')) return job ?? null;
  cancelledBridgeJobs.add(id);
  // After a reload the in-memory request map is gone, but the bridge still
  // owns the run under the deterministic first-request id.
  const requestId = bridgeRequestIds.get(id) ?? (job.state === 'running' ? `${id}:0` : undefined);
  if (requestId) bridge.cancel(requestId);
  const cancelled = { ...job, state: 'cancelled' as const, finishedAt: Date.now(), message: requestId ? i18n.t('jobs.status.cancelling') : i18n.t('jobs.status.cancelledBeforeStart') };
  await saveJob(cancelled);
  return cancelled;
}

/**
 * Ask the bridge for a bridge-owned job and bring the stored record up to date.
 * If the bridge cannot be reached right now, the stored record is returned unchanged.
 */
export async function pollBridgeJob(job: JobRecord): Promise<JobRecord> {
  let status: any;
  try {
    status = await bridge.request({ type: 'job-status', jobId: job.id });
  } catch {
    return job;
  }
  const common = { liveOutput: status.liveOutput ?? job.liveOutput, activity: status.activity ?? job.activity };
  // The bridge restarted and no longer knows this job, so it can never finish.
  if (status.state === 'unknown') return { ...job, ...common, state: 'error', finishedAt: Date.now(), message: i18n.t('errors.restartBridge') };
  if (status.state === 'error') return { ...job, ...common, state: 'error', finishedAt: Date.now(), message: status.message ?? i18n.t('errors.jobFailed') };

  let steps: { state: string; text?: string }[] = Array.isArray(status.steps) ? status.steps : [];
  // A bridge started before per-step results existed reports one run as top-level `text`.
  if (!steps.length && status.state === 'done' && typeof status.text === 'string') steps = [{ state: 'done', text: status.text }];
  const expected = job.type === 'recommend-skills' ? 1 : job.sessionIds.length;
  if (status.state === 'running') return { ...job, ...common, state: 'running', message: i18n.t('jobs.status.working') };
  // Every step the bridge knows about has finished, but the connection dropped before this page
  // sent the remaining steps. Those steps will never run, so the job cannot complete.
  if (steps.length < expected) return { ...job, ...common, state: 'error', finishedAt: Date.now(), message: i18n.t('errors.restartBridge') };

  // Every step finished: rebuild the same result shape that executeBridgeJob builds.
  try {
    const results: Record<string, any> = {};
    let recResult: any;
    if (job.type === 'recommend-skills') recResult = extractJson(steps[0].text ?? '');
    else steps.forEach((s, i) => (results[job.sessionIds[i]] = job.type === 'judge' ? extractJson(s.text ?? '') : { markdown: s.text ?? '' }));
    return await applyResult({ ...job, ...common, state: 'running' }, { agent: `${job.agent ?? 'agent'} (bridge)`, results, result: recResult });
  } catch (e: any) {
    return { ...job, ...common, state: 'error', finishedAt: Date.now(), message: e?.message ?? String(e) };
  }
}

/**
 * Bring stored bridge jobs up to date after a reload or reconnect. Jobs that this page is
 * still running are skipped, because their own runner will save their result.
 */
let reconcileTimer: ReturnType<typeof setTimeout> | undefined;
export async function reconcileBridgeJobs() {
  clearTimeout(reconcileTimer);
  if (!bridge.connected) return;
  let pending = false;
  for (const job of await loadJobs()) {
    if (job.runner !== 'bridge' || (job.state !== 'running' && job.state !== 'waiting')) continue;
    if (activeBridgeJobs.has(job.id)) continue;
    const next = await pollBridgeJob(job);
    if (next.state === 'running' || next.state === 'waiting') pending = true;
    if (next.state === job.state && next.message === job.message && next.liveOutput === job.liveOutput) continue;
    // Re-read before saving: the user may have cancelled the job while the bridge was being asked.
    const fresh = (await loadJobs()).find((j) => j.id === job.id);
    if (fresh && fresh.state === job.state) await saveJob(next);
  }
  // Jobs the bridge is still running finish later; keep checking until they do.
  if (pending) reconcileTimer = setTimeout(() => void reconcileBridgeJobs(), 2000);
}
