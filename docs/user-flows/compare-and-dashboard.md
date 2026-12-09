# Compare and dashboard – user flows

Cockburn-style use cases. **Scope:** AI Agent Session Analyzer (web app, plus the local bridge where noted). **Level:** user goal unless stated. Requirements for this domain: [EARS](../ears/compare-and-dashboard.md).

## UC-CMP-1: Compare sessions side by side

| | |
|---|---|
| **Primary actor** | Developer or interviewer |
| **Level** | User goal |
| **Stakeholders and interests** | Interviewer: compare candidates on the same task. Developer: compare agents or models. |
| **Preconditions** | At least two sessions are loaded. |
| **Minimal guarantees** | Comparing changes nothing. |
| **Success guarantees** | 2–4 sessions are shown with metrics, score profile and tool-call sequences against a baseline. |
| **Trigger** | User ticks sessions in the list and chooses **Compare**, or adds them on the Compare page. |

**Main success scenario**

1. The first selected session becomes the baseline.
2. The app shows a metric table with better/worse arrows, a score profile (including judge scores) and coloured tool-call sequences.

**Extensions**

- 1a. Fewer than two sessions selected: the page asks to pick at least two.
- 1b. A fifth session is ticked in the list: the oldest selection is dropped, so at most four are compared.

## UC-CMP-2: Find patterns across all sessions

| | |
|---|---|
| **Primary actor** | Team lead |
| **Level** | User goal |
| **Stakeholders and interests** | Team: see where agents waste time and which workflows to turn into skills. |
| **Preconditions** | Sessions are loaded. |
| **Minimal guarantees** | Nothing is sent anywhere unless the user asks for skill recommendations. |
| **Success guarantees** | The dashboard shows totals, trends, tools by kind and agent, error-prone tools, lowest-scoring sessions and repeated workflows. |
| **Trigger** | User opens Dashboard. |

**Main success scenario**

1. The app aggregates all loaded sessions.
2. User follows a low-scoring session or a repeated workflow.

**Extensions**

- 2a. User chooses **Recommend skills**: a recommend-skills job runs (UC-BRG-2).
