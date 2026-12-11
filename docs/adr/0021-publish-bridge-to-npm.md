# 0021. Publish the bridge to npm

- **Status:** Accepted
- **Date:** 2026-12-11
- **Amends:** [0003](0003-pnpm-monorepo-core-web-bridge.md) (the bridge ran only from GitHub)

## Context

The bridge ran only as `npx -y github:ArjunwadkarAjay/ai-agent-session-analyzer`. That clones the whole repository on every start, and it gives users no versions to pin.

## Decision

- Publish `packages/bridge` to npm as `@ai-agent-session-analyzer/bridge`, in the `ai-agent-session-analyzer` npm organization, licensed Apache-2.0. (The unscoped name `agent-session-analyzer-bridge` was planned first and was never published.) It has no dependencies on the other workspace packages, so it is published as is, with `bin/`, `lib/`, a README and the LICENSE.
- The first release is `0.0.1`, published to the `latest` dist-tag, so `npx @ai-agent-session-analyzer/bridge` runs it. (A `0.0.1-beta.0` prerelease was planned first and was never published.) Later prerelease versions, with a `-` such as `0.0.2-beta.0`, go to the `beta` dist-tag.
- `.github/workflows/publish-bridge.yml` publishes when a `bridge-v<version>` tag is pushed, or when it's started by hand (a dry run by default). It needs the `NPM_TOKEN` secret, refuses a tag that doesn't match the version, skips versions already on npm, and publishes with provenance.
- The package has a single command, `ai-agent-session-analyzer-bridge`, so `npx` can run the scoped package without guessing which command to start.
- The version shown in `--help` and sent in the ACP handshake is read from `package.json` (`lib/version.mjs`), so it can't drift from the published version.

- Publishing is staged. The npm token can only stage, so the workflow runs `npm stage publish` (npm 11.21.3 or later), and a maintainer approves the version on npmjs.com with 2FA before it is public.

## Consequences

- Users can run a pinned version without cloning the repository. The GitHub route keeps working.
- Each release needs a version bump in `packages/bridge/package.json`. Republishing a version npm already has is skipped.

## References

- `packages/bridge/package.json`, `packages/bridge/lib/version.mjs`
- `.github/workflows/publish-bridge.yml`
