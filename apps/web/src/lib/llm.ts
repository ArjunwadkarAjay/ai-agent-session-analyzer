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
export async function complete(system: string, user: string, opts: { json?: boolean; onText?: (text: string) => void } = {}): Promise<{ text: string; model: string }> {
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
      stream.on('text', (text: string) => opts.onText?.(text));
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

  // OpenAI-compatible chat completions (OpenAI, OpenRouter, Google Gemini)
  const url = provider === 'openai'
    ? 'https://api.openai.com/v1/chat/completions'
    : provider === 'gemini'
      ? 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
      : 'https://openrouter.ai/api/v1/chat/completions';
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
      stream: true,
    }),
  });
  if (!res.ok) throw new Error(`${provider} API error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  if (!res.body) {
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content ?? '';
    opts.onText?.(text);
    return { text, model: data.model ?? model };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let responseModel = model;
  const consume = (line: string) => {
    if (!line.startsWith('data:')) return;
    const raw = line.slice(5).trim();
    if (!raw || raw === '[DONE]') return;
    try {
      const chunk = JSON.parse(raw);
      responseModel = chunk.model ?? responseModel;
      const delta = chunk.choices?.[0]?.delta?.content;
      if (typeof delta === 'string') {
        text += delta;
        opts.onText?.(delta);
      }
    } catch {
      // Ignore incomplete/non-JSON SSE lines; the provider will send the next chunk.
    }
  };
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    lines.forEach(consume);
    if (done) break;
  }
  consume(buffer);
  return { text, model: responseModel };
}

export function judgeLabel(model: string) {
  const { provider } = useStore.getState().settings;
  return `${provider}:${model}`;
}

export async function judgeSession(s: Session, onText?: (text: string) => void): Promise<EvalResult> {
  const custom = useStore.getState().settings.customMetrics;
  const system = JUDGE_SYSTEM + (useStore.getState().settings.systemPrompts.judge ? `\n\nAdditional evaluator instructions:\n${useStore.getState().settings.systemPrompts.judge}` : '');
  const { text, model } = await complete(system, judgePrompt(s, getMetrics(s), custom), { json: true, onText });
  return normalizeEval(extractJson(text), judgeLabel(model));
}

/** Run the same judge rubric through the connected local agent bridge. */
export async function judgeSessionWithAgent(s: Session, agent: string, onUpdate?: (u: any) => void): Promise<EvalResult> {
  if (!bridge.connected) throw new Error('The local agent bridge is not connected.');
  const settings = useStore.getState().settings;
  const r = await bridge.run(agent, `${JUDGE_SYSTEM}\n\n${settings.systemPrompts.judge}\n\nDo not modify any files; answer directly with JSON only.\n\n${judgePrompt(s, getMetrics(s), settings.customMetrics)}`, onUpdate);
  return normalizeEval(extractJson(r.text), `${agent} (bridge)`);
}

export async function summarizeSession(s: Session, onText?: (text: string) => void): Promise<{ markdown: string; model: string }> {
  const extra = useStore.getState().settings.systemPrompts.summary;
  const { text, model } = await complete(SUMMARY_SYSTEM + (extra ? `\n\nAdditional instructions:\n${extra}` : ''), summaryPrompt(s), { onText });
  return { markdown: text, model };
}

export async function summarizeSessionWithAgent(s: Session, agent: string, onUpdate?: (u: any) => void): Promise<{ markdown: string; model: string }> {
  if (!bridge.connected) throw new Error('The local agent bridge is not connected.');
  const r = await bridge.run(agent, `${SUMMARY_SYSTEM}\n\n${useStore.getState().settings.systemPrompts.summary}\n\nDo not modify any files; answer directly.\n\n${summaryPrompt(s)}`, onUpdate);
  return { markdown: r.text, model: `${agent} (bridge)` };
}

export async function optimizeSession(s: Session, onText?: (text: string) => void): Promise<{ markdown: string; model: string }> {
  const extra = useStore.getState().settings.systemPrompts.optimize;
  const { text, model } = await complete(OPTIMIZE_SYSTEM + (extra ? `\n\nAdditional instructions:\n${extra}` : ''), optimizePrompt(s, getMetrics(s)), { onText });
  return { markdown: text, model };
}

export async function optimizeSessionWithAgent(s: Session, agent: string, onUpdate?: (u: any) => void): Promise<{ markdown: string; model: string }> {
  if (!bridge.connected) throw new Error('The local agent bridge is not connected.');
  const r = await bridge.run(agent, `${OPTIMIZE_SYSTEM}\n\n${useStore.getState().settings.systemPrompts.optimize}\n\nDo not modify any files; answer directly.\n\n${optimizePrompt(s, getMetrics(s))}`, onUpdate);
  return { markdown: r.text, model: `${agent} (bridge)` };
}

export async function recommendSkills(sessions: Session[], onText?: (text: string) => void): Promise<{ skills: RecommendedSkill[]; notes?: string; model: string }> {
  const metrics = new Map(sessions.map((s) => [s.id, getMetrics(s)]));
  const agg = aggregate(sessions, metrics);
  const extra = useStore.getState().settings.systemPrompts.recommend;
  const { text, model } = await complete(RECOMMEND_SYSTEM + (extra ? `\n\nAdditional instructions:\n${extra}` : ''), recommendPrompt(sessions, agg), { json: true, onText });
  return { ...normalizeRecommendations(extractJson(text)), model };
}
