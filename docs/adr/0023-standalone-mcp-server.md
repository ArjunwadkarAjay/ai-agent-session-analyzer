# 0023. A standalone MCP server with the default skills

- **Status:** Accepted
- **Date:** 2026-12-14
- **Builds on:** [0022](0022-phase-2-live-tracing-first.md), [approach/02](../approach/02-agent-discovery-and-mcp.md)

## Context

An agent in the middle of a task had no way to query session history or check its own session: only the web app read the analysis. [approach/02](../approach/02-agent-discovery-and-mcp.md) recommends MCP tools plus guidance on when to call them. It proposed a `--mcp` flag on the bridge.

The MCP module should be usable on its own: someone may want only the MCP server, without the web app or the bridge. The analyzer's default skills must be available through it.

## Decision

- **A separate package, `packages/mcp` (`@ai-agent-session-analyzer/mcp`, command `asa-mcp`),** not a flag on the bridge. The bridge and the web app don't depend on it, and it doesn't depend on them.
- **Three parts that work alone:**
  - the protocol (`src/protocol.ts`): a small MCP server over stdio with no dependencies;
  - the session store (`src/sessions.ts`): reads agent folders with the same `@asa/core` importers the app uses;
  - the skills (`src/skills.ts`).

  `createServer()` combines them. We don't use the official MCP SDK: it brings an HTTP stack (express, hono and others) that a local stdio server doesn't need.
- **One file to publish.** esbuild bundles the server, `@asa/core` and the default skills into `dist/asa-mcp.mjs`. The published package has no runtime dependencies.
- **Read-only tools:**
  - `list_sessions`, `session_metrics`, `session_checks`, `current_session_checks`, `session_report`, `get_events`;
  - `list_skills` and `get_skill`.

  Every tool carries the `readOnlyHint` annotation. No tool runs the LLM judge: that answers approach/02's open question with read-only access only.
- **Default skills built in.** Every `skills/<name>/SKILL.md` is served three ways, because clients support MCP features unevenly:
  - as a prompt;
  - as a resource (`skill://<name>/SKILL.md`);
  - through `get_skill`.

  They are embedded at build time, so the published server has them; a test checks that every folder in `skills/` is served. `--skills-dir` adds or overrides skills.
- **When to call the tools** is in the server's `instructions`, sent at `initialize`. That is approach/02's "hybrid": tools plus guidance, without a sixth skill to install.
- **Redacted by default.** Text the tools return is masked for secrets, e-mails and home paths (core's `redactSession`), because tool output goes to the model provider. `--no-redact` turns it off.
- **MCP and A2A:** MCP is for local, in-run queries by the agent at work. Delegating a full analysis task to another agent stays with A2A, as the ROADMAP says.

## Consequences

- Agents can be set up with one line: `claude mcp add asa -- npx -y @ai-agent-session-analyzer/mcp`, once a version is published.
- **Release:** `.github/workflows/publish-mcp.yml` follows the bridge's workflow ([0021](0021-publish-bridge-to-npm.md)). A `mcp-v<version>` tag, or a manual run (a dry run by default), runs the tests and typecheck, builds the bundle, and checks that the bundle serves every default skill from an empty folder. It then stages the version with `npm stage publish` for a maintainer to approve on npmjs.com with 2FA. It uses the same `NPM_TOKEN` secret, refuses a tag that doesn't match the version, skips versions already on npm, and removes the build-only `devDependencies` (which name the unpublished `@asa/core`) before packing.
- Agents that write JSONL transcripts are supported: Claude Code, Codex, Pi, Copilot CLI and ACP recordings. OpenCode, Cursor and VS Code Copilot Chat are not read yet: they need SQLite (sql.js with its WASM file) or a different layout.
- `list_sessions` and other cross-session tools parse every transcript of an agent and cache the result until a file changes. `current_session_checks` parses only the newest transcript of the project. Large histories make the first cross-session call slow.
- Tested in-process and through the built binary over stdio. It has not been tested inside each agent's MCP client yet (approach/02 asks for a test per agent).

## References

- `packages/mcp/`, `.github/workflows/publish-mcp.yml`
- [approach/02](../approach/02-agent-discovery-and-mcp.md), [approach/03](../approach/03-claims.md) (claims over MCP, not built)
