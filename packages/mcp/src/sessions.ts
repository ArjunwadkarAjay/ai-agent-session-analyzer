/**
 * Reads coding-agent sessions straight from their default folders on this computer, with the
 * same importers the web app uses (@asa/core). Read-only. Results are cached per agent and
 * re-parsed only when a file is added, removed or changes size or time.
 *
 * Supported here: agents that write JSONL transcripts (Claude Code, Codex, Pi, Copilot CLI)
 * and the bridge's ACP recordings. OpenCode, Cursor and VS Code need a database or a different
 * layout; they are not read by this server yet.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { memoryFile, parseAgentFiles, type Session } from '@asa/core';

export const MCP_AGENTS = ['claude-code', 'codex', 'pi', 'copilot-cli', 'acp'] as const;
export type McpAgent = (typeof MCP_AGENTS)[number];

export interface StoreOptions {
  /** home folder to resolve default locations against (default: the user's home) */
  home?: string;
  /** replace the folders read for an agent */
  roots?: Partial<Record<McpAgent, string[]>>;
  agents?: McpAgent[];
  /** stop reading an agent's files past this many bytes (default 400 MB, as the bridge) */
  maxBytes?: number;
}

export function defaultRoots(home = os.homedir(), env: NodeJS.ProcessEnv = process.env): Record<McpAgent, string[]> {
  const codex = env.CODEX_HOME || path.join(home, '.codex');
  return {
    'claude-code': [path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'projects')],
    codex: [path.join(codex, 'sessions'), path.join(codex, 'archived_sessions')],
    pi: [path.join(env.PI_CODING_AGENT_DIR || path.join(home, '.pi', 'agent'), 'sessions')],
    'copilot-cli': [path.join(env.COPILOT_HOME || path.join(home, '.copilot'), 'session-state')],
    acp: [path.join(home, '.asa', 'acp-recordings')],
  };
}

const ACCEPT: Record<McpAgent, (p: string) => boolean> = {
  'claude-code': (p) => p.endsWith('.jsonl'),
  codex: (p) => p.endsWith('.jsonl'),
  pi: (p) => p.endsWith('.jsonl'),
  'copilot-cli': (p) => p.endsWith('.jsonl'),
  acp: (p) => p.endsWith('.acp.jsonl'),
};
const SKIP = new Set(['node_modules', '.git', 'snapshot', 'bin', 'log', 'cache', 'tool-output', 'tool-results']);

type FileInfo = { abs: string; rel: string; size: number; mtime: number };

/** Importers prefix ids with a short agent tag ("claude:<uuid>"); accept the bare id too. */
export const matchesId = (id: string, ref: string) => id === ref || id.endsWith(':' + ref);

/** Claude Code names a project folder after its path, with every other character replaced by '-'. */
export const claudeProjectSlug = (cwd: string) => path.resolve(cwd).replace(/[^a-zA-Z0-9]/g, '-');

export class SessionStore {
  readonly roots: Record<McpAgent, string[]>;
  readonly agents: McpAgent[];
  private maxBytes: number;
  private cache = new Map<McpAgent, { sig: string; sessions: Session[] }>();
  warnings: string[] = [];

  constructor(opts: StoreOptions = {}) {
    this.roots = { ...defaultRoots(opts.home), ...opts.roots };
    this.agents = opts.agents ?? [...MCP_AGENTS];
    this.maxBytes = opts.maxBytes ?? 400 * 1024 * 1024;
  }

  /** Transcript files of one agent, paths relative to each root's parent (the layout the importers expect). */
  files(agent: McpAgent): FileInfo[] {
    const out: FileInfo[] = [];
    let total = 0;
    for (const root of this.roots[agent] ?? []) {
      const base = path.basename(root);
      const walk = (dir: string, depth: number) => {
        if (depth > 8) return;
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const e of entries) {
          const abs = path.join(dir, e.name);
          if (e.isDirectory()) {
            if (!SKIP.has(e.name)) walk(abs, depth + 1);
          } else if (ACCEPT[agent](abs)) {
            try {
              const st = fs.statSync(abs);
              if (total + st.size > this.maxBytes) continue;
              total += st.size;
              out.push({ abs, rel: path.posix.join(base, path.relative(root, abs).split(path.sep).join('/')), size: st.size, mtime: st.mtimeMs });
            } catch {
              /* removed while listing */
            }
          }
        }
      };
      walk(root, 0);
    }
    return out;
  }

  private async parse(agent: McpAgent, files: FileInfo[]): Promise<Session[]> {
    const src = files.map((f) => memoryFile(f.rel, new Uint8Array(fs.readFileSync(f.abs)), f.mtime));
    const { sessions, warnings } = await parseAgentFiles(agent, src);
    this.warnings.push(...warnings);
    return sessions;
  }

  async sessions(agent: McpAgent): Promise<Session[]> {
    const files = this.files(agent);
    const sig = files.map((f) => `${f.rel}:${f.size}:${f.mtime}`).join('|');
    const hit = this.cache.get(agent);
    if (hit && hit.sig === sig) return hit.sessions;
    const sessions = files.length ? await this.parse(agent, files) : [];
    this.cache.set(agent, { sig, sessions });
    return sessions;
  }

  /** Every session of the enabled agents, newest first. */
  async all(agent?: McpAgent): Promise<Session[]> {
    const lists = await Promise.all((agent ? [agent] : this.agents).map((a) => this.sessions(a)));
    return lists.flat().sort((a, b) => (b.meta.endedAt ?? b.meta.startedAt ?? 0) - (a.meta.endedAt ?? a.meta.startedAt ?? 0));
  }

  /**
   * Find a session by its id (as list_sessions gives it, e.g. "claude:<uuid>"), by the bare
   * transcript id ("<uuid>"), or by "<agent>:<id>" to pick one agent.
   */
  async get(ref: string): Promise<Session | undefined> {
    const m = /^([a-z-]+):(.+)$/.exec(ref);
    if (m && (MCP_AGENTS as readonly string[]).includes(m[1])) {
      const s = (await this.all(m[1] as McpAgent)).find((x) => matchesId(x.id, m[2]));
      if (s) return s;
    }
    const all = await this.all();
    return all.find((x) => x.id === ref) ?? all.find((x) => matchesId(x.id, ref));
  }

  /**
   * The Claude Code session running in `cwd`: the newest transcript of that project folder.
   * Only that transcript (and its sub-agents) is parsed, so this stays fast on large histories.
   */
  async currentClaude(cwd: string): Promise<Session | undefined> {
    const root = this.roots['claude-code']?.[0];
    if (!root) return undefined;
    const dir = path.join(root, claudeProjectSlug(cwd));
    let newest: FileInfo | undefined;
    try {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!e.isFile() || !e.name.endsWith('.jsonl')) continue;
        const abs = path.join(dir, e.name);
        const st = fs.statSync(abs);
        if (!newest || st.mtimeMs > newest.mtime) newest = { abs, rel: '', size: st.size, mtime: st.mtimeMs };
      }
    } catch {
      return undefined;
    }
    if (!newest) return undefined;
    const base = path.basename(root);
    const relOf = (abs: string) => path.posix.join(base, path.relative(root, abs).split(path.sep).join('/'));
    const files: FileInfo[] = [{ ...newest, rel: relOf(newest.abs) }];
    const sub = path.join(newest.abs.slice(0, -'.jsonl'.length), 'subagents');
    try {
      for (const n of fs.readdirSync(sub)) if (n.endsWith('.jsonl')) {
        const abs = path.join(sub, n);
        const st = fs.statSync(abs);
        files.push({ abs, rel: relOf(abs), size: st.size, mtime: st.mtimeMs });
      }
    } catch {
      /* no sub-agents */
    }
    const id = path.basename(newest.abs, '.jsonl');
    const sessions = await this.parse('claude-code', files);
    return sessions.find((s) => matchesId(s.id, id)) ?? sessions[0];
  }
}
