/**
 * Normalized session model.
 *
 * Content vocabulary follows the Agent Client Protocol (ACP) session/update
 * notifications (user message, agent message, agent thought, tool_call with an
 * ACP ToolKind, plan). The derived span tree (see spans.ts) follows the
 * OpenTelemetry GenAI semantic conventions (invoke_agent / chat / execute_tool),
 * so sessions can be exported as OTLP and opened in Phoenix, MLflow or Langfuse.
 */

export const SESSION_SCHEMA = 'asa.session/1' as const;

export type AgentId =
  | 'claude-code'
  | 'codex'
  | 'opencode'
  | 'pi'
  | 'copilot-cli'
  | 'vscode-copilot'
  | 'cursor'
  | 'acp'
  | 'unknown';

/** ACP ToolKind values. */
export type ToolKind =
  | 'read'
  | 'edit'
  | 'delete'
  | 'move'
  | 'search'
  | 'execute'
  | 'think'
  | 'fetch'
  | 'switch_mode'
  | 'other';

export interface Usage {
  /** Uncached input tokens. */
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  reasoning?: number;
}

export type ToolStatus = 'pending' | 'in_progress' | 'completed' | 'failed' | 'denied';

export interface FileDiff {
  path: string;
  oldText?: string;
  newText?: string;
  /** Unified patch text if the agent recorded one. */
  patch?: string;
}

interface BaseEvent {
  id: string;
  /** epoch ms */
  ts?: number;
}

export interface UserEvent extends BaseEvent {
  type: 'user';
  text: string;
  images?: number;
  /** Injected / synthetic content (command output, reminders, environment context). */
  meta?: boolean;
}

export interface LlmEvent extends BaseEvent {
  type: 'llm';
  model?: string;
  usage?: Usage;
  /** Cost reported by the agent itself (USD). */
  reportedCost?: number;
  text?: string;
  thinking?: string;
  stopReason?: string;
  /** epoch ms when the response finished, if known */
  end?: number;
}

export interface ToolEvent extends BaseEvent {
  type: 'tool';
  callId: string;
  name: string;
  kind: ToolKind;
  title?: string;
  input?: unknown;
  output?: string;
  status: ToolStatus;
  end?: number;
  exitCode?: number;
  files?: string[];
  diffs?: FileDiff[];
  /** id of LlmEvent that requested this call */
  llmId?: string;
}

export interface CompactionEvent extends BaseEvent {
  type: 'compaction';
  summary?: string;
  tokensBefore?: number;
}

export interface SystemEvent extends BaseEvent {
  type: 'system';
  level: 'info' | 'warn' | 'error';
  text: string;
  subtype?: string;
}

export interface PlanEvent extends BaseEvent {
  type: 'plan';
  entries: { content: string; status: 'pending' | 'in_progress' | 'completed' }[];
}

export interface SubagentEvent extends BaseEvent {
  type: 'subagent';
  title: string;
  agentType?: string;
  /** callId of the tool that spawned the subagent */
  parentCallId?: string;
  events: SessionEvent[];
  end?: number;
}

export type SessionEvent =
  | UserEvent
  | LlmEvent
  | ToolEvent
  | CompactionEvent
  | SystemEvent
  | PlanEvent
  | SubagentEvent;

export interface SessionMeta {
  cwd?: string;
  project?: string;
  gitBranch?: string;
  models: string[];
  agentVersion?: string;
  startedAt?: number;
  endedAt?: number;
  sourcePath?: string;
  /** number of alternate branches (Pi session trees, Claude rewinds) */
  branches?: number;
  [k: string]: unknown;
}

export interface JudgeCriterion {
  id: string;
  score: number; // 1..5
  rationale: string;
  evidence?: string[]; // event ids
}

export interface EvalResult {
  id: string;
  createdAt: number;
  judge: string; // e.g. "claude-code (file bridge)" or "anthropic:claude-..."
  overall: number; // 0..100
  verdict: 'success' | 'partial' | 'failure' | 'unknown';
  summary: string;
  criteria: JudgeCriterion[];
  failureModes: { label: string; severity: 'low' | 'medium' | 'high'; evidence?: string[]; note?: string }[];
  suggestions?: string[];
}

export interface Session {
  schema: typeof SESSION_SCHEMA;
  id: string;
  agent: AgentId;
  title: string;
  meta: SessionMeta;
  events: SessionEvent[];
  evals?: EvalResult[];
  /** free-form AI insights (summary / optimisation notes) */
  insights?: { id: string; createdAt: number; source: string; kind: string; markdown: string }[];
}

export const AGENTS: { id: AgentId; name: string; short: string }[] = [
  { id: 'claude-code', name: 'Claude Code', short: 'Claude' },
  { id: 'codex', name: 'OpenAI Codex CLI', short: 'Codex' },
  { id: 'opencode', name: 'OpenCode', short: 'OpenCode' },
  { id: 'pi', name: 'Pi coding agent', short: 'Pi' },
  { id: 'copilot-cli', name: 'GitHub Copilot CLI', short: 'Copilot CLI' },
  { id: 'vscode-copilot', name: 'VS Code Copilot Chat', short: 'VS Code' },
  { id: 'cursor', name: 'Cursor / Grok Build', short: 'Cursor/Grok' },
  { id: 'acp', name: 'ACP recording', short: 'ACP' },
];

export function agentName(id: AgentId): string {
  return AGENTS.find((a) => a.id === id)?.name ?? 'Unknown agent';
}

export function emptyUsage(): Usage {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 };
}

export function addUsage(a: Usage, b?: Usage): Usage {
  if (!b) return a;
  return {
    input: a.input + (b.input || 0),
    output: a.output + (b.output || 0),
    cacheRead: a.cacheRead + (b.cacheRead || 0),
    cacheWrite: a.cacheWrite + (b.cacheWrite || 0),
    reasoning: (a.reasoning || 0) + (b.reasoning || 0),
  };
}

export function totalTokens(u?: Usage): number {
  if (!u) return 0;
  return u.input + u.output + u.cacheRead + u.cacheWrite;
}

/** Depth-first iteration over events, including subagent events. */
export function* walkEvents(
  events: SessionEvent[],
  depth = 0,
): Generator<{ ev: SessionEvent; depth: number }> {
  for (const ev of events) {
    yield { ev, depth };
    if (ev.type === 'subagent') yield* walkEvents(ev.events, depth + 1);
  }
}
