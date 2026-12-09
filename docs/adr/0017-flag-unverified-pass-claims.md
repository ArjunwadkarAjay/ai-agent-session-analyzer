# 0017. Flag "tests pass" claims against the recorded commands

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

Feedback on the project: agents often say "all tests pass" without having run them. The judge reads raw (truncated) tool output, but nothing pointed it at these claims.

## Decision

While computing metrics, find sentences in the main agent's messages that claim tests or the build pass (skipping plans, questions, conditionals and negations), and compare them with the last matching test or build command before them. Flag `never_ran`, `last_run_failed` or `stale` (a file changed after the last passing run). Findings lower the process score a little, show in the Friction card, and are passed to the judge as candidates for `false_success_claim` / `no_verification`.

## Consequences

- A cheap, explainable check that needs no model.
- Phrase matching is heuristic: unusual wording is missed, and false positives are possible; ROADMAP asks for a measurement on real sessions.
- Sub-agent claims are ignored; their runs still count as evidence.

## References

- `1c5d1ef`
- `packages/core/src/metrics.ts`
- `packages/core/test/claims.test.ts`
