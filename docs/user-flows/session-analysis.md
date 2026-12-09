# Session analysis – user flows

Cockburn-style use cases. **Scope:** AI Agent Session Analyzer (web app, plus the local bridge where noted). **Level:** user goal unless stated. Requirements for this domain: [EARS](../ears/session-analysis.md).

## UC-ANA-1: Inspect what happened in a session

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Developer: understand where time, tokens and effort went. Reviewer: see evidence, not a summary. |
| **Preconditions** | At least one session is loaded. |
| **Minimal guarantees** | Viewing never changes the session. |
| **Success guarantees** | The developer has located the steps that matter (failures, loops, edits, claims). |
| **Trigger** | Developer opens a session from the Sessions list. |

**Main success scenario**

1. The app shows the header: duration, tokens, cost (reported or estimated) and the heuristic quality score.
2. Developer browses the tabs: Trace (span tree), Timeline, Conversation, Files (diffs), Metrics, Evals, Insights.
3. Developer selects a span or event to see its input, output, status and usage.
4. Injected context (system reminders, environment blocks) is hidden unless turned on in Settings.

**Extensions**

- 1a. The session id is unknown in this browser: the app says it was not found and links back to Sessions.
- 3a. The developer follows a citation from the judge or assistant: the app jumps to that event.

## UC-ANA-2: Read metrics, loops and unverified "pass" claims

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Developer: find waste and false success quickly. Interviewer: judge how a candidate steered the agent. |
| **Preconditions** | A session is open. |
| **Minimal guarantees** | Metrics are computed locally and deterministically. |
| **Success guarantees** | The developer knows the session's scores and where loops and unverified claims happened. |
| **Trigger** | Developer opens the Metrics tab. |

**Main success scenario**

1. The app shows stat tiles: duration, tokens with cache-hit ratio, cost, tool calls, files edited, tests/builds and whether the work was verified after the last edit.
2. It shows the four heuristic scores with explanations, tokens per model call, stage mix, edit churn and a per-tool table.
3. The Friction card counts loops, retries, corrections, interruptions, compactions, API errors and unverified "pass" claims.
4. Developer clicks a loop's ends or file-changing call, or a claim and its latest run, to jump to the event.

**Extensions**

- 3a. No loops or claims: the counts show 0 and no links are shown.
- 1a. The model reported no usage: the token chart says so.
