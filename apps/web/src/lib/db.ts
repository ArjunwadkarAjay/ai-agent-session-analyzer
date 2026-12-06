import { createStore, get, set, del, entries, clear, setMany, delMany } from 'idb-keyval';
import type { Session } from '@asa/core';

/** IndexedDB persistence: everything stays in this browser. */
const sessionsStore = createStore('asa-sessions', 'sessions');
const kvStore = createStore('asa-kv', 'kv');

export interface StoredSession {
  session: Session;
  sourceId: string;
}

export interface IndexedDbBackup {
  sessions: [string, StoredSession][];
  kv: [string, unknown][];
}

export async function loadAllSessions(): Promise<StoredSession[]> {
  try {
    return (await entries<string, StoredSession>(sessionsStore)).map(([, v]) => v);
  } catch {
    return [];
  }
}

/** Portable snapshot of both application IndexedDB object stores. */
export async function exportIndexedDb(): Promise<IndexedDbBackup> {
  const storedSessions = await entries<string, StoredSession>(sessionsStore);
  const storedKv = await entries<string, unknown>(kvStore);
  return {
    sessions: storedSessions,
    // API keys and directory handles are deliberately not portable backup data.
    kv: storedKv.filter(([key]) => key !== 'apiKey' && key !== 'workspace'),
  };
}

/** Replace the portable portions of IndexedDB with a backup snapshot. */
export async function importIndexedDb(data: unknown) {
  const value = data as Partial<IndexedDbBackup> | null;
  if (!value || !Array.isArray(value.sessions) || !Array.isArray(value.kv)) return;
  const [apiKey, workspace] = await Promise.all([kvGet<string>('apiKey'), kvGet<FileSystemDirectoryHandle>('workspace')]);
  await clear(sessionsStore);
  await clear(kvStore);
  const sessions = value.sessions.filter(([key, item]) => typeof key === 'string' && item?.session?.id && item.session.events && item.session.meta);
  const kv = value.kv.filter(([key]) => typeof key === 'string' && key !== 'apiKey' && key !== 'workspace');
  if (sessions.length) await setMany(sessions, sessionsStore);
  if (kv.length) await setMany(kv, kvStore);
  if (apiKey) await kvSet('apiKey', apiKey);
  if (workspace) await kvSet('workspace', workspace);
}

export async function saveSessions(items: StoredSession[]) {
  try {
    await setMany(items.map((i) => [i.session.id, i]), sessionsStore);
  } catch (e) {
    console.warn('persist failed', e);
  }
}

export async function deleteSessions(ids: string[]) {
  try {
    await delMany(ids, sessionsStore);
  } catch {
    /* ignore */
  }
}

export async function clearSessions() {
  await clear(sessionsStore);
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  try {
    return await get<T>(key, kvStore);
  } catch {
    return undefined;
  }
}

export async function kvSet(key: string, value: unknown) {
  try {
    await set(key, value, kvStore);
  } catch (e) {
    console.warn('kv persist failed', e);
  }
}

export async function kvDel(key: string) {
  try {
    await del(key, kvStore);
  } catch {
    /* ignore */
  }
}

export async function kvEntries<T>(prefix = ''): Promise<[string, T][]> {
  try {
    return (await entries<string, T>(kvStore)).filter(([key]) => key.startsWith(prefix));
  } catch {
    return [];
  }
}

export function lsGet<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function lsSet(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}
