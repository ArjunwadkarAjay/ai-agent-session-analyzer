# 0007. Bridge security: loopback only, pairing token, origin allow-list

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

The bridge can run agents that edit files and can read session folders, so no website other than the app, and no other machine, may use it. The app is served over HTTPS from GitHub Pages, and browsers restrict public pages from reaching localhost (Chrome's Local Network Access; Safari blocks it outright).

## Decision

- Listen only on `127.0.0.1` and `::1`.
- Require a random token on every connection (`hello` message); the bridge prints a one-click pairing link that carries the token in the URL hash, which the app strips from the address bar after reading.
- Accept only the app's origin, the deployed Pages origin and localhost origins; others are closed with code 1008 unless added with `--origin`.
- In the app, detect Chrome's Local Network Access permission and wait for the user's answer; tell Safari users to use another browser or an API key.

## Consequences

- Pairing is one click, and a leaked page cannot drive the bridge without the token.
- The token lives in session storage, so a new tab needs the link again.
- Browser rules are outside our control; the app explains each failure (`unreachable`, `blocked`, `origin`, `token`, `timeout`).

## References

- `d3418e9` (origin allow-list and token)
- `2073629`
- `ab2fe88`
- `43d031d`
- `packages/bridge/lib/pairing.mjs`
- `apps/web/src/lib/bridge.ts`
- `apps/web/src/lib/browser.ts`
