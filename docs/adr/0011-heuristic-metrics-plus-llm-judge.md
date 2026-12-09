# 0011. Deterministic metrics plus an LLM-as-a-judge

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

Users want to know whether a session went well. Counting is cheap and repeatable but cannot tell whether the task was done; a model can judge the outcome but is costly, variable and can be fooled.

## Decision

Compute deterministic metrics for every session (tokens, cost, errors, loops, tests, churn, stage mix) and four heuristic scores with user-set weights. Offer an optional LLM judge that reads a size-capped transcript (tool outputs truncated) plus the metrics, scores fixed criteria from 1 to 5, picks only from a fixed list of failure-mode labels, and cites event ids. Users can add custom criteria.

## Consequences

- Metrics are always available and identical across runs; the Methodology page explains them.
- Judge results depend on the model and cost tokens; they are stored per session with the judge's name.
- Deterministic findings (loops, unverified claims) are passed to the judge as evidence to confirm, not as verdicts.

## References

- `260549f`
- `fa25d5f`
- `packages/core/src/metrics.ts`
- `packages/core/src/evals.ts`
