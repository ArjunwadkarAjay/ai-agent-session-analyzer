---
name: asa-session-summarizer
description: Summarise a coding-agent session (goal, what happened, outcome, files changed, open risks) in concise Markdown. Use for .asa summarize jobs or when asked to summarise an agent session log.
---

# Summarise a coding-agent session

Write GitHub-flavoured Markdown with exactly these sections:

## Goal
One or two sentences on what the user wanted, including later corrections.

## What happened
5–10 bullets in chronological order. Cite evidence as `[#event-id]`. Mention failed attempts and how they were resolved.

## Outcome
State whether the goal was met and how it was verified (tests, builds, manual checks). Be explicit if nothing was verified.

## Files changed
A bullet list of paths, each with a short note.

## Open issues / risks
Anything left undone, assumptions made, or follow-ups. Write "None" if there are none.

Keep the whole summary under 350 words. Do not invent details that are not in the transcript.
