import { create } from 'zustand';
import i18n from 'i18next';
import { bridge, BridgeError, localNetworkPermission, type BridgeAgent, type BridgeErrorCode, type LocalNetworkState, type SkillVisibility } from './bridge';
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
  /** Why the last attempt failed (drives the help shown next to the error). */
  errorCode?: BridgeErrorCode;
  /** Chrome's Local Network Access permission for this site. */
  localNetwork: LocalNetworkState;
  checkLocalNetwork(): Promise<LocalNetworkState>;
  connect(url?: string, token?: string, opts?: { silent?: boolean }): Promise<boolean>;
  disconnect(): void;
  setEngine(e: Engine): void;
  setAgent(a: string): void;
  setToken(t: string): void;
  refreshSkills(): Promise<void>;
}

const TOKEN_KEY = 'asa-bridge-token';
const AUTO_CONNECT_KEY = 'asa-bridge-auto-connect';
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
const readAutoConnect = () => {
  try {
    return sessionStorage.getItem(AUTO_CONNECT_KEY) === '1';
  } catch {
    return false;
  }
};
const writeAutoConnect = (enabled: boolean) => {
  try {
    if (enabled) sessionStorage.setItem(AUTO_CONNECT_KEY, '1');
    else sessionStorage.removeItem(AUTO_CONNECT_KEY);
  } catch {
    /* storage unavailable */
  }
};

let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let manualClose = false;
let watchingPermission = false;

export const useConnection = create<ConnState>((set, get) => ({
  engine: lsGet<Engine>('asa-engine', 'api'),
  status: 'idle',
  agents: [],
  agent: lsGet('asa-bridge-agent', 'claude-code'),
  token: readToken(),
  localNetwork: 'unsupported',

  async checkLocalNetwork() {
    const { state, status } = await localNetworkPermission();
    set({ localNetwork: state });
    // When the user allows access in Chrome's prompt or site settings, retry right away.
    if (status && !watchingPermission) {
      watchingPermission = true;
      status.onchange = () => {
        const next = status.state as LocalNetworkState;
        set({ localNetwork: next });
        const st = get();
        if (next === 'granted' && st.status === 'error' && st.token) void st.connect();
      };
    }
    return state;
  },

  async connect(url, token, opts = {}) {
    // React Strict Mode and multiple mounted consumers can both request the
    // initial connection. Never replace a live socket while a connection is
    // already being established; BridgeClient.connect() replaces the previous
    // socket. The bridge keeps batch runs alive across socket closes, so jobs
    // are recovered with reconcileBridgeJobs() rather than restarted.
    if (get().status === 'connecting') return false;
    if (get().status === 'connected' && bridge.connected) return true;
    clearTimeout(retryTimer);
    const u = url ?? useStore.getState().settings.bridgeUrl;
    const tok = (token ?? get().token).trim();
    if (url && url !== useStore.getState().settings.bridgeUrl) useStore.getState().setSettings({ bridgeUrl: url });
    if (!tok) {
      set({ status: 'error', error: i18n.t('errors.pasteToken') });
      return false;
    }
    set({ status: 'connecting', error: undefined, errorCode: undefined, token: tok });
    writeToken(tok);
    manualClose = false;
    try {
      const agents = await bridge.connect(u, tok);
      retry = 0;
      // Remember the loopback spelling that actually worked (localhost vs 127.0.0.1).
      if (bridge.url && bridge.url !== useStore.getState().settings.bridgeUrl) useStore.getState().setSettings({ bridgeUrl: bridge.url });
      const info = bridge.info;
      const current = get().agent;
      const agent = agents.find((a) => a.id === current && a.available) ? current : (agents.find((a) => a.available)?.id ?? current);
      // A successful bridge connection is the user's explicit choice of the
      // local engine. Keep the run controls in sync even when this connection
      // was restored from the pairing token on app startup (that path used to
      // leave the persisted default engine set to `api`).
      lsSet('asa-engine', 'bridge');
      writeAutoConnect(true);
      set({ engine: 'bridge', status: 'connected', agents, agent, cwd: info?.cwd, home: info?.home, version: info?.version, skills: info?.skills, error: undefined });
      // Bring stored bridge jobs up to date (after a reload or a dropped connection).
      // Dynamic import keeps jobs.ts, which depends on the store, out of this module's load path.
      void import('./jobs').then((m) => m.reconcileBridgeJobs()).catch(() => undefined);
      bridge.onClose = () => {
        if (manualClose) return;
        set({ status: 'error', error: i18n.t('errors.reconnecting') });
        // Reconnect with capped, jittered backoff and never give up: the bridge keeps its jobs
        // running, so the page only has to find it again (restart, laptop sleep, network change).
        const delay = Math.min(15000, 1000 * 2 ** Math.min(retry++, 4)) * (0.75 + Math.random() * 0.5);
        if (retry > 6) set({ error: i18n.t('errors.restartBridge') });
        retryTimer = setTimeout(() => void get().connect(u, tok, { silent: true }), delay);
      };
      return true;
    } catch (e: any) {
      const code = e instanceof BridgeError ? e.code : undefined;
      set({ status: 'error', error: e?.message ?? String(e), errorCode: code });
      void get().checkLocalNetwork();
      if (code === 'token') writeToken('');
      else if (opts.silent) {
        // Do not retry a stale session token on every page load when the
        // optional local bridge is not running. The user can reconnect from
        // Agent Lab after starting the bridge.
        writeAutoConnect(false);
        if (retry > 0) {
          const delay = Math.min(15000, 1000 * 2 ** Math.min(retry++, 4)) * (0.75 + Math.random() * 0.5);
          retryTimer = setTimeout(() => void get().connect(u, tok, { silent: true }), delay);
        }
      }
      return false;
    }
  },

  disconnect() {
    manualClose = true;
    clearTimeout(retryTimer);
    bridge.close();
    writeToken('');
    writeAutoConnect(false);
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

/** Restore a bridge only after this tab has successfully connected once. */
export function shouldAutoConnectBridge(): boolean {
  return readAutoConnect();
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

// After sleep or a network change, retry immediately instead of waiting out the backoff.
if (typeof window !== 'undefined') {
  const wake = () => {
    const st = useConnection.getState();
    if (st.status === 'error' && st.token && !manualClose && retry > 0) {
      clearTimeout(retryTimer);
      void st.connect(undefined, undefined, { silent: true });
    }
  };
  window.addEventListener('online', wake);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && wake());
}
