# Evaluation and insights – user flows

Cockburn-style use cases. **Scope:** AI Agent Session Analyzer (web app, plus the local bridge where noted). **Level:** user goal unless stated. Requirements for this domain: [EARS](../ears/evaluation-and-insights.md).

## UC-EVL-1: Judge a session with an LLM

| | |
|---|---|
| **Primary actor** | Developer or reviewer |
| **Level** | User goal |
| **Stakeholders and interests** | Reviewer: a consistent, evidence-backed score. Developer: control over cost and where data goes. |
| **Preconditions** | A session is open, and an API key is set or the bridge is connected with an available agent. |
| **Minimal guarantees** | On failure the session keeps its earlier evaluations and the error is shown. |
| **Success guarantees** | An evaluation (verdict, 0–100 score, criteria 1–5 with rationale and evidence, failure modes, suggestions) is stored on the session. |
| **Trigger** | User chooses **Judge with API key** or **Judge with my agent** on the Evals tab. |

**Main success scenario**

1. The app builds the judge prompt: criteria (built-in plus custom), allowed failure-mode labels, JSON schema, deterministic metrics (including loops and unverified claims) and a size-capped transcript.
2. Redaction settings are applied before anything leaves the browser.
3. The model or agent answers with JSON; the app extracts and normalises it.
4. The app stores the result and shows a toast with the verdict and score; evidence ids link to events.

**Extensions**

- 1a. No engine is configured: the tab explains both options and links to Agent Lab.
- 3a. The answer is not valid JSON: the app reports the evaluation failed.
- 1b. The user set judge instructions in Settings: they are added to the system prompt.

## UC-EVL-2: Summarise a session or get optimisation advice

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Developer: learn what to change in prompts, CLAUDE.md/AGENTS.md, tools or skills. |
| **Preconditions** | As in UC-EVL-1. |
| **Minimal guarantees** | Existing insights are kept. |
| **Success guarantees** | A Markdown insight is saved on the session. |
| **Trigger** | User chooses **Summarize** or **Suggest optimizations** on the Insights tab. |

**Main success scenario**

1. The app sends the summary or optimisation prompt (with loop triage and metrics) to the chosen engine.
2. The answer streams in and is saved as an insight.

**Extensions**

- 1a. Custom summary or optimise instructions are set: they are added to the system prompt (not for batch jobs; see EARS known gaps).

## UC-EVL-3: Tailor evaluation with custom criteria and instructions

| | |
|---|---|
| **Primary actor** | Team lead or interviewer |
| **Level** | Subfunction |
| **Stakeholders and interests** | Interviewer: score candidates against the team's own expectations. |
| **Preconditions** | None. |
| **Minimal guarantees** | Built-in criteria and prompts remain. |
| **Success guarantees** | Later judge runs include the custom criteria and instructions. |
| **Trigger** | User opens Settings (custom metrics, per-task system prompts). |

**Main success scenario**

1. User adds a criterion with id, label and description.
2. User writes extra instructions for one or more tasks.
3. The app saves them in this browser.

**Extensions**

- 2a. A criterion missing id, label or description is ignored by the judge.
