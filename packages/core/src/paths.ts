import type { AgentId } from './model';

export type OS = 'macos' | 'windows' | 'linux';

export interface AgentLocation {
  agent: Exclude<AgentId, 'unknown' | 'acp'>;
  /** Folder to pick in the browser's directory picker */
  folder: Record<OS, string>;
  /** What lives inside the folder */
  layout: string;
  envOverride?: string;
  /** Extra locations worth knowing about */
  alternatives?: Partial<Record<OS, string[]>>;
  /** Chromium blocks some system folders in showDirectoryPicker */
  pickerBlocked?: Partial<Record<OS, string>>;
  /** Only the local bridge can read this agent's history (the browser loads its exported files). */
  bridgeOnly?: boolean;
  notes?: string;
}

export const AGENT_LOCATIONS: AgentLocation[] = [
  {
    agent: 'claude-code',
    folder: { macos: '~/.claude/projects', linux: '~/.claude/projects', windows: '%USERPROFILE%\\.claude\\projects' },
    layout: '<project-slug>/<session-id>.jsonl (+ <session-id>/subagents/*.jsonl)',
    envOverride: 'CLAUDE_CONFIG_DIR',
    notes: 'Claude Code deletes transcripts older than 30 days by default (cleanupPeriodDays in settings.json).',
  },
  {
    agent: 'codex',
    folder: { macos: '~/.codex/sessions', linux: '~/.codex/sessions', windows: '%USERPROFILE%\\.codex\\sessions' },
    layout: 'YYYY/MM/DD/rollout-<timestamp>-<uuid>.jsonl',
    envOverride: 'CODEX_HOME',
    alternatives: { macos: ['~/.codex/archived_sessions'], linux: ['~/.codex/archived_sessions'], windows: ['%USERPROFILE%\\.codex\\archived_sessions'] },
  },
  {
    agent: 'opencode',
    folder: { macos: '~/.local/share/opencode', linux: '~/.local/share/opencode', windows: '%USERPROFILE%\\.local\\share\\opencode' },
    layout: 'opencode.db (+ opencode.db-wal) – older versions: storage/{session,message,part}/**.json',
    envOverride: 'XDG_DATA_HOME / OPENCODE_DB',
    notes: 'Pick the whole opencode folder so the -wal file is included and recent messages are not missed.',
  },
  {
    agent: 'pi',
    folder: { macos: '~/.pi/agent/sessions', linux: '~/.pi/agent/sessions', windows: '%USERPROFILE%\\.pi\\agent\\sessions' },
    layout: '--<cwd>--/<timestamp>_<uuid>.jsonl (tree of entries with id / parentId)',
    envOverride: 'PI_CODING_AGENT_DIR',
  },
  {
    agent: 'copilot-cli',
    folder: { macos: '~/.copilot/session-state', linux: '~/.copilot/session-state', windows: '%USERPROFILE%\\.copilot\\session-state' },
    layout: '<session-id>/events.jsonl (legacy: <session-id>.jsonl)',
    envOverride: 'COPILOT_HOME',
  },
  {
    agent: 'vscode-copilot',
    folder: {
      macos: '~/Library/Application Support/Code/User/workspaceStorage',
      linux: '~/.config/Code/User/workspaceStorage',
      windows: '%APPDATA%\\Code\\User\\workspaceStorage',
    },
    layout: '<workspace-hash>/chatSessions/<id>.json(l)',
    alternatives: {
      macos: ['~/Library/Application Support/Code/User/globalStorage/emptyWindowChatSessions', '~/Library/Application Support/Code - Insiders/User/workspaceStorage'],
      linux: ['~/.config/Code/User/globalStorage/emptyWindowChatSessions', '~/.config/Code - Insiders/User/workspaceStorage'],
      windows: ['%APPDATA%\\Code\\User\\globalStorage\\emptyWindowChatSessions', '%APPDATA%\\Code - Insiders\\User\\workspaceStorage'],
    },
    pickerBlocked: {
      macos: 'Chrome blocks ~/Library in the folder picker. Copy workspaceStorage to another folder first (cp -R …), or use the local bridge.',
      windows: 'Chrome blocks %APPDATA% in the folder picker. Copy workspaceStorage elsewhere first, or use the local bridge.',
    },
  },
  {
    agent: 'cursor',
    folder: {
      macos: '~/Library/Application Support/Cursor/User/globalStorage',
      linux: '~/.config/Cursor/User/globalStorage',
      windows: '%APPDATA%\\Cursor\\User\\globalStorage',
    },
    layout: 'state.vscdb (SQLite: cursorDiskKV composerData:<id>, bubbleId:<id>:<bubble>) → loaded as <id>.cursor.json',
    envOverride: 'CURSOR_USER_DIR',
    bridgeOnly: true,
    pickerBlocked: {
      macos: 'Cursor keeps every chat in one SQLite database that can grow to tens of GB. Load it with the local bridge, which reads it in place and sends one small file per chat.',
      linux: 'Cursor keeps every chat in one SQLite database that can grow to tens of GB. Load it with the local bridge, which reads it in place and sends one small file per chat.',
      windows: 'Cursor keeps every chat in one SQLite database that can grow to tens of GB. Load it with the local bridge, which reads it in place and sends one small file per chat.',
    },
    notes: 'Recent Cursor versions store zero token counts locally; tokens are then estimated from text length (about 4 characters per token). The format is undocumented and may change between Cursor versions.',
  },
];

export function detectOS(nav: { userAgent?: string; platform?: string; userAgentData?: { platform?: string } } | undefined): OS {
  const p = (nav?.userAgentData?.platform ?? nav?.platform ?? nav?.userAgent ?? '').toLowerCase();
  if (p.includes('mac') || p.includes('iphone') || p.includes('ipad')) return 'macos';
  if (p.includes('win')) return 'windows';
  return 'linux';
}

export function revealHiddenHint(os: OS): string {
  if (os === 'macos') return 'In the picker press ⌘ Shift . to show hidden folders such as .claude, or press ⌘ Shift G and paste the path.';
  if (os === 'windows') return 'Paste the path into the picker\'s address bar; %USERPROFILE% expands to C:\\Users\\<you>.';
  return 'In the GTK picker press Ctrl+H to show hidden folders, or Ctrl+L and paste the path.';
}

/** Shell command that copies a picker-blocked folder somewhere pickable. */
export function copyCommand(loc: AgentLocation, os: OS): string | undefined {
  if (!loc.pickerBlocked?.[os] || loc.bridgeOnly) return undefined;
  const src = loc.folder[os];
  if (os === 'windows') return `robocopy "${src}" "%USERPROFILE%\\Documents\\agent-sessions\\${loc.agent}" *.json *.jsonl /S`;
  return `mkdir -p ~/agent-sessions && rsync -a --include='*/' --include='*.json' --include='*.jsonl' --exclude='*' "${src.replace('~', '$HOME')}/" ~/agent-sessions/${loc.agent}/`;
}
