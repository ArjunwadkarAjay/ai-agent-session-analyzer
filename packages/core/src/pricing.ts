import type { Usage } from './model';

/** USD per 1M tokens. */
export interface Price {
  match: string; // regex source matched against the model id
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

/** Offline fallback only: used when the LiteLLM catalog could not be fetched and nothing is cached. */
export const DEFAULT_PRICES: Price[] = [
  { match: 'fable-5-[12]|mythos-5-2', input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 },
  { match: 'fable|mythos', input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 },
  { match: 'opus-5-5', input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  { match: 'sonnet-5', input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  { match: 'haiku-5', input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  { match: 'opus-4-[01]|opus-4$|claude-3-opus', input: 15, output: 75, cacheRead: 1.5, cacheWrite: 18.75 },
  { match: 'opus', input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  { match: 'sonnet', input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
  { match: 'haiku-3|3-haiku|3-5-haiku', input: 0.8, output: 4, cacheRead: 0.08, cacheWrite: 1 },
  { match: 'haiku', input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 },
  { match: 'gpt-5.*(mini)', input: 0.25, output: 2, cacheRead: 0.025 },
  { match: 'gpt-5.*(nano)', input: 0.05, output: 0.4, cacheRead: 0.005 },
  { match: 'gpt-5|codex', input: 1.25, output: 10, cacheRead: 0.125 },
  { match: 'gpt-4\\.1-mini', input: 0.4, output: 1.6, cacheRead: 0.1 },
  { match: 'gpt-4\\.1|gpt-4o', input: 2, output: 8, cacheRead: 0.5 },
  { match: 'o3|o4', input: 2, output: 8, cacheRead: 0.5 },
  { match: 'gemini.*flash', input: 0.3, output: 2.5, cacheRead: 0.03 },
  { match: 'gemini', input: 1.25, output: 10, cacheRead: 0.31 },
  { match: 'grok', input: 3, output: 15, cacheRead: 0.75 },
  { match: 'qwen|deepseek|kimi|glm', input: 0.6, output: 2.2, cacheRead: 0.1 },
];

/** LiteLLM's community-maintained price list (USD per token), fetched by the app on every load. */
export const LITELLM_PRICES_URL = 'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json';

/** Normalised model id → price (USD per 1M tokens). */
export type PriceCatalog = Map<string, Price>;

/** Compact, serialisable form of a catalog: id → [input, output, cacheRead?, cacheWrite?] per 1M tokens. */
export type CompactCatalog = Record<string, [number, number, number?, number?]>;

const PRICED_MODES = new Set(['chat', 'responses', 'completion', undefined]);

/** Strip provider routes and region prefixes, Bedrock version suffixes and `[1m]`-style tags. */
export function normalizeModelId(id: string): string {
  let m = id.toLowerCase().trim();
  m = m.replace(/\[[^\]]*\]$/, '');
  m = m.slice(m.lastIndexOf('/') + 1);
  m = m.replace(/^(?:[a-z]{2,6}\.)?(?:anthropic|openai|meta|amazon|mistral|cohere|ai21|deepseek|qwen|google|moonshot|moonshotai|writer|twelvelabs|minimax|zai|xai)\./, '');
  m = m.replace(/-v\d+(?::\d+)?$/, '').replace(/:\d+$/, '').replace(/@.*$/, '');
  // Version separators differ between vendors (claude-sonnet-4.5 vs claude-sonnet-4-5): canonicalise to dashes.
  return m.replace(/(\d)\.(\d)/g, '$1-$2');
}

/** Parse LiteLLM's model_prices_and_context_window.json into a compact catalog. */
export function parseLiteLLMPrices(json: Record<string, any>): CompactCatalog {
  const out: CompactCatalog = {};
  const per1M = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e6 * 1e6) / 1e6 : undefined);
  // Pass 1: un-prefixed ids (the provider's own name) win; pass 2 fills gaps from routed/regional ids.
  // Within pass 2 the shortest route wins (anthropic.x before us.anthropic.x, openai/x before openrouter/openai/x).
  const entries = Object.entries(json).sort(([a], [b]) => a.length - normalizeModelId(a).length - (b.length - normalizeModelId(b).length));
  for (const pass of [1, 2]) {
    for (const [key, v] of entries) {
      if (key === 'sample_spec' || !v || typeof v !== 'object') continue;
      if (!PRICED_MODES.has(v.mode)) continue;
      const input = per1M(v.input_cost_per_token);
      const output = per1M(v.output_cost_per_token);
      if (input === undefined || output === undefined) continue;
      const bare = !/[/.]/.test(key.replace(/\d\.\d/g, ''));
      if ((pass === 1) !== bare) continue;
      const id = normalizeModelId(key);
      if (!id || out[id]) continue;
      const row: [number, number, number?, number?] = [input, output];
      const cr = per1M(v.cache_read_input_token_cost);
      const cw = per1M(v.cache_creation_input_token_cost);
      if (cr !== undefined || cw !== undefined) row.push(cr, cw);
      out[id] = row;
    }
  }
  return out;
}

export function catalogFrom(compact: CompactCatalog): PriceCatalog {
  const map: PriceCatalog = new Map();
  for (const [id, [input, output, cacheRead, cacheWrite]] of Object.entries(compact)) {
    map.set(id, { match: id, input, output, ...(cacheRead != null ? { cacheRead } : {}), ...(cacheWrite != null ? { cacheWrite } : {}) });
  }
  return map;
}

const lookupCache = new WeakMap<PriceCatalog, Map<string, Price | null>>();

/** Find a model in the catalog: exact id, then without date suffix / dot-dash variants, then the longest catalog id it starts with. */
export function lookupCatalog(model: string, catalog: PriceCatalog): Price | undefined {
  let cache = lookupCache.get(catalog);
  if (!cache) lookupCache.set(catalog, (cache = new Map()));
  if (cache.has(model)) return cache.get(model) ?? undefined;
  const id = normalizeModelId(model);
  const variants = [id, id.replace(/-\d{8}$/, ''), id.replace(/-\d{4}-\d{2}-\d{2}$/, ''), id.replace(/-latest$/, '')];
  let hit: Price | undefined;
  for (const v of variants) if ((hit = catalog.get(v))) break;
  if (!hit) {
    let best = '';
    for (const k of catalog.keys()) if (k.length > best.length && k.length >= 4 && (id.startsWith(k + '-') || id.startsWith(k + '.') || id.startsWith(k + ':'))) best = k;
    if (best) hit = catalog.get(best);
  }
  cache.set(model, hit ?? null);
  return hit;
}

export function matchPrice(model: string, prices: Price[]): Price | undefined {
  const m = model.toLowerCase();
  return prices.find((p) => {
    try {
      return new RegExp(p.match, 'i').test(m);
    } catch {
      return false;
    }
  });
}

export type PriceSource = 'override' | 'litellm' | 'builtin';

/**
 * Resolve a model's price. Order: your overrides (regex rows) → LiteLLM catalog → built-in fallback table.
 * When no catalog is supplied, `prices` acts as the full table (legacy behaviour).
 */
export function resolvePrice(model: string | undefined, prices: Price[] = [], catalog?: PriceCatalog): { price: Price; source: PriceSource } | undefined {
  if (!model) return undefined;
  const o = matchPrice(model, prices);
  if (o) return { price: o, source: catalog ? 'override' : 'builtin' };
  if (catalog) {
    const c = lookupCatalog(model, catalog);
    if (c) return { price: c, source: 'litellm' };
  }
  const b = matchPrice(model, DEFAULT_PRICES);
  return b ? { price: b, source: 'builtin' } : undefined;
}

export function priceFor(model: string | undefined, prices: Price[] = DEFAULT_PRICES, catalog?: PriceCatalog): Price | undefined {
  return resolvePrice(model, prices, catalog)?.price;
}

export function costOf(usage: Usage | undefined, model: string | undefined, prices?: Price[], catalog?: PriceCatalog): number | undefined {
  if (!usage) return undefined;
  const p = priceFor(model, prices, catalog);
  if (!p) return undefined;
  return (
    (usage.input * p.input + usage.output * p.output + usage.cacheRead * (p.cacheRead ?? p.input * 0.1) + usage.cacheWrite * (p.cacheWrite ?? p.input * 1.25)) / 1e6
  );
}
