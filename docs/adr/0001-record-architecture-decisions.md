# 0001. Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

Decisions in this project were made in commits and PR descriptions, with no single place that explains why the system looks the way it does.

## Decision

Keep architecture decision records in `docs/adr/`, one numbered Markdown file per decision, in Michael Nygard's format (Status, Context, Decision, Consequences). ADRs 0002–0019 were reconstructed from the commit history on 2026-12-09; each carries the date of the commit that made the decision.

## Consequences

- New contributors can read why things are as they are.
- Accepted ADRs are not edited; a changed decision gets a new ADR that supersedes the old one.
- Reconstructed ADRs describe intent as visible in code and commits; where the reason was not written down, the context says so.

## References

- `docs/adr/README.md`
