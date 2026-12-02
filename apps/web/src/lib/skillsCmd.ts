/**
 * Commands shown in the UI for installing the analysis skills (vercel-labs `skills` CLI)
 * and for starting the local bridge straight from GitHub.
 */
export const REPO = 'ArjunwadkarAjay/ai-agent-session-analyzer';
export const DEFAULT_APP_ORIGIN = 'https://arjunwadkarajay.github.io';

export interface SkillAgent {
  /** id used by the app / bridge */
  id: string;
  /** agent name used by `npx skills add -a` */
  cli: string;
  name: string;
  project: string;
  global: string;
}

/** Install locations follow `npx skills` (project vs `-g`). */
export const SKILL_AGENTS: SkillAgent[] = [
  { id: 'claude-code', cli: 'claude-code', name: 'Claude Code', project: '.claude/skills', global: '~/.claude/skills' },
  { id: 'codex', cli: 'codex', name: 'Codex', project: '.agents/skills', global: '~/.agents/skills' },
  { id: 'opencode', cli: 'opencode', name: 'OpenCode', project: '.agents/skills', global: '~/.config/opencode/skills' },
  { id: 'pi', cli: 'pi', name: 'Pi', project: '.agents/skills', global: '~/.agents/skills' },
  { id: 'copilot-cli', cli: 'github-copilot', name: 'Copilot', project: '.agents/skills', global: '~/.copilot/skills' },
  { id: 'gemini', cli: 'gemini-cli', name: 'Gemini CLI', project: '.agents/skills', global: '~/.gemini/skills' },
];

export type SkillScope = 'global' | 'project';

export function skillsCommand(agentIds: string[], scope: SkillScope): string {
  const agents = SKILL_AGENTS.filter((a) => agentIds.includes(a.id)).map((a) => `-a ${a.cli}`);
  return ['npx skills add', REPO, ...agents, scope === 'global' ? '-g' : '', '-y'].filter(Boolean).join(' ');
}

/** Where a scope installs for the selected agents (deduplicated), for the hint under the command. */
export function skillsTargets(agentIds: string[], scope: SkillScope): string[] {
  return [...new Set(SKILL_AGENTS.filter((a) => agentIds.includes(a.id)).map((a) => (scope === 'global' ? a.global : a.project)))];
}

/** Command that starts the bridge from GitHub. Adds --app when the app is not served from the default site. */
export function bridgeCommand(): string {
  const base = `npx -y github:${REPO}`;
  if (typeof location === 'undefined' || location.origin === DEFAULT_APP_ORIGIN) return base;
  return `${base} --app ${location.origin}${location.pathname}`;
}
