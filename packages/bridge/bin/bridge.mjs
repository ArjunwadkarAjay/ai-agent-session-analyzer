#!/usr/bin/env node
// @ai-agent-session-analyzer/bridge: optional localhost helper for AI Agent Session Analyzer.
//  - runs your coding agent (Claude Code, Codex, OpenCode, …) over the Agent Client Protocol (ACP)
//    for the in-app assistant and for batch analysis jobs
//  - agents run in the folder you start the bridge from, so project-local skills are visible
//  - serves session files from the default agent folders (incl. ones browsers can't pick)
//  - records every ACP exchange to ~/.asa/acp-recordings/*.acp.jsonl (importable in the app)
//  - tails append-only agent transcripts for the app's Live page (read-only, observe-only)
//
// Run it from npm:     npx -y @ai-agent-session-analyzer/bridge
// From source (unreleased changes):  npx -y github:ArjunwadkarAjay/ai-agent-session-analyzer
import { WebSocketServer } from 'ws';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { runPrompt, AcpChat } from '../lib/acp.mjs';
import { pairingUrl } from '../lib/pairing.mjs';
import { exportCursorSessions } from '../lib/cursor.mjs';
import { VERSION } from '../lib/version.mjs';
import { AgentLiveWatch, ClaudeLiveWatch, claudeProjectSlug, listClaudeSessions } from '../lib/tail.mjs';

const PROTOCOL = 5; // 4: Claude live reading; 5: append-only agent transcript live reading
const DEFAULT_APP = 'https://arjunwadkarajay.github.io/ai-agent-session-analyzer/#/lab';
const SKILLS_REPO = 'ArjunwadkarAjay/ai-agent-session-analyzer';

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`@ai-agent-session-analyzer/bridge ${VERSION}

Usage: npx -y @ai-agent-session-analyzer/bridge [options]

Start it from your project folder: your agent runs there, so skills installed
for that project (.claude/skills, .agents/skills) are visible to it.

Options:
  --cwd <dir>        Folder the agent runs in (default: the current folder)
  --port <n>         WebSocket port (default 47321)
  --token <t>        Pairing token (default: random)
  --app <url>        App URL used for the pairing link (default ${DEFAULT_APP})
  --origin <a,b>     Extra allowed browser origins ('*' allows any)
  --open             Open the pairing link in the browser right away
                     (by default it is only printed; press o + Enter to open it)
  --no-record        Do not record ACP transcripts

Environment overrides for agent commands (space separated):
  ASA_ACP_CLAUDE_CODE, ASA_ACP_CODEX, ASA_ACP_OPENCODE, ASA_ACP_GEMINI, ASA_ACP_PI, ASA_ACP_COPILOT_CLI`);
  process.exit(0);
}

const PORT = Number(flag('port', process.env.ASA_BRIDGE_PORT ?? 47321));
const TOKEN = flag('token', process.env.ASA_BRIDGE_TOKEN ?? crypto.randomBytes(12).toString('base64url'));
const APP = flag('app', process.env.ASA_APP_URL ?? DEFAULT_APP);
const EXTRA_ORIGINS = (flag('origin', process.env.ASA_BRIDGE_ORIGINS ?? '') || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
const RECORD = !args.includes('--no-record');
// The pairing link is printed, not opened, unless --open is given. Press o + Enter to open it.
// (--no-open is still accepted for older scripts; it is now the default.)
const OPEN = args.includes('--open') && !args.includes('--no-open') && !process.env.CI;
const CWD = path.resolve(flag('cwd', process.cwd()));
const HOME = process.env.ASA_HOME ?? os.homedir();
const REC_DIR = path.join(HOME, '.asa', 'acp-recordings');

function bridgeLog(message) {
  console.log(`[bridge] ${message}`);
}

function acpLog(agent, requestId, event, details = {}) {
  const suffix = details.method ? ` ${details.method}` : '';
  if (event === 'process_started') return bridgeLog(`${agent.name} [${requestId}] process started (pid ${details.pid ?? '?'})`);
  if (event === 'process_exited') return bridgeLog(`${agent.name} [${requestId}] process exited (${details.code ?? 'unknown'})`);
  if (event === 'process_error') return bridgeLog(`${agent.name} [${requestId}] process error: ${details.message}`);
  if (event === 'permission_request') return bridgeLog(`${agent.name} [${requestId}] permission requested → ${details.decision}`);
  if (event === 'message_sent' && details.method) return bridgeLog(`${agent.name} [${requestId}] ACP →${suffix}`);
  if (event === 'message_received' && details.method && details.method !== 'session/update') return bridgeLog(`${agent.name} [${requestId}] ACP ←${suffix}`);
}

function acpStderr(agent, requestId, text) {
  for (const line of String(text).split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) bridgeLog(`${agent.name} [${requestId}] stderr: ${line}`);
}

function logUpdate(agent, requestId, update) {
  if (!update?.sessionUpdate) return;
  const kind = update.sessionUpdate;
  if (kind === 'tool_call' || kind === 'tool_call_update') {
    const title = update.title ?? update.toolCall?.title ?? update.kind ?? 'tool';
    const status = update.status ?? update.toolCall?.status;
    return bridgeLog(`${agent.name} [${requestId}] ${kind}: ${title}${status ? ` (${status})` : ''}`);
  }
  if (kind === 'agent_thought_chunk' || kind === 'agent_message_chunk') {
    const chars = update.content?.type === 'text' ? update.content.text?.length ?? 0 : 0;
    return bridgeLog(`${agent.name} [${requestId}] ${kind.replace(/_chunk$/, '')}: ${chars} chars`);
  }
  bridgeLog(`${agent.name} [${requestId}] ${kind}`);
}

if (!fs.existsSync(CWD) || !fs.statSync(CWD).isDirectory()) {
  console.error(`--cwd ${CWD} is not a folder`);
  process.exit(1);
}

/* ───────── allowed browser origins ───────── */
const appOrigin = (() => {
  try {
    return new URL(APP).origin;
  } catch {
    return '';
  }
})();
function originAllowed(origin) {
  if (!origin) return true; // non-browser local client (still needs the token)
  if (EXTRA_ORIGINS.includes('*') || EXTRA_ORIGINS.includes(origin)) return true;
  if (origin === appOrigin || origin === new URL(DEFAULT_APP).origin) return true;
  try {
    const u = new URL(origin);
    return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}

/* ───────── agents ───────── */
/** ACP adapters for each agent. Commands can be overridden with env vars. */
const AGENTS = [
  { id: 'claude-code', name: 'Claude Code', probe: 'claude', command: ['npx', '-y', '@agentclientprotocol/claude-agent-acp'] },
  { id: 'codex', name: 'Codex CLI', probe: 'codex', command: ['npx', '-y', '@agentclientprotocol/codex-acp'] },
  { id: 'opencode', name: 'OpenCode', probe: 'opencode', command: ['opencode', 'acp'] },
  { id: 'gemini', name: 'Gemini CLI', probe: 'gemini', command: ['gemini', '--experimental-acp'] },
  { id: 'copilot-cli', name: 'Copilot CLI', probe: 'copilot', command: ['copilot', '--acp'] },
  { id: 'pi', name: 'Pi', probe: 'pi', command: ['npx', '-y', 'pi-acp'] },
  // Cursor's CLI speaks ACP natively (`agent acp`). Its installer adds both `cursor-agent` and the
  // generic `agent`; prefer the unambiguous name when it is on PATH.
  { id: 'cursor', name: 'Cursor CLI', probe: ['cursor-agent', 'agent'], command: (bin) => [bin, 'acp'] },
].map((a) => {
  const env = process.env[`ASA_ACP_${a.id.toUpperCase().replace(/-/g, '_')}`];
  const probes = [a.probe].flat();
  const bin = probes.find(which) ?? probes[0];
  const command = typeof a.command === 'function' ? a.command(bin) : a.command;
  return { ...a, probe: bin, command: env ? env.split(' ').filter(Boolean) : command, overridden: !!env };
});

function which(bin) {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [bin], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}
const agentList = () => AGENTS.map((a) => ({ id: a.id, name: a.name, available: a.overridden || which(a.probe), command: a.command.join(' ') }));

/* ───────── skills visibility ─────────
 * Mirrors where `npx skills add` installs for each agent (project vs global, -g).
 * Project skills are only visible when the agent runs in that project folder. */
const SKILL_DIRS = {
  'claude-code': { project: ['.claude/skills'], global: ['.claude/skills'] },
  codex: { project: ['.agents/skills'], global: ['.agents/skills', '.codex/skills'] },
  opencode: { project: ['.agents/skills', '.opencode/skills', '.claude/skills'], global: ['.config/opencode/skills', '.claude/skills'] },
  gemini: { project: ['.agents/skills', '.gemini/skills'], global: ['.gemini/skills'] },
  'copilot-cli': { project: ['.agents/skills', '.github/skills'], global: ['.copilot/skills'] },
  pi: { project: ['.agents/skills', '.pi/skills'], global: ['.agents/skills', '.pi/agent/skills'] },
  cursor: { project: ['.agents/skills', '.cursor/skills', '.claude/skills'], global: ['.cursor/skills', '.claude/skills'] },
};
const MARKER = 'asa-run-job';

/** Folders from cwd up to the git root (agents treat these as the project). */
function projectDirs(cwd) {
  const out = [];
  let dir = cwd;
  for (let i = 0; i < 12; i++) {
    out.push(dir);
    if (fs.existsSync(path.join(dir, '.git')) || dir === HOME) break;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return out;
}

function detectSkills(cwd = CWD) {
  const has = (p) => fs.existsSync(path.join(p, MARKER, 'SKILL.md'));
  const result = {};
  const dirs = projectDirs(cwd);
  for (const [agent, d] of Object.entries(SKILL_DIRS)) {
    let project = null;
    for (const base of dirs) {
      project = d.project.map((rel) => path.join(base, rel)).find(has) ?? null;
      if (project) break;
    }
    const global = d.global.map((rel) => path.join(HOME, rel)).find(has) ?? null;
    result[agent] = { project, global, visible: !!(project || global) };
  }
  return result;
}

/* ───────── session folders ───────── */
const appData = process.env.APPDATA ?? path.join(HOME, 'AppData', 'Roaming');
const codeUser = process.platform === 'darwin' ? path.join(HOME, 'Library/Application Support/Code/User') : process.platform === 'win32' ? path.join(appData, 'Code', 'User') : path.join(HOME, '.config/Code/User');
/** Folders the bridge is allowed to read from (never anything else). */
const SESSION_ROOTS = {
  'claude-code': [path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(HOME, '.claude'), 'projects')],
  codex: [path.join(process.env.CODEX_HOME ?? path.join(HOME, '.codex'), 'sessions'), path.join(process.env.CODEX_HOME ?? path.join(HOME, '.codex'), 'archived_sessions')],
  opencode: [path.join(process.env.XDG_DATA_HOME ?? path.join(HOME, '.local', 'share'), 'opencode')],
  pi: [path.join(process.env.PI_CODING_AGENT_DIR ?? path.join(HOME, '.pi', 'agent'), 'sessions')],
  'copilot-cli': [path.join(process.env.COPILOT_HOME ?? path.join(HOME, '.copilot'), 'session-state')],
  'vscode-copilot': [path.join(codeUser, 'workspaceStorage'), path.join(codeUser, 'globalStorage', 'emptyWindowChatSessions')],
  acp: [REC_DIR],
};
const ACCEPT = {
  'claude-code': (p) => p.endsWith('.jsonl'),
  codex: (p) => p.endsWith('.jsonl'),
  opencode: (p) => /opencode\.db(-wal)?$/.test(p) || /[\\/]storage[\\/](session|message|part)[\\/].*\.json$/.test(p),
  pi: (p) => p.endsWith('.jsonl'),
  'copilot-cli': (p) => p.endsWith('.jsonl'),
  'vscode-copilot': (p) => /[\\/](chatSessions|emptyWindowChatSessions)[\\/][^\\/]+\.jsonl?$/.test(p),
  acp: (p) => p.endsWith('.acp.jsonl'),
};
// Live tailing requires an append-only transcript. OpenCode's SQLite/JSON storage
// needs a separate reader, so it remains importable but is not offered as live yet.
const LIVE_TAIL_ACCEPT = {
  codex: (p) => p.endsWith('.jsonl'),
  pi: (p) => p.endsWith('.jsonl'),
  'copilot-cli': (p) => p.endsWith('.jsonl'),
  'vscode-copilot': (p) => /[\\/](?:chatSessions|emptyWindowChatSessions)[\\/][^\\/]+\.jsonl$/.test(p),
  acp: (p) => p.endsWith('.acp.jsonl'),
};
const SKIP = new Set(['node_modules', '.git', 'snapshot', 'bin', 'log', 'cache', 'tool-output']);
const MAX_TOTAL = 400 * 1024 * 1024;

function collect(agent) {
  const out = [];
  let total = 0;
  for (const root of SESSION_ROOTS[agent] ?? []) {
    const base = path.basename(root);
    const walk = (dir, depth) => {
      if (depth > 8) return;
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (!SKIP.has(e.name)) walk(full, depth + 1);
        } else if (ACCEPT[agent](full)) {
          const size = fs.statSync(full).size;
          if (total + size > MAX_TOTAL) continue;
          total += size;
          out.push({ path: path.posix.join(base, path.relative(root, full).split(path.sep).join('/')), b64: fs.readFileSync(full).toString('base64') });
        }
      }
    };
    walk(root, 0);
  }
  return out;
}

function liveRel(root, file) {
  return path.posix.join(path.basename(root), path.relative(root, file).split(path.sep).join('/'));
}

function listAppendOnlySessions(agent, limit = 30) {
  const accepts = LIVE_TAIL_ACCEPT[agent];
  if (!accepts) return [];
  const out = [];
  for (const root of SESSION_ROOTS[agent] ?? []) {
    const walk = (dir, depth) => {
      if (depth > 8) return;
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full, depth + 1);
        else if (e.isFile() && accepts(full)) {
          try {
            const st = fs.statSync(full);
            out.push({ path: liveRel(root, full), project: path.basename(path.dirname(full)), sessionId: path.basename(full).replace(/\.(?:acp\.)?jsonl$/, ''), mtime: st.mtimeMs, size: st.size });
          } catch { /* file disappeared while listing */ }
        }
      }
    };
    walk(root, 0);
  }
  return out.sort((a, b) => b.mtime - a.mtime).slice(0, limit);
}

function resolveLivePath(agent, rel) {
  const roots = SESSION_ROOTS[agent] ?? [];
  for (const root of roots) {
    const prefix = `${path.basename(root)}/`;
    if (!String(rel).startsWith(prefix)) continue;
    const tail = String(rel).slice(prefix.length);
    if (!tail || tail.split(/[\\/]/).some((part) => !part || part === '.' || part === '..')) return null;
    const full = path.resolve(root, tail);
    if (!full.startsWith(path.resolve(root) + path.sep)) return null;
    return full;
  }
  return null;
}

function recorder(agentId) {
  if (!RECORD) return null;
  fs.mkdirSync(REC_DIR, { recursive: true });
  return fs.createWriteStream(path.join(REC_DIR, `${new Date().toISOString().replace(/[:.]/g, '-')}-${agentId}.acp.jsonl`));
}

/* ───────── server ───────── */
// Batch runs are owned by the bridge, not by a browser tab. Keep their
// controller and result after a WebSocket disconnect so a page reload can
// reconnect and recover the result instead of cancelling the ACP process.
// A job holds one step per ACP request (one per session, or one for recommend-skills), so a
// reloaded page can recover every step's result. Steps are kept in memory until the bridge exits.
const jobRuns = new Map(); // job id → { ac, liveOutput, activity, steps: [{ requestId, state, text?, stopReason?, message? }] }

/** Run every step of a batch job inside the bridge, so a dropped socket never leaves steps unsent.
 * Calling it again for a known job just returns that job, so a client can safely re-send it. */
function startJob(agent, jobId, prompts) {
  let job = jobRuns.get(jobId);
  if (!job) {
    job = { ac: null, liveOutput: '', activity: [], steps: [] };
    jobRuns.set(jobId, job);
  }
  if (job.promise) return job;
  job.subs = new Map(); // send fn → request id of the socket watching this job
  const emit = (m) => { for (const [send, id] of job.subs) send({ ...m, id }); };
  job.promise = (async () => {
    for (let i = 0; i < prompts.length; i++) {
      if (!job.ac || job.ac.signal.aborted) job.ac = new AbortController();
      const requestId = `${jobId}:${i}`;
      const step = { requestId, state: 'running' };
      job.steps.push(step);
      const rec = recorder(agent.id);
      const startedAt = Date.now();
      bridgeLog(`▶ ${agent.name}: job ${requestId} (${prompts[i].length} prompt chars, cwd ${CWD})`);
      try {
        const r = await runPrompt(agent.command, prompts[i], {
          cwd: CWD,
          signal: job.ac.signal,
          onUpdate: (u) => {
            logUpdate(agent, requestId, u);
            if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') job.liveOutput += u.content.text ?? '';
            if (u?.sessionUpdate === 'agent_thought_chunk' && u.content?.type === 'text') job.activity = [...job.activity, `Thinking: ${u.content.text}`].slice(-80);
            if (u?.sessionUpdate === 'tool_call' || u?.sessionUpdate === 'tool_call_update') job.activity = [...job.activity, `${u.sessionUpdate === 'tool_call' ? 'Tool' : 'Tool update'}: ${u.title ?? u.toolCall?.title ?? u.kind ?? 'working'}`].slice(-80);
            emit({ type: 'update', update: u });
          },
          onMessage: (dir, m) => rec?.write(JSON.stringify({ ts: new Date().toISOString(), dir, message: m }) + '\n'),
          onStderr: (text) => acpStderr(agent, requestId, text),
          onLog: (event, details) => acpLog(agent, requestId, event, details),
        });
        step.state = 'done';
        step.text = r.text;
        step.stopReason = r.stopReason;
        bridgeLog(`✓ ${agent.name}: job ${requestId} done (${r.stopReason ?? 'end'}, ${Date.now() - startedAt}ms, ${r.text.length} response chars)`);
      } catch (e) {
        step.state = 'error';
        step.message = e.message;
        bridgeLog(`✗ ${agent.name}: job ${requestId} failed after ${Date.now() - startedAt}ms: ${e.message}`);
        break; // later steps depend on this run; the job is failed
      } finally {
        rec?.end();
      }
    }
  })();
  return job;
}

function onConnection(ws, req) {
  const origin = req.headers.origin ?? '';
  if (!originAllowed(origin)) {
    console.log(`✗ refused connection from ${origin} (start with --origin ${origin} to allow it)`);
    ws.close(1008, 'origin not allowed');
    return;
  }
  let authed = false;
  const watched = new Set(); // jobs this socket is subscribed to
  const runningChats = new Map(); // chat request id → AbortController
  const chats = new Map(); // chat id → { chat, rec }
  const watches = new Map(); // live-watch request id → ClaudeLiveWatch
  const send = (m) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m));
  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (msg.type === 'hello') {
      const a = Buffer.from(String(msg.token ?? ''));
      const b = Buffer.from(TOKEN);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        send({ type: 'unauthorized' });
        ws.close();
        return;
      }
      authed = true;
      console.log(`✓ app connected from ${origin || 'a local client'}`);
      send({ type: 'ready', version: VERSION, protocol: PROTOCOL, os: process.platform, home: HOME, cwd: CWD, skills: detectSkills(), agents: agentList() });
      return;
    }
    if (!authed) return send({ type: 'unauthorized' });

    if (msg.type === 'skills') {
      send({ type: 'done', id: msg.id, skills: detectSkills() });
      return;
    }

    if (msg.type === 'skill-read' || msg.type === 'skill-write') {
      const dirs = SKILL_DIRS[msg.agent];
      if (!dirs || !['project', 'global'].includes(msg.scope)) return send({ type: 'error', id: msg.id, message: 'Unknown skill target.' });
      const skillName = String(msg.name ?? 'asa-run-job');
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,96}$/.test(skillName) || skillName === '.' || skillName === '..') return send({ type: 'error', id: msg.id, message: 'Invalid skill name.' });
      const candidates = (dirs[msg.scope] ?? []).map((rel) => msg.scope === 'global' ? path.join(HOME, rel) : path.join(CWD, rel));
      const base = candidates.find((p) => fs.existsSync(path.join(p, skillName, 'SKILL.md'))) ?? candidates[0];
      const skillPath = path.join(base, skillName, 'SKILL.md');
      try {
        if (msg.type === 'skill-read') {
          if (!fs.existsSync(skillPath)) return send({ type: 'error', id: msg.id, message: `No asa-run-job skill found in the ${msg.scope} location.` });
          send({ type: 'done', id: msg.id, path: skillPath, content: fs.readFileSync(skillPath, 'utf8') });
        } else {
          if (typeof msg.content !== 'string' || msg.content.length > 1024 * 1024) return send({ type: 'error', id: msg.id, message: 'Skill content is empty or too large.' });
          fs.mkdirSync(path.dirname(skillPath), { recursive: true });
          fs.writeFileSync(skillPath, msg.content, 'utf8');
          send({ type: 'done', id: msg.id, path: skillPath });
        }
      } catch (e) { send({ type: 'error', id: msg.id, message: e.message }); }
      return;
    }

    if (msg.type === 'job-status') {
      const jobId = String(msg.jobId ?? '').replace(/:\d+$/, '');
      const job = jobRuns.get(jobId);
      // "unknown" is a normal answer, not an error: the bridge may have restarted and forgotten the job.
      if (!job) return send({ type: 'done', id: msg.id, jobId, state: 'unknown', steps: [] });
      const failed = job.steps.find((s) => s.state === 'error');
      const state = job.steps.some((s) => s.state === 'running') ? 'running' : failed ? 'error' : 'done';
      send({
        type: 'done',
        id: msg.id,
        jobId,
        state,
        steps: job.steps.map(({ requestId, state: stepState, text, stopReason, message }) => ({ requestId, state: stepState, text, stopReason, message })),
        liveOutput: job.liveOutput,
        activity: job.activity,
        message: failed?.message,
      });
      return;
    }

    if (msg.type === 'ping') return send({ type: 'pong' });

    if (msg.type === 'job-start') {
      const agent = AGENTS.find((a) => a.id === msg.agent);
      if (!agent) return send({ type: 'error', id: msg.id, message: `Unknown agent ${msg.agent}` });
      const prompts = Array.isArray(msg.prompts) ? msg.prompts.map(String) : [];
      if (!prompts.length) return send({ type: 'error', id: msg.id, message: 'No prompts to run.' });
      const jobId = String(msg.jobId);
      const job = startJob(agent, jobId, prompts);
      job.subs.set(send, msg.id);
      watched.add(job);
      await job.promise;
      job.subs.delete(send);
      const failed = job.steps.find((s) => s.state === 'error');
      if (failed) send({ type: 'error', id: msg.id, message: failed.message });
      else send({ type: 'done', id: msg.id, jobId });
      return;
    }

    if (msg.type === 'run') {
      const agent = AGENTS.find((a) => a.id === msg.agent);
      if (!agent) return send({ type: 'error', id: msg.id, message: `Unknown agent ${msg.agent}` });
      const jobId = String(msg.id).replace(/:\d+$/, '');
      let job = jobRuns.get(jobId);
      if (!job) {
        job = { ac: null, liveOutput: '', activity: [], steps: [] };
        jobRuns.set(jobId, job);
      }
      // A cancelled step aborts the job's controller; later steps of the same job get a fresh one.
      if (!job.ac || job.ac.signal.aborted) job.ac = new AbortController();
      const ac = job.ac;
      const step = { requestId: msg.id, state: 'running' };
      job.steps.push(step);
      const run = job;
      const rec = recorder(agent.id);
      const startedAt = Date.now();
      bridgeLog(`▶ ${agent.name}: job ${msg.id} (${String(msg.prompt ?? '').length} prompt chars, cwd ${CWD})`);
      try {
        const r = await runPrompt(agent.command, String(msg.prompt ?? ''), {
          cwd: CWD,
          signal: ac.signal,
          onUpdate: (u) => {
            logUpdate(agent, msg.id, u);
            if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') run.liveOutput += u.content.text ?? '';
            if (u?.sessionUpdate === 'agent_thought_chunk' && u.content?.type === 'text') run.activity = [...run.activity, `Thinking: ${u.content.text}`].slice(-80);
            if (u?.sessionUpdate === 'tool_call' || u?.sessionUpdate === 'tool_call_update') run.activity = [...run.activity, `${u.sessionUpdate === 'tool_call' ? 'Tool' : 'Tool update'}: ${u.title ?? u.toolCall?.title ?? u.kind ?? 'working'}`].slice(-80);
            send({ type: 'update', id: msg.id, update: u });
          },
          onMessage: (dir, m) => rec?.write(JSON.stringify({ ts: new Date().toISOString(), dir, message: m }) + '\n'),
          onStderr: (text) => acpStderr(agent, msg.id, text),
          onLog: (event, details) => acpLog(agent, msg.id, event, details),
        });
        step.state = 'done';
        step.text = r.text;
        step.stopReason = r.stopReason;
        send({ type: 'done', id: msg.id, text: r.text, stopReason: r.stopReason });
        bridgeLog(`✓ ${agent.name}: job ${msg.id} done (${r.stopReason ?? 'end'}, ${Date.now() - startedAt}ms, ${r.text.length} response chars)`);
      } catch (e) {
        step.state = 'error';
        step.message = e.message;
        send({ type: 'error', id: msg.id, message: e.message });
        bridgeLog(`✗ ${agent.name}: job ${msg.id} failed after ${Date.now() - startedAt}ms: ${e.message}`);
      } finally {
        rec?.end();
      }
      return;
    }

    if (msg.type === 'chat-open') {
      const agent = AGENTS.find((a) => a.id === msg.agent);
      if (!agent) return send({ type: 'error', id: msg.id, message: `Unknown agent ${msg.agent}` });
      const rec = recorder(agent.id);
      const requestId = msg.id;
      const chat = new AcpChat(agent.command, {
        cwd: CWD,
        onMessage: (dir, m) => rec?.write(JSON.stringify({ ts: new Date().toISOString(), dir, message: m }) + '\n'),
        onStderr: (text) => acpStderr(agent, requestId, text),
        onLog: (event, details) => acpLog(agent, requestId, event, details),
      });
      try {
        await chat.open();
        const chatId = crypto.randomUUID();
        chats.set(chatId, { chat, rec, agent });
        bridgeLog(`💬 ${agent.name}: chat ${chatId} opened in ${CWD}`);
        send({ type: 'done', id: msg.id, chatId, cwd: CWD });
      } catch (e) {
        chat.close();
        rec?.end();
        send({ type: 'error', id: msg.id, message: e.message });
        console.log(`✗ chat with ${agent.name}: ${e.message}`);
      }
      return;
    }
    if (msg.type === 'chat-send') {
      const c = chats.get(msg.chatId);
      if (!c) return send({ type: 'error', id: msg.id, message: 'Chat not found (the bridge may have restarted). Start a new chat.' });
      const ac = new AbortController();
      runningChats.set(msg.id, ac);
      const startedAt = Date.now();
      try {
        bridgeLog(`▶ ${c.agent.name}: chat turn ${msg.id} (${String(msg.text ?? '').length} prompt chars)`);
        const r = await c.chat.send(String(msg.text ?? ''), {
          signal: ac.signal,
          onUpdate: (u) => {
            logUpdate(c.agent, msg.id, u);
            send({ type: 'update', id: msg.id, update: u });
          },
        });
        send({ type: 'done', id: msg.id, text: r.text, stopReason: r.stopReason });
        bridgeLog(`✓ ${c.agent.name}: chat turn ${msg.id} done (${r.stopReason ?? 'end'}, ${Date.now() - startedAt}ms, ${r.text.length} response chars)`);
      } catch (e) {
        send({ type: 'error', id: msg.id, message: e.message });
        bridgeLog(`✗ chat turn ${msg.id} failed after ${Date.now() - startedAt}ms: ${e.message}`);
      } finally {
        runningChats.delete(msg.id);
      }
      return;
    }
    if (msg.type === 'chat-close') {
      const c = chats.get(msg.chatId);
      c?.chat.close();
      c?.rec?.end();
      chats.delete(msg.chatId);
      if (msg.id) send({ type: 'done', id: msg.id });
      return;
    }

    if (msg.type === 'cancel') {
      bridgeLog(`⏹ cancel requested for ${msg.id}`);
      const jobId = String(msg.id).replace(/:\d+$/, '');
      const job = jobRuns.get(jobId);
      if (job) job.ac.abort('user-cancelled');
      else runningChats.get(msg.id)?.abort('user-cancelled');
      return;
    }
    if (msg.type === 'live-sessions' || msg.type === 'live-watch') {
      const agent = String(msg.agent ?? 'claude-code');
      const root = SESSION_ROOTS[agent]?.[0];
      if (!root || (agent !== 'claude-code' && !LIVE_TAIL_ACCEPT[agent])) return send({ type: 'error', id: msg.id, message: `Live reading is not available for ${agent} yet.` });
      if (msg.type === 'live-sessions') {
        if (agent === 'claude-code') {
          const cwdProject = claudeProjectSlug(CWD);
          const list = listClaudeSessions(root, { limit: 30 }).map((x) => ({ ...x, path: path.posix.join('projects', x.project, `${x.sessionId}.jsonl`) }));
          return send({ type: 'done', id: msg.id, sessions: list, project: fs.existsSync(path.join(root, cwdProject)) ? cwdProject : null });
        }
        return send({ type: 'done', id: msg.id, sessions: listAppendOnlySessions(agent), project: null });
      }
      let file;
      if (msg.path) {
        if (agent === 'claude-code') {
          const m = /^projects\/([^/\\]+)\/([^/\\]+\.jsonl)$/.exec(String(msg.path));
          if (!m || m[1].startsWith('.') || m[2].startsWith('.')) return send({ type: 'error', id: msg.id, message: 'Not a Claude Code session path.' });
          file = path.join(root, m[1], m[2]);
        } else {
          file = resolveLivePath(agent, msg.path);
          if (!file || !LIVE_TAIL_ACCEPT[agent](file)) return send({ type: 'error', id: msg.id, message: 'Not a supported live session path.' });
        }
        if (!fs.existsSync(file)) return send({ type: 'error', id: msg.id, message: 'That session file no longer exists.' });
      }
      watches.get(msg.id)?.stop();
      const onBatch = (b) => send({ type: 'live', id: msg.id, ...b });
      const w = agent === 'claude-code'
        ? new ClaudeLiveWatch(root, { file, project: msg.scope === 'any' ? undefined : (file ? undefined : (fs.existsSync(path.join(root, claudeProjectSlug(CWD))) ? claudeProjectSlug(CWD) : undefined)), onBatch })
        : new AgentLiveWatch(SESSION_ROOTS[agent], { agent, file, accepts: LIVE_TAIL_ACCEPT[agent], onBatch });
      watches.set(msg.id, w);
      bridgeLog(`👁 live: watching ${file ? tilde(file) : `the newest ${agent} session`}`);
      w.start();
      if (!w.main) send({ type: 'live', id: msg.id, session: null, reset: true, files: [] });
      return;
    }
    if (msg.type === 'live-stop') {
      watches.get(msg.id)?.stop();
      watches.delete(msg.id);
      return send({ type: 'done', id: msg.id });
    }
    if (msg.type === 'read-sessions') {
      // Cursor keeps all chats in one SQLite database that can reach tens of GB, so the bridge
      // reads it here and sends one small file per conversation instead of the database.
      if (msg.agent === 'cursor') {
        try {
          return send({ type: 'files', id: msg.id, files: await exportCursorSessions() });
        } catch (e) {
          return send({ type: 'error', id: msg.id, message: `Could not read Cursor history: ${e.message}` });
        }
      }
      if (!SESSION_ROOTS[msg.agent]) return send({ type: 'error', id: msg.id, message: `Unknown agent ${msg.agent}` });
      try {
        send({ type: 'files', id: msg.id, files: collect(msg.agent) });
      } catch (e) {
        send({ type: 'error', id: msg.id, message: e.message });
      }
    }
  });
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  ws.on('close', () => {
    for (const job of watched) job.subs?.delete(send);
    // Do not abort batch runs here. Browser reloads/navigation close this
    // socket, but the bridge process must continue the job independently.
    for (const { chat, rec } of chats.values()) {
      chat.close();
      rec?.end();
    }
    for (const ac of runningChats.values()) ac.abort('socket-closed');
    chats.clear();
    for (const w of watches.values()) w.stop();
    watches.clear();
  });
}

function openBrowser(url) {
  const [cmd, ...rest] = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32' ? ['cmd', '/c', 'start', '""', url] : ['xdg-open', url];
  try {
    const p = spawn(cmd, rest, { stdio: 'ignore', detached: true });
    p.on('error', () => {});
    p.unref();
  } catch {
    /* no browser available */
  }
}

const tilde = (p) => (p && p.startsWith(HOME) ? '~' + p.slice(HOME.length) : p);


function printBanner(hosts) {
  // The browser-facing link uses localhost; the server listens on both loopback
  // addresses (see listen() below) so it works whichever one localhost resolves to.
  const url = `ws://localhost:${PORT}`;
  const pair = pairingUrl(APP, url, TOKEN);
  console.log(`\n@ai-agent-session-analyzer/bridge ${VERSION} listening on ${url} (${hosts.join(', ')})`);
  console.log(`Agents run in: ${CWD}\n`);
  console.log('Pairing link (connects the app automatically):');
  console.log(`  ${pair}\n`);
  if (process.stdin.isTTY) console.log('Press o + Enter to open it in your browser, or copy it into Chrome, Edge or Firefox.\n');
  console.log('Chrome asks whether the site may access apps and devices on this computer (Local Network Access).');
  console.log('Choose Allow, otherwise the browser blocks the connection.\n');
  console.log(`Or paste the pairing token in the app: ${TOKEN}\n`);
  const skills = detectSkills();
  for (const a of agentList()) {
    const s = skills[a.id];
    const where = s?.project ? `project skills: ${tilde(s.project)}` : s?.global ? `global skills: ${tilde(s.global)}` : 'no asa skills visible';
    console.log(`  ${a.available ? '●' : '○'} ${a.name.padEnd(12)} ${where}`);
  }
  if (!Object.values(skills).some((s) => s.visible)) {
    console.log(`\n⚠ No analysis skills are visible from ${CWD}.`);
    console.log(`  Install them globally:   npx skills add ${SKILLS_REPO} -g -y`);
    console.log('  or install them in this project and start the bridge from this same folder.');
  }
  if (RECORD) console.log(`\nACP transcripts are recorded to ${tilde(REC_DIR)}`);
  if (OPEN) openBrowser(pair);
  listenForKeys(pair);
}

/** Line-based terminal shortcuts: `o` + Enter opens the pairing link, `q` + Enter quits. */
function listenForKeys(pair) {
  if (!process.stdin.isTTY) return;
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (line) => {
    const key = String(line).trim().toLowerCase();
    if (key === 'o') {
      console.log(`Opening ${pair}`);
      openBrowser(pair);
    } else if (key === 'q') process.exit(0);
    else if (key) console.log('Press o + Enter to open the pairing link, or q + Enter to quit.');
  });
}
/* Listen on both loopback addresses. Browsers resolve `localhost` to ::1 first on
 * macOS and Windows, so an IPv4-only server makes the first attempt fail. The bridge
 * stays loopback-only; ::1 is skipped quietly where IPv6 is unavailable. */
function listen(host, required) {
  return new Promise((resolve) => {
    const server = new WebSocketServer({ host, port: PORT, maxPayload: 64 * 1024 * 1024 });
    server.on('connection', onConnection);
    // Drop half-open sockets (sleep, network change) so the page notices and reconnects.
    const beat = setInterval(() => {
      for (const c of server.clients) {
        if (c.isAlive === false) { c.terminate(); continue; }
        c.isAlive = false;
        try { c.ping(); } catch { /* closing */ }
      }
    }, 15000);
    beat.unref();
    server.on('listening', () => resolve(server));
    server.on('error', (e) => {
      if (!required && ['EAFNOSUPPORT', 'EADDRNOTAVAIL', 'EINVAL'].includes(e.code)) return resolve(null);
      console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Is the bridge already running? Use --port <n> to pick another.` : `bridge error: ${e.message}`);
      process.exit(1);
    });
  });
}
const v4 = await listen('127.0.0.1', true);
const v6 = await listen('::1', false);
printBanner([v4 && '127.0.0.1', v6 && '[::1]'].filter(Boolean));
