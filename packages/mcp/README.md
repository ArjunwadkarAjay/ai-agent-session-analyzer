# @ai-agent-session-analyzer/mcp

An [MCP](https://modelcontextprotocol.io) server for [AI Agent Session Analyzer](https://arjunwadkarajay.github.io/ai-agent-session-analyzer/). It gives a coding agent read-only tools over the sessions stored on your computer, and the analyzer's default skills.

It runs on its own. It doesn't need the web app or the bridge, and it has no runtime dependencies.

## Add it to your agent

Claude Code:

```bash
claude mcp add asa -- npx -y @ai-agent-session-analyzer/mcp
```

Any other MCP client: run `npx -y @ai-agent-session-analyzer/mcp` as a stdio server.

From a clone of the repository:

```bash
pnpm --filter @ai-agent-session-analyzer/mcp build
claude mcp add asa -- node /path/to/repo/packages/mcp/bin/asa-mcp.mjs
```

## Tools

Every tool only reads. Nothing changes the agent or any file.

| Tool | What it returns |
|---|---|
| `list_sessions` | Sessions on this computer, newest first, with tool calls, errors and the quality score. Filter by agent, project or title. |
| `session_metrics` | The deterministic metrics for one session: tokens, cost, tool errors, loops, read-before-edit, verification after the last edit, unverified "tests pass" claims, scores. |
| `session_checks` | Repeated failures (one call failed 3+ times) and unverified edits (code edited with no test or build after it), each with its event IDs. |
| `current_session_checks` | The same checks on the Claude Code session running in this project right now. Useful before the agent says it is done. |
| `session_report` | The findings for a session, and an instruction line for `CLAUDE.md` / `AGENTS.md` only when the same check fired in at least 3 sessions of the project. For a person to review. |
| `get_events` | Events of a session (prompts, replies, tool calls), clipped to 2,000 characters per field. Read the evidence of a finding by event ID. |
| `list_skills`, `get_skill` | The analyzer's skills and their full instructions. |

## Skills

The default skills from the repository's [`skills/`](../../skills) folder are built in:
- `asa-session-judge`
- `asa-session-summarizer`
- `asa-session-optimizer`
- `asa-skill-recommender`
- `asa-run-job`

Each skill is served three ways, so every client can reach it:
- as a **prompt** with the skill's name, with an optional `session_id` argument;
- as a **resource** at `skill://<name>/SKILL.md`;
- through the `get_skill` tool.

`--skills-dir <dir>` adds your own skills (`<dir>/<name>/SKILL.md`); a skill with the same name replaces the default.

## Sessions it reads

| Agent | Folder |
|---|---|
| Claude Code | `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR/projects`) |
| Codex | `~/.codex/sessions` and `archived_sessions` (or `$CODEX_HOME`) |
| Pi | `~/.pi/agent/sessions` |
| Copilot CLI | `~/.copilot/session-state` |
| ACP recordings | `~/.asa/acp-recordings` |

OpenCode, Cursor and VS Code Copilot Chat are not read by this server yet. Use the web app for those.

## Privacy

Session data is read on your computer, but whatever a tool returns goes to your agent's model provider like any other tool output. By default, secrets, e-mail addresses and home-folder paths are masked in the text the tools return. `--no-redact` turns that off.

## Options

```
--cwd <dir>            Project folder for current_session_checks (default: current folder)
--agents <a,b>         Agents to read (default: claude-code,codex,pi,copilot-cli,acp)
--root <agent>=<dir>   Read an agent's sessions from another folder (repeatable)
--skills-dir <dir>     Extra skills folder (repeatable)
--no-default-skills    Serve only the skills from --skills-dir
--no-redact            Return session text as is
```

## Use the pieces on their own

The package is three independent parts, also exported as a library (`dist/asa-mcp.mjs`):

| Part | File | What it does |
|---|---|---|
| Protocol | `src/protocol.ts` | `McpServer`: a dependency-free MCP server over stdio (tools, prompts, resources) |
| Sessions | `src/sessions.ts` | `SessionStore`: reads and caches agent sessions from disk |
| Skills | `src/skills.ts` | `loadSkills`: the default skills plus extra folders |

`createServer()` in `src/server.ts` combines them.

## Releasing

Bump `version` in `packages/mcp/package.json`, then push a tag `mcp-v<version>` (for example `mcp-v0.0.1`). The **Stage MCP server on npm** workflow tests and builds the package and stages it on npm. A maintainer approves it on npmjs.com before it is public. A version with a `-` (like `0.0.2-beta.0`) goes to the `beta` tag.

## License

Apache-2.0
