// Minimal Agent Client Protocol (ACP) client over stdio (newline-delimited JSON-RPC 2.0).
// Spec: https://agentclientprotocol.com
import { spawn } from 'node:child_process';
import { VERSION } from './version.mjs';
import { createInterface } from 'node:readline';

export class AcpConnection {
  /**
   * @param {string[]} command  e.g. ['npx', '-y', '@zed-industries/claude-code-acp']
   * @param {{ cwd?: string, env?: Record<string,string>, onMessage?: (dir: 'in'|'out', msg: any) => void, onStderr?: (text: string) => void, onLog?: (event: string, details?: any) => void }} opts
   */
  constructor(command, opts = {}) {
    this.command = command;
    this.opts = opts;
    this.nextId = 1;
    this.pending = new Map();
    this.updateHandlers = new Set();
    this.closed = false;
    this.stderr = '';
  }

  start() {
    const [cmd, ...args] = this.command;
    this.proc = spawn(cmd, args, { cwd: this.opts.cwd, env: { ...process.env, ...this.opts.env }, stdio: ['pipe', 'pipe', 'pipe'], shell: process.platform === 'win32' });
    this.opts.onLog?.('process_started', { command: this.command, cwd: this.opts.cwd, pid: this.proc.pid });
    this.proc.stderr.on('data', (d) => {
      const text = d.toString();
      this.stderr = (this.stderr + text).slice(-4000);
      this.opts.onStderr?.(text);
    });
    this.proc.on('exit', (code) => {
      this.closed = true;
      this.opts.onLog?.('process_exited', { code, stderr: this.stderr.trim() || undefined });
      for (const p of this.pending.values()) p.reject(new Error(`Agent process exited (${code}). ${this.stderr.trim().split('\n').slice(-3).join(' ')}`));
      this.pending.clear();
    });
    this.proc.on('error', (e) => {
      this.closed = true;
      this.opts.onLog?.('process_error', { message: e.message });
      for (const p of this.pending.values()) p.reject(e);
      this.pending.clear();
    });
    const rl = createInterface({ input: this.proc.stdout });
    rl.on('line', (line) => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      this.opts.onMessage?.('in', msg);
      this.opts.onLog?.('message_received', { method: msg.method, id: msg.id, update: msg.method === 'session/update' ? msg.params?.update?.sessionUpdate : undefined });
      this.#handle(msg);
    });
  }

  #send(msg) {
    this.opts.onMessage?.('out', msg);
    this.opts.onLog?.('message_sent', { method: msg.method, id: msg.id });
    this.proc.stdin.write(JSON.stringify(msg) + '\n');
  }

  request(method, params) {
    if (this.closed) return Promise.reject(new Error('Agent connection closed'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.#send({ jsonrpc: '2.0', id, method, params });
    });
  }

  notify(method, params) {
    this.#send({ jsonrpc: '2.0', method, params });
  }

  onUpdate(fn) {
    this.updateHandlers.add(fn);
    return () => this.updateHandlers.delete(fn);
  }

  #handle(msg) {
    // response to our request
    if (msg.id != null && (msg.result !== undefined || msg.error !== undefined) && !msg.method) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message ?? JSON.stringify(msg.error)));
      else p.resolve(msg.result);
      return;
    }
    // notification from agent
    if (msg.method === 'session/update') {
      for (const fn of this.updateHandlers) fn(msg.params);
      return;
    }
    // request from agent → client
    if (msg.method && msg.id != null) {
      const reply = (result) => this.#send({ jsonrpc: '2.0', id: msg.id, result });
      const fail = (message) => this.#send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message } });
      if (msg.method === 'session/request_permission') {
        // Analysis jobs are read-only: refuse any permission request.
        const opt = (msg.params?.options ?? []).find((o) => /reject/.test(o.kind ?? '')) ?? null;
        this.opts.onLog?.('permission_request', { toolCall: msg.params?.toolCall, decision: opt ? 'rejected' : 'cancelled' });
        reply(opt ? { outcome: { outcome: 'selected', optionId: opt.optionId } } : { outcome: { outcome: 'cancelled' } });
        return;
      }
      fail(`Method not supported by @ai-agent-session-analyzer/bridge: ${msg.method}`);
    }
  }

  async initialize() {
    return this.request('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: '@ai-agent-session-analyzer/bridge', version: VERSION },
    });
  }

  async newSession(cwd) {
    const r = await this.request('session/new', { cwd, mcpServers: [] });
    return r.sessionId;
  }

  async prompt(sessionId, text) {
    return this.request('session/prompt', { sessionId, prompt: [{ type: 'text', text }] });
  }

  cancel(sessionId) {
    this.notify('session/cancel', { sessionId });
  }

  stop() {
    try {
      this.proc?.kill();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Run a single prompt against an ACP agent and collect the final assistant text.
 * @returns {Promise<{ text: string, stopReason?: string }>}
 */
export async function runPrompt(command, prompt, { cwd, onUpdate, onMessage, signal } = {}) {
  const conn = new AcpConnection(command, { cwd, onMessage });
  conn.start();
  let text = '';
  conn.onUpdate((p) => {
    const u = p?.update;
    if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') text += u.content.text;
    onUpdate?.(u);
  });
  try {
    await conn.initialize();
    const sid = await conn.newSession(cwd);
    signal?.addEventListener('abort', () => conn.cancel(sid));
    const r = await conn.prompt(sid, prompt);
    return { text, stopReason: r?.stopReason };
  } finally {
    conn.stop();
  }
}

/**
 * A long-lived, multi-turn ACP conversation: the agent process and its session stay
 * alive between prompts, so follow-up questions keep their context.
 */
export class AcpChat {
  constructor(command, { cwd, onMessage } = {}) {
    this.cwd = cwd;
    this.conn = new AcpConnection(command, { cwd, onMessage });
    this.sessionId = null;
    this.busy = false;
  }

  async open() {
    this.conn.start();
    await this.conn.initialize();
    this.sessionId = await this.conn.newSession(this.cwd);
    return this.sessionId;
  }

  /** Send one user turn; resolves with the agent's reply text once the turn ends. */
  async send(text, { onUpdate, signal } = {}) {
    if (!this.sessionId) throw new Error('Chat is not open');
    if (this.busy) throw new Error('The agent is still answering the previous message');
    this.busy = true;
    let reply = '';
    const off = this.conn.onUpdate((p) => {
      const u = p?.update;
      if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') reply += u.content.text;
      onUpdate?.(u);
    });
    const abort = () => this.conn.cancel(this.sessionId);
    signal?.addEventListener('abort', abort);
    try {
      const r = await this.conn.prompt(this.sessionId, text);
      return { text: reply, stopReason: r?.stopReason };
    } finally {
      off();
      signal?.removeEventListener('abort', abort);
      this.busy = false;
    }
  }

  close() {
    this.conn.stop();
  }
}
