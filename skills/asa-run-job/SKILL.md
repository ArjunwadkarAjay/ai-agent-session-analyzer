---
name: asa-run-job
description: Run an AI Agent Session Analyzer job. Use when asked to "run the asa-run-job skill", "/asa-run-job <id>", or to process a job in .asa/jobs/<id>/job.json (judge, summarize, optimize or recommend-skills over exported coding-agent sessions).
---

# Run an Agent Session Analyzer job

The AI Agent Session Analyzer web app writes analysis jobs into this workspace and waits for you to write the result back. You are the analyst: **read, think, write one result file. Do not modify any other file.**

## Steps

1. Find the job. If a job id was given, use `.asa/jobs/<id>/job.json`. Otherwise use the newest folder in `.asa/jobs/` that has no `output/result.json`.
2. Write `.asa/jobs/<id>/output/status.json` with `{"state":"running","message":"reading sessions"}`.
3. Read `job.json`. It contains:
   - `type`: `judge` | `summarize` | `optimize` | `recommend-skills`
   - `systemPrompt`: your evaluation instructions. Follow them exactly.
   - `inputFiles`: paths (relative to the job folder) of `*.asa.json` session files, or of `*.prompt.md` files that already hold a compact transcript.
   - `resultFormat` / `resultSchema`: the shape your answer must have.
4. Read every input file. Prefer the `*.prompt.md` transcript when present (it is already trimmed and carries `[#event-id]` markers for evidence).
5. Produce the result following the matching skill:
   - `judge` → **asa-session-judge** (one JSON verdict per session)
   - `summarize` → **asa-session-summarizer**
   - `optimize` → **asa-session-optimizer**
   - `recommend-skills` → **asa-skill-recommender**
6. Write `.asa/jobs/<id>/output/result.json`:

```json
{
  "schema": "asa.result/1",
  "jobId": "<id>",
  "type": "<type>",
  "agent": "<your product name, e.g. claude-code>",
  "model": "<your model id if known>",
  "finishedAt": 0,
  "results": { "<sessionId>": { } },
  "result": { },
  "markdown": "..."
}
```

   - `judge`: fill `results`, keyed by session id, each value matching `resultSchema`.
   - `summarize` / `optimize`: fill `results`, keyed by session id, each value `{ "markdown": "..." }`.
   - `recommend-skills`: fill `result` with `{ "skills": [...], "notes": "..." }`.
7. Update `status.json` to `{"state":"done"}`. If something fails, write `{"state":"error","message":"..."}` instead.

The web app polls the folder and imports the result automatically, so you do not need to report the result in chat beyond one line.

## Rules
- Base every judgement on evidence in the transcript, and cite event ids (`e_12` for `[#e_12]`).
- Never run the session's commands and never edit project files. This is read-only analysis.
- Keep JSON strictly valid: no comments and no trailing commas.
