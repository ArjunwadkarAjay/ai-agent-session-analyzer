# Research and links

Every paper, project and document referenced in the phase 2 discussion, grouped by topic.

> **Caveat:** all entries come from web-search summaries. Nobody has read the full papers yet, so the claims and numbers below are **unverified**. Read the source before building on an entry. Dates and arXiv numbers are as returned by the searches.

## Passive and live monitoring

| Source | What it says (per summary) | How we'd use it |
|---|---|---|
| [Cadence (arXiv 2610.12269)](https://arxiv.org/pdf/2610.12269) | An LLM monitor inspects the agent's trajectory on a schedule that adapts to the agent's health, with two-tier intervention. Raw trajectory text generalizes better than action-specific rules | Model for the live watcher's schedule ([01](01-live-tracing.md)) |
| [AgentTether (arXiv 2607.06273)](https://arxiv.org/pdf/2607.06273) | Checks after each tool returns and after each text output. Intervenes only on explicit evidence, such as loops or destructive actions | Evidence-based, rare interventions |
| [Learn then Bet (arXiv 2611.17662)](https://arxiv.org/pdf/2611.17662) | Learns interpretable rules for when to intervene. Reported token savings and better precision on SWE-bench Lite | Learned intervention rules ([06](06-harness-and-self-improvement.md)) |
| [ProbGuard (arXiv 2508.00500)](https://arxiv.org/pdf/2508.00500) | Predicts future risk with probabilistic models. Tested on embodied and driving agents | Background; not coding-specific |
| [Harness Engineering (arXiv 2609.00006)](https://arxiv.org/html/2609.00006) | Source-code study of eleven coding-agent systems. Describes an outer-loop LLM judge that reviews transcripts after a run | End-of-session review |
| [Real-Time Detection and Repair of LLM Agent Failures (arXiv 2608.02464)](https://arxiv.org/pdf/2608.02464) | Alarms from CUSUM over per-channel surprise, raised before the outcome is known | Live statistics ([04 §9](04-deterministic-analysis.md#9-live-statistics-on-running-sessions)) |
| [Parsing the Stream: a live trace model (arXiv 2609.01466)](https://arxiv.org/pdf/2609.01466) | No LLM judges. Deterministic ground truth. Matched 3,669 of 3,671 tool calls to their results | Deterministic live parsing |
| [Codex CLI observability guide](https://codex.danielvaughan.com/2026/04/20/codex-cli-observability-opentelemetry-traces-metrics-production-monitoring/) | Codex exports OTel. The `codex mcp-server` entry point reportedly emits no telemetry | OTel route caveat |
| [Dash0: Codex vs Claude Code](https://www.dash0.com/comparisons/codex-vs-claude-code) | Compares the telemetry each agent exposes | OTel route |

## MCP and telemetry for agents

| Source | What it says | Relevance |
|---|---|---|
| [Uptrace MCP](https://uptrace.dev/product/mcp) | MCP server for querying telemetry, with Claude Code and Codex setup | MCP discovery ([02](02-agent-discovery-and-mcp.md)) |
| [Convai Analytics MCP](https://convai.com/blog/query-your-convai-analytics-data-with-claude-cursor-codex-or-any-mcp-client) | Session telemetry over MCP to Claude, Cursor and Codex | Same pattern, different domain |
| [Datadog MCP Server](https://docs.datadoghq.com/bits_ai/mcp_server/) | Monitoring data over MCP, with an audit trail of tool calls | Audit idea |
| [Traceway for AI agents](https://tracewayapp.com/product/agents) | MCP, skills and CLI over the same data | Closest to our hybrid approach |
| [helix-codex (awesome-claude-code #1267)](https://github.com/hesreallyhim/awesome-claude-code/issues/1267) | MCP bridge from Claude Code to Codex with structured JSONL traces | One agent driving another |
| [Coding agent telemetry in a SOC (safeguard.sh)](https://safeguard.sh/resources/blog/safeguard-security-operations-coding-agent-telemetry-otlp) | Claude Code and Codex OTLP in security operations | OTel route |
| [A2A specification](https://a2a-protocol.org/latest/specification/) · [A2A agent discovery](https://a2a-protocol.org/latest/topics/agent-discovery/) | Agent Cards and task flows (already in the ROADMAP) | How MCP relates to A2A |

## Agent transcript tools (landscape)

| Source | Summary |
|---|---|
| [TraceRoost](https://github.com/traceroost/core) · [org](https://github.com/traceroost) | OTel plus local logs, 16 stuck signals, Advisor for instruction files |
| [Tracebase](https://github.com/ssreeni1/tracebase) | Transcript import, failure and token analysis, scorecards, run comparison |
| [AgentTrace](https://github.com/Vukkisa/agenttrace) | CLI that normalizes logs, with an MCP tool |
| [claude-tap](https://github.com/liaohch3/claude-tap) | Proxy plus live API trace viewer |
| [Agent Sessions](https://github.com/jazzyalex/agent-sessions) | macOS history browser |
| [agent-traces (davanstrien)](https://github.com/davanstrien/agent-traces) | Traces to Parquet |
| [agent-traces (edwarddgao)](https://github.com/edwarddgao/agent-traces) | Semantic search over traces |
| [TraceLab](https://github.com/uw-syfi/TraceLab) | Research toolkit and dataset hub |

## Claims and knowledge bases

| Source | Summary |
|---|---|
| [langchain-ai/openwiki](https://github.com/langchain-ai/openwiki) | Self-maintaining wiki for agents. Evidence-backed claims are stored as structured state, and an MCP tool inspects them. **The schema is unverified** |
| [OpenClaw knowledge tools](https://docs.openclaw.ai/plugins/knowledge/tools) | Claim kinds (fact, decision, belief…) and origins (source, user, agent inference) |
| [OpenKnowledge MCP](https://open-knowledge-docs.preview.inkeep.com/docs/reference/mcp) | 19 MCP tools over a knowledge base; writes go through a server |

## Deterministic evaluation and rules

| Source | What it says | Catalogue item ([04](04-deterministic-analysis.md)) |
|---|---|---|
| [GroundEval (arXiv 2606.22737)](https://arxiv.org/pdf/2606.22737) · [HTML](https://arxiv.org/html/2606.22737v2) | Judge-free contracts over event logs. In its case study, judges scored 0.85 or higher where the trace showed 0 | 2 |
| [ContrAgent (arXiv 2609.18128)](https://arxiv.org/html/2609.18128v2) | Finite-trace temporal rules compiled to deterministic automata, for live and offline use | 1 |
| [AgentLTL (arXiv 2607.02599)](https://arxiv.org/pdf/2607.02599) · [repo](https://github.com/AgentLTL/AgentLTL) | First-order LTL engine, run after a run and before each tool call. A liveness rule plus a hard stop gives spurious terminations | 1, 10 |
| [Offline trace study (arXiv 2610.09793)](https://arxiv.org/pdf/2610.09793) | Detections were dominated by risky-action typing, because traces lacked approvals and timestamps | 1 (limit) |
| [LiteTrajEval (arXiv 2610.03315)](https://arxiv.org/pdf/2610.03315) | An LLM proposes rules offline, and they are applied deterministically | 8, [06](06-harness-and-self-improvement.md) |
| [TemporalGuard / causal past logic (arXiv 2605.20923)](https://arxiv.org/pdf/2605.20923) | Past-time LTL safety over conversation traces. Boolean LTL lacks rate aggregation | 10 |
| [AgentVerify (preprint)](https://www.preprints.org/manuscript/202604.1029) | LTL to a deterministic runtime monitor. Its hybrid component reportedly performed poorly | 10 |
| [Survey: specification, verification and enforcement (arXiv 2608.14590)](https://arxiv.org/html/2608.14590) | Runtime monitoring is the most mature cluster | 10 |
| [SoK: formal methods for fact-checking (arXiv 2609.23239)](https://arxiv.org/pdf/2609.23239) | Background on formal methods | — |
| [Interpretable evaluation of agentic math (arXiv 2608.26950)](https://arxiv.org/pdf/2608.26950) | Interpretable agentic evaluation | Background |

## Process mining

| Source | Summary | Item |
|---|---|---|
| [COMPASS (CEUR 3996)](https://ceur-ws.org/Vol-3996/paper-5.pdf) | Process mining for LLM agents: plan, extract, transform to event logs, analyze, give conformance feedback | 3 |
| [agent-pm-pipeline](https://github.com/NLFloris/agent-pm-pipeline) | Tool calls to OCEL 2.0, checked against a reference model | 3, 8 |
| [Agentic AI Process Observability (arXiv 2505.20127)](https://arxiv.org/pdf/2505.20127) | Process observability for agents | 3 |
| [Semantic Feature Analysis (arXiv 2604.10513)](https://arxiv.org/pdf/2604.10513) | Separates passing from failing runs | 3 |
| [TraceCompiler (arXiv 2608.02680)](https://arxiv.org/pdf/2608.02680) | Mines traces into mostly deterministic workflows | 3 |
| [Mining constraints from reference models (arXiv 2407.02336)](https://arxiv.org/pdf/2407.02336) | Detecting best-practice violations in event logs | 8 |
| [Re-thinking process mining for AI agents (arXiv 2408.07720)](https://arxiv.org/pdf/2408.07720) | Background | 3 |
| [Agentic process mining agenda (arXiv 2609.07984)](https://arxiv.org/pdf/2609.07984) | Background | 3 |
| [Grounding LLM explanations for process mining (CEUR 4259)](https://ceur-ws.org/Vol-4259/paper28.pdf) | An LLM explains conformance results | 3, [05](05-where-llms-help.md) |
| [Conformance checking and visual analytics (arXiv 2209.09712)](https://arxiv.org/pdf/2209.09712) | Defines fitness and conformance values | 3 |

## Judge calibration and uncertainty

| Source | Summary | Item |
|---|---|---|
| [Conformal LLM-as-judge (arXiv 2509.18658)](https://arxiv.org/abs/2509.18658) · [OpenReview](https://openreview.net/forum?id=2FvbGJ2H3G) | Intervals with stated coverage. Nine conformal methods compared | 7 |
| [Robust Conformal Consensus (arXiv 2609.06367)](https://arxiv.org/pdf/2609.06367) | Conformal intervals across several judges | 7 |
| [Conformal sets and transitivity violations (arXiv 2604.15302)](https://arxiv.org/html/2604.15302v1) | Set width tracks judge error. Coverage is marginal, not conditional | 7 |
| [Conformal Elo (arXiv 2606.13221)](https://arxiv.org/html/2606.13221v1) | Calibrated rankings from uncertain judgments | 7 |
| [VLM judges can rank but not score (arXiv 2604.25235)](https://arxiv.org/html/2604.25235v2) | Task-dependent judge uncertainty | 4 |
| [llm-judge-calibration](https://github.com/bengodgart/llm-judge-calibration) · [MLflow calibration guide](https://mlflow.org/articles/llm-judge-calibration/) · [Judge's Verdict (arXiv 2510.09738)](https://arxiv.org/pdf/2510.09738) | Kappa against human labels, human–human ceiling, bias probes | 4 |
| [One Token to Fool (arXiv 2507.08794)](https://arxiv.org/pdf/2507.08794) | Judges fooled by single tokens | 4 |
| [Repeated-run variance and ICC (arXiv 2512.06710)](https://arxiv.org/pdf/2512.06710) | Splits judge variance into within-task and between-task parts | 4 |

## Statistics for comparisons

| Source | Summary | Item |
|---|---|---|
| [evalstats](https://github.com/ritwikjha92/evalstats) | Statistics for evals | 5 |
| [RuBench (arXiv 2607.06411)](https://arxiv.org/html/2607.06411) | pass@k and pass^k | 5 |
| [Hierarchical reliability framework (arXiv 2611.19614)](https://arxiv.org/html/2611.19614) | Hierarchical bootstrap | 5 |
| [agenteval](https://github.com/Metro-123/agenteval) | Agent eval statistics | 5 |
| [MLflow benchmarking protocol](https://mlflow.org/articles/benchmarking-ai-agent-performance/) | Benchmarking agents | 5 |

## Live statistics and drift

| Source | Summary | Item |
|---|---|---|
| [Behavioral anomalies in LLM response sequences (Entropy 28(11):1257)](https://www.mdpi.com/1099-4300/28/11/1257) · [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC13802467/) | 12 detectors compared. CUSUM/EWMA did not beat a fixed anchor; fusion beat them by about 0.09–0.12 ROC-AUC | 9 |
| [Monitoring-by-betting (arXiv 2610.17399)](https://arxiv.org/pdf/2610.17399) | Classic change-point methods need a known pre-change distribution | 9 |
| [Changepoint-aware world models (arXiv 2609.18950)](https://arxiv.org/html/2609.18950) | CUSUM against a rolling baseline; detection lags the change | 9 |
| [Online CUSUM hyperparameters (PMC12074366)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12074366/) | Tuning CUSUM | 9 |
| [Concept drift ensemble (arXiv 2012.04759)](https://arxiv.org/pdf/2012.04759) | Drift detection background | 9 |
| [Runtime monitoring for AI agents (anomity blog)](https://anomity.ai/blog/runtime-monitoring-anomaly-detection-ai-agents/) | Shewhart for spikes, EWMA/CUSUM for drift. Not peer-reviewed | 9 |

## Loops and repetition

| Source | Summary | Item |
|---|---|---|
| [DeepEval agent loop detection](https://deepeval.com/docs/metrics-agent-loop-detection) | Hash of tool plus sorted arguments; threshold 3 | 11 |
| [DeLoop (arXiv 2610.19376)](https://arxiv.org/pdf/2610.19376) | A loop requires the same call **and** the same observation, after canonicalization | 11 |
| [HolmesGPT PR #2433](https://github.com/HolmesGPT/holmesgpt/pull/2433) | Same-call, alternating and repeated-failure detection | 11 |
| [loop-guard (npm)](https://www.npmjs.com/package/@isr4el-silv4/loop-guard) | Exact repeats plus n-gram similarity, with escalation | 11 |
| [Pangu Embedded (arXiv 2505.22375)](https://arxiv.org/pdf/2505.22375) | Jaccard over n-gram sets for text loops | 11 |
| [Byte-level LLM (arXiv 2611.13607)](https://arxiv.org/pdf/2611.13607) | Token repetition penalties can miss n-gram loops | 11 |
| [AgentWatch #660](https://github.com/sreerevanth/AgentWatch/issues/660) | Entropy over action n-grams, threshold about 1.5. **A proposal only** | 11 |
| [DEV: why your agent loops forever](https://dev.to/alanwest/why-your-ai-agent-loops-forever-and-how-to-break-the-cycle-12ia) | Shrinking tool-call variance as a leading signal | 11 |
| [Inference compute and evaluation (arXiv 2606.17930)](https://arxiv.org/pdf/2606.17930) | Background | — |
