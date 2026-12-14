/**
 * Measure the live checks on real sessions (phase 2 first build, step 3). Skipped unless asked:
 *
 *   ASA_MEASURE_DIR=~/.claude/projects pnpm --filter @asa/core exec vitest run test/measure-live-checks --silent=false
 *
 * It parses every Claude Code transcript under the folder, runs the checks as on a finished
 * session, prints how often each fires, and writes every finding to
 * live-checks-review.json (ASA_MEASURE_OUT to change). Fill each "label" with "useful" or
 * "noise" by looking at the events, then run again with ASA_LABELS=<that file> to get the
 * precision of each check. Session content stays on your machine; do not commit the file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { liveChecks, memoryFile, parseAgentFiles, LIVE_CHECKS_VERSION, type SourceFile } from '../src';

const dir = process.env.ASA_MEASURE_DIR?.replace(/^~(?=\/|$)/, process.env.HOME ?? '~');

function walk(root: string): SourceFile[] {
  const out: SourceFile[] = [];
  const go = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) go(full);
      else if (e.name.endsWith('.jsonl')) out.push(memoryFile(path.relative(path.dirname(root), full).split(path.sep).join('/'), new Uint8Array(fs.readFileSync(full))));
    }
  };
  go(root);
  return out;
}

type Row = { sessionId: string; title: string; check: string; key: string; eventIds: string[]; detail: string; label: 'useful' | 'noise' | null };

describe.skipIf(!dir)('measure live checks', () => {
  it('reports firing rates and precision', async () => {
    const { sessions, warnings } = await parseAgentFiles('claude-code', walk(path.resolve(dir!)));
    const rows: Row[] = [];
    for (const s of sessions)
      for (const f of liveChecks(s, { ended: true }).findings)
        rows.push({ sessionId: s.id, title: s.title, check: f.check, key: f.key, eventIds: f.eventIds, detail: f.call ?? (f.files ?? []).join(', '), label: null });

    const labelsFile = process.env.ASA_LABELS;
    const labels = new Map<string, Row['label']>();
    if (labelsFile) for (const r of JSON.parse(fs.readFileSync(labelsFile, 'utf8')).findings as Row[]) labels.set(`${r.sessionId}|${r.key}`, r.label);
    for (const r of rows) r.label = labels.get(`${r.sessionId}|${r.key}`) ?? null;

    const lines = [`live checks v${LIVE_CHECKS_VERSION} on ${sessions.length} sessions (${warnings.length} parse warnings)`];
    for (const check of ['repeated_failure', 'unverified_edits']) {
      const mine = rows.filter((r) => r.check === check);
      const fired = new Set(mine.map((r) => r.sessionId)).size;
      const useful = mine.filter((r) => r.label === 'useful').length;
      const noise = mine.filter((r) => r.label === 'noise').length;
      const precision = useful + noise ? ` · precision ${(useful / (useful + noise)).toFixed(2)} (${useful}/${useful + noise} labeled)` : ' · no labels yet';
      lines.push(`  ${check}: ${mine.length} findings in ${fired}/${sessions.length} sessions${precision}`);
    }
    console.log(lines.join('\n'));
    const out = process.env.ASA_MEASURE_OUT ?? 'live-checks-review.json';
    if (!labelsFile) fs.writeFileSync(out, JSON.stringify({ version: LIVE_CHECKS_VERSION, findings: rows }, null, 2));
  }, 600_000);
});
