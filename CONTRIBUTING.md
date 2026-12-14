# Contributing

Thanks for your interest in improving AI Agent Session Analyzer. Bug reports, feature proposals, documentation fixes, translations, and code contributions are welcome.

## Before you start

- Read the [issue policy](ISSUE_POLICY.md), then search [existing issues](https://github.com/ArjunwadkarAjay/ai-agent-session-analyzer/issues). Choose the issue form that best fits your bug, feature request, suggestion, documentation fix, or setup problem.
- For substantial features or changes with broad user impact, open or join an issue and wait for feedback on the scope and approach before starting significant implementation work. This helps avoid effort on changes that do not fit the project.
- Keep reports and pull requests free of API keys, credentials, personal information, and private prompts or agent-session content. Use synthetic or carefully redacted examples.

## Development setup

The project is a pnpm workspace. Use Node.js 22 (the version used in CI) and pnpm 10.28.0.

```bash
pnpm install
pnpm dev
```

The web app is available at `http://localhost:5173`.

## Project layout

- `apps/web`: React web app, pages, UI, and translations.
- `packages/core`: shared session model, agent adapters, metrics, evaluation, and exports.
- `packages/bridge`: optional local ACP bridge.
- `packages/mcp`: standalone MCP server (tools over local sessions, default skills).
- `skills/`: installable analysis skills.

## Checks

Run the checks relevant to your change before opening a pull request:

```bash
pnpm test
pnpm typecheck
pnpm build
```

For browser end-to-end tests:

```bash
pnpm e2e
```

The core test command generates local fixtures before running. Do not commit generated fixtures or real agent-session data. The locale check uses `apps/web/src/i18n/locales/en.json` as its source of truth; see the [translation instructions in the README](README.md#translations) when changing translations.

## Pull requests

- Make focused changes that solve the agreed issue or clearly explain why a new issue is unnecessary.
- Follow the existing code style and patterns. Include focused tests for behavior changes and update relevant documentation.
- Describe the motivation and implementation, link any related issue, identify affected project areas, and list the checks you ran. For user-facing changes, explain the impact.
- Keep commits reviewable and do not include unrelated changes.
- By submitting a contribution, you agree that it is provided under the project's [Apache-2.0 license](LICENSE).

## Reporting security issues

Do not post details of a potential security vulnerability in a public issue. If private vulnerability reporting is enabled for this repository, use GitHub's private reporting feature; otherwise contact the maintainers privately before sharing details.
