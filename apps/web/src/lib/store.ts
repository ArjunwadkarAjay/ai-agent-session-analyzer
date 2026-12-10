import { create } from 'zustand';
import i18n from 'i18next';
import { useMemo } from 'react';
import {
  computeMetrics,
  parseAgentFiles,
  importFile,
  DEFAULT_WEIGHTS,
  LITELLM_PRICES_URL,
  parseLiteLLMPrices,
  catalogFrom,
  type CompactCatalog,
  type PriceCatalog,
  type AgentId,
  type Session,
  type SessionMetrics,
  type ScoreWeights,
  type Price,
  type SourceFile,
  type EvalResult,
} from '@asa/core';
import { loadAllSessions, saveSessions, deleteSessions, kvGet, kvSet, lsGet, lsSet, clearSessions } from './db';
import { walkDirectory, ensurePermission, pickDirectory } from './fs';
import { loadSqlJs } from './sqljs';

export type ParsableAgent = Exclude<AgentId, 'unknown'>;

export interface SourceRecord {
  id: string;
  agent: ParsableAgent | 'mixed';
  kind: 'directory' | 'files' | 'import' | 'bridge';
  name: string;
  handle?: FileSystemDirectoryHandle;
  addedAt: number;
  lastScan?: number;
  sessionCount: number;
  warnings?: string[];
  needsPermission?: boolean;
}

export type LlmProvider = 'anthropic' | 'openai' | 'openrouter' | 'gemini';

export type AnalysisTask = 'judge' | 'summary' | 'optimize' | 'recommend' | 'assistant';
export interface CustomMetric {
  id: string;
  label: string;
  description: string;
}
export interface CustomSkill {
  name: string;
  content: string;
  updatedAt: number;
}

export interface Settings {
  weights: ScoreWeights;
  /** Your own price rows (regex → USD per 1M tokens). They win over the LiteLLM catalog. */
  priceOverrides: Price[];
  provider: LlmProvider;
  model: string;
  rememberKey: boolean;
  appUrl: string;
  bridgeUrl: string;
  redact: { secrets: boolean; emails: boolean; homePaths: boolean; thinking: boolean; toolOutputs: boolean };
  hideInjected: boolean;
  systemPrompts: Record<AnalysisTask, string>;
  customMetrics: CustomMetric[];
  skills: CustomSkill[];
}

export const DEFAULT_MODELS: Record<LlmProvider, string> = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-5.1',
  openrouter: 'anthropic/claude-sonnet-5.5',
  gemini: 'gemini-4-hydrogen',
};

const defaultSettings: Settings = {
  weights: DEFAULT_WEIGHTS,
  priceOverrides: [],
  provider: 'anthropic',
  model: DEFAULT_MODELS.anthropic,
  rememberKey: false,
  appUrl: typeof location !== 'undefined' ? location.origin + location.pathname.replace(/index\.html$/, '') : '',
  bridgeUrl: 'ws://localhost:47321',
  redact: { secrets: true, emails: false, homePaths: false, thinking: false, toolOutputs: false },
  hideInjected: true,
  systemPrompts: { judge: '', summary: '', optimize: '', recommend: '', assistant: '' },
  customMetrics: [],
  skills: [],
};

export interface PriceInfo {
  status: 'loading' | 'live' | 'cached' | 'fallback';
  count: number;
  fetchedAt?: number;
  error?: string;
}

interface Busy {
  sourceId?: string;
  message: string;
  progress?: number;
}

interface State {
  ready: boolean;
  sessions: Record<string, Session>;
  sessionSource: Record<string, string>;
  sources: SourceRecord[];
  busy: Busy | null;
  settings: Settings;
  apiKey: string;
  compare: string[];
  agentFilter: ParsableAgent[];
  workspace: FileSystemDirectoryHandle | null;
  metricsVersion: number;
  priceCatalog: PriceCatalog | undefined;
  priceInfo: PriceInfo;

  init(): Promise<void>;
  refreshPrices(): Promise<void>;
  addDirectorySource(agent: ParsableAgent): Promise<SourceRecord | null>;
  rescan(sourceId: string, requestPermission?: boolean): Promise<void>;
  addFiles(agent: ParsableAgent, files: SourceFile[], name: string): Promise<number>;
  importFiles(files: SourceFile[]): Promise<{ count: number; errors: string[]; ids: string[] }>;
  addSessions(sessions: Session[], source: Omit<SourceRecord, 'sessionCount' | 'addedAt'> & { addedAt?: number }): Promise<void>;
  removeSource(id: string): Promise<void>;
  removeSession(id: string): Promise<void>;
  clearAll(): Promise<void>;
  addEval(sessionId: string, ev: EvalResult): void;
  addInsight(sessionId: string, insight: NonNullable<Session['insights']>[number]): void;
  setSettings(p: Partial<Settings>): void;
  setApiKey(k: string): void;
  toggleCompare(id: string): void;
  setCompare(ids: string[]): void;
  setAgentFilter(a: ParsableAgent[]): void;
  setWorkspace(h: FileSystemDirectoryHandle | null): void;
  importBackup(data: unknown): Promise<{ sessions: number }>;
}

function loadSettings(): Settings {
  const stored = lsGet<Partial<Settings> & { prices?: unknown }>('asa-settings', {});
  delete stored.prices; // pre-LiteLLM price table; prices now come from LiteLLM
  return { ...defaultSettings, ...stored, priceOverrides: stored.priceOverrides ?? [], systemPrompts: { ...defaultSettings.systemPrompts, ...(stored.systemPrompts ?? {}) }, customMetrics: stored.customMetrics ?? [], skills: stored.skills ?? [] };
}

const uid = () => Math.random().toString(36).slice(2, 10);

async function persistSources(sources: SourceRecord[]) {
  await kvSet(
    'sources',
    sources.map(({ needsPermission, ...s }) => s),
  );
}

export const useStore = create<State>((set, get) => ({
  ready: false,
  sessions: {},
  sessionSource: {},
  sources: [],
  busy: null,
  settings: loadSettings(),
  apiKey: '',
  compare: [],
  agentFilter: [],
  workspace: null,
  metricsVersion: 0,
  priceCatalog: undefined,
  priceInfo: { status: 'loading', count: 0 },

  async init() {
    const [stored, sources, workspace, key] = await Promise.all([loadAllSessions(), kvGet<SourceRecord[]>('sources'), kvGet<FileSystemDirectoryHandle>('workspace'), kvGet<string>('apiKey')]);
    const sessions: Record<string, Session> = {};
    const sessionSource: Record<string, string> = {};
    for (const s of stored) {
      sessions[s.session.id] = s.session;
      sessionSource[s.session.id] = s.sourceId;
    }
    const srcs = sources ?? [];
    for (const s of srcs) if (s.handle) s.needsPermission = !(await ensurePermission(s.handle));
    // Prices: show the cached LiteLLM catalog immediately, then always refresh it from LiteLLM.
    const cached = await kvGet<{ fetchedAt: number; catalog: CompactCatalog }>('litellm-prices');
    const priceCatalog = cached ? catalogFrom(cached.catalog) : undefined;
    set({
      sessions,
      sessionSource,
      sources: srcs,
      workspace: workspace ?? null,
      apiKey: key ?? '',
      ready: true,
      priceCatalog,
      priceInfo: cached ? { status: 'cached', count: priceCatalog!.size, fetchedAt: cached.fetchedAt } : { status: 'loading', count: 0 },
    });
    void get().refreshPrices();
  },

  async refreshPrices() {
    set({ priceInfo: { ...get().priceInfo, status: get().priceCatalog ? get().priceInfo.status : 'loading', error: undefined } });
    try {
      const res = await fetch(LITELLM_PRICES_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const compact = parseLiteLLMPrices(await res.json());
      const n = Object.keys(compact).length;
      if (n < 50) throw new Error('unexpected price file');
      const fetchedAt = Date.now();
      await kvSet('litellm-prices', { fetchedAt, catalog: compact });
      set({ priceCatalog: catalogFrom(compact), priceInfo: { status: 'live', count: n, fetchedAt }, metricsVersion: get().metricsVersion + 1 });
    } catch (e: any) {
      const info = get().priceInfo;
      set({ priceInfo: { ...info, status: get().priceCatalog ? 'cached' : 'fallback', error: e?.message ?? String(e) } });
    }
  },

  async addDirectorySource(agent) {
    // Reuse the last connected folder as the picker's starting location. This
    // avoids making users navigate back through their session directory every
    // time they reconnect a source.
    const previous = [...get().sources].reverse().find((s) => s.kind === 'directory' && s.agent === agent && s.handle);
    const handle = await pickDirectory(`asa-${agent}`, 'read', previous?.handle ?? null);
    if (!handle) return null;
    const existing = get().sources.find((s) => s.kind === 'directory' && s.agent === agent && s.name === handle.name);
    const src: SourceRecord = existing ?? { id: uid(), agent, kind: 'directory', name: handle.name, handle, addedAt: Date.now(), sessionCount: 0 };
    src.handle = handle;
    src.needsPermission = false;
    set({ sources: existing ? get().sources.map((s) => (s.id === src.id ? { ...src } : s)) : [...get().sources, src] });
    await persistSources(get().sources);
    await get().rescan(src.id);
    return get().sources.find((s) => s.id === src.id) ?? src;
  },

  async rescan(sourceId, requestPermission = false) {
    const src = get().sources.find((s) => s.id === sourceId);
    if (!src?.handle || src.agent === 'mixed') return;
    const ok = await ensurePermission(src.handle, 'read', requestPermission || true);
    if (!ok) {
      set({ sources: get().sources.map((s) => (s.id === sourceId ? { ...s, needsPermission: true } : s)) });
      return;
    }
    set({ busy: { sourceId, message: i18n.t('busy.scanning', { name: src.name }) } });
    try {
      const files = await walkDirectory(src.handle, src.agent, (p) => set({ busy: { sourceId, message: i18n.t('busy.scanningFiles', { name: src.name, count: p.files }) } }));
      set({ busy: { sourceId, message: i18n.t('busy.parsing', { count: files.length }) } });
      const { sessions, warnings } = await parseAgentFiles(src.agent, files, { loadSqlJs });
      // replace this source's sessions
      const old = Object.entries(get().sessionSource)
        .filter(([, sid]) => sid === sourceId)
        .map(([id]) => id);
      const keep = new Set(sessions.map((s) => s.id));
      const removed = old.filter((id) => !keep.has(id));
      // preserve evals / insights already attached
      for (const s of sessions) {
        const prev = get().sessions[s.id];
        if (prev?.evals) s.evals = prev.evals;
        if (prev?.insights) s.insights = prev.insights;
      }
      await deleteSessions(removed);
      await get().addSessions(sessions, { ...src, lastScan: Date.now(), warnings, needsPermission: false });
      const st = get();
      const nextSessions = { ...st.sessions };
      const nextSource = { ...st.sessionSource };
      for (const id of removed) {
        delete nextSessions[id];
        delete nextSource[id];
      }
      set({ sessions: nextSessions, sessionSource: nextSource });
    } finally {
      set({ busy: null });
    }
  },

  async addSessions(sessions, source) {
    const st = get();
    const src: SourceRecord = { addedAt: Date.now(), ...source, sessionCount: sessions.length } as SourceRecord;
    const nextSessions = { ...st.sessions };
    const nextSource = { ...st.sessionSource };
    for (const s of sessions) {
      nextSessions[s.id] = s;
      nextSource[s.id] = src.id;
    }
    const exists = st.sources.some((s) => s.id === src.id);
    const sources = exists ? st.sources.map((s) => (s.id === src.id ? { ...s, ...src } : s)) : [...st.sources, src];
    set({ sessions: nextSessions, sessionSource: nextSource, sources, metricsVersion: st.metricsVersion + 1 });
    await saveSessions(sessions.map((session) => ({ session, sourceId: src.id })));
    await persistSources(sources);
  },

  async addFiles(agent, files, name) {
    set({ busy: { message: i18n.t('busy.parsing', { count: files.length }) } });
    try {
      const { sessions, warnings } = await parseAgentFiles(agent, files, { loadSqlJs });
      await get().addSessions(sessions, { id: uid(), agent, kind: 'files', name, warnings, lastScan: Date.now() });
      return sessions.length;
    } finally {
      set({ busy: null });
    }
  },

  async importFiles(files) {
    const errors: string[] = [];
    const all: Session[] = [];
    set({ busy: { message: i18n.t('busy.importing', { count: files.length }) } });
    try {
      // group each database with its wal
      const db: SourceFile[] = [];
      for (const [agent, name] of [['opencode', /opencode\.db(-wal)?$/], ['cursor', /state\.vscdb(-wal)?$/]] as const) {
        const group = files.filter((f) => name.test(f.path));
        if (!group.length) continue;
        db.push(...group);
        const r = await parseAgentFiles(agent, group, { loadSqlJs });
        all.push(...r.sessions);
        errors.push(...r.warnings);
      }
      for (const f of files.filter((x) => !db.includes(x))) {
        try {
          const r = await importFile(f, { loadSqlJs });
          if (!r.sessions.length) errors.push(`${f.path}: no sessions found`);
          all.push(...r.sessions);
        } catch (e: any) {
          errors.push(`${f.path}: ${e.message}`);
        }
      }
      if (all.length) await get().addSessions(all, { id: uid(), agent: 'mixed', kind: 'import', name: files.length === 1 ? files[0].path.split('/').pop()! : `${files.length} imported files`, lastScan: Date.now() });
      return { count: all.length, errors, ids: all.map((s) => s.id) };
    } finally {
      set({ busy: null });
    }
  },


  async removeSource(id) {
    const st = get();
    const ids = Object.entries(st.sessionSource)
      .filter(([, s]) => s === id)
      .map(([sid]) => sid);
    const sessions = { ...st.sessions };
    const sessionSource = { ...st.sessionSource };
    for (const sid of ids) {
      delete sessions[sid];
      delete sessionSource[sid];
    }
    const sources = st.sources.filter((s) => s.id !== id);
    set({ sessions, sessionSource, sources, compare: st.compare.filter((c) => !ids.includes(c)) });
    await deleteSessions(ids);
    await persistSources(sources);
  },

  async removeSession(id) {
    const st = get();
    const sessions = { ...st.sessions };
    delete sessions[id];
    set({ sessions, compare: st.compare.filter((c) => c !== id) });
    await deleteSessions([id]);
  },

  async clearAll() {
    await clearSessions();
    await kvSet('sources', []);
    set({ sessions: {}, sessionSource: {}, sources: [], compare: [] });
  },

  addEval(sessionId, ev) {
    const s = get().sessions[sessionId];
    if (!s) return;
    const next = { ...s, evals: [...(s.evals ?? []), ev] };
    set({ sessions: { ...get().sessions, [sessionId]: next } });
    void saveSessions([{ session: next, sourceId: get().sessionSource[sessionId] ?? 'import' }]);
  },

  addInsight(sessionId, insight) {
    const s = get().sessions[sessionId];
    if (!s) return;
    const next = { ...s, insights: [...(s.insights ?? []), insight] };
    set({ sessions: { ...get().sessions, [sessionId]: next } });
    void saveSessions([{ session: next, sourceId: get().sessionSource[sessionId] ?? 'import' }]);
  },

  setSettings(p) {
    const settings = { ...get().settings, ...p };
    lsSet('asa-settings', settings);
    set({ settings, metricsVersion: p.weights || p.priceOverrides ? get().metricsVersion + 1 : get().metricsVersion });
    if (p.rememberKey === false) void kvSet('apiKey', '');
    if (p.rememberKey === true && get().apiKey) void kvSet('apiKey', get().apiKey);
  },

  setApiKey(k) {
    set({ apiKey: k });
    if (get().settings.rememberKey) void kvSet('apiKey', k);
  },

  toggleCompare(id) {
    const c = get().compare;
    set({ compare: c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-4) });
  },
  setCompare(ids) {
    set({ compare: ids.slice(0, 4) });
  },
  setAgentFilter(a) {
    set({ agentFilter: a });
  },
  setWorkspace(h) {
    set({ workspace: h });
    void kvSet('workspace', h ?? undefined);
  },

  async importBackup(data) {
    const value = data as any;
    if (!value || value.format !== 'asa-local-backup' || !Array.isArray(value.sessions)) throw new Error(i18n.t('errors.badBackup'));
    const imported = value.sessions.filter((x: any) => x?.session?.id && x.session.events && x.session.meta);
    await saveSessions(imported);
    const settings = value.settings && typeof value.settings === 'object' ? { ...get().settings, ...value.settings, systemPrompts: { ...get().settings.systemPrompts, ...(value.settings.systemPrompts ?? {}) } } : get().settings;
    lsSet('asa-settings', settings);
    const importedSources = Array.isArray(value.sources) ? value.sources : get().sources;
    if (Array.isArray(value.sources)) await kvSet('sources', value.sources);
    const sessions = { ...get().sessions };
    const sessionSource = { ...get().sessionSource };
    for (const item of imported) { sessions[item.session.id] = item.session; sessionSource[item.session.id] = item.sourceId ?? 'import'; }
    set({ settings, sessions, sessionSource, sources: importedSources, metricsVersion: get().metricsVersion + 1 });
    return { sessions: imported.length };
  },
}));

/* ───────── metrics cache ───────── */
const cache = new WeakMap<Session, { v: number; m: SessionMetrics }>();

export function getMetrics(s: Session): SessionMetrics {
  const { metricsVersion, settings, priceCatalog } = useStore.getState();
  const hit = cache.get(s);
  if (hit && hit.v === metricsVersion) return hit.m;
  const m = computeMetrics(s, { prices: settings.priceOverrides, catalog: priceCatalog, weights: settings.weights });
  cache.set(s, { v: metricsVersion, m });
  return m;
}

export function useMetrics(s: Session | undefined): SessionMetrics | undefined {
  const v = useStore((st) => st.metricsVersion);
  return useMemo(() => (s ? getMetrics(s) : undefined), [s, v]);
}

export function useSessionList(): Session[] {
  const sessions = useStore((s) => s.sessions);
  return useMemo(() => Object.values(sessions).sort((a, b) => (b.meta.startedAt ?? 0) - (a.meta.startedAt ?? 0)), [sessions]);
}
