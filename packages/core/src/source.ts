/** A file made available to adapters, independent of where it came from
 * (File System Access API handle, <input webkitdirectory>, zip, bridge, test fixture). */
export interface SourceFile {
  /** POSIX-style path relative to the picked root, e.g. "projects/-home-me-app/abc.jsonl" */
  path: string;
  size?: number;
  lastModified?: number;
  text(): Promise<string>;
  bytes(): Promise<Uint8Array>;
}

export function memoryFile(path: string, content: string | Uint8Array, lastModified?: number): SourceFile {
  return {
    path,
    lastModified,
    size: typeof content === 'string' ? content.length : content.byteLength,
    async text() {
      return typeof content === 'string' ? content : new TextDecoder().decode(content);
    },
    async bytes() {
      return typeof content === 'string' ? new TextEncoder().encode(content) : content;
    },
  };
}

export function basename(p: string): string {
  const i = p.lastIndexOf('/');
  return i >= 0 ? p.slice(i + 1) : p;
}

export function dirname(p: string): string {
  const i = p.lastIndexOf('/');
  return i >= 0 ? p.slice(0, i) : '';
}
