import type { Usage } from './model';

/** USD per 1M tokens. Estimates only – editable in the UI (Settings → Pricing). */
export interface Price {
  match: string; // regex source matched against the model id
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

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

export function priceFor(model: string | undefined, prices: Price[] = DEFAULT_PRICES): Price | undefined {
  if (!model) return undefined;
  const m = model.toLowerCase();
  return prices.find((p) => {
    try {
      return new RegExp(p.match, 'i').test(m);
    } catch {
      return false;
    }
  });
}

export function costOf(usage: Usage | undefined, model: string | undefined, prices?: Price[]): number | undefined {
  if (!usage) return undefined;
  const p = priceFor(model, prices);
  if (!p) return undefined;
  return (
    (usage.input * p.input + usage.output * p.output + usage.cacheRead * (p.cacheRead ?? p.input * 0.1) + usage.cacheWrite * (p.cacheWrite ?? p.input * 1.25)) / 1e6
  );
}
