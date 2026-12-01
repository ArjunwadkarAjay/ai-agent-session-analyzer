/**
 * Client for the optional local bridge (`npx agent-session-bridge`): a tiny localhost
 * WebSocket server that spawns ACP agents (Claude Code, Codex, OpenCode, Gemini…) and
 * can read session folders the browser picker cannot reach.
 *
 * Protocol (JSON messages):
 *   → {type:"hello", token}                      ← {type:"ready", version, agents:[{id,name,available}], home, os}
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

type Pending = { onUpdate?: (u: any) => void; resolve: (v: any) => void; reject: (e: Error) => void };

export class BridgeClient {
  ws: WebSocket | null = null;
  agents: BridgeAgent[] = [];
  info: any = null;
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
      const timer = setTimeout(() => reject(new Error('Bridge did not answer. Is `npx agent-session-bridge` running?')), 5000);
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token }));
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error(`Cannot reach ${url}. Start the bridge with: npx agent-session-bridge`));
      };
      ws.onclose = () => {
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

  private request(payload: any, onUpdate?: (u: any) => void): Promise<any> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Bridge not connected'));
    const id = payload.id ?? Math.random().toString(36).slice(2);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onUpdate });
      this.ws!.send(JSON.stringify({ ...payload, id }));
    });
  }

  run(agent: string, prompt: string, onUpdate?: (u: any) => void, cwd?: string): Promise<{ text: string; stopReason?: string }> {
    return this.request({ type: 'run', agent, prompt, cwd }, onUpdate);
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
