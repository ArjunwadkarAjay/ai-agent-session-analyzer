import i18n from 'i18next';
import { isWebKitOnlyBrowser } from './browser';
/**
 * Client for the optional local bridge (`npx -y @ai-agent-session-analyzer/bridge`):
 * a tiny localhost WebSocket server that spawns ACP agents (Claude Code, Codex, OpenCode, Gemini…)
 * in the folder it was started from, and can read session folders the browser picker cannot reach.
 *
 * Protocol (JSON messages):
 *   → {type:"hello", token}                      ← {type:"ready", version, protocol, agents, home, os, cwd, skills}
 *   → {type:"chat-open", id, agent}              ← {type:"done", id, chatId, cwd}
 *   → {type:"chat-send", id, chatId, text}       ← {type:"update", id, update}… then {type:"done", id, text}
 *   → {type:"chat-close", id, chatId}
 *   → {type:"run", id, agent, cwd?, prompt}      ← {type:"update", id, update}  (ACP session/update payloads)
 *                                                ← {type:"done", id, text, stopReason}  | {type:"error", id, message}
 *   → {type:"cancel", id}
 *   → {type:"read-sessions", id, agent, path?}   ← {type:"files", id, files:[{path, b64}]}
 *   → {type:"live-sessions", id, agent}          ← {type:"done", id, sessions:[{path, project, sessionId, mtime, size}], project}
 *   → {type:"live-watch", id, agent, path?, scope?} ← {type:"live", id, session, reset, files:[{path, lines, reset}]}…
 *   → {type:"live-stop", id}                     ← {type:"done", id}
 *   (protocol 5+: live reading supports append-only transcript agents)
 */
export interface BridgeAgent {
  id: string;
  name: string;
  available: boolean;
  command?: string;
}

export interface LiveSessionInfo {
  /** Path relative to the bridge's allowlisted session root. */
  path: string;
  project: string;
  sessionId: string;
  mtime: number;
  size: number;
}

/** New transcript lines from the bridge. `reset` means start over (a new session or a rewritten file). */
export interface LiveBatch {
  session: string | null;
  reset: boolean;
  files: { path: string; lines: string[]; reset: boolean }[];
}

export interface SkillVisibility {
  project: string | null;
  global: string | null;
  visible: boolean;
}

export interface BridgeInfo {
  version: string;
  protocol?: number;
  os: string;
  home: string;
  cwd?: string;
  skills?: Record<string, SkillVisibility>;
  agents: BridgeAgent[];
}

/** Why a connection attempt failed, so the UI can say what to do instead of a generic error. */
export type BridgeErrorCode = 'unreachable' | 'blocked' | 'origin' | 'token' | 'timeout' | 'disconnected';
export class BridgeError extends Error {
  constructor(
    public code: BridgeErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export type LocalNetworkState = 'granted' | 'denied' | 'prompt' | 'unsupported';

/**
 * Chrome's Local Network Access: a public HTTPS site (like the GitHub Pages app) needs the
 * user's permission before it may open a WebSocket to this computer. Chrome names it
 * `loopback-network` (newer) or `local-network-access` (older); other browsers don't have it.
 */
export async function localNetworkPermission(): Promise<{ state: LocalNetworkState; status?: PermissionStatus }> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return { state: 'unsupported' };
  for (const name of ['loopback-network', 'local-network-access']) {
    try {
      const status = await navigator.permissions.query({ name } as unknown as PermissionDescriptor);
      return { state: status.state as LocalNetworkState, status };
    } catch {
      /* unknown permission name in this browser */
    }
  }
  return { state: 'unsupported' };
}

/** ws://localhost:P ↔ ws://127.0.0.1:P (the other spelling of the same loopback bridge). */
export function alternateLoopback(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === 'localhost') u.hostname = '127.0.0.1';
    else if (u.hostname === '127.0.0.1' || u.hostname === '[::1]') u.hostname = 'localhost';
    else return null;
    return u.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

type Pending = { onUpdate?: (u: any) => void; resolve: (v: any) => void; reject: (e: Error) => void };

export class BridgeClient {
  ws: WebSocket | null = null;
  agents: BridgeAgent[] = [];
  info: BridgeInfo | null = null;
  private pending = new Map<string, Pending>();
  onClose?: () => void;
  private heartbeat?: ReturnType<typeof setInterval>;
  private lastSeen = 0;
  /** The URL that actually connected (may be the loopback alternate of the one asked for). */
  url = '';

  /**
   * Connect and authenticate. If the address is unreachable, retry once on the other loopback
   * spelling (localhost ↔ 127.0.0.1). Failures are classified as BridgeError codes.
   */
  async connect(url: string, token: string): Promise<BridgeAgent[]> {
    // While Chrome shows its Local Network Access prompt the handshake waits for the user's
    // answer, so give them time instead of timing out after a few seconds.
    const waitMs = (await localNetworkPermission()).state === 'prompt' ? 60_000 : 6000;
    try {
      const agents = await this.connectOnce(url, token, waitMs);
      this.url = url;
      return agents;
    } catch (e) {
      const alt = alternateLoopback(url);
      if (!(e instanceof BridgeError) || e.code !== 'unreachable' || !alt) throw await this.classify(e);
      try {
        const agents = await this.connectOnce(alt, token, 6000);
        this.url = alt;
        return agents;
      } catch (e2) {
        throw await this.classify(e2);
      }
    }
  }

  /** A refused socket on a public HTTPS page is usually Chrome's Local Network Access check. */
  private async classify(e: unknown): Promise<Error> {
    if (!(e instanceof BridgeError) || e.code !== 'unreachable') return e as Error;
    if (isWebKitOnlyBrowser()) return new BridgeError('blocked', i18n.t('errors.safariBlocked'));
    const { state } = await localNetworkPermission();
    if (state === 'denied') return new BridgeError('blocked', i18n.t('errors.bridgeBlocked'));
    if (state === 'prompt') return new BridgeError('unreachable', i18n.t('errors.bridgeUnreachableOrBlocked'));
    return e;
  }

  private connectOnce(url: string, token: string, waitMs: number): Promise<BridgeAgent[]> {
    this.close();
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch (e: any) {
        reject(e);
        return;
      }
      this.ws = ws;
      const timer = setTimeout(() => {
        reject(new BridgeError('timeout', i18n.t('errors.bridgeNoAnswer')));
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      }, waitMs);
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token }));
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new BridgeError('unreachable', i18n.t('errors.bridgeUnreachable', { url })));
      };
      ws.onclose = (ev) => {
        clearTimeout(timer);
        if (this.ws === ws || this.ws === null) clearInterval(this.heartbeat);
        // A socket that was replaced by a newer connect() must not fail the current requests
        // or trigger a reconnect. `this.ws` is null after a deliberate close(), which still counts.
        if (this.ws !== ws && this.ws !== null) return;
        if (ev.code === 1008) reject(new BridgeError('origin', i18n.t('errors.bridgeOrigin', { origin: location.origin })));
        // The bridge keeps batch runs alive after a drop, so callers can recover them later
        // instead of treating the job as failed.
        for (const p of this.pending.values()) p.reject(new BridgeError('disconnected', i18n.t('errors.bridgeDisconnected')));
        this.pending.clear();
        this.onClose?.();
      };
      ws.onmessage = (ev) => {
        let msg: any;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        this.lastSeen = Date.now();
        if (msg.type === 'ready') {
          clearTimeout(timer);
          this.startHeartbeat(ws);
          this.agents = msg.agents ?? [];
          this.info = msg;
          resolve(this.agents);
          return;
        }
        if (msg.type === 'unauthorized') {
          clearTimeout(timer);
          reject(new BridgeError('token', i18n.t('errors.bridgeToken')));
          return;
        }
        const p = msg.id ? this.pending.get(msg.id) : undefined;
        if (!p) return;
        if (msg.type === 'update') p.onUpdate?.(msg.update);
        else if (msg.type === 'live') p.onUpdate?.(msg);
        else if (msg.type === 'done' || msg.type === 'files') {
          this.pending.delete(msg.id);
          p.resolve(msg);
        } else if (msg.type === 'error') {
          this.pending.delete(msg.id);
          p.reject(new Error(msg.message));
        }
      };
    });
  }

  /** Browsers do not notice a dead socket after sleep or a network change, so ping and close on silence. */
  private startHeartbeat(ws: WebSocket) {
    clearInterval(this.heartbeat);
    this.lastSeen = Date.now();
    this.heartbeat = setInterval(() => {
      if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastSeen > 35_000) {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
        return;
      }
      try {
        ws.send(JSON.stringify({ type: 'ping' }));
      } catch {
        /* closing */
      }
    }, 15_000);
  }

  /** True when the bridge can follow a live session (protocol 4+). */
  get canLive() {
    return (this.info?.protocol ?? 0) >= 4;
  }

  /** True when the bridge can run all steps of a job itself (protocol 3+). */
  get runsJobs() {
    return (this.info?.protocol ?? 0) >= 3;
  }

  get connected() {
    return this.ws?.readyState === WebSocket.OPEN && this.agents.length >= 0 && !!this.info;
  }

  request(payload: any, onUpdate?: (u: any) => void): Promise<any> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error(i18n.t('errors.bridgeNotConnected')));
    const id = payload.id ?? Math.random().toString(36).slice(2);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onUpdate });
      this.ws!.send(JSON.stringify({ ...payload, id }));
    });
  }

  run(agent: string, prompt: string, onUpdate?: (u: any) => void, id?: string): Promise<{ text: string; stopReason?: string }> {
    return this.request({ type: 'run', agent, prompt, id }, onUpdate);
  }

  /** Hand the bridge every step of a job. It keeps running them if this socket drops. */
  startJob(agent: string, jobId: string, prompts: string[], onUpdate?: (u: any) => void): Promise<void> {
    return this.request({ type: 'job-start', agent, jobId, prompts, id: jobId }, onUpdate);
  }

  async chatOpen(agent: string): Promise<string> {
    const r = await this.request({ type: 'chat-open', agent });
    return r.chatId;
  }

  chatSend(chatId: string, text: string, onUpdate?: (u: any) => void, id?: string): Promise<{ text: string; stopReason?: string }> {
    return this.request({ type: 'chat-send', chatId, text, id }, onUpdate);
  }

  chatClose(chatId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'chat-close', chatId }));
  }

  async refreshSkills(): Promise<Record<string, SkillVisibility> | undefined> {
    const r = await this.request({ type: 'skills' });
    if (this.info) this.info.skills = r.skills;
    return r.skills;
  }

  async readSkill(agent: string, scope: 'project' | 'global' = 'project', name = 'asa-run-job'): Promise<{ path?: string; content: string }> {
    return this.request({ type: 'skill-read', agent, scope, name });
  }

  async writeSkill(agent: string, scope: 'project' | 'global', content: string, name = 'asa-run-job'): Promise<{ path: string }> {
    return this.request({ type: 'skill-write', agent, scope, content, name });
  }

  cancel(id: string) {
    this.ws?.send(JSON.stringify({ type: 'cancel', id }));
  }

  async readSessions(agent: string, path?: string): Promise<{ path: string; b64: string }[]> {
    const r = await this.request({ type: 'read-sessions', agent, path });
    return r.files ?? [];
  }

  async liveSessions(agent = 'claude-code'): Promise<{ sessions: LiveSessionInfo[]; project: string | null }> {
    const r = await this.request({ type: 'live-sessions', agent });
    return { sessions: r.sessions ?? [], project: r.project ?? null };
  }

  /**
   * Follow a running session. `onBatch` gets every batch of new transcript lines; the promise
   * settles when liveStop(id) is called or the bridge reports an error.
   * Without `path` the bridge follows the newest session (in its own project folder if it has one).
   */
  liveWatch(id: string, opts: { agent?: string; path?: string; scope?: 'project' | 'any' }, onBatch: (b: LiveBatch) => void): Promise<void> {
    return this.request({ type: 'live-watch', id, agent: opts.agent ?? 'claude-code', path: opts.path, scope: opts.scope }, onBatch);
  }

  liveStop(id: string) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'live-stop', id }));
  }

  close() {
    // No socket can answer the requests still waiting on this one, so fail them as recoverable
    // disconnects. Their jobs are collected from the bridge later instead of hanging forever.
    for (const p of this.pending.values()) p.reject(new BridgeError('disconnected', i18n.t('errors.bridgeDisconnected')));
    this.pending.clear();
    clearInterval(this.heartbeat);
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
    this.ws = null;
    this.info = null;
  }
}

export const bridge = new BridgeClient();
