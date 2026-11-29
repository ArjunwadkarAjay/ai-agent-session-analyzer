---
name: asa-skill-recommender
description: Analyse many coding-agent sessions together and recommend reusable Agent Skills (complete SKILL.md drafts) for repeated workflows, recurring corrections and failures. Use for .asa recommend-skills jobs or when asked which skills to create from past sessions.
---

# Recommend Agent Skills from many sessions

A **skill** is a folder that holds a `SKILL.md` file. The file has YAML front-matter (`name`, `description`) followed by concise instructions. The agent loads a skill when the description matches the task, so the description must say **when** to use it.

## Procedure
1. Read the heuristic patterns supplied with the job (frequent commands, repeated prompts, error-prone tools). Then skim the sessions.
2. Look for:
   - workflows repeated across sessions, such as release steps, test commands, codegen, migrations or deploy checks
   - knowledge the agent rediscovers every time, such as project layout, conventions, env setup or flaky tests
   - recurring user corrections, which point to a missing rule or skill
   - tools that keep failing because of wrong usage
3. Recommend 3–8 skills, ranked by expected time and tokens saved. Skip anything the agent already does well.
4. For each skill, write a complete `SKILL.md` with these parts:
   - front-matter `name` (kebab-case) and `description` (at most 200 chars, saying when to use it)
   - "When to use" and "Steps" sections, using the exact commands and paths seen in the sessions
   - pitfalls observed in the sessions

## Output (JSON)
```json
{"skills": [{"name": "run-project-tests", "description": "...", "why": "seen in 7/12 sessions …", "sessions": ["claude:…"], "skillMd": "---\nname: run-project-tests\n…"}],
 "notes": "markdown: other cross-session optimisation advice"}
```
