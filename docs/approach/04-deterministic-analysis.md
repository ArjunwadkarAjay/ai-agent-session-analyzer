# 4. Deterministic and mathematical analysis: the catalogue

- **Status:** Catalogue of options. **No build order has been decided.**
- **Research caveat:** based on search summaries, not the full papers. Numbers need checking against the sources. See [research.md](research.md#deterministic-evaluation-and-rules).

## Why

Today, two parts of the analysis are not deterministic enough:
- **The quality score** is a hand-tuned formula over the metrics (`packages/core/src/metrics.ts`, `computeMetrics`; ADR [0011](../adr/0011-heuristic-metrics-plus-llm-judge.md)).
- **The judge** is an LLM with a fixed rubric (`packages/core/src/evals.ts`). Its verdicts vary between runs.

The goal is that the same session always gets the same result, and every finding can be checked. The 12 approaches below fall into four groups:

| Group | Items | Purpose |
|---|---|---|
| A. Replace LLM opinions with checkable rules | 1, 2, 8, 10, 11 | Findings you can rely on, with evidence |
| B. See patterns across many sessions | 3, 9, 11 | Maps of how agents work, and live statistics |
| C. Make the remaining LLM judgments trustworthy | 4, 7 | Know how far to trust the judge |
| D. Make numbers honest and reproducible | 5, 6, 12 | Every number traceable and repeatable |

## 1. Temporal rules compiled to state machines

Rules about the order of events. Of the twelve approaches, this is the most deterministic.

**Research:**
- ContrAgent compiles trajectory rules, written in finite-trace temporal logic, into deterministic automata. One automaton serves both live enforcement and offline evaluation, and the same trace always gets the same verdict ([arXiv 2609.18128](https://arxiv.org/html/2609.18128v2)).
- AgentLTL scores procedural compliance deterministically instead of with a judge ([arXiv 2607.02599](https://arxiv.org/pdf/2607.02599)).
- Limit: an offline study found most detections came from classifying risky actions, because recorded traces lacked approvals and timestamps ([arXiv 2610.09793](https://arxiv.org/pdf/2610.09793)).

**For us:**
- A rule engine in `packages/core`. Each rule is a small state machine over normalized events, and returns pass/fail plus the event IDs that broke it.
- Starter rules:
  - verified after the last edit;
  - no 3 identical failing calls in a row;
  - read before edit;
  - no edits after a failing test without re-running it;
  - no destructive commands (`rm -rf`, `git push --force`) without a user turn in between.
- Rules are versioned. Their pass rates replace the hand-weighted "process" score.
- They run the same live ([01](01-live-tracing.md)) and offline.

## 2. Task contracts instead of judge opinions

**Research:** GroundEval scores agents against machine-checkable contracts (required checks, allowed evidence, time limits) with no judge model, so results are auditable and usable as regression gates ([arXiv 2606.22737](https://arxiv.org/pdf/2606.22737)). In its case study, two LLM judges scored a plausible answer 0.85 or higher, but the trace showed the agent never read the artifact the answer depended on, so the contract scored 0.

**For us:** a session or project declares end conditions, for example:
- the last test command exited 0;
- the files in a set were changed;
- nothing under a protected path was touched;
- the build passed after the final edit.

Other contract examples from the discussion:
- "claimed tests pass" requires a test command after the last edit, with exit code 0 (ADR [0017](../adr/0017-flag-unverified-pass-claims.md) does part of this);
- "explained file X" requires X to have been read first;
- "fixed the bug" requires a failing test, then an edit, then the same test passing.

Each condition gets a yes/no verdict, shown above the LLM judge.

## 3. Process mining over sessions

**Research:**
- Agent runs can be treated as event logs, with discovery, conformance checking and variant analysis on top. Conformance checking produces a **fitness score**: the share of a session that conforms to the expected process. Sources: COMPASS ([CEUR 3996](https://ceur-ws.org/Vol-3996/paper-5.pdf)), Agentic AI Process Observability ([arXiv 2505.20127](https://arxiv.org/pdf/2505.20127)), and Semantic Feature Analysis, which separates passing from failing runs ([arXiv 2604.10513](https://arxiv.org/pdf/2604.10513)).
- [agent-pm-pipeline](https://github.com/NLFloris/agent-pm-pipeline) turns agent tool calls into OCEL 2.0 logs and checks each run against a reference model.
- TraceCompiler mines traces into "mostly deterministic workflows" ([arXiv 2608.02680](https://arxiv.org/pdf/2608.02680)).
- Online conformance checking works on streaming logs, so it fits live tracing.
- Gap: none of these applies conformance checking to coding agents directly.

**For us:**
- **On the Dashboard:** a graph of which tool kind follows which across sessions, plus clusters of common paths for successful vs failed sessions.
- **Per session:** a fitness number against a reference flow (read → edit → test → finish), with the deviating events.
- **Later:** the skill recommender could output a deterministic workflow (a script or checklist) instead of prose, as TraceCompiler does.

## 4. Calibrate the judge and measure its noise

**Research:**
- **Agreement measure:** use Cohen's kappa against human labels instead of percent agreement.
  - Measure human–human agreement first, since it is the ceiling.
  - Report a confidence interval, and probe for position and verbosity bias.
  - Sources: [llm-judge-calibration](https://github.com/bengodgart/llm-judge-calibration), [MLflow guide](https://mlflow.org/articles/llm-judge-calibration/), [Judge's Verdict](https://arxiv.org/pdf/2510.09738).
- **Judges are easy to fool:** a single token can change a verdict ([One Token to Fool](https://arxiv.org/pdf/2507.08794)).
- **Repeated-run variance:** split it into within-task and between-task parts with the intraclass correlation, ICC ([arXiv 2512.06710](https://arxiv.org/pdf/2512.06710)).

**For us:**
- **Labeling:** a small UI with thumbs up or down per criterion on judged sessions.
- **Reliability card:** kappa with a 95% CI, plus agreement between rules and judge.
- **Repeat runs:** an option to run the judge k times, showing mean ± spread and the ICC.
- **Provenance:** store the judge model, prompt version and rubric hash with every eval.

## 5. Statistics for comparing sessions and agents

**Research:**
- Resample tasks, not attempts. Use paired comparisons and a hierarchical bootstrap (task family → task → run), as METR does. Correct for multiple comparisons with Holm–Bonferroni.
- Report pass@k together with pass^k (succeeds every time). Use an exact McNemar test for paired pass/fail.
- Bootstrapping only over attempts gives intervals that are too narrow.
- Sources: [evalstats](https://github.com/ritwikjha92/evalstats), [RuBench](https://arxiv.org/html/2607.06411), [hierarchical reliability framework](https://arxiv.org/html/2611.19614), [agenteval](https://github.com/Metro-123/agenteval), [MLflow benchmarking protocol](https://mlflow.org/articles/benchmarking-ai-agent-performance/).

**For us:**
- Compare and Dashboard show 95% bootstrap CIs on every aggregate.
- Paired tests when the same task or prompt was run by two agents.
- A "not enough data to call a difference" state, instead of implying a winner from three sessions.
- Percentiles against the user's own history ("worse than 90% of your sessions in this project"), not only absolute numbers.

## 6. Determinism hygiene

These are our own suggestions; they did not come from the research.
- **Pure, versioned functions:** score, rule and contract functions have no hidden state and carry versions. Each result stores an input hash, so any number can be reproduced.
- **Golden-file tests** over the fixtures.
- **Fitted weights:** fit score weights on human-labeled outcomes, for example with a logistic regression, and show the fitted weights instead of hand-picked ones. Once fitted, the score is still deterministic.
- **Cached judge outputs:** key them by input hash, so reruns return the same result.

## 7. Intervals on whatever stays LLM-judged (conformal prediction)

**Research:**
- Conformal prediction turns a single judge score into an interval with a stated coverage level, calibrated on human-labeled sessions ([arXiv 2509.18658](https://arxiv.org/abs/2509.18658), NeurIPS 2025).
- Robust Conformal Consensus extends this across several judges ([arXiv 2609.06367](https://arxiv.org/pdf/2609.06367)).
- Prediction-set width tracks actual judge error ([arXiv 2604.15302](https://arxiv.org/html/2604.15302v1)).
- **Limits:** coverage is guaranteed on average, not for each session, and biased calibration labels give biased intervals.

**For us:** once a labeled calibration set exists, show judge scores as "72 (60–81)". This complements item 4.

## 8. Constraints mined from good sessions

**Research:**
- Mining constraints from reference process models detects best-practice violations in event logs ([arXiv 2407.02336](https://arxiv.org/pdf/2407.02336)).
- [agent-pm-pipeline](https://github.com/NLFloris/agent-pm-pipeline) checks agent runs against a model.

**For us:** instead of hand-writing every rule in item 1, the app learns candidate rules from high-scoring sessions, such as "edit is eventually followed by test". A human accepts them into the rule set. The LLM-assisted version of this loop is in [06](06-harness-and-self-improvement.md#llm-proposed-rules-an-automatic-loop).

## 9. Live statistics on running sessions

**Research:**
- **Online conformance checking** works on streaming event logs, so it fits the bridge's live tail.
- **CUSUM used live:** "Real-Time Detection and Repair of LLM Agent Failures" applies classical sequential change detection, CUSUM over per-channel surprise, before the outcome is known ([arXiv 2608.02464](https://arxiv.org/pdf/2608.02464)).
- **CUSUM and EWMA lost to a simple baseline:** a 2026 benchmark of twelve detectors on LLM response sequences found CUSUM (κ = 0.5) and EWMA (λ = 0.3) did **not** beat a naive fixed baseline. A predictive-anchor fusion beat them by about 0.09–0.12 ROC-AUC ([Entropy 28(11):1257](https://www.mdpi.com/1099-4300/28/11/1257)).
- **Known pre-change distribution:** classic change-point methods assume one; monitoring-by-betting avoids that assumption ([arXiv 2610.17399](https://arxiv.org/pdf/2610.17399)).
- **Rolling baseline:** CUSUM against a rolling baseline avoids firing on slow drift, but detection lags the change ([arXiv 2609.18950](https://arxiv.org/html/2609.18950)).
- **Practitioner advice:** use Shewhart charts for spikes plus EWMA/CUSUM for slow drift ([anomity blog](https://anomity.ai/blog/runtime-monitoring-anomaly-detection-ai-agents/), not peer-reviewed).

**For us:**
- Start with a simple fixed baseline per project, built from the user's past sessions.
- Treat CUSUM and EWMA as experiments that must beat that baseline, not as the default.
- Measure precision before any live warning ships.

## 10. Live checks with temporal logic

This extends item 1 to live use.

**Research:**
- AgentLTL checks rules after a run and before each tool call, with escalation modes ([repo](https://github.com/AgentLTL/AgentLTL)).
- TemporalGuard checks past-time LTL safety rules over a conversation trace ([arXiv 2605.20923](https://arxiv.org/pdf/2605.20923)).
- AgentVerify compiles LTL safety specs into a deterministic runtime monitor ([preprint](https://www.preprints.org/manuscript/202604.1029)).
- A survey rates runtime monitoring as the most mature verification cluster ([arXiv 2608.14590](https://arxiv.org/html/2608.14590)).
- **Caveats:**
  - A liveness-style rule ("eventually run the tests") with a hard stop can terminate an agent that would have complied later.
  - Plain Boolean LTL can't express rate limits over a rolling window without numeric aggregation.

**For us:** live checks only warn. Hard stops are allowed only for safety rules, such as destructive commands, and never for liveness rules.

## 11. Loop and repetition metrics

**Research:**
- **Exact-repeat rules have the most working implementations.**
  - DeepEval hashes each call as tool name plus sorted arguments, and flags repeats past a threshold of 3 ([docs](https://deepeval.com/docs/metrics-agent-loop-detection)).
  - DeLoop counts a loop only when the call **and the observation** repeat, after canonicalizing calls ([arXiv 2610.19376](https://arxiv.org/pdf/2610.19376)).
- **Alternating patterns:**
  - HolmesGPT detects same-call repeats, two calls alternating (A-B-A-B) and repeated failures ([PR #2433](https://github.com/HolmesGPT/holmesgpt/pull/2433)).
  - loop-guard combines exact repeats with sliding-window n-gram similarity, escalating from hints to termination ([npm](https://www.npmjs.com/package/@isr4el-silv4/loop-guard)).
- **Text loops:** Jaccard similarity over n-gram sets in a local window, checked periodically ([arXiv 2505.22375](https://arxiv.org/pdf/2505.22375)).
- **Entropy over action n-grams is only a proposal.** One issue suggests a threshold around 1.5 ([AgentWatch #660](https://github.com/sreerevanth/AgentWatch/issues/660)), and a [DEV post](https://dev.to/alanwest/why-your-ai-agent-loops-forever-and-how-to-break-the-cycle-12ia) suggests shrinking tool-call variance as a leading signal. No benchmark validates either.

**For us:** today's loop metric matches DeepEval: the same tool with the same arguments, three or more times (ADR [0014](../adr/0014-loop-triage.md)). Cheap upgrades:
- canonicalize arguments before hashing;
- require the same observation too, as DeLoop does, to cut false positives;
- detect A-B-A-B alternation.

Keep entropy as an experimental signal: shown, but not scored.

**Link to the ROADMAP experiment:** [ROADMAP.md](../../ROADMAP.md) records a candidate two-repeat rule: no file change between the calls, and the later call still failed. On synthetic data it scored about 0.90 precision and 1.00 recall. DeLoop's "same observation" condition is a related idea. Both need measuring on real sessions, and the ROADMAP's known issue (failed edits counted as file changes) has to be fixed first.

## 12. Claim records with origin and version

- Each finding is stored as a claim: the statement, the evidence event IDs, the origin (rule, statistic or judge), the rule or rubric version, and an input hash. See [03-claims.md](03-claims.md).
- Deterministic claims (rule, statistic) are shown apart from probabilistic ones (judge), so the user knows which to trust fully.

## Earlier suggested order (not a decision)

1. **Rule engine plus the five starter rules and the loop upgrades.** Deterministic, no LLM, and it reuses the event model.
2. **Task contracts.** Small UI, high trust value.
3. **Bootstrap CIs and paired tests** in Compare and Dashboard.
4. **Judge calibration and variance tooling.** Needs the labeling UI first.
5. **Process-mining views.**
6. **Deterministic workflow output from the skill recommender.** Research-grade.

## Verification for each item when built

- **Rules and contracts:** unit tests on fixture sessions with known verdicts and known violating event IDs. Replay each fixture twice and require identical output.
- **Statistics:** check against seeded synthetic sessions, and compare our numbers with `evalstats` on the same data.
- **Judge calibration:** a labeled set of at least 50 sessions. Report kappa with its CI, and show no "reliable" badge below the agreed threshold (sources suggest about 0.6).
