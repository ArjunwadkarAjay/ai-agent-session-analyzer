# Phase 2 approach: live tracing, deterministic analysis and a self-improving harness

- **Status:** Proposal. Built so far: [live tracing](01-live-tracing.md#first-build) for Claude Code, and the [MCP server](02-agent-discovery-and-mcp.md) (`packages/mcp`). Everything else in this folder is not built yet.
- **Date:** 2026-12-11
- **Branch:** `phase2-approach`
- **Research caveat:** the research was gathered from web-search summaries, not from reading the full papers. Every number and claim needs checking against its source before we build on it. See [research.md](research.md).

This folder records the phase 2 design discussions:
- how agents can discover and use the analyzer while they work;
- how to trace a session live;
- how to make the analysis more mathematical and deterministic;
- where an LLM still helps;
- how a harness could improve the user's sessions over time, and how far that can be automated.

## Priority order

1. **[Live tracing](01-live-tracing.md).** Read a session while it runs, show what is happening, and recommend improvements at the end of the session.
2. [Agent discovery and MCP](02-agent-discovery-and-mcp.md): how an agent finds and calls the analyzer during a task.
3. [Claims](03-claims.md): findings stored as evidence-backed records, readable through MCP tools.
4. [Deterministic analysis](04-deterministic-analysis.md): 12 approaches for rule-based, statistical and reproducible analysis.
5. [Where LLMs help](05-where-llms-help.md): what stays with a model, and how to keep it trustworthy.
6. [Harness and self-improvement](06-harness-and-self-improvement.md): staged harness, automatic rule proposals, and AI instead of human approval.
7. [Scope, agents and levels](07-scope-agents-and-levels.md): coding agents vs any agent, connecting any agent, global vs project.
8. [Landscape](08-landscape.md): who has built similar tools, and how we differ.
9. [Research and links](research.md): every paper and project referenced, by topic.

## Decisions taken in the discussion

- **Browser-first positioning.** The no-install, privacy-first web app stays the core. Our differentiators are:
  - evidence-linked judging, where every finding cites the event IDs behind it;
  - cross-session `SKILL.md` drafts that a human reviews;
  - the user's own agent working as analyst through the bridge.

  See [08-landscape.md](08-landscape.md).
- **Live tracing comes first.** Live reading goes through the bridge, which tails transcript files first. It **observes and advises only**.
- **Learned changes are gated.** Skills, instruction files and blocking rules change only with approval, after a backtest. See [06](06-harness-and-self-improvement.md).
- **The deterministic catalogue is a list of options, not an order.** No build order has been chosen. See [04](04-deterministic-analysis.md).

ADR [0022](../adr/0022-phase-2-live-tracing-first.md) records these decisions as a proposal.

## How this relates to existing docs

- [ROADMAP.md](../../ROADMAP.md):
  - Roadmap **phase 3, "Close the improvement loop"**, is detailed here by the harness, the claims and the gated self-improvement material.
  - Discovery, the roadmap's **phases 1–2**, is covered in [02](02-agent-discovery-and-mcp.md). It discusses how MCP tools relate to the roadmap's A2A principle.
  - The roadmap's **loop-detection experiments** connect to item 11 in [04](04-deterministic-analysis.md).
- **ADRs.** Phase 2 builds on these:
  - [0011](../adr/0011-heuristic-metrics-plus-llm-judge.md): deterministic metrics plus an LLM judge;
  - [0014](../adr/0014-loop-triage.md): loop triage;
  - [0017](../adr/0017-flag-unverified-pass-claims.md): flagging unverified "tests pass" claims.
- **Terms.** New terms (live tracing, harness, claim, conformance checking, control chart, conformal interval, shadow mode, canary) are in [terms.md](../terms.md).
