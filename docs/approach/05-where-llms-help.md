# 5. Where LLMs help

- **Status:** Proposal, nothing built yet.

The deterministic approaches in [04](04-deterministic-analysis.md) handle anything that can be counted, ordered or checked against the log. An LLM is useful where **meaning** is needed: what was asked, what happened, and why. The split is:

> **The LLM proposes and explains. The rules decide and verify.**

## Where an LLM adds something rules can't

| Use | Why rules can't do it | How to keep it trustworthy |
|---|---|---|
| **Did the agent do what was asked?** | Comparing the request with the outcome needs language understanding | Judge with evidence links; calibrate against the user's labels ([04](04-deterministic-analysis.md), items 4 and 7) |
| **Labeling events** | Whether "hmm, not quite" is a correction, or whether a command is a test, is too fuzzy for regex | The LLM labels once, the label is cached by input hash, and rules then use it deterministically |
| **Writing rules and contracts** | Turning "don't touch infra", or patterns in good sessions, into a formal rule | The LLM drafts the rule, it is approved, and then it runs without the LLM. This follows LiteTrajEval ([arXiv 2610.03315](https://arxiv.org/pdf/2610.03315)), which uses LLMs offline to propose rules and applies them deterministically. See [06](06-harness-and-self-improvement.md#llm-proposed-rules-an-automatic-loop) |
| **Explaining a failure** | A rule says *what* broke; the LLM explains *why* in plain language | Each explanation must cite the events the rule flagged |
| **Judging code changes** | Whether a diff is a good fix or a hack isn't visible in the trace structure | Treat it as an opinion, shown separately from rule results |
| **Grouping failures** | The same error phrased differently across sessions | The LLM clusters; counts come from the clusters, not from the LLM |
| **Summaries and handoff notes** | Writing up what was tried, for the next session or agent | No score depends on them |
| **Skill drafts** | Turning a repeated pattern into `SKILL.md` text | Reviewed before use |
| **The assistant chat** | Free-form questions about a session | Answers cite events, which are clickable to verify |

## Where not to use an LLM

Counting calls, timing, exit codes, cost, event order, and whether a rule passed. These have exact answers, and an LLM would only add noise.

## How the two fit together

1. **Rules produce the facts,** with evidence.
2. **The LLM adds meaning.** It reads those facts plus the transcript and says whether the goal was met and why the session failed.
3. **Every LLM output is a judge-origin claim** ([03](03-claims.md)). Each is cached by input hash and version, so reruns give the same result, and the user can tell opinion from fact.

The LLM is not the source of truth. It helps where meaning is needed, and the rules check it where facts are available.
