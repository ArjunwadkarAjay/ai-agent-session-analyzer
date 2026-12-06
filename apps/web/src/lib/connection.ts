import { create } from 'zustand';
import { bridge, type BridgeAgent, type SkillVisibility } from './bridge';
import { lsGet, lsSet } from './db';
import { useStore } from './store';

/**
 * One shared connection state for the assistant panel, Agent Lab and Sources:
 * which engine answers (API key or the local bridge), and the bridge's status.
 */
export type Engine = 'api' | 'bridge';
export type BridgeStatus = 'idle' | 'connecting' | 'connected' | 'error';

interface ConnState {
  engine: Engine;
  status: BridgeStatus;
  agents: BridgeAgent[];
  agent: string;
  cwd?: string;
  home?: string;
  version?: string;
  skills?: Record<string, SkillVisibility>;
  token: string;
  error?: string;
  connect(url?: string, token?: string, opts?: { silent?: boolean }): Promise<boolean>;
  disconnect(): void;
  setEngine(e: Engine): void;
  setAgent(a: string): void;
  setToken(t: string): void;
  refreshSkills(): Promise<void>;
}

const TOKEN_KEY = 'asa-bridge-token';
const readToken = () => {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
};
const writeToken = (t: string) => {
  try {
    if (t) sessionStorage.setItem(TOKEN_KEY, t);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
};

let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let manualClose = false;

export const useConnection = create<ConnState>((set, get) => ({
  engine: lsGet<Engine>('asa-engine', 'api'),
  status: 'idle',
  agents: [],
  agent: lsGet('asa-bridge-agent', 'claude-code'),
  token: readToken(),

  async connect(url, token, opts = {}) {
    // React Strict Mode and multiple mounted consumers can both request the
    // initial connection. Never replace a live socket while a connection is
    // already being established; BridgeClient.connect() closes the previous
    // socket, and the bridge aborts jobs owned by that socket.
    if (get().status === 'connecting') return false;
    if (get().status === 'connected' && bridge.connected) return true;
    clearTimeout(retryTimer);
    const u = url ?? useStore.getState().settings.bridgeUrl;
    const tok = (token ?? get().token).trim();
    if (url && url !== useStore.getState().settings.bridgeUrl) useStore.getState().setSettings({ bridgeUrl: url });
    if (!tok) {
      set({ status: 'error', error: 'Paste the pairing token printed by the bridge, or open the pairing link it prints.' });
      return false;
    }
    set({ status: 'connecting', error: undefined, token: tok });
    writeToken(tok);
    manualClose = false;
    try {
      const agents = await bridge.connect(u, tok);
      retry = 0;
      const info = bridge.info;
      const current = get().agent;
      const agent = agents.find((a) => a.id === current && a.available) ? current : (agents.find((a) => a.available)?.id ?? current);
      // A successful bridge connection is the user's explicit choice of the
      // local engine. Keep the run controls in sync even when this connection
      // was restored from the pairing token on app startup (that path used to
      // leave the persisted default engine set to `api`).
      lsSet('asa-engine', 'bridge');
      set({ engine: 'bridge', status: 'connected', agents, agent, cwd: info?.cwd, home: info?.home, version: info?.version, skills: info?.skills, error: undefined });
      bridge.onClose = () => {
        if (manualClose) return;
        set({ status: 'error', error: 'The bridge disconnected. Reconnecting…' });
        // reconnect with backoff (bridge restarted, laptop slept…)
        if (retry < 6) {
          const delay = Math.min(15000, 1000 * 2 ** retry++);
          retryTimer = setTimeout(() => void get().connect(u, tok, { silent: true }), delay);
        } else set({ error: 'The bridge disconnected. Start it again, then reconnect.' });
      };
      return true;
    } catch (e: any) {
      set({ status: 'error', error: e?.message ?? String(e) });
      if (/rejected the pairing token/.test(e?.message ?? '')) writeToken('');
      else if (opts.silent && retry > 0 && retry < 6) {
        const delay = Math.min(15000, 1000 * 2 ** retry++);
        retryTimer = setTimeout(() => void get().connect(u, tok, { silent: true }), delay);
      }
      return false;
    }
  },

  disconnect() {
    manualClose = true;
    clearTimeout(retryTimer);
    bridge.close();
    writeToken('');
    set({ status: 'idle', error: undefined, token: '', cwd: undefined, skills: undefined });
  },

  setEngine(engine) {
    lsSet('asa-engine', engine);
    set({ engine });
  },
  setAgent(agent) {
    lsSet('asa-bridge-agent', agent);
    set({ agent });
  },
  setToken(token) {
    set({ token });
  },
  async refreshSkills() {
    if (get().status !== 'connected') return;
    try {
      const skills = await bridge.refreshSkills();
      set({ skills });
    } catch {
      /* older bridge */
    }
  },
}));

/**
 * One-click pairing: the bridge prints/opens `<app>/#/?bridge=ws://127.0.0.1:47321&token=…`.
 * Read those params once at startup, strip them from the URL, and connect.
 */
export function consumePairingLink(): { url: string; token: string } | null {
  const hash = window.location.hash;
  const q = hash.indexOf('?');
  if (q < 0) return null;
  const params = new URLSearchParams(hash.slice(q + 1));
  const url = params.get('bridge');
  const token = params.get('token');
  if (!url || !token || !/^wss?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\/?$/.test(url)) return null;
  params.delete('bridge');
  params.delete('token');
  const rest = params.toString();
  history.replaceState(null, '', `${location.pathname}${location.search}${hash.slice(0, q)}${rest ? `?${rest}` : ''}`);
  return { url, token };
}

/** Engine actually usable right now. */
export function useEngineReady(): { engine: Engine; ready: boolean } {
  const engine = useConnection((s) => s.engine);
  const status = useConnection((s) => s.status);
  const agents = useConnection((s) => s.agents);
  const apiKey = useStore((s) => s.apiKey);
  return { engine, ready: engine === 'api' ? !!apiKey : status === 'connected' && agents.some((a) => a.available) };
}

/** Whether any usable AI analysis path is configured, independent of the selected engine. */
export function useAiAvailability() {
  const bridgeStatus = useConnection((s) => s.status);
  const agents = useConnection((s) => s.agents);
  const apiKey = useStore((s) => s.apiKey);
  const bridgeReady = bridgeStatus === 'connected' && agents.some((a) => a.available);
  const apiReady = Boolean(apiKey.trim());
  return { bridgeReady, apiReady, configured: bridgeReady || apiReady };
}
