# 0018. Cursor: ACP for runs, bridge-only history with estimated tokens

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

Feedback asked for Cursor support with token counts. Cursor's CLI has a native ACP server. Its chat history is in one SQLite database (`state.vscdb`) reported at tens of GB, in an undocumented format, and recent versions store zero token counts.

## Decision

- Run Cursor through the bridge like other agents: `cursor-agent acp` (fallback `agent acp`).
- Read history only through the bridge: open the database read-only with `node:sqlite`, use key-range scans, and send one small `<composerId>.cursor.json` per chat (newest 300, 400 MB cap). The browser shows Cursor as bridge-only.
- Use Cursor's token counts when present; otherwise estimate about 4 characters per token, mark the session `tokenSource: estimated` and add a note to the session.

## Consequences

- Cursor chats can be analysed like any other agent's, including the claim check.
- Token and cost figures for Cursor are estimates; users are told.
- Needs Node 22.5+ for the bridge to read history.
- The format may change; older `agentKv:*` rows are not read yet (ROADMAP).

## References

- `01b9e8a`
- `2913bf4`
- `packages/bridge/lib/cursor.mjs`
- `packages/core/src/adapters/cursor.ts`
