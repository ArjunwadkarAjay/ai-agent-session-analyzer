/**
 * Client for the optional local bridge (`npx -y github:ArjunwadkarAjay/ai-agent-session-analyzer`):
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
 */
export interface BridgeAgent {
  id: string;
  name: string;
  available: boolean;
  command?: string;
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

type Pending = { onUpdate?: (u: any) => void; resolve: (v: any) => void; reject: (e: Error) => void };

export class BridgeClient {
  ws: WebSocket | null = null;
  agents: BridgeAgent[] = [];
  info: BridgeInfo | null = null;
  private pending = new Map<string, Pending>();
  onClose?: () => void;

  async connect(url: string, token: string): Promise<BridgeAgent[]> {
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
        reject(new Error('The bridge did not answer. Is it running? Start it with the command shown above.'));
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      }, 6000);
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token }));
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error(`Cannot reach ${url}. Start the bridge with the command shown above, then try again.`));
      };
      ws.onclose = (ev) => {
        clearTimeout(timer);
        if (ev.code === 1008) reject(new Error(`The bridge refused this page's origin (${location.origin}). Restart it with --origin ${location.origin}`));
        for (const p of this.pending.values()) p.reject(new Error('Bridge disconnected'));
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
        if (msg.type === 'ready') {
          clearTimeout(timer);
          this.agents = msg.agents ?? [];
          this.info = msg;
          resolve(this.agents);
          return;
        }
        if (msg.type === 'unauthorized') {
          clearTimeout(timer);
          reject(new Error('Bridge rejected the pairing token'));
          return;
        }
        const p = msg.id ? this.pending.get(msg.id) : undefined;
        if (!p) return;
        if (msg.type === 'update') p.onUpdate?.(msg.update);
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

  get connected() {
    return this.ws?.readyState === WebSocket.OPEN && this.agents.length >= 0 && !!this.info;
  }

  request(payload: any, onUpdate?: (u: any) => void): Promise<any> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Bridge not connected'));
    const id = payload.id ?? Math.random().toString(36).slice(2);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onUpdate });
      this.ws!.send(JSON.stringify({ ...payload, id }));
    });
  }

  run(agent: string, prompt: string, onUpdate?: (u: any) => void, id?: string): Promise<{ text: string; stopReason?: string }> {
    return this.request({ type: 'run', agent, prompt, id }, onUpdate);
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

  close() {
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
