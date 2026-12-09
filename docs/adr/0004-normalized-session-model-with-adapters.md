# 0004. Normalized session model with one adapter per agent

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

Every coding agent stores sessions differently: JSONL transcripts (Claude Code, Codex, Pi, Copilot CLI), SQLite (OpenCode, Cursor), patch logs (VS Code Copilot Chat), ACP recordings. Metrics, evaluation and views should not care which.

## Decision

Define one `Session` model (`asa.session/1`) whose events use the Agent Client Protocol vocabulary (user, llm, tool with ACP `ToolKind`, plan, compaction, subagent, system). Each agent gets an `Adapter` with `accepts(path)`, optional `sniff(firstChunk, path)` and `parse(files, ctx)`. Drag-and-drop import sniffs the agent from file content.

## Consequences

- Adding an agent means writing one adapter and registering it; nothing downstream changes (Cursor in ADR 0018 is an example).
- Adapters for undocumented formats are written to tolerate missing fields and report warnings instead of failing.
- Some agent-specific detail is lost in normalization; adapters keep extras in `meta`.

## References

- `260549f`
- `packages/core/src/model.ts`
- `packages/core/src/adapters/`
