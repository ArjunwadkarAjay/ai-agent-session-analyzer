# Compare and dashboard – requirements (EARS)

Patterns: **U** Ubiquitous ("The system shall…"), **E** Event-driven ("When…"), **S** State-driven ("While…"), **W** Unwanted behaviour ("If…, then…"), **O** Optional feature ("Where…"). Each requirement states behaviour the code has today, with the source that shows it. Use cases for this domain: [user flows](../user-flows/compare-and-dashboard.md).

| ID | Pattern | Requirement | Source |
|---|---|---|---|
| REQ-CMP-001 | U | The system shall compare at most four sessions, with the first as the baseline. | `apps/web/src/lib/store.ts` (`toggleCompare`, `setCompare`), `pages/Compare.tsx` |
| REQ-CMP-002 | E | When a fifth session is ticked for comparison, the system shall drop the oldest selection. | `store.ts` (`toggleCompare`) |
| REQ-CMP-003 | S | While fewer than two sessions are selected, the Compare page shall ask the user to pick at least two. | `pages/Compare.tsx` |
| REQ-CMP-004 | U | The dashboard shall aggregate all loaded sessions: totals, activity over time, tools by kind and agent, top projects by cost, error-prone tools, lowest-scoring sessions and repeated workflows. | `packages/core/src/aggregate.ts`, `pages/Dashboard.tsx` |
| REQ-CMP-005 | E | When the user chooses Recommend skills, the system shall run a recommend-skills job over the sessions and show each draft `SKILL.md` for review before download. | `apps/web/src/lib/jobs.ts`, `pages/Jobs.tsx` |
