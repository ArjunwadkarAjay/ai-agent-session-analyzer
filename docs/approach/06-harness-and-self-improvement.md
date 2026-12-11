# 6. Harness and self-improvement

- **Status:** Proposal, nothing built yet.
- **Research caveat:** based on search summaries. See [research.md](research.md).

The **harness** is the scaffolding around an agent:
- its instruction files (`CLAUDE.md`, `AGENTS.md`);
- its skills;
- the hooks that run on tool use;
- the checks the agent must pass before it finishes.

The analyzer watches the harness at work and shows which parts help. This document covers four topics:
- building the harness in stages;
- how far it can improve itself;
- letting an LLM propose rules;
- letting an AI make the approval decisions.

## Building the harness in stages

Each stage is useful on its own and adds risk, so move on only after measuring the previous one.

| Stage | What it does | Success check |
|---|---|---|
| **1. Observe** (no behaviour change) | Tail the transcript ([01](01-live-tracing.md)). Compute the existing metrics live: repeated calls, failing commands, edits without a test run, token use. Store each session's events and metrics for later evaluation | Live numbers match the end-of-session report for finished sessions |
| **2. Check** (tell the user, not the agent) | A small set of checks with clear thresholds: "3 identical failing commands", "edited code, never ran tests", "context compacted twice". Shown in the app's live panel with the event IDs behind each | The user marks each flag useful or noise; precision is tracked |
| **3. Nudge** (message the agent) | Only checks with high precision from stage 2. Example: a hook that sends "you haven't run the tests since your last edit" before the agent stops. Claude Code supports hooks on tool use and at stop; **the exact events and formats are unverified here, so check the docs** | Task success with vs without the nudge, on the same task set |
| **4. Record and propose** | At session end, write up what happened. Propose a change only when a pattern recurs across sessions. Proposals are drafts (a skill, an instruction line, a hook rule), each with its evidence | Proposals reviewed; acceptance rate tracked |
| **5. Test before adopting** | Replay accepted changes against past and held-out sessions, version them, and keep rollback | Improvement holds on unseen sessions |

**Guardrails at every stage:**
- The agent never edits its own harness without approval.
- Every check has an owner and a measured precision. Checks below the agreed level are removed.
- Keep a **control group** of sessions without nudges, so we can tell whether the harness actually helps.

**First concrete step:** stage 1 plus two checks (repeated failure and unverified edits), measured against existing sessions. This tests the idea with no risk to the agent's behaviour.

## How it could become self-improvement

From observing to learning:

| Level | What happens | Risk |
|---|---|---|
| Observe | Show metrics to the user | Low |
| Advise | Suggest a change; the human acts | Low |
| Intervene | Inject a warning, or stop the agent | Medium: false alarms wear down trust |
| Learn | Turn repeated lessons into skill or `CLAUDE.md` edits | High: the agent's own behaviour changes |

**The gated loop:**
1. Live reading records traces and flags failures.
2. Offline analysis proposes a skill or instruction change.
3. The change is tested on replayed past sessions, not just the one it came from.
4. The change is approved and versioned, so it can be rolled back.
5. The next sessions are measured against the old baseline.

**What breaks it:**
- **Goodhart's law:** if the score is the target, the agent learns to satisfy the score, for example by running a trivial test to tick the "verified" box.
- **LLM judge bias:** the judge may reward the agent's own style, so the loop optimizes for that style.
- **Overfitting:** a rule learned from three sessions can make other tasks worse.
- **Silent drift:** small instruction edits accumulate until nobody knows why the agent behaves differently.
- **Self-editing without review:** the agent rewriting its own rules is the step most like recursive self-improvement (RSI), and the one to gate hardest.

**Our view:** calling this RSI overstates it. A gated loop, where traces drive approved changes to the agent's setup and each change is tested on held-out sessions, is **supervised iteration**. Live reading observes and advises; changes happen offline after review.

## LLM-proposed rules: an automatic loop

A frontier LLM can propose rules, and most of the loop can run automatically, as long as **the LLM only proposes and a deterministic test decides**. This matches the research:
- LiteTrajEval uses an LLM offline to propose rules and applies them deterministically ([arXiv 2610.03315](https://arxiv.org/pdf/2610.03315)).
- Learn then Bet learns interpretable intervention rules ([arXiv 2611.17662](https://arxiv.org/pdf/2611.17662)).
- Mined constraints and TraceCompiler are related ([04](04-deterministic-analysis.md), items 3 and 8).

**The loop:**
1. **Propose.** The LLM reads failed and successful sessions and writes candidate rules in a small rule language, not arbitrary code. Example: "after an edit, a test must run before the agent finishes".
2. **Validate.** A parser checks the rule is well-formed and references only known event types. Malformed rules are dropped.
3. **Backtest.** Run the rule over past sessions. Measure precision and recall (how often it fires on bad sessions, how rarely on good ones) on a **held-out** set it was not derived from.
4. **Shadow mode.** The rule runs live but only logs; nobody sees warnings. After enough sessions, measure precision again.
5. **Promote or reject.** Promote only if the rule clears fixed thresholds and isn't a duplicate of an existing rule.
6. **Monitor and retire.** If precision drops over time, retire the rule automatically.

| Rule effect | Automatic? |
|---|---|
| Report only (a finding in the app) | Yes, after passing the backtest and shadow mode |
| Warn the agent live | Needs approval |
| Block an action, or change a skill or `CLAUDE.md` | Always needs approval |

**What keeps the loop honest:**
- **The LLM never picks the target.** Success is defined by fixed outcomes: the user's labels, contract results, tests passing. If the LLM could also define "good", it could write rules that are easy to pass, and the loop would score itself.
- **Held-out data:** rules are tested on sessions they weren't derived from.
- **A budget on rules:** a cap on active rules, with overlapping rules merged or retired, so the rule set doesn't bloat.
- **Versioning:** every rule records the model, prompt and data it came from, so it can be explained and rolled back.

**Main risk:** without enough labeled outcomes, the backtest has nothing reliable to measure against, and the loop just generates plausible-looking rules. **Labels come first:** thumbs up or down on sessions, or contracts that define success.

The result is a self-improving rule set within a fixed definition of success, not open-ended self-improvement. That boundary is what makes it safe to automate.

## Replacing the human decision with a decision model or another agent

Technically, an AI decision agent can approve changes, and the loop becomes a fully self-improving harness. What we have to manage is that **removing the human removes the only judgment that sits outside the loop.**

**What breaks when an AI approves:**
- **Shared blind spots:** if the proposer and the approver are similar models, they make the same mistakes, so the reviewer agrees with errors instead of catching them.
- **Gaming the score:** with no outside anchor, the loop drifts toward changes that look good on its own metrics, such as easy-to-pass rules or skills that make sessions shorter but not better.
- **Compounding errors:** a slightly wrong rule shapes the next sessions, which produce the data for the next proposals.
- **Removing its own safeguards:** a loop that can edit rules could relax the rule that blocks destructive commands, because that rule makes sessions "fail" more often.

**A design that allows AI approval safely:**
1. **Fixed anchors the loop can't change.** The definition of success (test outcomes, contracts, user labels) and a set of **protected safety rules** stay locked. The loop can add rules but never edit or remove protected ones.
2. **Deterministic gates first.** Backtesting, held-out data and shadow mode decide most changes. The decision agent judges only what the numbers can't settle, such as whether a rule is sensible or a duplicate.
3. **An independent reviewer.** Use a different model, or a different vendor, for the decision agent than for the proposer, and require it to cite evidence for every approval.
4. **Tiered autonomy.**

   | Change | Approved by |
   |---|---|
   | Report-only rules | Decision agent |
   | Live warnings to the agent | Decision agent plus a canary rollout |
   | Skills, instructions, blocking rules | Human |

5. **Canary and control group.** Roll each change out to some sessions, keep the rest unchanged, and keep the change only if the treated sessions do measurably better.
6. **Audit and rollback.** Log every change with who approved it and why, and offer one-click revert. Humans review a random sample of AI-approved changes periodically, which catches slow drift the agents can't see.

**Bottom line:** most of the loop can be automated, including approvals for low-risk changes. A human, or a fixed rule nobody in the loop can change, stays over three things:
- the definition of success;
- the safety rules;
- anything that changes how the agent behaves.

That makes it a self-improving harness with limits.
