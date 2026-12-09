# 0002. Local-first, browser-only analyzer with no backend

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

Agent sessions contain source code, file paths, prompts and sometimes secrets. Users need to analyse them without uploading them to someone else's server, and the project should cost nothing to host.

## Decision

Build the analyzer as a static single-page app. Parsing, metrics, evaluation prompts and rendering all run in the browser. Sessions, sources, settings and jobs are stored in IndexedDB (`idb-keyval`) in the user's browser. The only outbound calls are optional: an LLM provider chosen by the user, and the public LiteLLM price list.

## Consequences

- No accounts, no server, nothing to secure on our side; hosting is free (GitHub Pages, ADR 0008).
- Data does not move between browsers or machines; backups are explicit (Settings → Data). API keys and folder handles are deliberately left out of backups.
- Large inputs are limited by browser memory; Cursor's database needed the bridge (ADR 0018).
- Model calls go directly from the browser to the provider with the user's key.

## References

- `2fc9dc4`
- `apps/web/src/lib/db.ts`
- `apps/web/src/lib/store.ts`
