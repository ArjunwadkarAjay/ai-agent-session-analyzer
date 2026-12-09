# Sources and import – requirements (EARS)

Patterns: **U** Ubiquitous ("The system shall…"), **E** Event-driven ("When…"), **S** State-driven ("While…"), **W** Unwanted behaviour ("If…, then…"), **O** Optional feature ("Where…"). Each requirement states behaviour the code has today, with the source that shows it. Use cases for this domain: [user flows](../user-flows/sources-and-import.md).

| ID | Pattern | Requirement | Source |
|---|---|---|---|
| REQ-SRC-001 | U | The system shall parse every supported agent's files into the normalized session model (`asa.session/1`). | `packages/core/src/adapters/`, `test/adapters.test.ts` |
| REQ-SRC-002 | U | The system shall keep parsed sessions only in the browser's IndexedDB. | `apps/web/src/lib/db.ts` |
| REQ-SRC-003 | E | When the user grants a folder, the system shall walk it, skip ignored folders, parse the files the agent's adapter accepts and store the resulting sessions. | `apps/web/src/lib/fs.ts` (`walkDirectory`), `store.ts` (`addDirectorySource`) |
| REQ-SRC-004 | E | When files are dropped, the system shall unpack `.zip` files, keep `.json`, `.jsonl`, `.html`, `.db` and `-wal` files, and detect the agent or export format of each. | `apps/web/src/pages/Sources.tsx` (`DropZone`), `core/src/adapters/index.ts` (`sniffAgent`), `core/src/import.ts` |
| REQ-SRC-005 | E | When an OpenCode database is loaded with its `-wal` file, the system shall apply the WAL before reading so the newest messages are included. | `core/src/sqlite-wal.ts`, `test/adapters.test.ts` (opencode) |
| REQ-SRC-006 | E | When the user loads an agent via the bridge, the system shall request that agent's files from the bridge and store them as a bridge source. | `Sources.tsx`, `packages/bridge/bin/bridge.mjs` (`read-sessions`) |
| REQ-SRC-007 | E | When the bridge is asked for Cursor sessions, the bridge shall open Cursor's `state.vscdb` read-only and return one `<composerId>.cursor.json` per chat, newest first, at most 300 chats and 400 MB. | `packages/bridge/lib/cursor.mjs`, `test/cursor.test.mjs` |
| REQ-SRC-008 | S | While a folder source has lost its permission, the system shall show it as needing permission and offer to re-grant and rescan. | `Sources.tsx`, `store.ts` (`rescan`) |
| REQ-SRC-009 | W | If a Cursor chat has no recorded token counts, then the system shall estimate tokens at about 4 characters per token, mark the session `tokenSource: estimated` and add a note to the session. | `core/src/adapters/cursor.ts`, `test/cursor.test.ts` |
| REQ-SRC-010 | W | If the bridge runs on Node older than 22.5, then the bridge shall answer a Cursor read with an error saying Node 22.5 or newer is needed. | `packages/bridge/lib/cursor.mjs` (`openDb`) |
| REQ-SRC-011 | W | If a file cannot be parsed, then the system shall skip it and report a warning without failing the other files. | `core/src/adapters/index.ts` (`parseAgentFiles`) |
| REQ-SRC-012 | O | Where the browser lacks the File System Access API, the system shall offer folder upload and drag and drop instead of granted folders. | `Sources.tsx` (`noFsApi`) |
| REQ-SRC-013 | O | Where an agent is bridge-only (Cursor), the system shall hide the folder pickers and tell the user to connect the bridge. | `core/src/paths.ts` (`bridgeOnly`), `Sources.tsx` |
