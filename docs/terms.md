# Terms

Two tables. Table 1 covers this project's own concepts and modules. Table 2 covers terms from other projects and standards that the code and docs use.

## 1. Domain concepts and modules

| Name | Kind | Description | Where | Notes |
|---|---|---|---|---|
| Session | Concept | One conversation between a user and a coding agent, normalized to a single shape whatever agent produced it | `packages/core/src/model.ts` (`Session`) | `schema: 'asa.session/1'`; id is prefixed by agent, e.g. `cursor:<id>` |
| Event | Concept | One step in a session: `user`, `llm`, `tool`, `system`, `plan`, `compaction` or `subagent` | `model.ts` (`SessionEvent`) | Sub-agent events nest inside a `subagent` event |
| Tool kind | Concept | What a tool call does: read, search, edit, execute, fetch, think, delete, move, switch_mode, other | `model.ts` (`ToolKind`), `util.ts` (`classifyTool`) | Vocabulary follows ACP `ToolKind` |
| Usage | Concept | Token counts of one model call: input, output, cache read, cache write, reasoning | `model.ts` (`Usage`) | Cursor sessions may carry estimated usage (`meta.tokenSource`) |
| Adapter | Concept | Turns one agent's files into Sessions; can sniff a file to guess the agent | `packages/core/src/adapters/*` | One per agent: claude, codex, opencode, pi, copilot, vscode, cursor, acp |
| Source | Concept | Where sessions came from: a granted folder, picked files, an import or the bridge | `apps/web/src/lib/store.ts` (`SourceRecord`) | Folder sources keep a File System Access handle so they can be rescanned |
| Span | Concept | A node in the trace tree (session → turn → llm → tool …) used by the trace viewer and OTLP export | `packages/core/src/spans.ts` | Built from events by `buildSpanTree` |
| Session metrics | Concept | Deterministic numbers computed from a session: tokens, cost, errors, loops, tests, churn, stages | `packages/core/src/metrics.ts` (`computeMetrics`) | No model call involved |
| Quality scores | Concept | Heuristic 0–100 scores: reliability, efficiency, process, autonomy, overall | `metrics.ts` (`QualityScores`) | Weights are set in Settings |
| Loop finding | Concept | A tool call repeated with the same input three or more times | `metrics.ts` (`LoopFinding`) | Keeps the first and last call and the calls that changed a file |
| Unverified claim | Concept | An agent message saying tests or the build pass when the recorded commands disagree | `metrics.ts` (`UnverifiedClaim`, `findPassClaims`) | Kinds: `never_ran`, `last_run_failed`, `stale` |
| Eval result | Concept | Output of the LLM judge: verdict, overall score, per-criterion scores, failure modes, suggestions | `model.ts` (`EvalResult`), `evals.ts` | Stored on the session |
| Criterion | Concept | One thing the judge scores from 1 to 5; built-in or custom | `evals.ts` (`CRITERIA`), Settings `customMetrics` | |
| Failure mode | Concept | A fixed label the judge may attach, e.g. `no_verification`, `stuck_in_loop` | `evals.ts` (`FAILURE_MODES`) | The judge may use only these labels |
| Insight | Concept | Free-form AI notes saved on a session (summary, optimisation, assistant answer) | `model.ts` (`Session.insights`) | |
| Job | Concept | An analysis task (judge, summarize, optimize, recommend-skills) run by a file agent, the bridge or an API model | `packages/core/src/jobs.ts`, `apps/web/src/lib/jobs.ts` | Runner: `file`, `bridge` or `api` |
| File job | Concept | A job written as files into a workspace folder for the user's own agent to pick up | `core/src/jobs.ts` (`.asa/jobs/<id>/…`) | Uses the `asa-run-job` skill |
| Bridge | Concept | The optional local Node helper that runs agents over ACP and reads folders the browser cannot | `packages/bridge/` | Published as `@ai-agent-session-analyzer/bridge`; started with `npx -y @ai-agent-session-analyzer/bridge` |
| Pairing link | Concept | The URL the bridge prints, carrying its WebSocket address and token | `packages/bridge/lib/pairing.mjs`, `apps/web/src/lib/connection.ts` | Read once, then stripped from the address bar |
| Engine | Concept | Who answers AI requests: `api` (a provider with your key) or `bridge` (your local agent) | `apps/web/src/lib/connection.ts` | |
| Skill | Concept | A `SKILL.md` folder that teaches an agent a task | `skills/` | Installed with `npx skills add` |
| ACP recording | Concept | A transcript of every ACP exchange the bridge ran | `~/.asa/acp-recordings/*.acp.jsonl` | Importable as sessions |
| Live tracing | Concept (proposed) | Reading a session while it runs by following the agent's transcript, and showing metrics live | Not built; [approach/01](approach/01-live-tracing.md) | Observe and advise only (ADR [0022](adr/0022-phase-2-live-tracing-first.md)) |
| Harness | Concept (proposed) | The scaffolding around an agent: instruction files, skills, hooks and finish checks | Not built; [approach/06](approach/06-harness-and-self-improvement.md) | Built in stages: observe, check, nudge, propose, test |
| Claim | Concept (proposed) | A finding stored with its evidence event IDs, origin (rule, statistic, judge, user), version and status | Not built; [approach/03](approach/03-claims.md) | Draft until accepted; agents can only propose |
| Task contract | Concept (proposed) | A machine-checkable end condition for a session, such as "last test exited 0" | Not built; [approach/04](approach/04-deterministic-analysis.md) | Yes/no verdict, no model |
| Shadow mode | Concept (proposed) | Running a new rule live but only logging its results, to measure precision before anyone sees it | Not built; [approach/06](approach/06-harness-and-self-improvement.md) | |
| Canary | Concept (proposed) | Rolling a harness change out to some sessions only, keeping the rest as a control group | Not built; [approach/06](approach/06-harness-and-self-improvement.md) | |
| System prompt override | Concept | User text that replaces the built-in system prompt for a task | Settings `systemPrompts` | Tasks: judge, summary, optimize, recommend, assistant |
| `model.ts` | Module | Session model types, `AGENTS`, `walkEvents`, usage helpers | `packages/core/src/model.ts` | |
| `adapters/` | Module | One parser per agent plus `parseAgentFiles` and `sniffAgent` | `packages/core/src/adapters/` | |
| `metrics.ts` | Module | Deterministic metrics, loop findings, claim check, heuristic scores | `packages/core/src/metrics.ts` | |
| `evals.ts` | Module | Judge, summary, optimise and recommend prompts; the transcript built for models; parsing results | `packages/core/src/evals.ts` | |
| `aggregate.ts` | Module | Cross-session patterns: repeated workflows, skill candidates, error-prone tools | `packages/core/src/aggregate.ts` | Feeds the dashboard and skill recommendations |
| `spans.ts` | Module | Span tree for the trace view | `packages/core/src/spans.ts` | |
| `pricing.ts` | Module | Prices: overrides, then the LiteLLM catalog, then built-in defaults | `packages/core/src/pricing.ts` | |
| `paths.ts` | Module | Default session folders per agent and OS, picker hints | `packages/core/src/paths.ts` | `bridgeOnly` marks Cursor |
| `sqlite-wal.ts` | Module | Applies a SQLite WAL to a database image so sql.js can read it | `packages/core/src/sqlite-wal.ts` | Used for OpenCode |
| `import.ts` | Module | Imports HTML reports, `.asa.json` and OTLP JSON back into sessions | `packages/core/src/import.ts` | |
| `jobs.ts` (core) | Module | File-job protocol: folder layout, job spec, result envelope | `packages/core/src/jobs.ts` | |
| `export/` | Module | HTML report, OTLP/JSON, redaction, text summary and mailto | `packages/core/src/export/` | |
| `format.ts` | Module | Number, duration and cost formatting, with Intl when a locale is given | `packages/core/src/format.ts` | |
| `packages/skills` | Module | Bundles the `skills/` folders into the web app (`BUNDLED_SKILLS`) | `packages/skills/` | Used by file jobs and Agent Lab |
| `bridge.mjs` | Module | The bridge server: WebSocket protocol, agents, jobs, skills detection, session reading | `packages/bridge/bin/bridge.mjs` | Protocol version 3 |
| `acp.mjs` | Module | Minimal ACP client over stdio: `runPrompt`, `AcpChat` | `packages/bridge/lib/acp.mjs` | Answers unknown agent requests with "method not found" |
| `cursor.mjs` | Module | Reads Cursor's `state.vscdb` read-only and exports one file per chat | `packages/bridge/lib/cursor.mjs` | Needs Node 22.5+ |
| `pairing.mjs` | Module | Builds the pairing URL | `packages/bridge/lib/pairing.mjs` | |
| `store.ts` | Module | App state (zustand): sessions, sources, settings, API key, prices | `apps/web/src/lib/store.ts` | |
| `db.ts` | Module | IndexedDB persistence and backup | `apps/web/src/lib/db.ts` | API keys and folder handles are left out of backups |
| `fs.ts` | Module | Folder walking, zip and drop handling, file writes | `apps/web/src/lib/fs.ts` | |
| `bridge.ts` / `connection.ts` | Module | Bridge WebSocket client, error classification, connection state and reconnects | `apps/web/src/lib/` | |
| `jobs.ts` (web) | Module | Creating, running, polling, recovering and applying jobs | `apps/web/src/lib/jobs.ts` | |
| `llm.ts` | Module | Direct calls to model providers with the user's key | `apps/web/src/lib/llm.ts` | |
| `assistant.ts` | Module | The assistant panel's state, context and history | `apps/web/src/lib/assistant.ts` | |
| Pages | Module | Get started, Sources, Sessions, Session detail, Compare, Dashboard, Agent Lab, Jobs, Import, Methodology, Settings | `apps/web/src/pages/` | Routes in `apps/web/src/main.tsx` |

## 2. Terms from other projects and standards

| Term | What it is | Used for here |
|---|---|---|
| ACP (Agent Client Protocol) | An open JSON-RPC protocol between a client (editor) and a coding agent | The bridge runs every agent through it; its `ToolKind` and `session/update` shapes are the session model's vocabulary |
| A2A (Agent2Agent) | A protocol for agents to talk to each other | Not used. Mentioned to contrast with ACP, which connects a client to one agent |
| JSON-RPC 2.0 | Request and response messages in JSON | ACP messages over the agent's stdio |
| MCP (Model Context Protocol) | A protocol for giving agents tools and data | Shows up as `mcp__…` tool names in sessions; `classifyTool` strips the prefix |
| OpenTelemetry / OTLP | The tracing standard and its wire format | OTLP/JSON export and import (`export/otlp.ts`) |
| GenAI semantic conventions | OpenTelemetry attribute names for model calls (`gen_ai.*`) | Attribute names in the OTLP export |
| OpenInference | Arize's tracing conventions for LLM apps | Referenced as a compatible convention for span kinds |
| LiteLLM price list | A public JSON of model prices kept by the LiteLLM project | Fetched when the app opens to estimate cost (`pricing.ts`) |
| sql.js | SQLite compiled to WebAssembly | Opens OpenCode's database in the browser |
| SQLite WAL | SQLite's write-ahead log file (`-wal`) | Replayed into the database image so recent rows are not missed |
| `node:sqlite` | Node's built-in SQLite module (22.5+) | The bridge reads Cursor's large database with it |
| IndexedDB / idb-keyval | The browser's local database, and a small wrapper for it | Stores sessions, sources and settings data |
| File System Access API | Chromium API for picking folders and keeping access to them | Granting and rescanning agent folders; file jobs |
| Local Network Access | Chrome's permission for public sites to reach the user's machine | The Pages app needs it to open the bridge WebSocket |
| WebSocket | A two-way browser connection | App ↔ bridge protocol |
| zustand | A small React state library | `store.ts`, `connection.ts`, `assistant.ts` |
| Vite / React | Build tool and UI library | The web app |
| i18next | Translation library | 12 UI languages |
| Recharts | React charts | Token and dashboard charts |
| Playwright / vitest / node:test | Test runners | e2e, core unit tests, bridge tests |
| Agent Skills / `npx skills` | The `SKILL.md` format and the vercel-labs installer for it | Shipping the analysis skills to each agent |
| GitHub Pages | Static hosting from a repository | Hosts the app; deployed after CI passes on `main` |
| LLM-as-a-judge | Using a model to score another model's work against criteria | The evaluation feature |
| TRAJEVAL | A paper that scores agent trajectories by stage | The "stage mix" metric follows its idea |
| Cursor `state.vscdb` | Cursor's SQLite store (`cursorDiskKV`: `composerData:*`, `bubbleId:*`) | Source of Cursor chat history; the format is undocumented |
| C4 model | Simon Brown's levels of architecture diagrams | [c4/](c4/) |
| EARS | Easy Approach to Requirements Syntax (Mavin et al.) | [ears/](ears/) |
| Cockburn use case | Alistair Cockburn's fully dressed use-case template | [user-flows/](user-flows/) |
| ADR | Architecture decision record (Michael Nygard's format) | [adr/](adr/) |
| Conformance checking | Process mining: measuring how much of an event log fits a reference process (a fitness value) | Proposed for sessions; [approach/04](approach/04-deterministic-analysis.md) |
| LTL (linear temporal logic) | A logic for rules about the order of events over time | Proposed rule engine; [approach/04](approach/04-deterministic-analysis.md) |
| CUSUM / EWMA | Control-chart methods for detecting sustained shifts in a running signal | Proposed live statistics, as experiments against a fixed baseline; [approach/04](approach/04-deterministic-analysis.md) |
| Conformal interval | A prediction interval with a stated coverage level, calibrated on labeled data | Proposed for LLM judge scores; [approach/04](approach/04-deterministic-analysis.md) |
| Cohen's kappa | Agreement between two raters, corrected for chance | Proposed for judge calibration; [approach/04](approach/04-deterministic-analysis.md) |
| OpenWiki | LangChain project storing evidence-backed claims for agents | Model for claim records; [approach/03](approach/03-claims.md) |
