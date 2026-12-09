# 0006. Run coding agents over ACP through an optional local bridge

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

Users want analysis (judging, summaries, skill recommendations) done by the coding agent they already have, with its own login and project skills, not only by an API key. A browser cannot start local processes, and agents expose different CLIs.

## Decision

Ship an optional localhost bridge (Node) that the app talks to over WebSocket. The bridge starts agents through the Agent Client Protocol over stdio: maintained ACP adapters for Claude Code and Codex (`@agentclientprotocol/*`), native ACP modes for OpenCode, Gemini, Copilot CLI, Pi and Cursor. Agents run in the folder the bridge was started from, so project skills are visible. Every ACP exchange is recorded to `~/.asa/acp-recordings` (opt out with `--no-record`).

## Consequences

- One protocol for all agents; commands can be overridden with `ASA_ACP_<AGENT>`.
- The bridge's ACP client answers agent requests it does not support with "method not found", so agent-specific extensions cannot hang a run.
- The bridge also became the way to read folders browsers block (`~/Library`, `%APPDATA%`) and Cursor's database.
- Without the bridge the app still works (API key or file jobs, ADR 0012).

## References

- `1c6e5b4`
- `d3418e9`
- `packages/bridge/bin/bridge.mjs`
- `packages/bridge/lib/acp.mjs`
