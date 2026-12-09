# 0009. Twelve UI languages with locale parity checks

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

The project is meant for developers everywhere, and hard-coded strings had crept into the UI.

## Decision

Use i18next with 12 locales (en, de, es, fr, pt-BR, ru, ja, ko, zh-CN, hi, bn, ar), including right-to-left layout for Arabic. `apps/web/scripts/check-locales.mjs` fails CI if any locale is missing a key or a placeholder; `apps/web/scripts/i18n-tool.py patch` adds keys to all locales at once.

## Consequences

- Every UI change must add its strings to all 12 locales.
- Translations are machine-assisted; native review is welcome.
- Exported HTML labels are translatable too, with English defaults in core.

## References

- `e2bae2b`
- `27d3e0f`
- `b36cf93`
- `apps/web/scripts/check-locales.mjs`
