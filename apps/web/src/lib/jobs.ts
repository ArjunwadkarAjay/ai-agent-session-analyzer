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

export interface JobRecord {
  id: string;
  type: JobType;
  createdAt: number;
  sessionIds: string[];
  runner: 'file' | 'bridge' | 'api';
  state: 'waiting' | 'running' | 'done' | 'error';
  message?: string;
  finishedAt?: number;
  agent?: string;
  skills?: RecommendedSkill[];
  notes?: string;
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
      return { ...job, state: 'error', message: `Could not parse result.json: ${e.message}` };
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
  const done: JobRecord = { ...job, state: n ? 'done' : 'error', finishedAt: Date.now(), agent: judge, message: n ? `${n} result(s) imported` : 'Result file had no results for the job sessions' };
  await saveJob(done);
  return done;
}

export async function loadJobs(): Promise<JobRecord[]> {
  return (await kvGet<JobRecord[]>('jobs')) ?? [];
}

export async function saveJob(job: JobRecord) {
  const jobs = await loadJobs();
  const i = jobs.findIndex((j) => j.id === job.id);
  if (i >= 0) jobs[i] = job;
  else jobs.unshift(job);
  await kvSet('jobs', jobs.slice(0, 50));
}
