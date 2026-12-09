# Bridge and jobs – requirements (EARS)

Patterns: **U** Ubiquitous ("The system shall…"), **E** Event-driven ("When…"), **S** State-driven ("While…"), **W** Unwanted behaviour ("If…, then…"), **O** Optional feature ("Where…"). Each requirement states behaviour the code has today, with the source that shows it. Use cases for this domain: [user flows](../user-flows/bridge-and-jobs.md).

| ID | Pattern | Requirement | Source |
|---|---|---|---|
| REQ-BRG-001 | U | The bridge shall listen only on `127.0.0.1` and `::1`. | `packages/bridge/bin/bridge.mjs` (`listen`), e2e |
| REQ-BRG-002 | U | The bridge shall require its token on every connection and answer `unauthorized` to a wrong one. | `bridge.mjs`, `test/bridge.test.mjs` |
| REQ-BRG-003 | W | If a browser origin is not the app's, the deployed site's, localhost or one allowed with `--origin`, then the bridge shall close the connection with code 1008. | `bridge.mjs` (`originAllowed`), `test/bridge.test.mjs` |
| REQ-BRG-004 | E | When the app opens with a pairing link, the system shall read the bridge URL and token, remove them from the address bar and connect. | `apps/web/src/lib/connection.ts` (`consumePairingLink`) |
| REQ-BRG-005 | S | While Chrome's Local Network Access prompt is open, the system shall wait up to 60 seconds for the connection instead of 6. | `apps/web/src/lib/bridge.ts` (`connect`) |
| REQ-BRG-006 | W | If `localhost` is unreachable, then the system shall retry once with `127.0.0.1` (and the reverse). | `bridge.ts` (`alternateLoopback`) |
| REQ-BRG-007 | W | If an established connection drops, then the system shall reconnect with exponential backoff, at most six times. | `connection.ts` |
| REQ-BRG-008 | U | The bridge shall run agents over ACP in the folder it was started from and record every exchange to `~/.asa/acp-recordings` unless `--no-record` is given. | `bridge.mjs`, `lib/acp.mjs` |
| REQ-BRG-009 | W | If an agent sends an ACP request the bridge does not support, then the bridge shall answer with "method not found" so the run continues. | `lib/acp.mjs` |
| REQ-BRG-010 | E | When the bridge starts, it shall offer Cursor as an agent using `cursor-agent acp`, or `agent acp` when only that binary exists. | `bridge.mjs`, `test/bridge.test.mjs` (Cursor) |
| REQ-BRG-011 | E | When the app sends `job-start`, the bridge shall run every step of the job itself, even if the socket closes. | `bridge.mjs`, `test/bridge.test.mjs` |
| REQ-BRG-012 | E | When the app reconnects, the system shall ask the bridge for the status of each stored running job and apply finished steps. | `apps/web/src/lib/jobs.ts` (`reconcileBridgeJobs`) |
| REQ-BRG-013 | W | If the bridge no longer knows a job, then the system shall mark the job as an error rather than leave it running. | `jobs.ts`, `test/bridge.test.mjs` (job-status unknown) |
| REQ-BRG-014 | W | If a socket closes or is replaced while requests wait, then the system shall fail them as recoverable `disconnected` errors. | `bridge.ts` (`close`, `onclose`) |
| REQ-BRG-015 | E | When a file job is created, the system shall write `job.json`, redacted inputs and `prompt.md` to `<workspace>/.asa/jobs/<id>/` and poll for `output/result.json`. | `core/src/jobs.ts`, `apps/web/src/lib/jobs.ts` |

## Known gaps

- Bridge job results are kept in memory; restarting the bridge loses unfinished jobs.
