# Evaluation and insights – requirements (EARS)

Patterns: **U** Ubiquitous ("The system shall…"), **E** Event-driven ("When…"), **S** State-driven ("While…"), **W** Unwanted behaviour ("If…, then…"), **O** Optional feature ("Where…"). Each requirement states behaviour the code has today, with the source that shows it. Use cases for this domain: [user flows](../user-flows/evaluation-and-insights.md).

| ID | Pattern | Requirement | Source |
|---|---|---|---|
| REQ-EVL-001 | U | The judge shall score each built-in and custom criterion from 1 to 5 and use only the fixed failure-mode labels. | `packages/core/src/evals.ts` (`CRITERIA`, `FAILURE_MODES`, `judgePrompt`) |
| REQ-EVL-002 | U | The judge prompt shall include the deterministic metrics, including loops and unverified claims, and a transcript capped at 120,000 characters with each tool output truncated. | `evals.ts` (`metricsBlock`, `transcriptForLlm`) |
| REQ-EVL-003 | U | The judge shall be told to treat unverified claims as candidates and to confirm them against tool output. | `evals.ts` (`JUDGE_SYSTEM`) |
| REQ-EVL-004 | E | When an evaluation finishes, the system shall store it on the session with the judge's name and show the verdict and score. | `apps/web/src/lib/llm.ts`, `store.ts` (`addEval`) |
| REQ-EVL-005 | E | When the user asks for a summary or optimisation, the system shall save the answer as an insight on the session. | `llm.ts`, `store.ts` (`addInsight`) |
| REQ-EVL-006 | W | If the model's answer has no valid JSON, then the system shall report that the evaluation failed and keep earlier results. | `evals.ts` (`extractJson`, `normalizeEval`), `test/export.test.ts` |
| REQ-EVL-007 | O | Where the user has set per-task instructions, the system shall add them to the system prompt for API-key and direct bridge runs. | `llm.ts`, `assistant.ts` |
| REQ-EVL-008 | O | Where the user has defined custom criteria with id, label and description, the judge shall score them as well. | `evals.ts` (`judgePrompt`) |
| REQ-EVL-009 | U | The system shall apply the user's redaction settings before sending any session to a model or agent. | `apps/web/src/lib/jobs.ts`, `core/src/export/redact.ts` |

## Known gaps

- Batch and file jobs use only the built-in system prompts; per-task instructions are not applied there (`systemFor` in `apps/web/src/lib/jobs.ts`).
