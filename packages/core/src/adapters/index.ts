import type { AgentId, Session } from '../model';
import type { SourceFile } from '../source';
import type { Adapter, ParseContext } from './types';
import { claudeAdapter } from './claude';
import { codexAdapter } from './codex';
import { opencodeAdapter } from './opencode';
import { piAdapter } from './pi';
import { copilotCliAdapter } from './copilot';
import { vscodeCopilotAdapter } from './vscode';
import { acpAdapter } from './acp';
import { cursorAdapter } from './cursor';

export const ADAPTERS: Record<Exclude<AgentId, 'unknown'>, Adapter> = {
  'claude-code': claudeAdapter,
  codex: codexAdapter,
  opencode: opencodeAdapter,
  pi: piAdapter,
  'copilot-cli': copilotCliAdapter,
  'vscode-copilot': vscodeCopilotAdapter,
  cursor: cursorAdapter,
  acp: acpAdapter,
};

export interface ParseResult {
  sessions: Session[];
  warnings: string[];
}

/** Parse files picked for a known agent. */
export async function parseAgentFiles(agent: Exclude<AgentId, 'unknown'>, files: SourceFile[], ctx: ParseContext = {}): Promise<ParseResult> {
  const adapter = ADAPTERS[agent];
  const warnings: string[] = [];
  const accepted = files.filter((f) => adapter.accepts(f.path));
  try {
    const sessions = await adapter.parse(accepted, { ...ctx, onWarning: (w) => warnings.push(w) });
    return { sessions, warnings };
  } catch (e: any) {
    warnings.push(`${agent}: ${e?.message ?? e}`);
    return { sessions: [], warnings };
  }
}

/** Guess which agent produced a single file (used for drag & drop import). */
export async function sniffAgent(file: SourceFile): Promise<Exclude<AgentId, 'unknown'> | null> {
  if (/opencode\.db$/.test(file.path)) return 'opencode';
  if (/(^|\/)state\.vscdb(-wal)?$/.test(file.path)) return 'cursor';
  const head = (await file.text()).slice(0, 20000);
  const order: Exclude<AgentId, 'unknown'>[] = ['acp', 'cursor', 'codex', 'pi', 'copilot-cli', 'vscode-copilot', 'opencode', 'claude-code'];
  for (const id of order) if (ADAPTERS[id].sniff?.(head, file.path)) return id;
  return null;
}

export type { Adapter, ParseContext };
export { cursorTooBig, CURSOR_BROWSER_MAX_BYTES } from './cursor';
