# 0015. Per-task system prompt overrides

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Teams evaluate sessions against their own standards (for example in interviews or reviews), which the built-in prompts cannot know.

## Decision

Settings has one optional text per task (judge, summary, optimize, recommend, assistant). For the judge it is appended as "Additional evaluator instructions"; for bridge runs it is placed after the built-in system prompt. Custom criteria extend the judge's criteria list.

## Consequences

- Users can tailor evaluation without forking prompts.
- Known gap: batch and file jobs (`systemFor` in `apps/web/src/lib/jobs.ts`) still use only the built-in prompts.

## References

- `7f8897a` (introduced with the issue-template commit)
- `apps/web/src/lib/llm.ts`
- `apps/web/src/lib/store.ts`
