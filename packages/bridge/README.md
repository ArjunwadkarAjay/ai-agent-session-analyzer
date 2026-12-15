# @ai-agent-session-analyzer/bridge

Optional local helper for [AI Agent Session Analyzer](https://arjunwadkarajay.github.io/ai-agent-session-analyzer/). The app runs entirely in your browser; the bridge adds what a browser can't do on its own.

- Runs your coding agent over the [Agent Client Protocol](https://agentclientprotocol.com) (Claude Code, Codex, OpenCode, Gemini, Copilot, Pi or Cursor CLI) in the folder you start it from, for the in-app assistant and batch analysis jobs.
- Serves session folders the browser cannot pick (hidden folders, Cursor's database).
- Records ACP transcripts to `~/.asa/acp-recordings/`, which you can import into the app.
- Follows a running Claude Code, Codex, Pi, Copilot CLI, VS Code Copilot JSONL, or ACP-recorded session for the app's **Live** page. It only reads local append-only transcripts; it never changes or messages the agent. OpenCode's database-backed sessions are not available for live following yet.

## Run

Start it from your project folder:

```bash
npx -y @ai-agent-session-analyzer/bridge
```

It listens on `localhost:47321`, protected by a pairing token, and prints a pairing link that connects the app. Press **o + Enter** to open the link, or **q + Enter** to quit. `--help` lists the options.

## Run an unreleased version

When the npm release is behind the branch you are working on, run the bridge from source. Start it from, or point `--cwd` at, the project whose Claude Code session you want to watch; other agents can follow the newest session or a selected transcript from their local session folders.

```bash
# From a local checkout (includes unpushed commits). Run `pnpm install` once first.
node packages/bridge/bin/bridge.mjs --cwd <project-folder> --app 'http://localhost:5173/#/live'

# From a branch on GitHub (the branch must be pushed)
npx -y github:ArjunwadkarAjay/ai-agent-session-analyzer#phase2-approach --app 'http://localhost:5173/#/live'
```

Quote the `--app` URL: in zsh an unquoted `#` is a problem. Use `#/live` for the Live page and `#/lab` for the assistant.

Requires Node.js 18 or later. Reading Cursor history needs Node.js 22.5 or later (`node:sqlite`).

## License

Apache-2.0
