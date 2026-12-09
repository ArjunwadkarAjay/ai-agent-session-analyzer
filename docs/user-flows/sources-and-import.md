# Sources and import – user flows

Cockburn-style use cases. **Scope:** AI Agent Session Analyzer (web app, plus the local bridge where noted). **Level:** user goal unless stated. Requirements for this domain: [EARS](../ears/sources-and-import.md).

## UC-SRC-1: Connect an agent's session folder

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Developer: see all their sessions without uploading them anywhere. Team: data stays on the machine. |
| **Preconditions** | Chromium-based browser (File System Access API). |
| **Minimal guarantees** | Nothing is written to the folder; files on disk are never changed. |
| **Success guarantees** | The folder is saved as a source; its sessions are parsed and stored in this browser and listed on Sessions. |
| **Trigger** | Developer opens Sources and selects an agent. |

**Main success scenario**

1. The app shows the agent's default folder for the developer's OS, its layout and hints.
2. Developer chooses **Grant folder access** and picks the folder.
3. The app walks the folder, skipping folders such as `node_modules` and `.git`, and keeps the files the agent's adapter accepts.
4. The adapter parses the files into sessions; warnings are attached to the source.
5. The app stores the sessions and the folder handle and reports how many sessions loaded.

**Extensions**

- 2a. The browser has no File System Access API: developer uses **Choose folder** or drops files (UC-SRC-3).
- 2b. Chrome blocks the folder (`~/Library`, `%APPDATA%`): the app shows a copy command, or developer loads via the bridge (UC-SRC-2).
- 3a. No matching files: the app says no session files were found and shows the expected layout.
- *a. Later visit: permission has lapsed; the source shows **Needs permission** and **Allow** re-grants access and rescans.

## UC-SRC-2: Load sessions through the local bridge (including Cursor)

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Developer: load folders the browser cannot reach and Cursor's large database. |
| **Preconditions** | The bridge is running and paired (UC-BRG-1). |
| **Minimal guarantees** | The bridge only reads; Cursor's database is opened read-only. |
| **Success guarantees** | Sessions from the agent's default folders are stored as a `bridge` source. |
| **Trigger** | Developer selects an agent on Sources and chooses **Load via bridge**. |

**Main success scenario**

1. The app sends `read-sessions` for the agent.
2. The bridge collects accepted files from that agent's default folders (at most 400 MB) and returns them.
3. For Cursor, the bridge instead reads `state.vscdb` with `node:sqlite` and returns one `.cursor.json` per chat, newest first.
4. The app parses the files with the agent's adapter and stores the sessions.

**Extensions**

- 1a. Cursor is selected and the bridge is not connected: the app hides the folder pickers and says to connect the bridge.
- 3a. The bridge runs on Node older than 22.5: it answers that reading Cursor history needs Node 22.5 or newer.
- 3b. Cursor stored no token counts: sessions are marked estimated and start with a note saying so.
- 2a. The folder does not exist: zero sessions are loaded.

## UC-SRC-3: Import dropped files, a zip or a shared report

| | |
|---|---|
| **Primary actor** | Developer or reviewer |
| **Level** | User goal |
| **Stakeholders and interests** | Reviewer: open a session someone shared, offline. Developer: try the app with a few files. |
| **Preconditions** | None. |
| **Minimal guarantees** | Files that cannot be read are skipped and listed; nothing else changes. |
| **Success guarantees** | Recognised sessions are stored and opened. |
| **Trigger** | User drops files, folders, a `.zip` or an exported `.html` / `.asa.json` / OTLP file onto the drop zone. |

**Main success scenario**

1. The app unpacks zips and keeps `.json`, `.jsonl`, `.html`, `.db` and `-wal` files.
2. For each file it recognises an app export, or sniffs which agent wrote it.
3. It parses and stores the sessions.
4. With one session it opens it; with several it shows the Sessions list.

**Extensions**

- 2a. Nothing is recognised: the app says nothing was imported and lists the first errors.
