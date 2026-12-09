# 0012. Analysis skills distributed with npx skills; file jobs

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Users who do not want to paste an API key, or whose agent cannot be run through the bridge, still want analysis done by their own agent.

## Decision

Ship analysis skills (`asa-session-judge`, `-summarizer`, `-optimizer`, `asa-skill-recommender`, `asa-run-job`) as Agent Skills, installed with `npx skills add`. A *file job* writes the job spec, redacted sessions and a ready prompt into `<workspace>/.asa/jobs/<id>/`; the user's agent runs the `asa-run-job` skill and writes `output/result.json`, which the app polls and applies.

## Consequences

- Works with any agent that supports skills, with no network path between app and agent.
- Needs a Chromium browser with write access to the workspace folder.
- The job folder format (`asa.job/1`, `asa.result/1`) is a contract between app, skills and bridge.

## References

- `d3418e9`
- `skills/`
- `packages/core/src/jobs.ts`
- `apps/web/src/lib/skillsCmd.ts`
