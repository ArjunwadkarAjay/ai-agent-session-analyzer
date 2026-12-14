# 1. Live tracing (priority 1)

- **Status:** First build done for Claude Code (2026-12-14): steps 1–4 below. Precision of the two checks is not measured yet; it needs labels.
- **Research caveat:** based on search summaries, not the full papers. See [research.md](research.md#passive-and-live-monitoring).

Live tracing means reading an agent's session while it runs, rather than only after it ends. The bridge would follow the agent's transcript as it grows, compute the same metrics the app already computes for finished sessions, and show them live. At the end of the session it would recommend improvements when the evidence supports one.

## What live reading can help with

- **Stuck detection:** the same failing command repeated, or repeated edits to one file. This is the most reliable signal we have (see loop detection in [04](04-deterministic-analysis.md#11-loop-and-repetition-metrics)).
- **Verification reminders:** the agent edited code and never ran the tests. We can flag this before the agent says it is done. This is the live version of ADR [0017](../adr/0017-flag-unverified-pass-claims.md).
- **Cost and context:** token use climbing fast, or a compaction about to lose context.
- **Correction signals:** the user says "no" or "undo", which often means the agent is drifting from the request.
- **Handoff notes:** a short summary of what has been tried, so a restarted agent or a sub-agent doesn't repeat the same dead ends.

## The model: watch live, recommend at the end

1. **Live:** the app shows metrics as the session runs: loops, failing tests, edits without verification, token use. It **only observes**; it changes nothing.
2. **End of session:** the analysis runs on the full trace, scores the session, and suggests improvements: a skill draft, a line for `CLAUDE.md` or `AGENTS.md`, or a prompt change.
3. **Nothing is applied automatically.** The user reviews each suggestion and decides.

Refinements agreed in the discussion:
- **Recommend on rules, not on a feeling.** A recommendation appears only when a threshold is crossed, such as a loop repeated three times or a pattern seen across several sessions. Otherwise the suggestions are noise.
- **Separate the two outputs.**
  - A **session-level finding** ("this run was stuck on the test setup") is about that session.
  - A **reusable change** ("add a note about the test command") appears only when the pattern recurs across sessions, because one session can mislead.
- **Show the evidence with each suggestion.** Link the event IDs, as the judge already does, so the user can check the claim.
- **Mid-session warnings are optional and come later.** They are the riskiest part, because false alarms teach users to ignore the app. Start with the end-of-session report, and add live warnings only after measuring how often they are right.

## Can we trace a live session? Per-agent feasibility

Most coding agents write their session log as they go, so a reader that follows the growing file can track a session. **Claude Code has been checked on a live session (see [Flush check](#flush-check-2026-12-14)); the other agents have not.**

| Agent | Log format | Live tail | Notes |
|---|---|---|---|
| Claude Code | JSONL under `~/.claude/projects` | Works (checked on 2.1.346) | Best first candidate |
| Codex | JSONL under `~/.codex/sessions` | Expected to work | Second candidate |
| Copilot CLI | JSONL `events.jsonl` under `session-state` | Probably | Flush frequency not checked |
| Pi | JSONL under `~/.pi/agent/sessions` | Probably | Flush frequency not checked |
| OpenCode | SQLite + WAL | Possible | Read the WAL alongside the database, as the importer already does for full imports (ADR [0005](../adr/0005-sqlite-in-the-browser-with-sql-js.md)) |
| VS Code Copilot Chat | JSON file that is rewritten, not appended | Poor | Would re-read the whole file; probably not worth it live |
| Cursor | SQLite `state.vscdb` | Not assessed | History is bridge-only today (ADR [0018](../adr/0018-cursor-acp-and-bridge-only-history.md)) |

How the tail works:
- **Follow the newest file.** The bridge already knows each agent's session folders (`SESSION_ROOTS` in `packages/bridge/bin/bridge.mjs`). A watcher on the newest file parses new lines as they arrive and updates the metrics.
- **Handle partial lines.** The agent may be mid-write when we read, so the watcher keeps an unfinished last line until its newline arrives.
- **Find the current session.** Match by project folder and by the most recently modified file. Also handle sub-agent files, which live in their own folders.
- **Send to the app** over the bridge's existing WebSocket. Session data stays local.

## Flush check (2026-12-14)

Checked on Claude Code 2.1.346, inside a running session, by reading the session's own transcript:
- **Every line was complete JSON.** 125 lines parsed with no partial line at the end of the file while the session was running.
- **Events are written as they happen, not at the end of a turn.** A tool call carrying a unique marker string was found in the transcript while that same call was still running, before its result existed.
- **Each record is one line.** Records the analyzer doesn't use (`queue-operation`, `attachment`, `ai-title`, `mode` and others) are interleaved with `user`, `assistant` and `system` records; the adapter already ignores them.

Conclusion: tailing the Claude Code transcript is good enough for live reading. A reader still has to keep an unfinished last line, because a read can land between a write and its newline.

## A second route: OpenTelemetry

Claude Code and Codex can export OpenTelemetry events. That is a push feed rather than a file tail.
- The bridge could run a small receiver on `localhost` and forward events to the app over the existing WebSocket.
- **Pros:** more reliable than tailing files.
- **Cons:**
  - The user has to turn on export.
  - One source reports that the Codex MCP server entry point emits no telemetry, tracked in an open issue ([Codex observability guide](https://codex.danielvaughan.com/2026/04/20/codex-cli-observability-opentelemetry-traces-metrics-production-monitoring/)). We need to check this.

## Research on passive monitoring

- **Cadence** ([arXiv 2610.12269](https://arxiv.org/pdf/2610.12269)): an LLM monitor reviews the agent's trajectory on a schedule and decides whether to intervene. It checks more often when the agent looks unhealthy. The authors argue that reviewing raw trajectory text generalizes across agents better than rules tied to specific actions. This is the closest match to our idea.
- **AgentTether** ([arXiv 2607.06273](https://arxiv.org/pdf/2607.06273)): checks each action at two points, after a tool returns and after the agent writes text. It intervenes only on explicit evidence, such as loops or destructive actions.
- **Learn then Bet** ([arXiv 2611.17662](https://arxiv.org/pdf/2611.17662)): learns readable rules for when to intervene. The summary reports fewer tokens and more precise interventions on SWE-bench Lite; not verified.
- **ProbGuard** ([arXiv 2508.00500](https://arxiv.org/pdf/2508.00500)): predicts future risk from probability models. It was tested on embodied and driving agents, not coding agents.
- **Harness Engineering** ([arXiv 2609.00006](https://arxiv.org/html/2609.00006)): a source-code study of eleven coding-agent systems. It describes after-run review by an LLM judge, close to our end-of-session idea.
- **Real-time detection and repair of agent failures** ([arXiv 2608.02464](https://arxiv.org/pdf/2608.02464)): uses classical sequential change detection (CUSUM) before the outcome is known.
- **Live trace model for long-horizon agents** ([arXiv 2609.01466](https://arxiv.org/pdf/2609.01466)): scores traces against deterministic ground truth, with no LLM judges. It reports matching 3,669 of 3,671 tool calls to their results.

Design ideas we took from this research:
- **Watch on a schedule,** and check more often when the agent looks stuck (from Cadence).
- **Keep interventions rare and evidence-based** (from AgentTether). Noisy warnings train the agent and the user to ignore us.
- **Start with a tool that only reports.** Add intervention only after measuring precision.
- **Use simple baselines for live statistics.** A 2026 benchmark found CUSUM and EWMA did not beat a fixed baseline. See [04, item 9](04-deterministic-analysis.md#9-live-statistics-on-running-sessions).

## First build

1. **Check flushing first.** Done for Claude Code: it writes its JSONL line by line during a session (see [Flush check](#flush-check-2026-12-14)).
2. **Build a file tailer in the bridge for Claude Code,** plus a live panel in the app that updates the metrics every few seconds. Done:
   - `packages/bridge/lib/tail.mjs` follows the newest transcript (in the bridge's project folder when it has one) and its sub-agent files. The bridge streams new lines with `live-watch` / `live-stop` (protocol 4).
   - The app's **Live** page (`#/live`) re-parses the lines with the normal importer every 2 seconds and shows the metrics and checks.
3. **Start with two checks:** repeated failure and unverified edits. Built in `packages/core/src/live.ts` (`liveChecks`):
   - **repeated_failure:** one call (tool plus canonical input, ignoring the free-text `description`) failed 3 or more times. The finding says whether a file changed between the failures.
   - **unverified_edits:** code was edited (prose files such as `.md` excluded), no test or build command ran after the last edit, and the agent handed control back (turn end, or the end of the session). A failing test run still counts as verification.

   **Measuring them:** each finding on the Live page can be marked *useful* or *noise*; the page shows the share marked useful per check. For past sessions, `ASA_MEASURE_DIR=~/.claude/projects pnpm --filter @asa/core exec vitest run test/measure-live-checks --silent=false` prints how often each check fires and writes every finding to a review file to label; run it again with `ASA_LABELS=<file>` for precision. **Not measured yet:** the container this was built in had only one real session (no findings) and the synthetic fixtures.
4. **Add an end-of-session report** with evidence-linked recommendations, gated by thresholds. Built in `packages/core/src/report.ts` (`sessionReport`) and shown on the Live page when the session stops or the agent hands back:
   - findings are about this session;
   - an instruction line (for `CLAUDE.md` / `AGENTS.md`) is suggested only when the same check fired in this session **and** in at least 3 sessions of the same project in the library, with the sessions and events listed;
   - nothing is applied; the user copies the line if it fits.
5. **Add other agents one at a time,** each tested against a real session.

## Open questions

- How often does each agent flush its log? (Claude Code: line by line, checked.)
- Which agents emit OpenTelemetry in practice, and is the reported Codex gap still open?
- Which thresholds give useful precision? This needs measurement on real sessions, as the ROADMAP already asks for the loop rule.
