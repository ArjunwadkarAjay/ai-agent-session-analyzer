import type { AgentId, Session } from '../model';
import type { SourceFile } from '../source';

export interface ParseContext {
  /** Lazily load sql.js (OpenCode). Provided by host (browser: wasm url; node: fs). */
  loadSqlJs?: () => Promise<any>;
  onWarning?: (msg: string) => void;
}

export interface Adapter {
  id: AgentId;
  /** Does this file belong to this adapter? (used to filter a picked directory) */
  accepts(path: string): boolean;
  /** Content sniffing when a single file is imported without context. */
  sniff?(firstChunk: string, path: string): boolean;
  parse(files: SourceFile[], ctx: ParseContext): Promise<Session[]>;
}
