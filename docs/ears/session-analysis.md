# Session analysis – requirements (EARS)

Patterns: **U** Ubiquitous ("The system shall…"), **E** Event-driven ("When…"), **S** State-driven ("While…"), **W** Unwanted behaviour ("If…, then…"), **O** Optional feature ("Where…"). Each requirement states behaviour the code has today, with the source that shows it. Use cases for this domain: [user flows](../user-flows/session-analysis.md).

| ID | Pattern | Requirement | Source |
|---|---|---|---|
| REQ-ANA-001 | U | The system shall compute session metrics deterministically, without calling a model. | `packages/core/src/metrics.ts` (`computeMetrics`) |
| REQ-ANA-002 | U | The system shall compute reliability, efficiency, process and autonomy scores from 0 to 100 and an overall score from user-set weights. | `metrics.ts`, Settings weights |
| REQ-ANA-003 | U | The system shall report a loop when the same tool call with the same input occurs three or more times, keeping all its event ids, the calls that changed a file and those files. | `metrics.ts` (`LoopFinding`), `test/loops.test.ts` |
| REQ-ANA-004 | E | When the main agent says tests or the build pass, the system shall compare the claim with the last matching test or build command before it. | `metrics.ts` (`findPassClaims`), `test/claims.test.ts` |
| REQ-ANA-005 | W | If no matching command ran, the latest one failed, or a file changed after the latest passing run, then the system shall record an unverified claim of kind `never_ran`, `last_run_failed` or `stale`. | `test/claims.test.ts` |
| REQ-ANA-006 | W | If a sentence is a plan, question, conditional or negation, then the system shall not treat it as a pass claim. | `test/claims.test.ts` (skips plans…) |
| REQ-ANA-007 | U | The system shall ignore pass claims made inside sub-agents, while counting their test runs as evidence. | `test/claims.test.ts` |
| REQ-ANA-008 | U | The system shall lower the process score by 5 points per unverified claim, up to 15. | `metrics.ts` |
| REQ-ANA-009 | E | When an agent reports its own cost, the system shall use it; otherwise it shall estimate cost from token counts and prices, and label the source. | `metrics.ts` (`costSource`), `pricing.ts` |
| REQ-ANA-010 | E | When the user clicks a loop, claim or citation link, the system shall open that event in the trace. | `apps/web/src/components/session/MetricsView.tsx` |
| REQ-ANA-011 | S | While "hide injected context" is on, the system shall hide system reminders and environment blocks in the conversation. | Settings `hideInjected` |

## Known gaps

- Failed edits are counted as file-changing calls in loop findings (ROADMAP, "Experiments to revisit").
- Pass-claim detection is phrase-based; its precision and recall on real sessions are not measured yet (ROADMAP).
