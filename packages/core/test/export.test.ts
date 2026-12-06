import { describe, it, expect } from 'vitest';
import { parseAgentFiles, sessionToHtml, importFile, memoryFile, toOtlp, sessionSummary, summaryMailto, computeMetrics, redactText, aggregate, normalizeEval, normalizeRecommendations, extractJson, judgePrompt, applyWal } from '../src';
import { loadDir, loadSqlJs } from './helpers';

describe('exports', () => {
  it('HTML export round-trips through import', async () => {
    const { sessions } = await parseAgentFiles('claude-code', loadDir('claude-code'));
    const html = sessionToHtml(sessions[0]);
    expect(html).toContain('<!doctype html>');
    const back = await importFile(memoryFile('x.html', html));
    expect(back.format).toBe('html');
    expect(back.sessions[0]).toEqual(sessions[0]);
  });
  it('OTLP export uses GenAI semconv and round-trips', async () => {
    const { sessions } = await parseAgentFiles('codex', loadDir('codex'));
    const doc = toOtlp(sessions);
    const spans = doc.resourceSpans[0].scopeSpans[0].spans;
    const ops = spans.map((s: any) => s.attributes.find((a: any) => a.key === 'gen_ai.operation.name')?.value.stringValue).filter(Boolean);
    expect(ops).toContain('invoke_agent');
    expect(ops).toContain('chat');
    expect(ops).toContain('execute_tool');
    const back = await importFile(memoryFile('trace.json', JSON.stringify(doc)));
    expect(back.format).toBe('otlp');
    expect(back.sessions[0].id).toBe(sessions[0].id);
  });
  it('summary mailto fits QR budget', async () => {
    const { sessions } = await parseAgentFiles('claude-code', loadDir('claude-code'));
    const m = computeMetrics(sessions[0]);
    const body = sessionSummary(sessions[0], m, { appUrl: 'https://example.github.io/app' });
    expect(body).toContain('Quality score');
    const url = summaryMailto('Agent session', body + '\n' + 'x'.repeat(5000));
    expect(url.length).toBeLessThanOrEqual(1800);
    expect(url.startsWith('mailto:?subject=')).toBe(true);
  });
  it('redacts secrets', () => {
    const t = redactText('key sk-ant-api03-abcdefghijklmnopqrstuv and token=hunter2hunter2 at /Users/alice/x', { secrets: true, homePaths: true });
    expect(t).not.toContain('sk-ant-api03');
    expect(t).not.toContain('hunter2');
    expect(t).toContain('/Users/<user>/x');
  });
});

describe('aggregate & evals', () => {
  it('mines patterns across sessions', async () => {
    const all = [
      ...(await parseAgentFiles('claude-code', loadDir('claude-code'))).sessions,
      ...(await parseAgentFiles('codex', loadDir('codex'))).sessions,
      ...(await parseAgentFiles('opencode', loadDir('opencode'), { loadSqlJs })).sessions,
    ];
    const agg = aggregate(all);
    expect(agg.sessions).toBe(4);
    expect(agg.byProject.length).toBe(4);
    expect(agg.errorProneTools[0].name).toBe('Bash');
    const twice = aggregate([...all, ...all.map((s) => ({ ...s, id: s.id + ':copy' }))]);
    expect(twice.patterns.some((p) => p.key === 'npm test' && p.sessions.length === 2)).toBe(true);
    expect(twice.candidates.some((c) => c.name === 'run-project-tests')).toBe(true);
  });
  it('parses judge output', async () => {
    const raw = extractJson('Sure!\n```json\n{"overall": 72, "verdict":"partial","summary":"ok","criteria":[{"id":"correctness","score":4,"rationale":"tests pass"}],"failureModes":[{"label":"no_verification","severity":"low"}]}\n```');
    const e = normalizeEval(raw, 'test');
    expect(e.overall).toBe(72);
    expect(e.criteria[0].score).toBe(4);
    const { sessions } = await parseAgentFiles('codex', loadDir('codex'));
    expect(judgePrompt(sessions[0])).toContain('[#');
  });
  it('normalizes a single-session asa result envelope', () => {
    const e = normalizeEval({
      schema: 'asa.result/1',
      results: {
        session_1: {
          overall: 75,
          verdict: 'success',
          summary: 'Completed',
          criteria: [{ id: 'correctness', score: 4, rationale: 'Verified' }],
          failureModes: [],
        },
      },
    }, 'test');
    expect(e.overall).toBe(75);
    expect(e.verdict).toBe('success');
    expect(e.criteria).toHaveLength(1);
  });
  it('parses recommendation arrays as well as recommendation envelopes', () => {
    const raw = extractJson('```json\n[{"name":"run-tests","description":"Run tests","why":"Repeated","skillMd":"---\\nname: run-tests\\n---"}]\n```');
    expect(normalizeRecommendations(raw).skills[0].name).toBe('run-tests');
  });
  it('skips an earlier non-JSON fenced block when extracting ACP output', () => {
    const raw = extractJson('I will inspect the sessions first.\n```text\nstatus: complete\n```\n```json\n{"skills":[],"notes":"done"}\n```');
    expect(raw).toEqual({ skills: [], notes: 'done' });
  });
  it('applyWal is a no-op without a wal and flips journal mode', () => {
    const db = new Uint8Array(4096);
    db[18] = 2;
    db[19] = 2;
    const out = applyWal(db, null);
    expect(out[18]).toBe(1);
  });
});

describe('LiteLLM pricing catalog', async () => {
  const { parseLiteLLMPrices, catalogFrom, resolvePrice, costOf } = await import('../src/pricing');
  const raw = {
    sample_spec: { input_cost_per_token: 0, output_cost_per_token: 0 },
    'claude-sonnet-4-5-20250929': { input_cost_per_token: 3e-6, output_cost_per_token: 1.5e-5, cache_read_input_token_cost: 3e-7, cache_creation_input_token_cost: 3.75e-6, mode: 'chat' },
    'claude-sonnet-4-5': { input_cost_per_token: 3e-6, output_cost_per_token: 1.5e-5, mode: 'chat' },
    'us.anthropic.claude-opus-5-5': { input_cost_per_token: 5.5e-6, output_cost_per_token: 2.75e-5, mode: 'chat' },
    'anthropic.claude-opus-5-5': { input_cost_per_token: 5e-6, output_cost_per_token: 2.5e-5, mode: 'chat' },
    'openrouter/openai/gpt-5': { input_cost_per_token: 9e-6, output_cost_per_token: 9e-5, mode: 'chat' },
    'gpt-5': { input_cost_per_token: 1.25e-6, output_cost_per_token: 1e-5, cache_read_input_token_cost: 1.25e-7, mode: 'chat' },
    'gpt-4.1': { input_cost_per_token: 2e-6, output_cost_per_token: 8e-6, mode: 'chat' },
    'text-embedding-3-small': { input_cost_per_token: 2e-8, output_cost_per_token: 0, mode: 'embedding' },
  };
  const catalog = catalogFrom(parseLiteLLMPrices(raw));
  it('uses the provider’s own id over routed ids and converts to USD per 1M', () => {
    expect(resolvePrice('gpt-5', [], catalog)).toEqual({ price: { match: 'gpt-5', input: 1.25, output: 10, cacheRead: 0.125 }, source: 'litellm' });
    expect(catalog.has('sample_spec')).toBe(false);
    expect(catalog.has('text-embedding-3-small')).toBe(false);
  });
  it('matches dated, prefixed and dotted variants', () => {
    expect(resolvePrice('claude-sonnet-4-5-20250929', [], catalog)?.price.cacheWrite).toBe(3.75);
    expect(resolvePrice('anthropic/claude-sonnet-4.5', [], catalog)?.price.input).toBe(3);
    expect(resolvePrice('claude-opus-5-5[1m]', [], catalog)?.price.input).toBe(5);
    expect(resolvePrice('gpt-4.1-2025-04-14', [], catalog)?.price.input).toBe(2);
  });
  it('overrides win, built-in table is the last resort', () => {
    expect(resolvePrice('gpt-5', [{ match: 'gpt-5', input: 1, output: 1 }], catalog)?.source).toBe('override');
    expect(resolvePrice('grok-4', [], catalog)?.source).toBe('builtin');
    expect(costOf({ input: 1e6, output: 1e6, cacheRead: 0, cacheWrite: 0 } as any, 'gpt-5', [], catalog)).toBeCloseTo(11.25);
  });
});
