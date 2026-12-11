# Roadmap

AI Agent Session Analyzer helps people and coding agents understand agent work from its traces. The direction is to make the project's analysis skills easy for agents to discover, useful in their own workflows, and transparent to the people those agents work for.

This is a direction, not a delivery schedule. The phases may change as the protocol and community evolve.

## Product direction

An agent should be able to discover an analysis capability, use it to inspect a session trace, apply an evidence-backed improvement to a task, and give the human a link to review what changed and whether the task completed.

The project already has installable analysis skills, session import and analysis, and an optional local agent bridge. The roadmap connects those pieces without making private session data public by default.

## Planned phases

### 1. Make skills easy to discover and reuse

- Keep the existing skills installable through the Skills CLI and publish stable, versioned skill documentation and metadata.
- Publish an A2A Agent Card at the standard `/.well-known/agent-card.json` path to describe the project's agent capabilities and skills.
- Include clear examples, supported inputs and outputs, version information, and links from each advertised capability to its skill instructions.
- Document that A2A discovery describes an agent's capabilities; it does not itself install or distribute skill packages.

### 2. Offer trace analysis as an interoperable capability

> How an agent could also query the analyzer mid-task through MCP tools or a CLI, and how that relates to A2A, is discussed in [docs/approach/02-agent-discovery-and-mcp.md](docs/approach/02-agent-discovery-and-mcp.md).

- Define an A2A-facing capability for analyzing a user-provided agent trace and returning evidence-backed findings and recommendations.
- Use A2A tasks and artifacts for work that takes time and for structured outputs that clients can retrieve.
- Keep A2A transport separate from the existing skills: agents can use the skills in their own runtime, or ask a compatible analysis agent to perform a task.
- Preserve the local-first workflow. Any hosted service or transfer of trace data must be an explicit, informed user choice; local analysis should remain available.

### 3. Close the improvement loop

> Phase 2 design notes for this step are in [docs/approach/](docs/approach/README.md). They cover live tracing (first priority), the gated self-improving harness, evidence-backed claims, deterministic analysis, and where LLMs help.

- Let an agent use trace findings and a selected skill to propose or make a scoped improvement for a task, with user approval where its runtime requires it.
- Capture a compact record of the improvement: the task outcome, skill and version used, trace evidence cited, actions taken, and completion status.
- Where evidence permits, compare relevant before-and-after measures. Distinguish observed results from recommendations and avoid claiming that a change caused an improvement without supporting evidence.

### 4. Give people a reviewable result

- Produce a human-readable report link for each completed improvement workflow.
- Show the original task, relevant evidence, skill used, changes made, outcome, and any limitations so a person can verify how the agent worked.
- Make report sharing explicit and privacy-aware. Redact sensitive details, disclose what a link contains, and provide appropriate access, retention, and deletion controls before hosting reports.
- Keep a downloadable or locally viewable report option for people who do not want to publish trace-derived information.

### 5. Strengthen end-to-end coverage

- Add more end-to-end tests for complete browser flows, including import, analysis, improvement, export, and report review.

## Principles and constraints

- **A2A for agent interoperability:** use Agent Cards for capability discovery and A2A task/message/artifact flows for agent interactions. Do not invent a project-specific discovery protocol where A2A fits.
- **Skills stay portable:** the existing skill files remain usable by supported coding agents independently of an A2A service.
- **Evidence over claims:** link conclusions to trace evidence and clearly label heuristic or uncertain findings.
- **Privacy by default:** session traces can contain prompts, source code, tool output, and personal data. Do not upload or publish them without clear user consent.
- **Human agency:** recommendations and changes should be understandable and reviewable; automation should respect the connected agent's permissions.
- **Incremental compatibility:** begin with published skill metadata and discovery, then add task interoperability and report links without making the current browser app depend on a hosted backend.

## Experiments to revisit

Results from experiments that were run on synthetic data only. Revisit them once real session data is available.

### Loop detection threshold

> Related research on loop rules (canonical arguments, same-observation repeats, A-B-A-B alternation) is collected in [docs/approach/04-deterministic-analysis.md](docs/approach/04-deterministic-analysis.md#11-loop-and-repetition-metrics).

- **Current rule:** a loop is a tool call repeated three or more times in a session (`packages/core/src/metrics.ts`).
- **Tested on synthetic data:** a naive two-repeat rule is noisy (precision about 0.33, recall 1.00). Counting a two-repeat only when no file change happens between the calls improves precision to about 0.52.
- **Candidate rule:** a two-repeat with no file change between the calls, where the later call still failed. On synthetic data this reached precision about 0.90 and recall 1.00, with the remaining false alarms from flaky reruns and retests.
- **Known issue before using it:** a failed edit counts as a file change, both in the triage "file changed" links and in the between-calls check. Fix this first.
- **Open question:** the synthetic stuck cases always fail. Real stuck loops may repeat calls that pass, and the candidate rule would miss those.
- **To check:** run the current and candidate rules over real session transcripts, with the sub-agent blind review as the labelling step, and compare precision and recall on real data.


### Cursor history (added from feedback)

- The importer follows the community-documented layout of `state.vscdb` (`composerData:<id>`, `bubbleId:<id>:<bubble>`). Check it against a real recent Cursor database and record any field changes in a fixture.
- Older chats that Cursor keeps only in `agentKv:*` rows are not read yet.
- Tokens are estimated when Cursor stores zeros. Compare the estimates against Cursor's usage dashboard to see how far off they are.

### "Tests pass" claim check (added from feedback)

- Measure false positives and misses on real sessions, as was done for the loop rule.

## Protocol references

- [A2A Protocol Specification](https://a2a-protocol.org/latest/specification/)
- [A2A Agent Discovery](https://a2a-protocol.org/latest/topics/agent-discovery/) — describes the Agent Card and the recommended `/.well-known/agent-card.json` discovery path. A2A does not prescribe a standard API for curated skill registries.
