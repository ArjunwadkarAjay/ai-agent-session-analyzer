# C4 Level 1 – System context

```mermaid
C4Context
  title System context: AI Agent Session Analyzer

  Person(dev, "Developer", "Uses coding agents and wants to see how sessions went")
  Person(lead, "Reviewer / team lead / interviewer", "Opens shared reports, compares sessions")

  System_Ext(agents, "Coding agents", "Claude Code, Codex, OpenCode, Pi, Copilot CLI, VS Code Copilot Chat, Cursor; session files on the user's machine")
  System(asa, "AI Agent Session Analyzer", "Local-first web app on GitHub Pages: loads coding-agent sessions, measures and evaluates them, exports reports")

  System_Ext(llm, "LLM providers", "Anthropic, OpenAI, OpenRouter, Google Gemini")
  System_Ext(prices, "LiteLLM price list", "Public model prices on raw.githubusercontent.com")

  System_Ext(otel, "Tracing tools", "Any OTLP-compatible viewer")

  Rel(dev, asa, "Loads, inspects, evaluates, exports")
  Rel(lead, asa, "Opens reports, compares")
  Rel(asa, agents, "Reads, runs", "files, ACP")
  Rel(asa, llm, "Optional AI analysis", "HTTPS, user's key")
  Rel(asa, prices, "Fetches prices", "HTTPS")
  Rel(asa, otel, "Exports traces", "OTLP/JSON")

  UpdateRelStyle(dev, asa, $offsetX="-150", $offsetY="-20")
  UpdateRelStyle(lead, asa, $offsetX="10", $offsetY="-20")
  UpdateRelStyle(asa, agents, $offsetX="-45", $offsetY="-40")
  UpdateRelStyle(asa, llm, $offsetX="-120", $offsetY="-10")
  UpdateRelStyle(asa, prices, $offsetX="10", $offsetY="-10")
  UpdateRelStyle(asa, otel, $offsetX="-40", $offsetY="40")
```

**Note.** The analyzer has no backend of its own. It is a static app served from GitHub Pages. Sessions are parsed and stored in the user's browser. The only network calls are optional:
- to an LLM provider, when the user adds an API key;
- to the LiteLLM price list, when the app starts.

Coding agents reach the system in two ways:
- their session files are read, through the browser's folder picker or the local bridge;
- they can be run for analysis work through the bridge, over ACP.

[Level 2](level-2-containers.md) shows the parts.
