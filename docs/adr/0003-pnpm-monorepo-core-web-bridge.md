# 0003. pnpm monorepo: core, web and bridge

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

The same parsing and metrics logic is needed by the web app, by tests and by exports, while the local bridge must stay a dependency-light Node script that runs straight from GitHub with `npx`.

## Decision

Use a pnpm workspace with three packages: `packages/core` (TypeScript library: model, adapters, metrics, evals, exports), `apps/web` (React + Vite app that bundles core) and `packages/bridge` (plain ESM Node, only `ws` as dependency). Skills live in `skills/` and are bundled into the web app by `packages/skills`.

## Consequences

- Core is tested in isolation with vitest and has no browser or Node-only dependencies.
- The bridge does not import core; the few shapes they share (job files, export format) are kept in step by tests.
- The root `package.json` exposes the bridge as `bin`, so `npx -y github:ArjunwadkarAjay/ai-agent-session-analyzer` works without publishing to npm.

## References

- `260549f`
- `2fc9dc4`
- `1c6e5b4`
- `pnpm-workspace.yaml`
