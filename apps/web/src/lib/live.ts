import { create } from 'zustand';
import { liveChecks, memoryFile, parseAgentFiles, type AgentId, type LiveStatus, type Session, type SessionMetrics } from '@asa/core';
import { bridge, type LiveBatch } from './bridge';
import { lsGet, lsSet } from './db';
import { getMetrics, useStore } from './store';

/**
 * Live reading of a running append-only coding-agent transcript.
 * The bridge streams new transcript lines; the app keeps them, re-parses with the normal importer
 * every couple of seconds, and runs the same metrics plus the two live checks.
 * It only observes: nothing here changes or messages the agent.
 */

export type LiveFeedback = 'useful' | 'noise';
export type LiveAgentId = Extract<AgentId, 'claude-code' | 'codex' | 'pi' | 'copilot-cli' | 'vscode-copilot' | 'acp'>;
export const LIVE_AGENTS: { id: LiveAgentId; label: string }[] = [
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'codex', label: 'Codex' },
  { id: 'pi', label: 'Pi' },
  { id: 'copilot-cli', label: 'Copilot CLI' },
  { id: 'vscode-copilot', label: 'VS Code Copilot' },
  { id: 'acp', label: 'ACP recordings' },
];
const FEEDBACK_KEY = 'asa-live-feedback';
const PARSE_EVERY_MS = 2000;

interface LiveState {
  status: 'idle' | 'watching' | 'error';
  agent: LiveAgentId;
  /** chosen transcript (projects/<slug>/<id>.jsonl), or undefined to follow the newest */
  target?: string;
  /** the transcript currently being read */
  file?: string | null;
  session?: Session;
  metrics?: SessionMetrics;
  checks?: LiveStatus;
  /** when the last new line arrived (epoch ms) */
  lastLineAt?: number;
  lines: number;
  error?: string;
  /** the user's verdict on each finding, by finding key: how precision is measured (harness stage 2) */
  feedback: Record<string, LiveFeedback>;
  start(target?: string, agent?: LiveAgentId): Promise<void>;
  stop(): void;
  /** stop following and drop the loaded session from the screen */
  clear(): void;
  setFeedback(key: string, v: LiveFeedback | null): void;
}

let watchId = '';
let files = new Map<string, string[]>();
let dirty = false;
let timer: ReturnType<typeof setInterval> | undefined;

function applyBatch(b: LiveBatch) {
  if (b.reset) files = new Map();
  let added = 0;
  for (const f of b.files) {
    if (f.reset || !files.has(f.path)) files.set(f.path, []);
    files.get(f.path)!.push(...f.lines);
    added += f.lines.length;
  }
  dirty = true;
  useLive.setState((s) => ({
    file: b.session,
    lines: [...files.values()].reduce((n, l) => n + l.length, 0),
    lastLineAt: added ? Date.now() : s.lastLineAt,
    ...(b.reset ? { session: undefined, metrics: undefined, checks: undefined, lastLineAt: added ? Date.now() : undefined } : {}),
  }));
}

async function reparse() {
  if (!dirty) return;
  dirty = false;
  const enc = new TextEncoder();
  const src = [...files.entries()].map(([p, lines]) => memoryFile(p, enc.encode(lines.join('\n') + '\n')));
  if (!src.length) return;
  const { sessions } = await parseAgentFiles(useLive.getState().agent, src);
  const main = useLive.getState().file;
  const id = main?.split('/').pop()?.replace(/\.jsonl$/, '');
  const session = sessions.find((s) => s.id === id || (!!id && s.id.endsWith(':' + id))) ?? sessions[0];
  if (!session) return;
  useLive.setState({ session, metrics: getMetrics(session), checks: liveChecks(session) });
}

export const useLive = create<LiveState>((set, get) => ({
  status: 'idle',
  agent: 'claude-code',
  lines: 0,
  feedback: lsGet<Record<string, LiveFeedback>>(FEEDBACK_KEY, {}),

  async start(target, agent = get().agent) {
    get().stop();
    const id = `live-${Date.now().toString(36)}`;
    watchId = id;
    files = new Map();
    dirty = false;
    set({ status: 'watching', agent, target, file: undefined, session: undefined, metrics: undefined, checks: undefined, lines: 0, lastLineAt: undefined, error: undefined });
    timer = setInterval(() => void reparse().catch(() => {}), PARSE_EVERY_MS);
    try {
      await bridge.liveWatch(id, { agent, path: target }, (b) => {
        if (watchId === id) applyBatch(b);
      });
      if (watchId === id) set({ status: 'idle' });
    } catch (e: any) {
      if (watchId !== id) return;
      clearInterval(timer);
      set({ status: 'error', error: e?.message ?? String(e) });
    }
  },

  stop() {
    if (watchId) bridge.liveStop(watchId);
    watchId = '';
    clearInterval(timer);
    // keep the last parse on screen; finish any lines still waiting
    void reparse().catch(() => {});
    if (get().status === 'watching') set({ status: 'idle' });
  },

  clear() {
    get().stop();
    files = new Map();
    dirty = false;
    set({ status: 'idle', file: undefined, session: undefined, metrics: undefined, checks: undefined, lines: 0, lastLineAt: undefined, error: undefined });
  },

  setFeedback(key, v) {
    const feedback = { ...get().feedback };
    if (v) feedback[key] = v;
    else delete feedback[key];
    lsSet(FEEDBACK_KEY, feedback);
    set({ feedback });
  },
}));

/** Precision so far from the user's verdicts, per check (useful / (useful + noise)). */
export function feedbackSummary(feedback: Record<string, LiveFeedback>) {
  const out: Record<string, { useful: number; noise: number }> = {};
  for (const [key, v] of Object.entries(feedback)) {
    const check = key.split(':')[0];
    const c = (out[check] ??= { useful: 0, noise: 0 });
    c[v]++;
  }
  return out;
}

/** Add the session being watched to the library, so the full analysis pages can open it. */
export async function saveLiveSession(): Promise<string | undefined> {
  const { session: s, agent } = useLive.getState();
  if (!s) return;
  await useStore.getState().addSessions([s], { id: `bridge:${agent}`, agent, kind: 'bridge', name: `${agent} (bridge)`, lastScan: Date.now() });
  return s.id;
}
