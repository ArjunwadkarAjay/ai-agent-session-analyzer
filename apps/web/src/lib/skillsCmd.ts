/**
 * Commands shown in the UI for installing the analysis skills (vercel-labs `skills` CLI)
 * and for starting the local bridge straight from GitHub.
 */
export const REPO = 'ArjunwadkarAjay/ai-agent-session-analyzer';
export const DEFAULT_APP_ORIGIN = 'https://arjunwadkarajay.github.io';
export const DEFAULT_APP_PATH = '/ai-agent-session-analyzer/';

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
  { id: 'cursor', cli: 'cursor', name: 'Cursor CLI', project: '.agents/skills', global: '~/.cursor/skills' },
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

/** The app URL the bridge should reopen, matching the site currently in this tab. */
export function appUrlForBridge(): string {
  if (typeof window === 'undefined') return `${DEFAULT_APP_ORIGIN}${DEFAULT_APP_PATH}#/lab`;
  const path = window.location.pathname.replace(/index\.html$/, '') || '/';
  return `${window.location.origin}${path}#/lab`;
}

/** The bridge's npm package (https://www.npmjs.com/package/@ai-agent-session-analyzer/bridge). */
export const BRIDGE_PACKAGE = '@ai-agent-session-analyzer/bridge';

/**
 * Command that starts the bridge from npm and pairs it with this app instance.
 * `@latest` makes npx check for a newer release instead of reusing an old copy from its cache.
 */
export function bridgeCommand(): string {
  return `npx -y ${BRIDGE_PACKAGE}@latest --app ${appUrlForBridge()}`;
}
