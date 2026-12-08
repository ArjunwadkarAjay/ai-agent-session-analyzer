# How the project fits together

A short guide to each module, what it does, and the ideas behind it: tracing, trace analysis, the Agent Client Protocol (ACP), and the planned Agent-to-Agent (A2A) work.

## Modules at a glance

| Module | Path | What it does |
|---|---|---|
| **core** (`@asa/core`) | `packages/core` | Pure TypeScript, no UI. Reads agent session files, normalises them into one model, builds the span tree, computes metrics, defines the judge rubric, exports reports and OTLP. |
| **web app** | `apps/web` | Static React app. Connects to session folders in the browser, stores everything in IndexedDB, renders the trace viewer, metrics, dashboard, compare, judge results, assistant and Agent Lab. |
| **bridge** | `packages/bridge` | Optional local Node process on `localhost`. Runs your coding agent over ACP, records each exchange, and reads folders the browser cannot pick. |
| **skills** | `skills/` and `packages/skills` | Five `SKILL.md` files that a coding agent installs and runs. They do the analysis (judge, summarise, optimise, recommend skills). |
| **docs / roadmap** | `ROADMAP.md` | Direction for skill discovery, A2A, and the improvement loop. Describes plans, not shipped features. |

## core (`packages/core/src`)

- **`model.ts`**: the normalised `Session`: events (user message, agent message, thought, tool call, LLM call, plan, compaction). Its vocabulary follows ACP `session/update` names, so every agent maps to the same shape.
- **`adapters/`**: one parser per agent (Claude Code, Codex, OpenCode, Pi, Copilot CLI, VS Code Copilot, ACP recordings). `index.ts` sniffs the format and picks the right adapter. `sqlite-wal.ts` applies SQLite write-ahead logs so OpenCode's database can be read in the browser.
- **`spans.ts`**: turns the flat event list into a tree: session → turn → model call / tool call / sub-agent / compaction / plan.
- **`metrics.ts`**: tokens, cache hits, cost, tool error and denial rates, loop and retry detection, read-before-edit, edit churn, verification after the last edit, and the quality score.
- **`pricing.ts`**: cost from the agent's reported usage, or estimated from a LiteLLM price list.
- **`evals.ts`**: the LLM-as-judge rubric (8 criteria, including *developer's proficiency*) and the failure-mode taxonomy. The same prompts are used by the skills, the bridge and direct API calls.
- **`jobs.ts`**: the file-bridge job format. The app writes `job.json`, session inputs and a `prompt.md`. The agent writes `output/result.json`.
- **`export/`**: self-contained HTML (re-importable), PDF/JSON summaries, `otlp.ts` for traces, and `redact.ts` for secrets, e-mails, home paths and tool output.
- **`import.ts`**: accepts any dropped file (HTML report, `.asa.json`, OTLP, or raw agent log) and detects what it is.

## web app (`apps/web/src`)

- **`lib/store.ts`**: Zustand store for sessions, metrics and settings.
- **`lib/db.ts`**: IndexedDB persistence. Recent work added backup and restore, which keeps API keys and folder handles out of the export.
- **`lib/assistant.ts`**: the in-app assistant. It sends the on-screen session or selection to an LLM and keeps threads per page.
- **`lib/bridge.ts`**: WebSocket client for the bridge (hello/token, `chat-open`, `chat-send`, `run`).
- **`lib/jobs.ts` and `lib/llm.ts`**: run analysis jobs either through the bridge, through the file hand-off, or by calling an API directly with the user's key.
- **`components/session/`**: `TraceView` (span tree), `SpanDetail`, `Timeline` (Gantt that compresses idle gaps), `Conversation`, `MetricsView`, `EvalsView`, `FilesView`.
- **`pages/`**: Sessions, Dashboard, Compare, Import, Jobs, Lab (Agent Lab), Methodology, Settings (including the Data & backup tab).

## bridge (`packages/bridge`)

- **`bin/bridge.mjs`**: a WebSocket server on localhost. It checks a token on `hello`, lists the agents it can find, spawns them, and forwards their updates to the browser. It serves session files from the default folders and records every ACP exchange to `~/.asa/acp-recordings/*.acp.jsonl`. Those recordings can be imported back into the app.
- **`lib/acp.mjs`**: a small ACP client over stdio. It exposes `initialize`, `session/new`, `session/prompt`, `session/cancel`, and handles `session/update` and `session/request_permission`. `runPrompt` is for one-shot calls, and `AcpChat` keeps a multi-turn session alive.
- **`test/`**: tests use `stub-agent.mjs`, a fake ACP agent that counts turns.

## skills (`skills/`, `packages/skills`)

- `asa-run-job`: the entry point. It reads `job.json`, runs the other skills, and writes the result.
- `asa-session-judge`, `asa-session-summarizer`, `asa-session-optimizer`, `asa-skill-recommender`: each reads the normalised sessions and writes a JSON or Markdown result.
- `packages/skills/index.ts` bundles these files into the app, so the app can install them into a workspace.

---

## Tracing concepts used here

- **Trace**: the full record of one agent session.
- **Span**: one timed unit of work with a parent, a start and an end. Here the kinds are `session`, `turn`, `llm`, `tool`, `subagent`, `compaction`, `system`, `plan`.
- **Span tree**: the parent/child shape of spans. `spans.ts` builds it from the flat event list, so a tool call sits under the turn that caused it.
- **GenAI semantic conventions**: OpenTelemetry names such as `gen_ai.operation.name` (`invoke_agent`, `chat`, `execute_tool`), `gen_ai.usage.input_tokens`, `gen_ai.tool.name`, and `gen_ai.conversation.id`. `otlp.ts` writes them so any OTel-aware tool can read the trace.
- **OpenInference kinds**: `openinference.span.kind` (AGENT, LLM, TOOL) gives Phoenix its icons.
- **OTLP/JSON**: the wire format for exported traces, opened in Phoenix, MLflow or Langfuse.
- **Deterministic IDs**: `hex()` in `otlp.ts` hashes event ids into stable trace and span ids, so re-exporting the same session gives the same ids.

## Trace analysis: what I learned

- **Raw logs are not enough.** Every agent writes a different format. A shared model and a span tree are needed before any comparison is fair.
- **Structure gives the signal.** Loops, repeated reads, edits with no later verification, and tool errors show up as patterns across spans, not in any single message.
- **Heuristics must be labelled.** Loop detection and skill candidates are guesses. The UI and the judge must show them as heuristic, and each claim should cite event ids.
- **Idle time distorts timing.** Long gaps between events make a Gantt chart useless, so `Timeline` compresses gaps above 20 s.
- **Usage and cost are often missing or inconsistent.** Some agents report tokens, some do not. Cost is reported when available and estimated otherwise, and the source is shown.
- **Redact before sharing.** Traces hold prompts, source code, tool output and secrets. `redact.ts` runs before any export.

## ACP: what I learned

- **What it is**: the Agent Client Protocol is JSON-RPC 2.0 over stdio, newline-delimited. The editor or client is the *client*; the coding agent is the *agent*.
- **Lifecycle**: `initialize` → `session/new` (with a `cwd`) → one or more `session/prompt` calls → `session/update` notifications stream the reply → the prompt returns a `stopReason`. `session/cancel` stops a turn.
- **Notifications vs requests**: `session/update` is a notification with no reply. `session/request_permission` is a request from the agent that the client must answer, which is how approval prompts reach the user.
- **Update kinds** map directly onto the project's model: `user_message_chunk`, `agent_message_chunk`, `agent_thought_chunk`, `tool_call`, `tool_call_update`, `plan`.
- **Recording is free debugging**: because every message passes through the bridge, the recordings let me replay a session without rerunning the agent.
- **Keep the client small**: `acp.mjs` implements only the methods it needs and returns a clear "method not supported" error for the rest.

## A2A: what I learned (planned, not built)

A2A is in the roadmap, not in the code. Nothing in the repository speaks A2A yet. What I learned from the spec and the roadmap:

- **Agent Card**: a JSON document at `/.well-known/agent-card.json` that describes an agent's name, skills, inputs, outputs and endpoint. It is for discovery.
- **Discovery is not installation**: an Agent Card says what an agent can do. It does not install skills. The skills still come from `npx skills add`.
- **Tasks and artifacts**: long-running work is a task that has a lifecycle; structured results are artifacts the client can fetch.
- **ACP vs A2A**: ACP connects a client to a coding agent on the same machine. A2A connects agents to each other, possibly across machines and organisations. The project plans to use both: ACP for the local bridge, A2A for an analysis capability other agents can call.
- **Privacy rule**: trace data stays local by default. Any hosted A2A service must be an explicit user choice.

## Recent changes (latest commits on `dev`)

- `fa25d5f`: judge criteria extended with *developer's proficiency*; assistant threads and the IndexedDB store can be exported and restored from Settings (API keys and folder handles are excluded).
- `657449b`: TypeScript fixes in `EvalsView` and `Sessions`.
- `288045b` / `3a1524b`: the end-to-end test now opens the Data & backup tab before clearing imported data; the roadmap gained the A2A phases.
