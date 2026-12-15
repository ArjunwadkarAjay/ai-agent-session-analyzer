# AI Agent Session Analyzer

[![CI](https://github.com/ArjunwadkarAjay/ai-agent-session-analyzer/actions/workflows/ci.yml/badge.svg)](https://github.com/ArjunwadkarAjay/ai-agent-session-analyzer/actions/workflows/ci.yml) [![Deploy to GitHub Pages](https://github.com/ArjunwadkarAjay/ai-agent-session-analyzer/actions/workflows/pages.yml/badge.svg)](https://github.com/ArjunwadkarAjay/ai-agent-session-analyzer/actions/workflows/pages.yml) [![Live site](https://img.shields.io/badge/live-github.io-18181b?logo=github)](https://arjunwadkarajay.github.io/ai-agent-session-analyzer/) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)

**🔗 Live app: [arjunwadkarajay.github.io/ai-agent-session-analyzer](https://arjunwadkarajay.github.io/ai-agent-session-analyzer/)** — runs entirely in your browser. Point it at your agents' session folders, or drop exported session files, to explore them.

Inspect AI coding-agent session traces in a web UI, ask an in-app AI assistant about them, and let your own local coding agent analyse them with installable Skills that recommend new skills and optimisations.

**Static web app, no backend.** Session files are read in your browser through the File System Access API, normalised locally, and stored in IndexedDB. Nothing is uploaded.

## Features

| | |
|---|---|
| **Multi-agent sources** | Claude Code · Codex CLI · OpenCode (SQLite + WAL) · Pi · GitHub Copilot CLI · VS Code Copilot Chat · Cursor / Grok Build (folder or local bridge) · ACP recordings. The app shows the default session folder for your OS and requests folder access with one click. Firefox and Safari get upload, drag-and-drop and `.zip` fallbacks. |
| **Trace viewer** | Phoenix/MLflow-style span tree (session → turn → model call → tool call / sub-agent), with a span detail pane, a Gantt timeline that compresses idle gaps, a chat-style conversation view, a per-file diff view, keyboard navigation and a ⌘K command palette. |
| **Metrics** | Tokens, cache-hit ratio, cost (reported by the agent, or estimated from [LiteLLM's price list](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json), fetched on every load), tool error and denial rates, loop and retry detection, read-before-edit, edit churn, verification after the last edit, corrections, interruptions and compactions. These feed a composite **quality score** with adjustable weights. |
| **Live** | Follow a running Claude Code, Codex, Pi, Copilot CLI, VS Code Copilot JSONL, or ACP-recorded session through the local bridge: metrics update every 2 seconds, and two deterministic checks (repeated failure, unverified edits) flag problems with the events behind them. Mark each flag useful or noise to measure how often it is right. When the agent hands back, an end-of-session report suggests an instruction line only if the same check fired in 3+ sessions of the project. It only observes, and never changes or messages the agent. |
| **MCP server** | `@ai-agent-session-analyzer/mcp` gives any MCP agent read-only tools over your local sessions (list, metrics, checks, the current session, end-of-session report, events) and the analyzer's default skills as prompts, resources and a tool. It works on its own, without the app or the bridge. See [packages/mcp](packages/mcp/README.md). |
| **Compare** | Put 2–4 sessions side by side: a delta table, a radar chart of the score profile, and aligned tool-call sequences. |
| **Dashboard** | Cross-session trends, tool-kind mix, error-prone tools, repeated workflows and heuristic skill candidates. |
| **LLM-as-a-judge** | An 8-criterion rubric plus a failure-mode taxonomy based on TRAIL, SWE-Compass and SWE-EVO. Every rationale cites event ids, and you can click them to jump to the evidence. |
| **AI assistant** | An MLflow-style chat panel on the right (⌘J). It sees the session, selection or dashboard on screen, streams answers, and cites events; click a citation to jump to that span. It answers with your API key (Anthropic, OpenAI, OpenRouter or Google Gemini) or with your own coding agent through the local bridge. |
| **Agent Lab** | Batch analyses in three steps: install the analysis skills with `npx skills`, connect an analyst (local agent or API key), then run judge, summarize, optimize or recommend-skills over many sessions. A file hand-off mode is available for setups without the bridge. |
| **Export & share** | Self-contained **HTML** report (re-importable), **PDF**, lossless **JSON**, and **OTLP** (GenAI semantic conventions, for Phoenix, MLflow or Langfuse), with optional redaction. A **QR code** carries a quick *summary* by e-mail. Clicking it shares the full HTML file through the OS share sheet. |
| **Import** | Drop exported `.html`, `.asa.json` or OTLP files, or raw agent logs, to view them. |
| **Appearance** | A neutral **Graphite** theme by default. You can switch the accent color (graphite, teal, blue, amber, rose, violet), the mode (light, dark, system) and the corner style from the palette button in the header or in Settings. |
| **12 languages** | English, 简体中文, हिन्दी, Español, العربية (full RTL), Français, বাংলা, Português (Brasil), Русский, 日本語, Deutsch and 한국어. The app detects your browser language, and you can switch from the header, Settings or ⌘K. Numbers, dates and currency follow your locale. |

## Quick start

```bash
pnpm install
```

```bash
pnpm dev
```

Open http://localhost:5173 and connect your agents' session folders, or drop session files on the Import page. Test fixtures for every supported agent are generated by `packages/core/scripts/make-fixtures.mjs`.

Use a Chromium-based browser (Chrome, Edge, Arc, Brave) for persistent folder access and the file bridge.

## Default session locations

| Agent | macOS / Linux | Windows |
|---|---|---|
| Claude Code | `~/.claude/projects` | `%USERPROFILE%\.claude\projects` |
| Codex | `~/.codex/sessions` | `%USERPROFILE%\.codex\sessions` |
| OpenCode | `~/.local/share/opencode` (`opencode.db` + `-wal`) | `%USERPROFILE%\.local\share\opencode` |
| Pi | `~/.pi/agent/sessions` | `%USERPROFILE%\.pi\agent\sessions` |
| Copilot CLI | `~/.copilot/session-state` | `%USERPROFILE%\.copilot\session-state` |
| VS Code Copilot Chat | mac `~/Library/Application Support/Code/User/workspaceStorage`, Linux `~/.config/Code/User/workspaceStorage` | `%APPDATA%\Code\User\workspaceStorage` |
| Cursor | mac `~/Library/Application Support/Cursor/User/globalStorage/state.vscdb`, Linux `~/.config/Cursor/User/globalStorage/state.vscdb` | `%APPDATA%\Cursor\User\globalStorage\state.vscdb` |

Chrome's folder picker blocks `~/Library` and `%APPDATA%`. For VS Code on macOS or Windows, either copy the folder elsewhere (the app shows the command) or use the local bridge.

Cursor, and Grok Build which is built on it, keep every chat in one SQLite database (`state.vscdb`). The browser can load a copy of it up to 300 MB (copy `state.vscdb` and `state.vscdb-wal` out of the system folder first; the copy also holds your Cursor sign-in tokens, so delete it afterwards). Larger databases need the local bridge (Node 22.5 or newer), which reads in place and sends one small file per chat. Recent Cursor versions store zero token counts locally, so tokens are then estimated from text length (about 4 characters per token) and the session says so. The format is undocumented and may change between Cursor versions.

## Connecting your coding agent

### 1. Install the analysis skills

The five analysis skills live in [`skills/`](skills) and install with the standard [`skills`](https://github.com/vercel-labs/skills) CLI. Global installation is recommended:

```bash
npx skills add ArjunwadkarAjay/ai-agent-session-analyzer -a claude-code -g -y
```

Swap or repeat `-a` for other agents (`codex`, `opencode`, `pi`, `github-copilot`, `gemini-cli`, `cursor`). Agent Lab builds the command for you.

| Scope | Where it installs (Claude Code) | Seen by the agent when… |
|---|---|---|
| Global (`-g`) | `~/.claude/skills/` (Codex and Pi: `~/.agents/skills/`) | started from any folder |
| Project (no `-g`) | `<project>/.claude/skills/` (others: `<project>/.agents/skills/`) | started from that project folder or a subfolder |

With a project install, run the command inside your project, and start both your agent **and the bridge** from that same folder. The bridge runs your agent in the folder it was started from, and it reports in the app whether the skills are visible from there.

### 2. Start the local bridge (optional)

```bash
npx -y @ai-agent-session-analyzer/bridge
```

It is published to npm as [`@ai-agent-session-analyzer/bridge`](https://www.npmjs.com/package/@ai-agent-session-analyzer/bridge). The app's Bridge screen shows the same command with `--app` set, so the pairing link opens the site you're using. To run an unreleased version, run it straight from this repository: `npx -y github:ArjunwadkarAjay/ai-agent-session-analyzer`. (`npx agent-session-bridge` is a different, unrelated package.)

The bridge:
- starts a WebSocket server on `localhost:47321`, protected by a pairing token. It listens on both loopback addresses, `127.0.0.1` and `::1`, so `localhost` works however your OS resolves it. The app also falls back between `localhost` and `127.0.0.1` on its own;
- prints a pairing link that connects the app automatically. It doesn't open the browser by itself: press **o + Enter** in the terminal to open the link (**q + Enter** quits), or start with `--open` to open it right away;
- runs your agent over the [Agent Client Protocol](https://agentclientprotocol.com) (Claude Code, Codex, OpenCode, Gemini, Copilot, Pi or Cursor CLI) in the folder you started it from, for the assistant chat and for batch jobs;
- serves session folders the browser cannot pick;
- records ACP transcripts to `~/.asa/acp-recordings/`.

While the bridge is running, its terminal output also shows ACP activity for each agent, including process startup, tool calls and status, thinking/response progress, permission decisions, stderr, cancellations, failures and elapsed time. Prompt and response contents are not printed; use the recorded ACP transcripts when full exchange details are needed.

Options: `--cwd <dir>`, `--port <n>`, `--app <url>` (when you host the app elsewhere, or run it locally), `--origin <url>`, `--open` and `--no-record`. If `--app` includes a HashRouter route such as `https://arjunwadkarajay.github.io/ai-agent-session-analyzer/#/lab`, the pairing link keeps that route. Claude Code and Codex run through the maintained ACP adapters `@agentclientprotocol/claude-agent-acp` and `@agentclientprotocol/codex-acp`; the older `@zed-industries/*` packages are deprecated. Cursor CLI runs through its built-in ACP server (`cursor-agent acp`, or `agent acp`); log in with `cursor-agent login` first. ACP adapter commands can be overridden with `ASA_ACP_<AGENT>` environment variables.

**Using the GitHub Pages app with the bridge (Chrome's Local Network Access).** The deployed app is a public HTTPS site. Chrome lets such a site open a WebSocket to your own computer only after you allow it.
- When the app connects, Chrome asks whether the site may access apps and devices on this computer. Choose **Allow**.
- If you dismissed or blocked the prompt, click the site-settings icon left of the address bar and set **Local network access** (or **Apps on this device**) to **Allow**. The app notices the change and reconnects by itself.
- Without that permission, Chrome refuses the connection whether the address is `localhost` or `127.0.0.1`. The app then tells you what to do instead of just "cannot reach".
- Brave Shields can also block the connection.
- Websites can't open the browser's settings pages, so the app can't flip the setting for you. While Chrome hasn't asked yet, its **Allow access** button makes Chrome show the prompt. If access was already blocked, the app shows this site's settings address (for example `chrome://settings/content/siteDetails?site=…`, or `edge://` / `brave://` / `opera://`) to paste into the address bar.
- Safari blocks `ws://localhost` from HTTPS pages and has no setting to allow it, so neither the pairing link nor the token works there. The same applies to every browser on iPhone and iPad. The app detects this and says to use Chrome, Edge or Firefox, or to switch to an API key in one click.

### 3. Or use an API key

Paste an Anthropic, OpenAI, OpenRouter or Google AI Studio Gemini key in the assistant panel or in Agent Lab. The key is sent only to that provider. It is kept in memory, or in IndexedDB if you opt in. For Gemini, choose `Google Gemini`, use a model such as `gemini-4-hydrogen`, and paste a key created in [Google AI Studio](https://aistudio.google.com/apikey).

**No bridge?** Agent Lab's *Advanced* section writes jobs to `.asa/jobs/<id>/` in a folder you pick, and shows a command to run your agent there (for example `claude -p "/asa-run-job <id>"`). The app picks up `output/result.json` automatically.

## Architecture

```
apps/web          Vite + React 19 + Tailwind v4 + Radix UI (static, HashRouter)
packages/core     Normalised model, per-agent adapters, SQLite-WAL merge, span tree,
                  metrics, aggregation, judge prompts, HTML/OTLP/summary export
skills/           SKILL.md files, installable with `npx skills add`
packages/skills   Bundles skills/ into the web app
packages/bridge   Optional local bridge (Node, ws, ACP over stdio); run with npx from GitHub
```

The normalised model uses **ACP** vocabulary (user / agent message, thought, `tool_call` with ACP `ToolKind`, plan). The derived span tree follows the **OpenTelemetry GenAI semantic conventions** (`invoke_agent` → `chat` → `execute_tool`).

Vendor log formats are undocumented and change between releases, so each adapter is tolerant of version differences. The mappings draw on [agentparse](https://github.com/qoop-si/agentparse), [atrace](https://github.com/naveengovind/atrace) and [agent-session-otel](https://pypi.org/project/agent-session-otel/).

### Documentation

[`docs/`](docs/README.md) holds the architecture and requirements docs:
- a [glossary](docs/terms.md)
- C4 diagrams: [system context](docs/c4/level-1-system-context.md) and [containers](docs/c4/level-2-containers.md)
- [architecture decision records](docs/adr/README.md)
- [user flows](docs/user-flows/) written as use cases
- [requirements in EARS notation](docs/ears/)

## Translations

Translations live in `apps/web/src/i18n/`:

- `locales/en.json` is the source of truth.
- Every other language is edited as a plain list in `src/<lang>.txt`, aligned section by section with English. Print the English list with this command:
  ```bash
  python3 apps/web/scripts/i18n-tool.py dump
  ```
- Rebuild a locale with:
  ```bash
  python3 apps/web/scripts/i18n-tool.py build <lang> apps/web/src/i18n/src/<lang>.txt
  ```
- Add, change or remove keys in every language at once with a patch file. It has the form `{"remove": ["a.b"], "set": {"en": {"a.b": "…"}, "de": {"a.b": "…"}}}`. The command also regenerates the `src/<lang>.txt` files:
  ```bash
  python3 apps/web/scripts/i18n-tool.py patch <patch.json>
  ```
- Always add new UI text as a key with `t('section.key')`. Avoid inline English and `defaultValue` fallbacks, which never get translated.
- `pnpm test` runs `check-locales.mjs`. It fails on missing keys, extra keys or changed `{{placeholders}}`.

The non-English translations are a first pass and are open for review by native speakers. Session content (prompts, model output and tool I/O), the bundled `SKILL.md` files and the judge prompts stay in their original language. PDF labels fall back to English for scripts that the built-in PDF fonts cannot render; the HTML export works in every language.

## Development

Contributions are welcome. See the [contribution guide](CONTRIBUTING.md) for setup, checks, and pull request guidance, and the [issue policy](ISSUE_POLICY.md) for how to report bugs and discuss proposals. Use the [issue tracker](https://github.com/ArjunwadkarAjay/ai-agent-session-analyzer/issues) to report bugs or propose improvements.

```bash
pnpm test
```

Runs the core unit tests (Vitest) and the bridge tests (Node test runner, using a stub ACP agent).

```bash
pnpm build
```

Writes the static site to `apps/web/dist`.

```bash
pnpm --filter web e2e
```

Runs the Playwright end-to-end tests.

## CI/CD

GitHub Actions runs three workflows.

**`ci.yml`** runs on every push to `main` and `dev`, and on every pull request. It has three jobs:

| Job | What it runs |
|---|---|
| Unit & locale tests | Core Vitest suite (adapters, metrics, exports), bridge tests against a stub ACP agent, and the locale consistency check |
| Typecheck | `tsc` for `packages/core` and `apps/web` |
| End-to-end | Builds the site and runs the Playwright suite in Chromium. If a test fails, the report and traces are uploaded as an artifact |

**`pages.yml`** deploys to GitHub Pages. It runs after CI succeeds on a push to `main`; you can also start it by hand. It builds the static site, adds `404.html` and `.nojekyll`, and publishes with the official Pages actions. Deployments are never cancelled midway.

**`publish-bridge.yml`** stages `packages/bridge` on npm as `@ai-agent-session-analyzer/bridge`, in the `ai-agent-session-analyzer` npm organization. It runs when you push a tag `bridge-v<version>` that matches the version in `packages/bridge/package.json`, or by hand from the Actions tab (a dry run by default). It runs the bridge tests, refuses a tag that doesn't match the version, skips versions already on npm or already staged, and stages the version with `npm stage publish` and provenance. **Nothing is public until you approve the staged version on npmjs.com** (or run `npm stage list`, then `npm stage approve <stage-id>`), which asks for your 2FA. Prerelease versions such as `0.0.1-beta.0` go to the `beta` dist-tag, others to `latest`. It needs the repository secret `NPM_TOKEN`: an npm granular access token with staging access to the `ai-agent-session-analyzer` organization.

To release, bump the version in `packages/bridge/package.json`, merge, then tag:

```bash
git tag bridge-v0.0.1
```

```bash
git push origin bridge-v0.0.1
```

One-time setup: in **Settings → Pages**, set **Source** to **GitHub Actions**. The site is then served at [https://arjunwadkarajay.github.io/ai-agent-session-analyzer/](https://arjunwadkarajay.github.io/ai-agent-session-analyzer/). Assets use relative paths and routing uses hashes, so no base-path configuration is needed.

To run the same checks locally:

```bash
pnpm test
```

```bash
pnpm typecheck
```

```bash
pnpm build
```

```bash
pnpm e2e
```

## Research

The metrics and judge are informed by:

- TRAIL ([arXiv:2505.08638](https://arxiv.org/abs/2505.08638))
- TRAJEVAL ([arXiv:2603.24631](https://arxiv.org/abs/2603.24631))
- SWE-Compass ([arXiv:2511.05459](https://arxiv.org/abs/2511.05459))
- SWE-EVO ([arXiv:2512.18470](https://arxiv.org/abs/2512.18470))
- SWE-agent ([arXiv:2405.15793](https://arxiv.org/abs/2405.15793))
- SWE-Bench Pro ([arXiv:2509.16941](https://arxiv.org/abs/2509.16941))

See the in-app **Methodology** page.

## License

Apache-2.0 — see [LICENSE](LICENSE). Copyright (c) 2026 ArjunwadkarAjay.
