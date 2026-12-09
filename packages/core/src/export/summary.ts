import { agentName, type Session } from '../model';
import type { SessionMetrics } from '../metrics';
import { fmtDuration, fmtTokens, fmtCost } from '../format';

export interface SummaryOptions {
  /** URL of the app, so recipients can open the full HTML export in the viewer */
  appUrl?: string;
}

function clip(s: string, n: number) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}

/** Human-readable summary used for the QR / e-mail body and the "Copy summary" button. */
export function sessionSummary(s: Session, m: SessionMetrics, o: SummaryOptions = {}): string {
  const ev = s.evals?.[s.evals.length - 1];
  const topTools = Object.entries(m.toolsByName)
    .sort((a, b) => b[1].calls - a[1].calls)
    .slice(0, 5)
    .map(([n, v]) => `${n}×${v.calls}`)
    .join(', ');
  const firstPrompt = (s.events.find((e) => e.type === 'user' && !e.meta) as any)?.text ?? '';
  const lastLlm = [...s.events].reverse().find((e) => e.type === 'llm' && e.text) as any;
  const lines: string[] = [
    `AI agent session: ${s.title}`,
    `${agentName(s.agent)}${m.models.length ? ' · ' + m.models.slice(0, 2).join(', ') : ''}${s.meta.project ? ' · ' + s.meta.project : ''}`,
    s.meta.startedAt ? new Date(s.meta.startedAt).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '',
    '',
    `Goal: ${clip(firstPrompt, 220)}`,
    lastLlm ? `Outcome: ${clip(lastLlm.text, 220)}` : '',
    '',
    `Duration ${fmtDuration(m.durationMs)} (active ${fmtDuration(m.activeMs)}) · ${m.userPrompts} prompts · ${m.llmCalls} model calls`,
    `Tokens ${fmtTokens(m.totalTokens)} (cache hit ${Math.round(m.cacheHitRatio * 100)}%) · Cost ${fmtCost(m.cost)}${m.costSource === 'estimated' ? ' (est.)' : ''}`,
    `Tools ${m.toolCalls} calls, ${m.toolErrors} failed${m.toolDenied ? `, ${m.toolDenied} denied` : ''}${topTools ? ' · ' + topTools : ''}`,
    `Files edited ${m.filesEdited.length} · tests run ${m.testRuns}${m.testFailures ? ` (${m.testFailures} failing)` : ''}${m.unverifiedClaims.length ? ` · ${m.unverifiedClaims.length} unverified "pass" claim(s)` : ''}`,
    `Quality score ${m.scores.overall}/100 (reliability ${m.scores.reliability}, efficiency ${m.scores.efficiency}, process ${m.scores.process}, autonomy ${m.scores.autonomy})`,
    ev ? `LLM judge (${ev.judge}): ${ev.verdict} ${ev.overall}/100 – ${clip(ev.summary, 200)}` : '',
    '',
    'This is a quick summary. The full session is in the attached HTML/PDF export.',
    o.appUrl ? `Open the attached .html in ${o.appUrl} (Import) for the interactive trace view.` : '',
  ];
  const out: string[] = [];
  for (const l of lines) {
    if (l === '' && (out.length === 0 || out[out.length - 1] === '')) continue;
    out.push(l);
  }
  return out.join('\n').trim();
}

/**
 * A mailto: URL that fits inside a QR code (byte mode, ECC L ≈ 2,953 bytes).
 * The body is shortened until the encoded URL fits the budget.
 */
export function summaryMailto(subject: string, body: string, budget = 1800): string {
  const build = (b: string) => `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(b)}`;
  let b = body;
  let url = build(b);
  let guard = 0;
  while (url.length > budget && b.length > 40 && guard++ < 200) {
    const lines = b.split('\n');
    if (lines.length > 6) {
      let longest = 4;
      for (let i = 4; i < lines.length - 1; i++) if (lines[i].length > lines[longest].length) longest = i;
      const cut = Math.max(30, Math.floor(lines[longest].length * 0.6));
      if (cut >= lines[longest].length - 1) lines.splice(longest, 1);
      else lines[longest] = lines[longest].slice(0, cut) + '…';
      b = lines.join('\n');
    } else b = b.slice(0, Math.floor(b.length * 0.85)) + '…';
    url = build(b);
  }
  return url;
}
