# Assistant – user flows

Cockburn-style use cases. **Scope:** AI Agent Session Analyzer (web app, plus the local bridge where noted). **Level:** user goal unless stated. Requirements for this domain: [EARS](../ears/assistant.md).

## UC-AST-1: Ask the assistant about what is on screen

| | |
|---|---|
| **Primary actor** | Developer or reviewer |
| **Level** | User goal |
| **Stakeholders and interests** | User: quick answers with evidence. Privacy: control over what context is sent. |
| **Preconditions** | An API key is set or the bridge is connected. |
| **Minimal guarantees** | Without an engine, the panel explains how to set one up; nothing is sent. |
| **Success guarantees** | The answer is shown with clickable event citations and kept in the chat history for that context. |
| **Trigger** | User opens the panel (shortcut or **Ask AI**) and types a question or picks a suggested one. |

**Main success scenario**

1. The app takes the context in view: the open session (and selected span), the compare selection, or the dashboard.
2. It sends the question, history and context to the engine and streams the answer.
3. Event ids in the answer become links that jump to the span.

**Extensions**

- 1a. User excludes the context: only the question is sent.
- 3a. A cited event does not exist: the app says it was not found.
- 3b. User saves the answer to the session's Insights.
