/**
 * File-bridge job protocol shared by the web app, the shipped Skills and the local bridge.
 *
 *   <workspace>/.asa/jobs/<jobId>/job.json            written by the app
 *   <workspace>/.asa/jobs/<jobId>/input/<n>.asa.json  normalized sessions (redacted per user choice)
 *   <workspace>/.asa/jobs/<jobId>/prompt.md           ready-to-run instructions (system + user prompt)
 *   <workspace>/.asa/jobs/<jobId>/output/result.json  written by the agent
 *   <workspace>/.asa/jobs/<jobId>/output/status.json  optional progress {state, message}
 */
export type JobType = 'judge' | 'summarize' | 'optimize' | 'recommend-skills';

export interface JobSpec {
  schema: 'asa.job/1';
  id: string;
  type: JobType;
  createdAt: number;
  sessionIds: string[];
  inputFiles: string[];
  /** where the agent must write its answer */
  output: string;
  /** JSON schema the result must satisfy (judge / recommend-skills), or "markdown" */
  resultFormat: 'json' | 'markdown';
  resultSchema?: unknown;
  systemPrompt: string;
}

export interface JobResultEnvelope {
  schema?: 'asa.result/1';
  jobId?: string;
  type?: JobType;
  /** judge: per-session result keyed by session id; others: single result */
  results?: Record<string, unknown>;
  result?: unknown;
  markdown?: string;
  agent?: string;
  model?: string;
  finishedAt?: number;
}

export const JOB_DIR = '.asa/jobs';

export function newJobId(type: JobType): string {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  return `${stamp}-${type}`;
}

export interface CliCommand {
  agent: string;
  label: string;
  command: string;
  note?: string;
}

/** One-liners the user copies into a terminal opened in the workspace folder. */
export function jobCommands(jobId: string): CliCommand[] {
  const ask = `Run the asa-run-job skill for job ${jobId}: read .asa/jobs/${jobId}/job.json and follow it exactly.`;
  return [
    { agent: 'claude-code', label: 'Claude Code', command: `claude -p "/asa-run-job ${jobId}" --allowedTools "Read,Write,Glob,Grep"` },
    { agent: 'codex', label: 'Codex CLI', command: `codex exec --full-auto "${ask}"` },
    { agent: 'opencode', label: 'OpenCode', command: `opencode run "${ask}"` },
    { agent: 'pi', label: 'Pi', command: `pi -p "${ask}"` },
    { agent: 'copilot-cli', label: 'Copilot CLI', command: `copilot -p "${ask}" --allow-all-tools` },
    { agent: 'gemini', label: 'Gemini CLI', command: `gemini -p "${ask}" --yolo` },
  ];
}
