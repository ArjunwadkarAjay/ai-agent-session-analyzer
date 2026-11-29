#!/usr/bin/env node
// agent-session-bridge: optional localhost helper for AI Agent Session Analyzer.
//  - runs coding agents over the Agent Client Protocol (ACP) for analysis jobs
//  - serves session files from the default agent folders (incl. ones browsers can't pick)
//  - records every ACP exchange to ~/.asa/acp-recordings/*.acp.jsonl (importable in the app)
import { WebSocketServer } from 'ws';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { runPrompt } from '../lib/acp.mjs';

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
if (args.includes('--help') || args.includes('-h')) {
  console.log(`agent-session-bridge [--port 47321] [--token <token>] [--origin <url,...>] [--no-record]

Environment overrides for agent commands (space separated):
  ASA_ACP_CLAUDE_CODE, ASA_ACP_CODEX, ASA_ACP_OPENCODE, ASA_ACP_GEMINI, ASA_ACP_PI, ASA_ACP_COPILOT`);
  process.exit(0);
}
const PORT = Number(flag('port', process.env.ASA_BRIDGE_PORT ?? 47321));
const TOKEN = flag('token', process.env.ASA_BRIDGE_TOKEN ?? crypto.randomBytes(9).toString('base64url'));
const ORIGINS = (flag('origin', process.env.ASA_BRIDGE_ORIGINS ?? '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const RECORD = !args.includes('--no-record');
const HOME = os.homedir();
const REC_DIR = path.join(HOME, '.asa', 'acp-recordings');

/** ACP adapters for each agent. Commands can be overridden with env vars. */
const AGENTS = [
  { id: 'claude-code', name: 'Claude Code', probe: 'claude', command: ['npx', '-y', '@zed-industries/claude-code-acp'] },
  { id: 'codex', name: 'Codex CLI', probe: 'codex', command: ['npx', '-y', '@zed-industries/codex-acp'] },
  { id: 'opencode', name: 'OpenCode', probe: 'opencode', command: ['opencode', 'acp'] },
  { id: 'gemini', name: 'Gemini CLI', probe: 'gemini', command: ['gemini', '--experimental-acp'] },
  { id: 'copilot-cli', name: 'Copilot CLI', probe: 'copilot', command: ['copilot', '--acp'] },
  { id: 'pi', name: 'Pi', probe: 'pi', command: ['npx', '-y', 'pi-acp'] },
].map((a) => {
  const env = process.env[`ASA_ACP_${a.id.toUpperCase().replace(/-/g, '_')}`];
  return { ...a, command: env ? env.split(' ').filter(Boolean) : a.command };
});

function which(bin) {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [bin], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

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

const wss = new WebSocketServer({ host: '127.0.0.1', port: PORT, maxPayload: 64 * 1024 * 1024 });
wss.on('connection', (ws, req) => {
  const origin = req.headers.origin ?? '';
  if (ORIGINS.length && !ORIGINS.includes(origin)) {
    ws.close(1008, 'origin not allowed');
    return;
  }
  let authed = false;
  const running = new Map();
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
      console.log(`✓ app connected from ${origin || 'unknown origin'}`);
      send({ type: 'ready', version: '0.1.0', os: process.platform, home: HOME, agents: AGENTS.map((a) => ({ id: a.id, name: a.name, available: which(a.probe), command: a.command.join(' ') })) });
      return;
    }
    if (!authed) return send({ type: 'unauthorized' });

    if (msg.type === 'run') {
      const agent = AGENTS.find((a) => a.id === msg.agent);
      if (!agent) return send({ type: 'error', id: msg.id, message: `Unknown agent ${msg.agent}` });
      const ac = new AbortController();
      running.set(msg.id, ac);
      const cwd = msg.cwd && fs.existsSync(msg.cwd) ? msg.cwd : fs.mkdtempSync(path.join(os.tmpdir(), 'asa-job-'));
      let rec = null;
      if (RECORD) {
        fs.mkdirSync(REC_DIR, { recursive: true });
        rec = fs.createWriteStream(path.join(REC_DIR, `${new Date().toISOString().replace(/[:.]/g, '-')}-${agent.id}.acp.jsonl`));
      }
      console.log(`▶ ${agent.name}: job ${msg.id} (${String(msg.prompt ?? '').length} chars)`);
      try {
        const r = await runPrompt(agent.command, String(msg.prompt ?? ''), {
          cwd,
          signal: ac.signal,
          onUpdate: (u) => send({ type: 'update', id: msg.id, update: u }),
          onMessage: (dir, m) => rec?.write(JSON.stringify({ ts: new Date().toISOString(), dir, message: m }) + '\n'),
        });
        send({ type: 'done', id: msg.id, text: r.text, stopReason: r.stopReason });
        console.log(`✓ job ${msg.id} done (${r.stopReason ?? 'end'})`);
      } catch (e) {
        send({ type: 'error', id: msg.id, message: e.message });
        console.log(`✗ job ${msg.id}: ${e.message}`);
      } finally {
        rec?.end();
        running.delete(msg.id);
      }
      return;
    }
    if (msg.type === 'cancel') {
      running.get(msg.id)?.abort();
      return;
    }
    if (msg.type === 'read-sessions') {
      if (!SESSION_ROOTS[msg.agent]) return send({ type: 'error', id: msg.id, message: `Unknown agent ${msg.agent}` });
      try {
        send({ type: 'files', id: msg.id, files: collect(msg.agent) });
      } catch (e) {
        send({ type: 'error', id: msg.id, message: e.message });
      }
    }
  });
  ws.on('close', () => running.forEach((ac) => ac.abort()));
});

wss.on('listening', () => {
  console.log(`\nagent-session-bridge listening on ws://127.0.0.1:${PORT}`);
  console.log(`Pairing token: ${TOKEN}\n`);
  console.log('Paste the token into Agent Lab → Local bridge. Only connections that present it are accepted.');
  if (ORIGINS.length) console.log(`Allowed origins: ${ORIGINS.join(', ')}`);
  for (const a of AGENTS) console.log(`  ${which(a.probe) ? '●' : '○'} ${a.name.padEnd(12)} ${a.command.join(' ')}`);
  if (RECORD) console.log(`\nACP transcripts are recorded to ${REC_DIR}`);
});
wss.on('error', (e) => {
  console.error(`bridge error: ${e.message}`);
  process.exit(1);
});
