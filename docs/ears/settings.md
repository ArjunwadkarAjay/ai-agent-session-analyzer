# Settings – requirements (EARS)

Patterns: **U** Ubiquitous ("The system shall…"), **E** Event-driven ("When…"), **S** State-driven ("While…"), **W** Unwanted behaviour ("If…, then…"), **O** Optional feature ("Where…"). Each requirement states behaviour the code has today, with the source that shows it. Use cases for this domain: [user flows](../user-flows/settings.md).

| ID | Pattern | Requirement | Source |
|---|---|---|---|
| REQ-SET-001 | U | The system shall store settings only in this browser. | `apps/web/src/lib/store.ts` (`asa-settings`) |
| REQ-SET-002 | E | When the app opens, the system shall fetch the LiteLLM price list; if that fails, it shall use the last saved copy, then built-in prices, and say so. | `core/src/pricing.ts`, `store.ts` (`refreshPrices`), e2e |
| REQ-SET-003 | U | Price lookup shall prefer user overrides, then LiteLLM, then built-in prices. | `pricing.ts` (`resolvePrice`), `test/export.test.ts` |
| REQ-SET-004 | U | The system shall offer 12 UI languages, with right-to-left layout for Arabic, and keep the choice across reloads. | `apps/web/src/i18n/`, e2e: language switching |
| REQ-SET-005 | U | The system shall keep the theme mode (light, dark, system) and accent across reloads. | `apps/web/src/lib/theme.ts`, e2e |
| REQ-SET-006 | S | While "remember key" is off, the system shall keep the API key in memory only. | `store.ts` (`setApiKey`, `setSettings`) |
| REQ-SET-007 | E | When "remember key" is turned off, the system shall erase the stored key. | `store.ts` (`setSettings`) |
| REQ-SET-008 | U | Local data backups shall never include API keys, bridge tokens or folder handles. | `apps/web/src/lib/db.ts` (`exportIndexedDb`) |
| REQ-SET-009 | E | When the user clears local data, the system shall remove all sessions from the browser and leave files on disk untouched. | `store.ts` (`clearAll`) |
