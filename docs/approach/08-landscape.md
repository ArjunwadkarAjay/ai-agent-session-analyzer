# 8. Landscape: who has built something similar, and how we differ

- **Status:** Research notes.
- **Caveat:** from search summaries only. I didn't open the repositories, so stars, licenses, maintenance and the quality of their scoring are unverified. Check the projects directly before relying on any of this.

## Tools for agent transcripts and traces

| Project | What it does | Overlap with us |
|---|---|---|
| [TraceRoost](https://github.com/traceroost/core) | Live monitoring through an OpenTelemetry receiver for Claude Code, Codex and Copilot, with local log files filling in history. Flags stuck agents with 16 named signals (e.g. repeated tool calls, unverified test runs). Its "Advisor" suggests `CLAUDE.md`/`AGENTS.md` additions from patterns | **Closest overall.** Overlaps live reading ([01](01-live-tracing.md)) and skill/instruction suggestions |
| [Tracebase](https://github.com/ssreeni1/tracebase) | Imports Codex and Claude JSONL; analyzes failures, context waste and token use; run scorecards; compares two runs | Metrics and Compare |
| [AgentTrace](https://github.com/Vukkisa/agenttrace) | Local CLI that normalizes Claude Code and Codex logs; reports tool failures, duration and cost; exposes an MCP tool | The MCP idea ([02](02-agent-discovery-and-mcp.md)) |
| [claude-tap](https://github.com/liaohch3/claude-tap) | Local proxy and trace viewer that captures live API traffic from many CLIs | Live inspection, not scoring |
| [Agent Sessions](https://github.com/jazzyalex/agent-sessions) | macOS app to browse, search, analyze and resume session history across many agents | Browsing and history |
| [agent-traces (davanstrien)](https://github.com/davanstrien/agent-traces) | Converts Pi, Claude Code and Codex JSONL into Polars and Parquet | Research export |
| [agent-traces (edwarddgao)](https://github.com/edwarddgao/agent-traces) | Agent-friendly semantic search over local Claude Code and Codex traces | Agent access to history |
| [TraceLab](https://github.com/uw-syfi/TraceLab) | Research toolkit to collect, sanitize, analyze and visualize coding-agent traces | Research pipeline |

## Telemetry over MCP, and agent bridges

[Uptrace](https://uptrace.dev/product/mcp), [Convai Analytics](https://convai.com/blog/query-your-convai-analytics-data-with-claude-cursor-codex-or-any-mcp-client), [Datadog MCP Server](https://docs.datadoghq.com/bits_ai/mcp_server/), [Traceway](https://tracewayapp.com/product/agents) and [helix-codex](https://github.com/hesreallyhim/awesome-claude-code/issues/1267). Details are in [02](02-agent-discovery-and-mcp.md#who-has-tried-similar-approaches).

## How we differ

- **Browser-only, no install.** Most of the tools above are a CLI, a macOS app, a local proxy or an OpenTelemetry collector. Ours runs in the browser and keeps data local (ADR [0002](../adr/0002-local-first-browser-only.md)), which suits people who won't install tools.
- **Evidence-linked judging.** Every judge finding cites event IDs that jump to the exact span in the trace. We didn't see this in the other results.
- **Cross-session skill drafts.** The recommender produces `SKILL.md` drafts from repeated workflows across sessions. TraceRoost's Advisor suggests instruction-file edits, which is a narrower version of this.
- **The user's own agent as analyst.** The bridge runs the user's own agent for judging and chat, rather than a separate model.

## Where they are ahead

- **Live ingestion** through OpenTelemetry or a proxy. We have none yet; this is why live tracing is [priority 1](01-live-tracing.md).
- A mature **CLI or MCP server**, and research-grade export to Parquet.
- A **native macOS** experience.
- TraceRoost's **16 stuck-agent signals**, against our loop and claim checks.

## Positioning decision

**Browser-first analysis**, chosen in the discussion over two alternatives:
- leading with live OpenTelemetry ingestion;
- leading with skill generation.

**What this means:**
- The no-install, privacy-first web app stays the core.
- Live reading is added only through the bridge: tail the transcript files first, and add an OTLP receiver later if needed. It only observes and advises.
- Learned changes stay offline and gated.

**Known gaps to close later:**
- live ingestion;
- a CLI/MCP surface;
- parity with TraceRoost's stuck-agent signals.

Recorded in ADR [0022](../adr/0022-phase-2-live-tracing-first.md).
