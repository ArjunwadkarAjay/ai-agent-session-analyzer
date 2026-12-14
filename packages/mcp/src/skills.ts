/**
 * The analyzer's default skills (the repo's skills/<name>/SKILL.md), served over MCP so an
 * agent gets them without installing anything else.
 *
 * The published server embeds them at build time (__ASA_SKILLS__, see build.mjs). From source
 * (tests, `pnpm --filter @ai-agent-session-analyzer/mcp start`), they are read from the repo.
 * Extra folders (`--skills-dir`) add or override skills by name.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Skill {
  name: string;
  description: string;
  /** the whole SKILL.md, frontmatter included */
  content: string;
  /** the instructions after the frontmatter */
  body: string;
  source: 'default' | string;
}

declare const __ASA_SKILLS__: { name: string; content: string }[] | undefined;

export function parseSkill(content: string, fallbackName: string, source: Skill['source']): Skill {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(content);
  const front = m?.[1] ?? '';
  const field = (k: string) => new RegExp(`^${k}:\\s*(.*)$`, 'm').exec(front)?.[1]?.trim().replace(/^["']|["']$/g, '');
  return { name: field('name') || fallbackName, description: field('description') ?? '', content, body: (m?.[2] ?? content).trim(), source };
}

/** Read every <dir>/<name>/SKILL.md. */
export function readSkillsDir(dir: string, source: Skill['source'] = dir): Skill[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: Skill[] = [];
  for (const e of entries) {
    const file = path.join(dir, e.name, 'SKILL.md');
    if (e.isDirectory() && fs.existsSync(file)) out.push(parseSkill(fs.readFileSync(file, 'utf8'), e.name, source));
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The repo's skills folder, found from this file when running from source. */
function repoSkillsDir(): string | undefined {
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const dir = path.resolve(here, '../../../skills');
    return fs.existsSync(dir) ? dir : undefined;
  } catch {
    return undefined;
  }
}

export function defaultSkills(): Skill[] {
  if (typeof __ASA_SKILLS__ !== 'undefined' && __ASA_SKILLS__) return __ASA_SKILLS__.map((s) => parseSkill(s.content, s.name, 'default'));
  const dir = repoSkillsDir();
  return dir ? readSkillsDir(dir, 'default') : [];
}

/** Default skills plus any extra folders; a later folder replaces a skill with the same name. */
export function loadSkills(extraDirs: string[] = [], opts: { defaults?: boolean } = {}): Skill[] {
  const byName = new Map<string, Skill>();
  if (opts.defaults !== false) for (const s of defaultSkills()) byName.set(s.name, s);
  for (const d of extraDirs) for (const s of readSkillsDir(d)) byName.set(s.name, s);
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}
