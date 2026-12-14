# 0022. Phase 2: live tracing first, observe-only, browser-first

- **Status:** Accepted (2026-12-14: live tracing built for Claude Code)
- **Date:** 2026-12-11

## Context

The phase 2 discussions covered several topics:
- agent discovery (skills, CLI, MCP);
- live tracing;
- a passive analyzer;
- deterministic analysis;
- where an LLM still helps;
- a self-improving harness.

They are recorded in [docs/approach/](../approach/README.md). Similar open-source tools exist (see [landscape](../approach/08-landscape.md)), and the closest, TraceRoost, already does live monitoring. Our app reads sessions only after they end.

## Decision

- **Positioning:** keep the browser-first, local-first app as the core ([0002](0002-local-first-browser-only.md)). Differentiate on:
  - evidence-linked judging;
  - cross-session skill drafts that a human reviews;
  - the user's own agent working as analyst through the bridge.
- **Priority 1 is live tracing** ([approach/01](../approach/01-live-tracing.md)). The bridge tails transcript files, starting with Claude Code, and streams metrics to the app over its existing WebSocket. An OpenTelemetry receiver may follow.
- **Live reading only observes and advises.** It never changes the agent. Recommendations come at the end of a session, only when thresholds are crossed, and with evidence links.
- **Learned changes are gated:**
  - **Report-only rules** may be adopted automatically, after a backtest and a shadow run.
  - **Live warnings** need approval.
  - **Changes to skills, instruction files or blocking rules** always need human approval.
  - **Fixed anchors:** the definition of success and the protected safety rules can't be changed by the loop ([approach/06](../approach/06-harness-and-self-improvement.md)).
- **The deterministic-analysis catalogue** ([approach/04](../approach/04-deterministic-analysis.md)) is a list of options. No build order is decided by this ADR.

## Consequences

- **First step:** confirm that agents flush their logs line by line (done for Claude Code 2.1.346 on 2026-12-14, see [approach/01](../approach/01-live-tracing.md#flush-check-2026-12-14)), then build the Claude Code tailer with two checks (repeated failure, unverified edits) and measure their precision.
- **MCP and A2A:** MCP tools for in-run queries ([approach/02](../approach/02-agent-discovery-and-mcp.md)) must be reconciled with the ROADMAP's A2A principle in a later ADR.
- **Unverified research:** the research behind this ADR comes from search summaries. Each item needs checking before it drives an implementation.
- **Accepting:** this ADR becomes Accepted when live tracing is built, or a later ADR replaces it. Accepted on 2026-12-14 with the Claude Code tailer, the Live page, the two checks and the end-of-session report. The precision of the two checks still has to be measured on labelled sessions.

## References

- [docs/approach/](../approach/README.md)
- [ROADMAP.md](../../ROADMAP.md) (phase 3, "Close the improvement loop")
- [0011](0011-heuristic-metrics-plus-llm-judge.md), [0014](0014-loop-triage.md), [0017](0017-flag-unverified-pass-claims.md)
