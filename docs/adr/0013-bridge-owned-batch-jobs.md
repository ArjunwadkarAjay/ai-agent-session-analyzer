# 0013. Batch jobs owned by the bridge survive reloads and drops

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

Batch jobs over many sessions take minutes. Reloading the page or a dropped WebSocket used to leave jobs stuck as running or lost.

## Decision

The bridge owns batch jobs (protocol 3): `job-start` hands all prompts to the bridge, which runs every step itself and keeps results in memory; `job-status` returns each step's state. Closing a socket no longer aborts batch runs. The app stores job records in IndexedDB and, after reconnecting, calls `reconcileBridgeJobs()` to collect results. Pending requests fail as recoverable `disconnected` errors instead of hanging.

## Consequences

- Jobs survive page reloads and short disconnects.
- Results live in the bridge's memory: restarting the bridge loses unfinished jobs, which the app then marks as errors.
- Interactive chats are still tied to their socket and end when it closes.

## References

- `aa8f95a`
- `2389853`
- `apps/web/src/lib/jobs.ts`
- `apps/web/src/lib/connection.ts`
