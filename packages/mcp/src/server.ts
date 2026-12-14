/**
 * The analyzer as an MCP server: read-only tools over local agent sessions, plus the default
 * analysis skills as prompts, resources and a tool. Built from three independent parts:
 * the protocol (protocol.ts), the session store (sessions.ts) and the skills (skills.ts).
 */
import { computeMetrics, liveChecks, redactSession, sameProject, sessionReport, walkEvents, type Session, type SessionEvent, type SessionMetrics } from '@asa/core';
import { McpServer } from './protocol';
import { MCP_AGENTS, SessionStore, type McpAgent } from './sessions';
import type { Skill } from './skills';

export const SERVER_NAME = 'ai-agent-session-analyzer';
declare const __ASA_MCP_VERSION__: string | undefined;
export const SERVER_VERSION = typeof __ASA_MCP_VERSION__ !== 'undefined' && __ASA_MCP_VERSION__ ? __ASA_MCP_VERSION__ : '0.0.0-dev';

export interface ServerOptions {
  store: SessionStore;
  skills: Skill[];
  /** folder treated as "this project" for current-session tools (default: the process's cwd) */
  cwd?: string;
  /** mask secrets, e-mails and home paths in any session text returned (default true) */
  redact?: boolean;
}

export const INSTRUCTIONS = `Read-only tools over the coding-agent sessions stored on this computer (Claude Code, Codex, Pi, Copilot CLI, ACP recordings), plus the analyzer's default skills.
When to use them:
- After the same command fails twice, or before you say the work is done, call current_session_checks: it flags repeated failures and code edits with no test or build run after them, with the event IDs.
- To learn from earlier work in this project, call list_sessions with project, then session_report or session_checks on the ones that matter.
- To evaluate, summarize or optimize a session, or to draft a skill from several sessions, load the matching skill with get_skill (or the prompt of the same name) and follow it, reading the session with session_metrics and get_events.
Nothing here changes the agent or any file.`;

const MAX_TEXT = 2000;
const clip = (s: unknown, n = MAX_TEXT) => {
  if (s == null) return undefined;
  const t = typeof s === 'string' ? s : JSON.stringify(s);
  return t.length > n ? t.slice(0, n) + `… [${t.length - n} more chars]` : t;
};

function summary(s: Session, m?: SessionMetrics) {
  m ??= computeMetrics(s);
  return {
    id: s.id,
    agent: s.agent,
    title: s.title,
    project: s.meta.project ?? s.meta.cwd,
    gitBranch: s.meta.gitBranch,
    startedAt: s.meta.startedAt ? new Date(s.meta.startedAt).toISOString() : undefined,
    endedAt: s.meta.endedAt ? new Date(s.meta.endedAt).toISOString() : undefined,
    prompts: m.userPrompts,
    toolCalls: m.toolCalls,
    toolErrors: m.toolErrors,
    score: m.scores.overall,
  };
}

function metricsView(m: SessionMetrics) {
  const { toolsByName, editChurn, filesRead, filesEdited, loops, ...rest } = m;
  return {
    ...rest,
    topTools: Object.entries(toolsByName)
      .sort((a, b) => b[1].calls - a[1].calls)
      .slice(0, 15)
      .map(([name, v]) => ({ name, ...v })),
    filesEdited: filesEdited.slice(0, 50),
    filesReadCount: filesRead.length,
    editChurn: editChurn.slice(0, 10),
    loops: loops.slice(0, 10).map((l) => ({ tool: l.tool, count: l.count, eventIds: l.eventIds.slice(0, 20), files: l.files })),
  };
}

function eventView(ev: SessionEvent, depth: number) {
  const base = { id: ev.id, type: ev.type, depth, ts: ev.ts ? new Date(ev.ts).toISOString() : undefined };
  switch (ev.type) {
    case 'user':
      return { ...base, text: clip(ev.text), meta: ev.meta };
    case 'llm':
      return { ...base, model: ev.model, text: clip(ev.text), stopReason: ev.stopReason };
    case 'tool':
      return { ...base, name: ev.name, kind: ev.kind, status: ev.status, exitCode: ev.exitCode, files: ev.files, input: clip(ev.input, 800), output: clip(ev.output) };
    case 'system':
      return { ...base, level: ev.level, text: clip(ev.text, 500) };
    case 'compaction':
      return { ...base, summary: clip(ev.summary, 500) };
    case 'plan':
      return { ...base, entries: ev.entries };
    case 'subagent':
      return { ...base, title: ev.title, events: ev.events.length };
  }
}

const agentProp = { type: 'string', enum: [...MCP_AGENTS], description: 'Only this agent' };
const sessionProp = { type: 'string', description: 'Session id from list_sessions (or "agent:id")' };

export function createServer(opts: ServerOptions): McpServer {
  const { store, skills } = opts;
  const cwd = opts.cwd ?? process.cwd();
  const redact = opts.redact !== false;
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION, title: 'AI Agent Session Analyzer' }, INSTRUCTIONS);
  const view = (s: Session) => (redact ? redactSession(s, { secrets: true, emails: true, homePaths: true }) : s);
  const need = async (id: string) => {
    const s = await store.get(String(id));
    if (!s) throw new Error(`No session with id ${id}. Call list_sessions to see the available ids.`);
    return s;
  };

  server.tool({
    name: 'list_sessions',
    description: 'List agent sessions stored on this computer, newest first, with a few headline numbers (tool calls, errors, quality score 0-100).',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: {
        agent: agentProp,
        project: { type: 'string', description: 'Only sessions whose working folder contains this text' },
        query: { type: 'string', description: 'Only sessions whose title contains this text (case ignored)' },
        limit: { type: 'number', description: 'Most sessions to return (default 20, max 200)' },
      },
    },
    async handler(a) {
      let list = await store.all(a.agent as McpAgent | undefined);
      if (a.project) list = list.filter((s) => (s.meta.cwd ?? s.meta.project ?? '').includes(String(a.project)));
      if (a.query) list = list.filter((s) => s.title.toLowerCase().includes(String(a.query).toLowerCase()));
      const limit = Math.min(200, Math.max(1, Number(a.limit) || 20));
      return { total: list.length, sessions: list.slice(0, limit).map((s) => summary(view(s))) };
    },
  });

  server.tool({
    name: 'session_metrics',
    description: 'Deterministic metrics for one session: duration, tokens, cost, tool errors, loops, read-before-edit, verification after the last edit, unverified "tests pass" claims, and the quality scores.',
    readOnly: true,
    inputSchema: { type: 'object', properties: { session_id: sessionProp }, required: ['session_id'] },
    async handler(a) {
      const v = view(await need(a.session_id));
      return { session: summary(v), metrics: metricsView(computeMetrics(v)) };
    },
  });

  server.tool({
    name: 'session_checks',
    description: 'Run the live checks on a finished session: repeated failure (the same call failed 3+ times) and unverified edits (code edited with no test or build run after it). Each finding lists its event IDs.',
    readOnly: true,
    inputSchema: { type: 'object', properties: { session_id: sessionProp }, required: ['session_id'] },
    async handler(a) {
      const s = await need(a.session_id);
      const v = view(s);
      return { session: summary(v), ...liveChecks(v, { ended: true }) };
    },
  });

  server.tool({
    name: 'current_session_checks',
    description: 'Check the Claude Code session running in this project right now (the newest transcript for the folder): repeated failures, edits since the last test or build, and findings with event IDs. Call it before reporting work as done.',
    readOnly: true,
    inputSchema: { type: 'object', properties: { cwd: { type: 'string', description: 'Project folder (default: the folder the server runs in)' } } },
    async handler(a) {
      const s = await store.currentClaude(String(a.cwd ?? cwd));
      if (!s) throw new Error(`No Claude Code session found for ${a.cwd ?? cwd}.`);
      const v = view(s);
      return { session: summary(v), ...liveChecks(v) };
    },
  });

  server.tool({
    name: 'session_report',
    description: 'End-of-session report: the findings for this session, and an instruction line for CLAUDE.md/AGENTS.md only when the same check fired in at least min_sessions sessions of the same project. Suggestions are for a person to review; nothing is applied.',
    readOnly: true,
    inputSchema: { type: 'object', properties: { session_id: sessionProp, min_sessions: { type: 'number', description: 'Sessions a check must fire in (default 3)' } }, required: ['session_id'] },
    async handler(a) {
      const s = await need(a.session_id);
      const history = (await store.all()).filter((h) => sameProject(h, s)).map(view);
      return sessionReport(view(s), history, { minSessions: Number(a.min_sessions) || undefined });
    },
  });

  server.tool({
    name: 'get_events',
    description: 'Read events of a session (user prompts, model replies, tool calls with inputs and outputs), clipped to 2000 characters per field. Give event_ids to read the evidence of a finding, or offset/limit to page through.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: {
        session_id: sessionProp,
        event_ids: { type: 'array', items: { type: 'string' }, description: 'Only these events' },
        types: { type: 'array', items: { type: 'string', enum: ['user', 'llm', 'tool', 'system', 'compaction', 'plan', 'subagent'] }, description: 'Only these event types' },
        offset: { type: 'number', description: 'Skip this many events (default 0)' },
        limit: { type: 'number', description: 'Most events to return (default 50, max 200)' },
      },
      required: ['session_id'],
    },
    async handler(a) {
      const s = view(await need(a.session_id));
      let evs = [...walkEvents(s.events)];
      if (Array.isArray(a.event_ids) && a.event_ids.length) {
        const want = new Set(a.event_ids.map(String));
        evs = evs.filter(({ ev }) => want.has(ev.id));
      }
      if (Array.isArray(a.types) && a.types.length) evs = evs.filter(({ ev }) => a.types.includes(ev.type));
      const offset = Math.max(0, Number(a.offset) || 0);
      const limit = Math.min(200, Math.max(1, Number(a.limit) || 50));
      return { total: evs.length, offset, events: evs.slice(offset, offset + limit).map(({ ev, depth }) => eventView(ev, depth)) };
    },
  });

  // ---- default skills: a tool (works with every client), prompts and resources ----
  server.tool({
    name: 'list_skills',
    description: "List the analyzer's skills (judge, summarize, optimize, recommend skills, run a job) with their descriptions.",
    readOnly: true,
    inputSchema: { type: 'object', properties: {} },
    handler: () => ({ skills: skills.map(({ name, description, source }) => ({ name, description, source })) }),
  });
  server.tool({
    name: 'get_skill',
    description: 'Get the full instructions (SKILL.md) of one analyzer skill, to follow it.',
    readOnly: true,
    inputSchema: { type: 'object', properties: { name: { type: 'string', enum: skills.map((s) => s.name) } }, required: ['name'] },
    handler(a) {
      const s = skills.find((x) => x.name === a.name);
      if (!s) throw new Error(`Unknown skill ${a.name}. Available: ${skills.map((x) => x.name).join(', ')}`);
      return s.content;
    },
  });
  for (const s of skills) {
    server.prompt({
      name: s.name,
      description: s.description,
      arguments: [{ name: 'session_id', description: 'Session to work on (from list_sessions); optional', required: false }],
      get: (args) => ({
        description: s.description,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: args.session_id
                ? `${s.body}\n\n---\nWork on session ${args.session_id}. Read it with the session_metrics and get_events tools of the ai-agent-session-analyzer MCP server instead of an exported file.`
                : s.body,
            },
          },
        ],
      }),
    });
    server.resource({ uri: `skill://${s.name}/SKILL.md`, name: s.name, description: s.description, mimeType: 'text/markdown', read: () => s.content });
  }
  return server;
}
