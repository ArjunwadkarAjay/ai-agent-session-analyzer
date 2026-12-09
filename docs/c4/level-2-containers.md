# C4 Level 2 – Containers

```mermaid
flowchart TB
  dev["<b>Developer</b><br/>[Person]<br/>Uses the app in a Chromium browser"]:::person

  subgraph asa["AI Agent Session Analyzer · Software System"]
    spa["<b>Web app</b><br/>[Container: React, Vite, TypeScript;<br/>@asa/core bundled in]<br/>Parses sessions, computes metrics, runs evaluations,<br/>renders traces, compare, dashboard, exports"]:::container
    idb[("<b>Browser storage</b><br/>[Container: IndexedDB, local and session storage]<br/>Sessions, sources, settings, jobs, assistant history;<br/>API key only if the user opts in")]:::container
    bridge["<b>Local bridge</b> (optional)<br/>[Container: Node.js, ws]<br/>Runs agents over ACP, owns batch jobs,<br/>reads folders and Cursor's database"]:::container
    rec[("<b>ACP recordings</b><br/>[Container: JSONL files]<br/>~/.asa/acp-recordings/*.acp.jsonl")]:::container
  end

  subgraph machine["User's machine"]
    agentProc["<b>ACP agent processes</b><br/>[External system]<br/>claude-agent-acp, codex-acp, opencode acp, gemini,<br/>copilot --acp, pi-acp, cursor-agent acp"]:::ext
    files[("<b>Agent session files</b><br/>[External]<br/>~/.claude/projects, ~/.codex/sessions,<br/>opencode.db, Cursor state.vscdb, …")]:::ext
    workspace[("<b>Workspace folder</b><br/>[External]<br/>.asa/jobs/{id}/ for file jobs; skills folders")]:::ext
  end

  subgraph net["Internet"]
    llm["<b>LLM providers</b><br/>[External system]<br/>Anthropic, OpenAI, OpenRouter, Gemini"]:::ext
    prices["<b>LiteLLM price list</b><br/>[External system]<br/>raw.githubusercontent.com"]:::ext
  end

  dev -->|"Uses<br/>[browser]"| spa
  spa -->|"Reads, writes<br/>[IndexedDB API]"| idb
  spa -->|"Pairs with token; run, chat, jobs, read-sessions<br/>[WebSocket JSON, 127.0.0.1:47321]"| bridge
  bridge -->|"Records every ACP exchange"| rec
  bridge -->|"Spawns, prompts<br/>[ACP JSON-RPC over stdio]"| agentProc
  bridge -->|"Reads, read-only"| files
  spa -->|"Reads granted folders<br/>[File System Access]"| files
  spa -->|"Writes jobs, reads results<br/>[File System Access]"| workspace
  agentProc -->|"Runs file jobs"| workspace
  spa -->|"Optional analysis<br/>[HTTPS, user's key]"| llm
  spa -->|"Fetches prices<br/>[HTTPS]"| prices

  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef container fill:#438dd5,stroke:#3c7fc0,color:#fff
  classDef ext fill:#999999,stroke:#8a8a8a,color:#fff
  style asa fill:none,stroke:#444,stroke-dasharray:5 5
  style machine fill:none,stroke:#888,stroke-dasharray:5 5
  style net fill:none,stroke:#888,stroke-dasharray:5 5
```

Colours follow C4 conventions: dark blue for people, blue for containers, grey for external systems. Dashed boxes are boundaries. This diagram is drawn as a Mermaid flowchart, because Mermaid's `C4Container` layout put lines through boxes at this size. Level 1 uses Mermaid's native `C4Context`.

**Note.** There are two runtime containers.

- **Web app.** It holds all the analysis logic: `@asa/core` is a library bundled into it, so it is not a separate process.
- **Local bridge.** It is optional. The app works without it for folders the browser can open, and for API-key analysis. The bridge adds three things:
  - running the user's own coding agent over ACP;
  - batch jobs that keep running across page reloads;
  - reading folders and databases a browser cannot reach.

**Security.** The bridge listens only on loopback, requires the pairing token, and refuses unknown browser origins. Details: [ADR 0006](../adr/0006-run-agents-over-acp-through-a-local-bridge.md), [ADR 0007](../adr/0007-bridge-security-loopback-token-origin.md).
