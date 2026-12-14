# 2. Agent discovery and MCP

- **Status:** The MCP server is built as a separate package, `packages/mcp` (ADR [0023](../adr/0023-standalone-mcp-server.md)). The `asa` CLI (step 1) is not built.
- **Research caveat:** based on search summaries. See [research.md](research.md#mcp-and-telemetry-for-agents).

The question here is how an agent that is working on a task finds the analyzer and uses it, for example to check its own current session.

## What exists today

- **Skills:** five `SKILL.md` files under `skills/`, installed with `npx skills add`. An agent loads a skill when the skill's description matches the task, so the description is the discovery mechanism.
- **Bridge:** `@ai-agent-session-analyzer/bridge` runs ACP agents and reads session folders.

**Gap:** only the app reads the analysis results. A skill can't reach the browser's data, so an agent mid-task has no way to query session history or metrics.

## The five approaches

| # | Approach | How it works | Pros | Cons |
|---|---|---|---|---|
| 1 | **Skill only** (today) | The skill's description triggers it; the skill tells the agent to run a script or read an exported file | Already built; works with every agent that supports skills; no server | No live data; the agent only sees exported files |
| 2 | **Shell CLI served by the bridge** | `asa sessions --json`, `asa metrics <id>`, `asa find --tool-errors`; the skill documents them, and `asa --help` shows the rest | Works with any agent that can run shell commands; easy to test by hand | The bridge must be running, and the agent must be told the CLI exists; one shell round trip per call |
| 3 | **MCP server** | The bridge, or a small wrapper, exposes `list_sessions`, `session_metrics` and `judge_session` as MCP tools | Strongest discovery: the tools appear in the agent's tool list with typed arguments; one setup line per agent | Each agent registers MCP servers differently; per-agent behaviour is unverified |
| 4 | **Hybrid: MCP plus a skill** *(recommended)* | MCP provides the tools; a skill says when to call them, e.g. "check for loops after three failed edits" | The agent finds the tools and knows when to use them | Two things to maintain and test |
| 5 | **Passive** | A hook or the bridge reads the transcript as it grows and surfaces warnings | Works even when the agent never calls a tool | Hooks differ by agent; moves toward monitoring the agent rather than letting it ask. See [01](01-live-tracing.md) |

**Recommendation:** approach 4.
- Ship read-only MCP tools backed by the bridge, plus one skill that explains when to use them.
- Test each target agent, Claude Code first, before advertising support.
- Approach 2 is the cheap fallback for agents without MCP.

## Proposed steps

1. **An `asa` CLI served by the bridge**, read-only by default.
2. **An MCP server as the main discovery path.** Built as its own package rather than a bridge flag, so it can be used alone: `claude mcp add asa -- npx -y @ai-agent-session-analyzer/mcp`. It serves the default skills too. See ADR [0023](../adr/0023-standalone-mcp-server.md).
3. **"Analyze my current session" during the task.** Built as the `current_session_checks` tool. The bridge already reads Claude Code's transcript folder. It can find the newest transcript for the current project and return live signals: loops, repeated failing tests, edits without verification. The agent can then correct itself mid-task. The agent decides when to call it, so the skill description has to say when.
4. **Learning across sessions.** The recommend-skills job already produces `SKILL.md` drafts. Once agents can query history, those drafts help them avoid repeated mistakes. Approval is covered in [06](06-harness-and-self-improvement.md).

## Open questions

- Should agents get **read-only** access only, or also be able to run the judge, which uses an LLM and costs money? (Decided for now: read-only; see ADR 0023.)
- **MCP first, or the CLI first** since it works with every agent?
- Should agents see **redacted** data by default, as the export settings do (ADR [0019](../adr/0019-exports-html-otlp-redaction.md))? (Decided for now: yes, with `--no-redact` to turn it off.)
- How does each agent load MCP servers and skills in practice? This needs a test per agent.

## How this fits the ROADMAP's A2A principle

[ROADMAP.md](../../ROADMAP.md) says to use **A2A** for agent interoperability: Agent Cards for discovery, and A2A tasks for analysis requests. It also says not to invent a project-specific discovery protocol where A2A fits.

- **MCP and A2A solve different problems.** MCP gives an agent *tools and data* inside its own run. A2A lets one *agent ask another agent* to do a task.
- An MCP server for session queries complements the A2A analysis capability; it does not replace it.
- **Tension to resolve:** if both are built, an agent could reach the analyzer two ways. The ADR for this work should decide which is primary. A reasonable split: MCP for local, in-run queries, and A2A for delegating a full analysis task.

## Who has tried similar approaches

None of these does exactly what we propose, but several are close:

| Project | What it does | Relevance |
|---|---|---|
| [Uptrace](https://uptrace.dev/product/mcp) | MCP server for querying telemetry, with setup for Claude Code and Codex | Telemetry, not transcripts |
| [Convai Analytics](https://convai.com/blog/query-your-convai-analytics-data-with-claude-cursor-codex-or-any-mcp-client) | Session telemetry over MCP to Claude, Cursor and Codex | Conversational AI, not coding agents |
| [Datadog MCP Server](https://docs.datadoghq.com/bits_ai/mcp_server/) | Monitoring data over MCP, with an audit trail of tool calls | Monitoring data |
| [Traceway](https://tracewayapp.com/product/agents) | MCP, skills and a CLI over the same data | Closest to approach 4 |
| [helix-codex](https://github.com/hesreallyhim/awesome-claude-code/issues/1267) | MCP bridge from Claude Code to Codex CLI that parses events into structured traces | One agent driving another, not analysis of past sessions |

**Background:**
- Claude Code and Codex both export OpenTelemetry ([Dash0 comparison](https://www.dash0.com/comparisons/codex-vs-claude-code)).
- A gap is reported for the Codex MCP entry point ([guide](https://codex.danielvaughan.com/2026/04/20/codex-cli-observability-opentelemetry-traces-metrics-production-monitoring/)).

For transcript-analysis tools, see [08-landscape.md](08-landscape.md).
