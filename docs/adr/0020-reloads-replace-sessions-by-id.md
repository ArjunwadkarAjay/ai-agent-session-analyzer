# 0020. Reloading replaces sessions by id; one source per bridge agent

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

Loading sessions through the bridge, a file pick or an import created a new source record every time. The sessions themselves were stored by id, but the source list filled with copies such as "claude-code (bridge)". Agent tiles summed the stale counts of every copy. Reloading a session also dropped the evals and insights attached to it, and the toast reported every session as loaded even when nothing was new.

## Decision

- A session id identifies one session. Loading it again **replaces** the stored copy with the incoming one, because the transcript may have grown. It is never added twice. Evals and insights carry over (`mergeIntoLibrary` in `packages/core/src/library.ts`).
- Bridge loads use one stable source per agent, `bridge:<agent>`. Like a folder rescan, a reload drops that source's sessions the agent no longer has. Picking the same folder or importing the same file set reuses its source.
- Source counts are recomputed from session ownership after every change. Sources left with no sessions are removed, except connected folders (`reconcileSources`). The same cleanup runs on startup and removes duplicates left by older versions.
- Toasts report new, updated and unchanged sessions.
- An eval made before the session's last activity is marked "Outdated" (`evalIsStale`).

## Consequences

- Re-syncing is safe and cheap to repeat, and it picks up new turns in sessions that are still running.
- A session belongs to the source that loaded it last. Removing that source removes the session, even if another source could load it again.
- The fingerprint that tells "updated" from "unchanged" is cheap and coarse. It compares the title, event count, last timestamp, end time and models.

## References

- `2946da7`
- `packages/core/src/library.ts`, `packages/core/test/library.test.ts`
- `apps/web/src/lib/store.ts` (`addSessions`, `addBridgeFiles`, `init`)
