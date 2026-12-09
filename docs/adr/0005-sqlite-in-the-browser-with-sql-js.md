# 0005. Read SQLite in the browser with sql.js and WAL replay

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

OpenCode stores sessions in `opencode.db` with a write-ahead log. Recent messages may exist only in `opencode.db-wal`, and the WebAssembly SQLite build cannot open WAL databases.

## Decision

Load sql.js lazily (only when an OpenCode database is opened) and, before opening, apply the WAL frames to the database image in TypeScript (`applyWal`).

## Consequences

- OpenCode sessions load fully in the browser, including the newest messages.
- Users must pick the whole folder so the `-wal` file comes along (the Sources page says so).
- The WAL replay is our own code and is covered by tests.

## References

- `260549f`
- `packages/core/src/sqlite-wal.ts`
- `apps/web/src/lib/sqljs.ts`
