# 0014. Loop findings keep the loop's ends and file-changing calls

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

A "loop" (the same tool call with the same input repeated) is a strong sign of waste, but a bare count does not tell the reader or the judge where to look, or whether a repeat was a legitimate retry after a change.

## Decision

A loop is three or more identical calls. Each `LoopFinding` keeps all matching event ids (first and last are the loop's ends), the calls that changed a file, and those files. The UI links to the ends and the first file-changing call; the judge and optimizer get the same fields and a "loop triage" instruction. The threshold stays at 3: experiments with a two-repeat rule are recorded in ROADMAP and will be revisited.

## Consequences

- Readers and the judge can tell repeated failure from iteration.
- Known issue: failed edits are counted as file-changing calls (ROADMAP).

## References

- `aa8f95a`
- `packages/core/src/metrics.ts`
- `packages/core/test/loops.test.ts`
- `ROADMAP.md`
