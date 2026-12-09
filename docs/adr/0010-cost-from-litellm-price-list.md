# 0010. Estimate cost from the LiteLLM price list

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Many agents do not report cost. A hand-kept price table goes stale as models change.

## Decision

When an agent reports its own cost, use it. Otherwise price tokens by model in this order: user overrides (Settings), the public LiteLLM price list (fetched when the app opens, last copy cached), built-in defaults. Model ids are normalized so dated, prefixed and dotted variants match.

## Consequences

- Cost is labelled reported, estimated or mixed.
- Opening the app makes one request to raw.githubusercontent.com.
- Estimates are only as good as the token counts (Cursor's are themselves estimated, ADR 0018).

## References

- `d3418e9`
- `packages/core/src/pricing.ts`
