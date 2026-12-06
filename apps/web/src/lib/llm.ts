import Anthropic from '@anthropic-ai/sdk';
import {
  JUDGE_SYSTEM,
  judgePrompt,
  SUMMARY_SYSTEM,
  summaryPrompt,
  OPTIMIZE_SYSTEM,
  optimizePrompt,
  RECOMMEND_SYSTEM,
  recommendPrompt,
  extractJson,
  normalizeEval,
  normalizeRecommendations,
  aggregate,
  type Session,
  type EvalResult,
  type RecommendedSkill,
} from '@asa/core';
import { useStore, getMetrics, type LlmProvider } from './store';
import { bridge } from './bridge';

/**
 * Direct-from-browser LLM calls with the user's own key ("bring your own key").
 * The key never leaves the browser except to the provider's API.
 */
export async function complete(system: string, user: string, opts: { json?: boolean } = {}): Promise<{ text: string; model: string }> {
  const { apiKey, settings } = useStore.getState();
  if (!apiKey) throw new Error('No API key configured. Add one in Agent Lab → Connection, or use the file bridge / local bridge.');
  const provider: LlmProvider = settings.provider;
  const model = settings.model;

  if (provider === 'anthropic') {
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    try {
      const stream = client.beta.messages.stream({
        model,
        max_tokens: 32000,
        system,
        messages: [{ role: 'user', content: user }],
        output_config: { effort: 'medium' },
        // Re-run on a fallback model if the primary declines (server-side refusal fallback).
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      } as any);
      const msg: any = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') throw new Error(`The model declined this request${msg.stop_details?.category ? ` (${msg.stop_details.category})` : ''}.`);
      const text = (msg.content as any[])
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('\n');
      return { text, model: msg.model ?? model };
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error('Anthropic rejected the API key (401).');
      if (e instanceof Anthropic.RateLimitError) throw new Error('Rate limited by Anthropic (429). Try again shortly.');
      if (e instanceof Anthropic.APIError) throw new Error(`Anthropic API error ${e.status}: ${e.message}`);
      throw e;
    }
  }

  // OpenAI-compatible chat completions (OpenAI, OpenRouter)
  const url = provider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}`, ...(provider === 'openrouter' ? { 'X-Title': 'Agent Session Analyzer' } : {}) },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  if (!res.ok) throw new Error(`${provider} API error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  return { text: data.choices?.[0]?.message?.content ?? '', model: data.model ?? model };
}

export function judgeLabel(model: string) {
  const { provider } = useStore.getState().settings;
  return `${provider}:${model}`;
}

export async function judgeSession(s: Session): Promise<EvalResult> {
  const { text, model } = await complete(JUDGE_SYSTEM, judgePrompt(s, getMetrics(s)), { json: true });
  return normalizeEval(extractJson(text), judgeLabel(model));
}

/** Run the same judge rubric through the connected local agent bridge. */
export async function judgeSessionWithAgent(s: Session, agent: string, onUpdate?: (u: any) => void): Promise<EvalResult> {
  if (!bridge.connected) throw new Error('The local agent bridge is not connected.');
  const r = await bridge.run(agent, `${JUDGE_SYSTEM}\n\nDo not modify any files; answer directly with JSON only.\n\n${judgePrompt(s, getMetrics(s))}`, onUpdate);
  return normalizeEval(extractJson(r.text), `${agent} (bridge)`);
}

export async function summarizeSession(s: Session): Promise<{ markdown: string; model: string }> {
  const { text, model } = await complete(SUMMARY_SYSTEM, summaryPrompt(s));
  return { markdown: text, model };
}

export async function summarizeSessionWithAgent(s: Session, agent: string, onUpdate?: (u: any) => void): Promise<{ markdown: string; model: string }> {
  if (!bridge.connected) throw new Error('The local agent bridge is not connected.');
  const r = await bridge.run(agent, `${SUMMARY_SYSTEM}\n\nDo not modify any files; answer directly.\n\n${summaryPrompt(s)}`, onUpdate);
  return { markdown: r.text, model: `${agent} (bridge)` };
}

export async function optimizeSession(s: Session): Promise<{ markdown: string; model: string }> {
  const { text, model } = await complete(OPTIMIZE_SYSTEM, optimizePrompt(s, getMetrics(s)));
  return { markdown: text, model };
}

export async function optimizeSessionWithAgent(s: Session, agent: string, onUpdate?: (u: any) => void): Promise<{ markdown: string; model: string }> {
  if (!bridge.connected) throw new Error('The local agent bridge is not connected.');
  const r = await bridge.run(agent, `${OPTIMIZE_SYSTEM}\n\nDo not modify any files; answer directly.\n\n${optimizePrompt(s, getMetrics(s))}`, onUpdate);
  return { markdown: r.text, model: `${agent} (bridge)` };
}

export async function recommendSkills(sessions: Session[]): Promise<{ skills: RecommendedSkill[]; notes?: string; model: string }> {
  const metrics = new Map(sessions.map((s) => [s.id, getMetrics(s)]));
  const agg = aggregate(sessions, metrics);
  const { text, model } = await complete(RECOMMEND_SYSTEM, recommendPrompt(sessions, agg), { json: true });
  return { ...normalizeRecommendations(extractJson(text)), model };
}
