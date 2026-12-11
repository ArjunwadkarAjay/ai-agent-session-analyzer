# Bridge and jobs – user flows

Cockburn-style use cases. **Scope:** AI Agent Session Analyzer (web app, plus the local bridge where noted). **Level:** user goal unless stated. Requirements for this domain: [EARS](../ears/bridge-and-jobs.md).

## UC-BRG-1: Pair the app with the local bridge

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Developer: use their own agent without pasting an API key. Security: no other site or machine can drive the bridge. |
| **Preconditions** | Node is installed; a Chromium browser (Safari cannot reach localhost from the HTTPS app). |
| **Minimal guarantees** | Without the token or from an unknown origin, no connection is accepted. |
| **Success guarantees** | The app is connected; available agents, the bridge folder and skill visibility are shown; the engine is set to the bridge. |
| **Trigger** | Developer runs `npx -y @ai-agent-session-analyzer/bridge` (the command the app shows) in a project folder. |

**Main success scenario**

1. The bridge listens on `127.0.0.1` and `::1` and prints a pairing link with a random token.
2. Developer opens the link; the app reads the bridge URL and token and removes them from the address bar.
3. The app connects and sends the token; the bridge checks the origin and token and replies `ready` with agents, folder and skills.
4. The app selects an available agent and reconciles any stored bridge jobs.

**Extensions**

- 3a. Chrome asks for Local Network Access: the app waits up to 60 seconds for the answer, and retries once it is granted.
- 3b. Wrong token: the app says so and forgets the token.
- 3c. Origin refused: the app shows how to allow it with `--origin`.
- 3d. `localhost` unreachable: the app retries once with `127.0.0.1` (or the reverse).
- *a. The connection drops: the app reconnects with backoff, up to six times.

## UC-BRG-2: Run a batch analysis job

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Developer: analyse many sessions without watching the page. |
| **Preconditions** | Sessions are selected in Agent Lab; an engine is ready, or a writable workspace folder is chosen for file jobs. |
| **Minimal guarantees** | Job state is stored in this browser; a failed step marks the job as an error with a message. |
| **Success guarantees** | Results are applied to the sessions (evaluations, insights, or skill drafts to review). |
| **Trigger** | Developer chooses a job type (judge, summarize, optimize, recommend skills) and **Run with <agent>**, **Run with <model>** or **Create job for my agent**. |

**Main success scenario**

1. The app redacts the sessions and builds one prompt per session (one for recommend).
2. Bridge runner: the app sends `job-start`; the bridge runs every step and streams activity.
3. File runner: the app writes `.asa/jobs/<id>/` (job.json, inputs, prompt.md); the developer's agent runs the `asa-run-job` skill and writes `output/result.json`; the app polls for it.
4. The app applies the results and shows them on the Jobs page.

**Extensions**

- 2a. The developer cancels: the bridge aborts the running step and the job is marked cancelled.
- 4a. Recommend skills: the app shows each `SKILL.md` draft for review before download.

## UC-BRG-3: Recover a job after a reload or a dropped connection

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | Subfunction |
| **Stakeholders and interests** | Developer: no lost work, no jobs stuck as running. |
| **Preconditions** | A bridge job was started. |
| **Minimal guarantees** | A job the bridge no longer knows is marked as an error, not left running. |
| **Success guarantees** | The job ends as done, error or cancelled with its results applied. |
| **Trigger** | The page reloads or the WebSocket drops while a job runs. |

**Main success scenario**

1. Waiting requests fail as recoverable `disconnected` errors; the bridge keeps running the job.
2. The app reconnects (or the developer reopens the pairing link).
3. The app calls `job-status` for each stored running job and applies finished steps.

**Extensions**

- 3a. The bridge was restarted: it answers `unknown`, and the job is marked as an error.
- 3b. The job was cancelled meanwhile: the fresh state wins and the job stays cancelled.
