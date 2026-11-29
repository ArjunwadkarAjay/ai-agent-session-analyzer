import { createStore, get, set, del, entries, clear, setMany, delMany } from 'idb-keyval';
import type { Session } from '@asa/core';

/** IndexedDB persistence: everything stays in this browser. */
const sessionsStore = createStore('asa-sessions', 'sessions');
const kvStore = createStore('asa-kv', 'kv');

export interface StoredSession {
  session: Session;
  sourceId: string;
}

export async function loadAllSessions(): Promise<StoredSession[]> {
  try {
    return (await entries<string, StoredSession>(sessionsStore)).map(([, v]) => v);
  } catch {
    return [];
  }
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
