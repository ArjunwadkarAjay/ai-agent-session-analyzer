# Assistant – requirements (EARS)

Patterns: **U** Ubiquitous ("The system shall…"), **E** Event-driven ("When…"), **S** State-driven ("While…"), **W** Unwanted behaviour ("If…, then…"), **O** Optional feature ("Where…"). Each requirement states behaviour the code has today, with the source that shows it. Use cases for this domain: [user flows](../user-flows/assistant.md).

| ID | Pattern | Requirement | Source |
|---|---|---|---|
| REQ-AST-001 | U | The assistant shall answer with the user's API key or through the bridge, as chosen. | `apps/web/src/lib/assistant.ts` |
| REQ-AST-002 | E | When the user sends a question, the assistant shall include the context in view: the open session and selected span, the compare selection, or the dashboard. | `assistant.ts` (`AssistantContext`, `contextText`) |
| REQ-AST-003 | O | Where the user excludes the context, the assistant shall send only the question and history. | `assistant.ts` (`muted`) |
| REQ-AST-004 | E | When an answer cites an event id, the system shall render it as a link that opens that span. | e2e: assistant panel answers … citations jump to the span |
| REQ-AST-005 | W | If a cited event is not in the loaded sessions, then the system shall say it was not found. | `assistant.citeMissing` |
| REQ-AST-006 | U | The assistant shall keep chat history per context in IndexedDB. | `assistant.ts` (`chat:<key>`) |
| REQ-AST-007 | O | Where assistant instructions are set in Settings, the assistant shall add them to its system prompt. | `assistant.ts` |
