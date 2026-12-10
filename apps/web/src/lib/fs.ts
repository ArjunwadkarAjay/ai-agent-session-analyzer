import type { SourceFile } from '@asa/core';
import { ADAPTERS, type AgentId } from '@asa/core';

/** Folders never worth walking (huge or irrelevant). */
const SKIP_DIRS = new Set(['node_modules', '.git', 'snapshot', 'snapshots', 'bin', 'log', 'logs', 'cache', 'Cache', 'tool-output', 'shell-snapshots', 'statsig', 'todos', 'GPUCache', 'Code Cache', 'CachedData', 'blob_storage', 'IndexedDB', 'Service Worker', 'plugins', 'debug']);
const MAX_FILE = 300 * 1024 * 1024;

function wrapFile(path: string, getFile: () => Promise<File>, size?: number, lastModified?: number): SourceFile {
  let cached: File | null = null;
  const get = async () => (cached ??= await getFile());
  return {
    path,
    size,
    lastModified,
    async text() {
      return (await get()).text();
    },
    async bytes() {
      return new Uint8Array(await (await get()).arrayBuffer());
    },
  };
}

export function fileToSource(f: File, path?: string): SourceFile {
  return wrapFile(path ?? ((f as any).webkitRelativePath || f.name), async () => f, f.size, f.lastModified);
}

export interface WalkProgress {
  files: number;
  dirs: number;
  current?: string;
}

/** Walk a directory handle, returning files the agent's adapter accepts. Paths are prefixed with the root folder's name. */
export async function walkDirectory(root: FileSystemDirectoryHandle, agent: Exclude<AgentId, 'unknown'>, onProgress?: (p: WalkProgress) => void, signal?: AbortSignal): Promise<SourceFile[]> {
  const adapter = ADAPTERS[agent];
  const out: SourceFile[] = [];
  const prog: WalkProgress = { files: 0, dirs: 0 };
  const visit = async (dir: FileSystemDirectoryHandle, rel: string, depth: number) => {
    if (signal?.aborted) return;
    if (depth > 8) return;
    prog.dirs++;
    for await (const [name, handle] of dir.entries() as AsyncIterable<[string, FileSystemHandle]>) {
      const path = `${rel}/${name}`;
      if (handle.kind === 'directory') {
        if (SKIP_DIRS.has(name)) continue;
        await visit(handle as FileSystemDirectoryHandle, path, depth + 1);
      } else if (adapter.accepts(path)) {
        const fh = handle as FileSystemFileHandle;
        const file = await fh.getFile();
        // The Cursor adapter reports an oversized database itself instead of silently skipping it.
        if (file.size > MAX_FILE && !/state\.vscdb(-wal)?$/.test(name)) continue;
        out.push(wrapFile(path, () => fh.getFile(), file.size, file.lastModified));
        prog.files++;
        if (prog.files % 25 === 0) onProgress?.({ ...prog, current: path });
      }
    }
  };
  await visit(root, root.name, 0);
  onProgress?.(prog);
  return out;
}

/** Files from <input webkitdirectory> or drag-and-drop (Firefox / Safari fallback). */
export function filesFromInput(list: FileList | File[], agent: Exclude<AgentId, 'unknown'>): SourceFile[] {
  const adapter = ADAPTERS[agent];
  return Array.from(list)
    .map((f) => fileToSource(f))
    .filter((f) => adapter.accepts(f.path));
}

/** Expand dropped DataTransfer items, walking directories via webkitGetAsEntry. */
export async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const out: File[] = [];
  const entries = Array.from(dt.items)
    .map((i) => (i as any).webkitGetAsEntry?.())
    .filter(Boolean);
  if (!entries.length) return Array.from(dt.files);
  const readEntry = async (entry: any, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const f: File = await new Promise((res, rej) => entry.file(res, rej));
      Object.defineProperty(f, 'webkitRelativePath', { value: prefix + f.name });
      out.push(f);
    } else if (entry.isDirectory) {
      if (SKIP_DIRS.has(entry.name)) return;
      const reader = entry.createReader();
      let batch: any[];
      do {
        batch = await new Promise((res, rej) => reader.readEntries(res, rej));
        for (const e of batch) await readEntry(e, `${prefix}${entry.name}/`);
      } while (batch.length);
    }
  };
  for (const e of entries) await readEntry(e, '');
  return out;
}

export async function filesFromZip(file: File): Promise<SourceFile[]> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(file);
  const out: SourceFile[] = [];
  zip.forEach((path, entry) => {
    if (entry.dir) return;
    out.push({
      path,
      async text() {
        return entry.async('string');
      },
      async bytes() {
        return entry.async('uint8array');
      },
    });
  });
  return out;
}

export async function ensurePermission(handle: FileSystemHandle, mode: 'read' | 'readwrite' = 'read', request = false): Promise<boolean> {
  const h = handle as any;
  try {
    if ((await h.queryPermission?.({ mode })) === 'granted') return true;
    if (request && (await h.requestPermission?.({ mode })) === 'granted') return true;
  } catch {
    /* ignore */
  }
  return false;
}

export async function pickDirectory(id: string, mode: 'read' | 'readwrite' = 'read', startIn?: FileSystemDirectoryHandle | null): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await (window as any).showDirectoryPicker({
      id: id.replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'asa',
      mode,
      // Passing no startIn lets Chromium use the last directory selected for
      // this picker id. This matters on macOS, where the configured `~` path
      // cannot be passed to the browser as a native filesystem path.
      ...(startIn === null ? {} : { startIn: startIn ?? 'documents' }),
    });
  } catch (e: any) {
    if (e?.name === 'AbortError') return null;
    throw e;
  }
}

export async function writeFile(dir: FileSystemDirectoryHandle, path: string, content: string | Blob) {
  const parts = path.split('/').filter(Boolean);
  let cur = dir;
  for (const p of parts.slice(0, -1)) cur = await cur.getDirectoryHandle(p, { create: true });
  const fh = await cur.getFileHandle(parts[parts.length - 1], { create: true });
  const w = await (fh as any).createWritable();
  await w.write(content);
  await w.close();
}

export async function readFileText(dir: FileSystemDirectoryHandle, path: string): Promise<string | null> {
  try {
    const parts = path.split('/').filter(Boolean);
    let cur = dir;
    for (const p of parts.slice(0, -1)) cur = await cur.getDirectoryHandle(p);
    const fh = await cur.getFileHandle(parts[parts.length - 1]);
    return await (await fh.getFile()).text();
  } catch {
    return null;
  }
}

export async function listDir(dir: FileSystemDirectoryHandle, path: string): Promise<string[]> {
  try {
    let cur = dir;
    for (const p of path.split('/').filter(Boolean)) cur = await cur.getDirectoryHandle(p);
    const names: string[] = [];
    for await (const [name] of cur.entries()) names.push(name);
    return names;
  } catch {
    return [];
  }
}
