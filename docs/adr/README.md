# Architecture decision records

Format: [Michael Nygard](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions) (Status, Context, Decision, Consequences). ADRs 0002–0019 were reconstructed from the commit history; the date is that of the commit that made the decision.

| ADR | Decision | Status | Date | Commits |
|---|---|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted | 2026-12-09 | – |
| [0002](0002-local-first-browser-only.md) | Local-first, browser-only analyzer with no backend | Accepted | 2026-11-29 | `2fc9dc4` |
| [0003](0003-pnpm-monorepo-core-web-bridge.md) | pnpm monorepo: core, web and bridge | Accepted | 2026-11-29 | `260549f`, `2fc9dc4`, `1c6e5b4` |
| [0004](0004-normalized-session-model-with-adapters.md) | Normalized session model with one adapter per agent | Accepted | 2026-11-29 | `260549f` |
| [0005](0005-sqlite-in-the-browser-with-sql-js.md) | Read SQLite in the browser with sql.js and WAL replay | Accepted | 2026-11-29 | `260549f` |
| [0006](0006-run-agents-over-acp-through-a-local-bridge.md) | Run coding agents over ACP through an optional local bridge | Accepted | 2026-11-29 | `1c6e5b4`, `d3418e9` |
| [0007](0007-bridge-security-loopback-token-origin.md) | Bridge security: loopback only, pairing token, origin allow-list | Accepted | 2026-12-02 | `d3418e9`, `2073629`, `ab2fe88`, `43d031d` |
| [0008](0008-static-hosting-and-ci.md) | Static hosting on GitHub Pages, with CI split by job | Accepted | 2026-12-01 | `1c6e5b4`, `471557a` |
| [0009](0009-twelve-locales-with-parity-checks.md) | Twelve UI languages with locale parity checks | Accepted | 2026-11-30 | `e2bae2b`, `27d3e0f`, `b36cf93` |
| [0010](0010-cost-from-litellm-price-list.md) | Estimate cost from the LiteLLM price list | Accepted | 2026-12-02 | `d3418e9` |
| [0011](0011-heuristic-metrics-plus-llm-judge.md) | Deterministic metrics plus an LLM-as-a-judge | Accepted | 2026-11-29 | `260549f`, `fa25d5f` |
| [0012](0012-skills-and-file-jobs.md) | Analysis skills distributed with npx skills; file jobs | Accepted | 2026-12-02 | `d3418e9` |
| [0013](0013-bridge-owned-batch-jobs.md) | Batch jobs owned by the bridge survive reloads and drops | Accepted | 2026-12-08 | `aa8f95a`, `2389853` |
| [0014](0014-loop-triage.md) | Loop findings keep the loop's ends and file-changing calls | Accepted | 2026-12-08 | `aa8f95a` |
| [0015](0015-per-task-system-prompt-overrides.md) | Per-task system prompt overrides | Accepted | 2026-12-06 | `7f8897a` |
| [0016](0016-license-apache-2.md) | License: Apache-2.0 | Accepted | 2026-12-08 | `d7b63b6`, `e8ed797`, `4688d4e` |
| [0017](0017-flag-unverified-pass-claims.md) | Flag "tests pass" claims against the recorded commands | Accepted | 2026-12-08 | `1c5d1ef` |
| [0018](0018-cursor-acp-and-bridge-only-history.md) | Cursor: ACP for runs, bridge-only history with estimated tokens | Accepted | 2026-12-08 | `01b9e8a`, `2913bf4` |
| [0019](0019-exports-html-otlp-redaction.md) | Exports: self-contained HTML, OTLP, redaction and summary | Accepted | 2026-11-29 | `260549f` |
| [0020](0020-reloads-replace-sessions-by-id.md) | Reloading replaces sessions by id; one source per bridge agent | Accepted | 2026-12-11 | `2946da7` |
| [0021](0021-publish-bridge-to-npm.md) | Publish the bridge to npm | Accepted | 2026-12-11 | `d72f73c` |
| [0022](0022-phase-2-live-tracing-first.md) | Phase 2: live tracing first, observe-only, browser-first | Accepted | 2026-12-11 | – |
| [0023](0023-standalone-mcp-server.md) | A standalone MCP server with the default skills | Accepted | 2026-12-14 | – |
