# Documentation

Architecture and requirements docs for AI Agent Session Analyzer. Every page names the code it describes, so you can check it against the source.

| Folder / file | What it holds |
|---|---|
| [terms.md](terms.md) | Glossary: domain concepts and modules, and terms from other projects and standards |
| [c4/](c4/) | C4 model diagrams in Mermaid: [Level 1 – System context](c4/level-1-system-context.md), [Level 2 – Containers](c4/level-2-containers.md) |
| [adr/](adr/) | Architecture decision records, reconstructed from the commit history ([index](adr/README.md)) |
| [user-flows/](user-flows/) | User flows as Cockburn-style use cases, one file per domain |
| [ears/](ears/) | Requirements in EARS notation, one file per domain |
| [approach/](approach/README.md) | **Phase 2 approach (proposal):** live tracing first, then agent discovery and MCP, claims, deterministic analysis, where LLMs help, the self-improving harness, scope, landscape, and all research links |

## Domains

The use cases and requirements use the same eight domains. ID prefixes are in brackets.

| Domain | User flows | Requirements |
|---|---|---|
| Sources and import (SRC) | [sources-and-import](user-flows/sources-and-import.md) | [sources-and-import](ears/sources-and-import.md) |
| Session analysis (ANA) | [session-analysis](user-flows/session-analysis.md) | [session-analysis](ears/session-analysis.md) |
| Evaluation and insights (EVL) | [evaluation-and-insights](user-flows/evaluation-and-insights.md) | [evaluation-and-insights](ears/evaluation-and-insights.md) |
| Bridge and jobs (BRG) | [bridge-and-jobs](user-flows/bridge-and-jobs.md) | [bridge-and-jobs](ears/bridge-and-jobs.md) |
| Assistant (AST) | [assistant](user-flows/assistant.md) | [assistant](ears/assistant.md) |
| Compare and dashboard (CMP) | [compare-and-dashboard](user-flows/compare-and-dashboard.md) | [compare-and-dashboard](ears/compare-and-dashboard.md) |
| Export and sharing (EXP) | [export-and-sharing](user-flows/export-and-sharing.md) | [export-and-sharing](ears/export-and-sharing.md) |
| Settings (SET) | [settings](user-flows/settings.md) | [settings](ears/settings.md) |

## Adding to these docs

- **ADR:** copy the newest file in `adr/`, give it the next number, set `Status`, and add a row to [adr/README.md](adr/README.md). Don't edit an accepted ADR. To change a decision, write a new ADR and mark the old one `Superseded by NNNN`.
- **Use case:** add a `UC-<DOMAIN>-<n>` section to the domain's file in `user-flows/`, using the same headings as the existing ones.
- **Requirement:** add a `REQ-<DOMAIN>-<nnn>` row to the domain's file in `ears/`. Use one of the five EARS patterns, and cite the code or test that shows the behaviour. Behaviour that isn't built yet goes under "Known gaps".
