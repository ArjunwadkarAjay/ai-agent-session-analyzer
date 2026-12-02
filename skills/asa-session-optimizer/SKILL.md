---
name: asa-session-optimizer
description: Find waste and improvement opportunities in a coding-agent session, covering prompting, project memory (CLAUDE.md/AGENTS.md), tool config, model choice and skills. Use for .asa optimize jobs or when asked how to make agent sessions faster, cheaper or more reliable.
---

# Optimise how the agent is used

Use the transcript and metrics (tokens, cache hit ratio, loops, retries, corrections, compactions, test runs) to produce Markdown with these sections:

## Biggest wastes
Up to five items, ordered by impact, each with `[#event-id]` evidence and an estimated cost (tokens or time).

## Prompting improvements
Show how the user could have phrased the request so the agent succeeds first time. Give before/after examples.

## Project memory rules
Exact lines to add to `CLAUDE.md` / `AGENTS.md`, for example build/test commands, conventions and "never do X". Put them in a fenced block that is ready to paste.

## Tooling & config
Cover permissions or allowlists that caused friction, MCP servers or hooks that would help, model or effort choices, and context management (compaction, sub-agents).

## Skills to create
For each skill give its name and a one-line purpose. Only include skills that would have measurably helped in this session.

Be concrete. Avoid generic advice such as "write clearer prompts".
