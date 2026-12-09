# 0019. Exports: self-contained HTML, OTLP, redaction and summary

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

Users share sessions with teammates, reviewers or candidates' interviewers who may not have the app or the agent, and some want sessions in their tracing tools.

## Decision

Offer four exports: a self-contained HTML report that embeds the session data and can be imported back, PDF, OTLP/JSON using OpenTelemetry GenAI semantic conventions (with OpenInference span kinds) that can also be imported, and a short text summary sent as a mailto link or QR code (about 2 KB). Redaction (secrets, e-mails, home paths, thinking, tool outputs) applies before export and before sending sessions to any model.

## Consequences

- Reports open offline in any browser and round-trip back into the app.
- QR codes carry only a summary, not the session.
- Redaction is pattern-based; it reduces but cannot guarantee removal of sensitive data.

## References

- `260549f`
- `packages/core/src/export/`
- `packages/core/src/import.ts`
