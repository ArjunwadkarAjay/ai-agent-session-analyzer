# Settings – user flows

Cockburn-style use cases. **Scope:** AI Agent Session Analyzer (web app, plus the local bridge where noted). **Level:** user goal unless stated. Requirements for this domain: [EARS](../ears/settings.md).

## UC-SET-1: Adjust scoring, prices and privacy defaults

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Developer: numbers that match their setup; safe defaults when sharing. |
| **Preconditions** | None. |
| **Minimal guarantees** | Settings are stored in this browser only. |
| **Success guarantees** | Scores, costs and exports use the new settings. |
| **Trigger** | Developer opens Settings. |

**Main success scenario**

1. Developer adjusts score weights (normalised automatically).
2. Developer reviews prices for the models in their sessions and adds overrides.
3. Developer sets default redaction, the app URL for summaries, the bridge URL and whether injected context is hidden.
4. The app recomputes metrics with the new settings.

**Extensions**

- 2a. LiteLLM cannot be reached: the app uses the last saved price list, or built-in prices, and says so.

## UC-SET-2: Choose language and appearance

| | |
|---|---|
| **Primary actor** | Any user |
| **Level** | User goal |
| **Stakeholders and interests** | User: the UI in their language and preferred theme. |
| **Preconditions** | None. |
| **Minimal guarantees** | Unknown choices fall back to English and the default theme. |
| **Success guarantees** | The choice is applied at once and kept across reloads. |
| **Trigger** | User opens the language or appearance menu. |

**Main success scenario**

1. User picks one of 12 languages; Arabic switches to right-to-left layout.
2. User picks light, dark or system mode and an accent colour.

**Extensions**



## UC-SET-3: Back up, restore or clear local data

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Developer: move work to another browser; remove everything when done. |
| **Preconditions** | None. |
| **Minimal guarantees** | API keys, bridge tokens and folder handles are never exported. |
| **Success guarantees** | Data is exported to a file, restored from one, or cleared. |
| **Trigger** | Developer uses Settings → Sessions and local data, or **Clear all local data** on Sessions. |

**Main success scenario**

1. Export writes sessions, jobs, AI setup, settings, assistant history and preferences to a file.
2. Load restores them from such a file.
3. Clear removes all sessions from this browser after confirmation; files on disk are untouched.

**Extensions**



## UC-SET-4: Store an API key

| | |
|---|---|
| **Primary actor** | Developer |
| **Level** | User goal |
| **Stakeholders and interests** | Developer: use a provider without the key leaking. |
| **Preconditions** | None. |
| **Minimal guarantees** | The key is sent only to the chosen provider. |
| **Success guarantees** | The key is available for analysis; kept after reload only if the developer opts in. |
| **Trigger** | Developer enters a provider, model and key in Agent Lab or the assistant panel. |

**Main success scenario**

1. The key is kept in memory.
2. If **Remember key in this browser** is on, it is also stored in IndexedDB; turning it off erases it.

**Extensions**


