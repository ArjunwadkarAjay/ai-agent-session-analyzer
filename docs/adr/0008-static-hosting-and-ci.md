# 0008. Static hosting on GitHub Pages, with CI split by job

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

The app has no backend (ADR 0002), so it can be served as static files. Changes should not reach users unless tests pass.

## Decision

Build with Vite and deploy to GitHub Pages from `main` only after the CI workflow succeeds. CI runs three jobs: unit and locale tests (core vitest, bridge node:test, locale parity), typecheck, and Playwright end-to-end tests against a production build.

## Consequences

- Free hosting and a public URL; the bridge pairing defaults to that origin.
- `main` is protected; changes arrive through PRs from `dev`.
- e2e tests cover the bridge with a stub ACP agent, so no real agent is needed in CI.

## References

- `1c6e5b4`
- `471557a`
- `.github/workflows/ci.yml`
- `.github/workflows/pages.yml`
