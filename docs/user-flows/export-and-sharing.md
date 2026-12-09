# Export and sharing – user flows

Cockburn-style use cases. **Scope:** AI Agent Session Analyzer (web app, plus the local bridge where noted). **Level:** user goal unless stated. Requirements for this domain: [EARS](../ears/export-and-sharing.md).

## UC-EXP-1: Export a session

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Recipient: open it without the app or agent. Developer: control what is shared. |
| **Preconditions** | A session is open. |
| **Minimal guarantees** | Files are generated in the browser; nothing is uploaded. |
| **Success guarantees** | A file in the chosen format is downloaded. |
| **Trigger** | Developer chooses **Export & share**. |

**Main success scenario**

1. Developer picks HTML, PDF, JSON (`.asa.json`) or OpenTelemetry (OTLP).
2. Developer sets redaction (secrets, e-mails, home paths, thinking, tool outputs); defaults come from Settings.
3. The app generates and downloads the file.

**Extensions**

- 1a. PDF in a script the built-in fonts cannot render: labels fall back to English.

## UC-EXP-2: Share a summary by QR code or e-mail

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Recipient: the gist on a phone. Developer: one click. |
| **Preconditions** | A session is open. |
| **Minimal guarantees** | The QR code holds only a summary, never the session. |
| **Success guarantees** | A mail draft with the summary opens, or the full HTML is shared as an attachment. |
| **Trigger** | Developer opens the QR section of Export & share. |

**Main success scenario**

1. The app writes an editable summary: goal, outcome, cost, scores and judge verdict, plus the app link from Settings.
2. The app encodes it as a mailto QR code (about 1,800 bytes).
3. The recipient scans it and gets an e-mail draft.

**Extensions**

- 3a. Developer clicks the QR code instead: the HTML report downloads and a mail draft opens to attach it.

## UC-EXP-3: Open a shared report

| | |
|---|---|
| **Primary actor** | Reviewer |
| **Level** | User goal |
| **Stakeholders and interests** | Reviewer: interactive view of a session someone sent. |
| **Preconditions** | The reviewer has the `.html`, `.asa.json` or OTLP file. |
| **Minimal guarantees** | As UC-SRC-3. |
| **Success guarantees** | The session is in the reviewer's app with trace, metrics and compare. |
| **Trigger** | Reviewer opens the HTML offline, or drops the file on the app. |

**Main success scenario**

1. The app reads the embedded session data (or OTLP spans) and stores the session.
2. The session opens like any other.

**Extensions**


