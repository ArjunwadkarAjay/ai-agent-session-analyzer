#!/usr/bin/env node
// Runs the bundled server (dist/), built by `pnpm --filter @ai-agent-session-analyzer/mcp build`.
import { main } from '../dist/asa-mcp.mjs';
await main();
