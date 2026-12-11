# 7. Scope: which agents, how to connect them, and at what level

- **Status:** Proposal, nothing built yet.

## Coding agents only, or any agent?

Partly any agent. The core is agent-neutral, but several metrics and rules only make sense for coding.

- **Works for any agent.** The normalized event model uses ACP vocabulary: messages, thoughts, tool calls, plans (ADR [0004](../adr/0004-normalized-session-model-with-adapters.md)). Most of the analysis applies to any agent that calls tools:
  - loop detection;
  - tool error rate;
  - cost and tokens;
  - user corrections;
  - the LLM judge;
  - claims;
  - process mining.
- **Coding-specific.** These need equivalents for other domains:
  - read-before-edit;
  - edit churn;
  - "verified after the last edit";
  - test and build detection;
  - contracts based on exit codes and file paths.

  For a support agent, for example, the equivalent might be "checked the order before refunding".
- **How to generalize.** Keep one shared engine, and ship rules in **packs**: a coding pack (what exists now) and packs for other domains, each with its own metrics and contracts.

## Connecting any agent in the app

**Today:**
- **Session folders** for Claude Code, Codex, OpenCode, Pi, Copilot CLI, VS Code Copilot Chat and Cursor ([sources and import](../user-flows/sources-and-import.md)).
- **File import:** OTLP JSON, the app's `.asa.json` export, and ACP recordings.
- **Running agents:** the bridge runs any ACP agent, and `ASA_ACP_<AGENT>` overrides an agent's command.

**To connect "any agent":**
- **An OpenTelemetry receiver in the bridge.** Agent frameworks that emit OpenTelemetry's GenAI conventions could stream live into the app. Which frameworks emit them needs checking one by one.
- **A documented JSONL format.** Any custom agent can write one line per event in our normalized format, and the app imports it without a dedicated adapter.
- **More adapters** where a popular agent has its own log format.

## Global or project level

Both, with project settings overriding global ones:

| Item | Global (`~/.asa/`) | Project (`.asa/` in the repo) |
|---|---|---|
| Rules and contracts | Personal defaults | Team rules, committed with the code |
| Baselines | All your sessions | Sessions in this project (already grouped by project path) |
| Skills | `npx skills add … -g` | Project install, as today |
| Approved learnings | Personal habits | Project conventions |

The bridge can read `.asa/` from the folder it runs in. This is the same constraint already handled for project skills: the agent and the bridge must start in that folder. Session data stays in the browser either way.

## Will the harness improve the user's experience?

Yes, but only through a loop that people approve. It won't change things on its own.

**How it improves:**
1. Findings become proposals: a rule, a skill or a `CLAUDE.md` line.
2. When a proposal is accepted, the app measures whether later sessions improve against the baseline.
3. Over time, rules mined from the user's own sessions and judge calibration from their own labels make the app fit their work.

**What it won't do:** change the agent's behaviour by itself. Every change needs approval ([06](06-harness-and-self-improvement.md)), and an "improvement" is real only if the before-and-after comparison shows it with enough sessions.

**Risks:**
- the agent learning to satisfy the metric rather than do the task;
- noisy suggestions from too few sessions;
- lessons from one project leaking into another. Project-level overrides exist to prevent this.

## Summary

- The engine is agent-neutral; the current rules are coding-specific.
- Global and project levels both work, and project settings win.
- Improvements to the user's experience are real only when suggestions are approved and measured.
