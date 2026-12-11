# 3. Claims: evidence-backed findings, readable through MCP

- **Status:** Proposal, nothing built yet.
- **Research caveat:** the OpenWiki format comes from search snippets only. Its exact schema is unverified.

The idea comes from **OpenWiki** ([langchain-ai/openwiki](https://github.com/langchain-ai/openwiki)). It is a self-maintaining wiki for agents that stores **evidence-backed claims** as structured state in a separate folder. Each claim links to exact repository evidence and to the version that evidence was checked against, and an MCP tool inspects a page's claims. Related designs:
- OpenClaw's knowledge tools ([docs](https://docs.openclaw.ai/plugins/knowledge/tools)) use claim kinds such as fact, decision and belief, and origins such as source, user and agent inference;
- OpenKnowledge exposes 19 MCP tools over a knowledge base ([docs](https://open-knowledge-docs.preview.inkeep.com/docs/reference/mcp)).

## Why it fits this project

- **Evidence links already exist.** The judge cites event IDs, and the "tests pass" check (ADR [0017](../adr/0017-flag-unverified-pass-claims.md)) already produces claims of a kind. A claim record makes the link a first-class object instead of text in a summary.
- **Agents can read claims.** MCP tools let any agent read and cite them, which is the discovery route in [02](02-agent-discovery-and-mcp.md).
- **Claims can be rechecked.** Each claim is checked against its evidence, so stale or wrong findings can be caught.
- **Facts are kept apart from opinions.** Deterministic findings stay separate from LLM opinions ([04, item 12](04-deterministic-analysis.md#12-claim-records-with-origin-and-version)).

## A possible claim shape

```json
{
  "id": "claim_0142",
  "kind": "pattern",
  "statement": "Agent re-ran the same failing test command 3+ times without changing code",
  "origin": "metric",
  "confidence": 0.8,
  "status": "draft",
  "evidence": [
    { "session_id": "7f3c...", "event_id": "toolu_0191", "note": "same command, exit 1" }
  ],
  "evidence_version": "2026-12-10T09:00Z",
  "rule_version": "loop@2",
  "input_hash": "sha256:…",
  "reviewed_by": null
}
```

| Field | Values |
|---|---|
| `kind` | `observation` (one session), `pattern` (recurs across sessions), `recommendation` (a suggested change) |
| `origin` | `metric` or `rule` (deterministic), `statistic`, `judge` (LLM), `user` |
| `status` | `draft` → `accepted` or `rejected`; only a human, or the approval process in [06](06-harness-and-self-improvement.md), moves a claim to `accepted` |
| `evidence` | Session ID and event ID for each supporting event, so the claim can be rechecked if the transcript changes |
| `rule_version` / `input_hash` | Make the claim reproducible: the same input and version give the same claim |

## MCP tools

| Group | Tools | Who can use them |
|---|---|---|
| Read | `list_claims`, `get_claim`, `search_claims` | Any agent |
| Write | `propose_claim`: creates a **draft** only; never changes accepted claims | Any agent |
| Review | Accept or reject | Only in the app, for people. Not exposed through MCP, so agents can't approve their own findings |

## Guardrails

- Every claim must cite at least one event. A claim with no evidence is rejected.
- A `recommendation` becomes a skill or instruction change only after it is accepted and tested ([06](06-harness-and-self-improvement.md)).
- Before building, read OpenWiki's real claim format and decide whether to match it. Matching would make claims easier to share with other tools.
