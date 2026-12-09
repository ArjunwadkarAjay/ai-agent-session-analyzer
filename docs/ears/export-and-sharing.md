# Export and sharing – requirements (EARS)

Patterns: **U** Ubiquitous ("The system shall…"), **E** Event-driven ("When…"), **S** State-driven ("While…"), **W** Unwanted behaviour ("If…, then…"), **O** Optional feature ("Where…"). Each requirement states behaviour the code has today, with the source that shows it. Use cases for this domain: [user flows](../user-flows/export-and-sharing.md).

| ID | Pattern | Requirement | Source |
|---|---|---|---|
| REQ-EXP-001 | U | The system shall generate all exports in the browser. | `packages/core/src/export/` |
| REQ-EXP-002 | U | The HTML report shall embed the session data so it opens offline and can be imported back. | `export/html.ts`, `import.ts` (`sessionsFromHtml`), `test/export.test.ts` |
| REQ-EXP-003 | U | The OTLP export shall use OpenTelemetry GenAI semantic conventions and round-trip through import. | `export/otlp.ts`, `test/export.test.ts` |
| REQ-EXP-004 | E | When the user exports, the system shall apply the chosen redaction (secrets, e-mails, home paths, thinking, tool outputs). | `export/redact.ts`, `test/export.test.ts` (redacts secrets) |
| REQ-EXP-005 | U | The shared summary shall fit the QR budget of about 1,800 encoded bytes. | `export/summary.ts` (`summaryMailto`), `test/export.test.ts` |
| REQ-EXP-006 | U | Summaries and HTML reports shall mention unverified pass claims and loops when there are any. | `export/summary.ts`, `export/html.ts` |
| REQ-EXP-007 | W | If any translated label cannot be drawn with the built-in PDF fonts (Latin-1), then the PDF shall use English labels. | `apps/web/src/pdf/SessionPdf.tsx` (`renderSessionPdf`) |

## Known gaps

- Redaction is pattern-based and cannot guarantee that all sensitive data is removed.
