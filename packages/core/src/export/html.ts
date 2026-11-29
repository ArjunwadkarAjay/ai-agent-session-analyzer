import { agentName, type Session, type SessionEvent, type ToolEvent } from '../model';
import { computeMetrics, type SessionMetrics } from '../metrics';
import { fmtCost, fmtDuration, fmtTokens, fmtPct } from '../format';
import { EMBED_ID } from '../import';
import { stringify, truncate } from '../util';

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const KIND_COLORS: Record<string, string> = {
  read: '#2563eb',
  search: '#7c3aed',
  edit: '#d97706',
  execute: '#059669',
  fetch: '#0891b2',
  think: '#db2777',
  other: '#64748b',
  delete: '#dc2626',
  move: '#9333ea',
  switch_mode: '#4b5563',
};

/** Very small markdown → HTML (headings, code fences, inline code, bold, lists, links). */
export function miniMarkdown(md: string): string {
  const parts = String(md ?? '').split(/```/);
  return parts
    .map((chunk, i) => {
      if (i % 2 === 1) {
        const nl = chunk.indexOf('\n');
        const body = nl >= 0 ? chunk.slice(nl + 1) : chunk;
        return `<pre class="code">${esc(body)}</pre>`;
      }
      return esc(chunk)
        .replace(/^### (.*)$/gm, '<h4>$1</h4>')
        .replace(/^## (.*)$/gm, '<h3>$1</h3>')
        .replace(/^# (.*)$/gm, '<h3>$1</h3>')
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
        .replace(/^\s*[-*] (.*)$/gm, '<li>$1</li>')
        .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>')
        .replace(/\n{2,}/g, '<br/><br/>')
        .replace(/\n/g, '<br/>');
    })
    .join('');
}

function toolBlock(t: ToolEvent, maxOut: number): string {
  const color = KIND_COLORS[t.kind] ?? KIND_COLORS.other;
  const status = t.status === 'failed' ? '<span class="badge err">failed</span>' : t.status === 'denied' ? '<span class="badge warn">denied</span>' : '';
  const dur = t.end && t.ts ? `<span class="muted">${fmtDuration(t.end - t.ts)}</span>` : '';
  const diffs = (t.diffs ?? [])
    .map((d) => {
      if (d.patch) return `<div class="file">${esc(d.path)}</div><pre class="code diff">${diffLines(d.patch)}</pre>`;
      const old = d.oldText ? d.oldText.split('\n').map((l) => `<span class="del">- ${esc(l)}</span>`).join('\n') : '';
      const nw = d.newText ? truncate(d.newText, maxOut).split('\n').map((l) => `<span class="add">+ ${esc(l)}</span>`).join('\n') : '';
      return `<div class="file">${esc(d.path)}</div><pre class="code diff">${old}${old && nw ? '\n' : ''}${nw}</pre>`;
    })
    .join('');
  return `<details class="tool" id="ev-${esc(t.id)}">
  <summary><span class="kind" style="--c:${color}">${esc(t.kind)}</span> <span class="tname">${esc(t.title ?? t.name)}</span> ${status} ${dur}</summary>
  <div class="tbody">
    <div class="label">Input</div><pre class="code">${esc(truncate(stringify(t.input), maxOut))}</pre>
    ${diffs ? `<div class="label">Changes</div>${diffs}` : ''}
    ${t.output ? `<div class="label">Output${t.exitCode != null ? ` · exit ${t.exitCode}` : ''}</div><pre class="code ${t.status === 'failed' ? 'errout' : ''}">${esc(truncate(t.output, maxOut))}</pre>` : ''}
  </div>
</details>`;
}

function diffLines(p: string) {
  return esc(p)
    .split('\n')
    .map((l) => (l.startsWith('+') ? `<span class="add">${l}</span>` : l.startsWith('-') ? `<span class="del">${l}</span>` : l.startsWith('@@') ? `<span class="hunk">${l}</span>` : l))
    .join('\n');
}

function eventsHtml(events: SessionEvent[], maxOut: number): string {
  const out: string[] = [];
  for (const e of events) {
    const time = e.ts ? `<time>${new Date(e.ts).toLocaleTimeString()}</time>` : '';
    switch (e.type) {
      case 'user':
        out.push(e.meta ? `<details class="meta"><summary>Injected context ${time}</summary><pre class="code">${esc(truncate(e.text, maxOut))}</pre></details>` : `<div class="msg user" id="ev-${esc(e.id)}"><div class="who">User ${time}</div><div class="bubble">${miniMarkdown(e.text)}</div></div>`);
        break;
      case 'llm':
        if (e.thinking) out.push(`<details class="thinking"><summary>Thinking</summary><div>${miniMarkdown(truncate(e.thinking, maxOut))}</div></details>`);
        if (e.text) out.push(`<div class="msg agent" id="ev-${esc(e.id)}"><div class="who">Agent${e.model ? ` · ${esc(e.model)}` : ''} ${time}${e.usage ? ` <span class="muted">${fmtTokens(e.usage.input + e.usage.cacheRead + e.usage.cacheWrite)} in / ${fmtTokens(e.usage.output)} out</span>` : ''}</div><div class="bubble">${miniMarkdown(e.text)}</div></div>`);
        break;
      case 'tool':
        out.push(toolBlock(e, maxOut));
        break;
      case 'subagent':
        out.push(`<details class="sub"><summary>Sub-agent: ${esc(e.title)}${e.agentType ? ` <span class="muted">(${esc(e.agentType)})</span>` : ''} – ${e.events.length} events</summary><div class="subbody">${eventsHtml(e.events, maxOut)}</div></details>`);
        break;
      case 'compaction':
        out.push(`<div class="sys">Context compacted${e.tokensBefore ? ` (${fmtTokens(e.tokensBefore)} tokens before)` : ''}${e.summary ? `<details><summary>summary</summary><pre class="code">${esc(truncate(e.summary, maxOut))}</pre></details>` : ''}</div>`);
        break;
      case 'system':
        out.push(`<div class="sys ${e.level}">${esc(e.text)}</div>`);
        break;
      case 'plan':
        out.push(`<div class="plan"><div class="label">Plan</div><ul>${e.entries.map((p) => `<li class="${p.status}">${p.status === 'completed' ? '☑' : p.status === 'in_progress' ? '◐' : '☐'} ${esc(p.content)}</li>`).join('')}</ul></div>`);
        break;
    }
  }
  return out.join('\n');
}

function card(label: string, value: string, sub = '') {
  return `<div class="card"><div class="cl">${esc(label)}</div><div class="cv">${esc(value)}</div>${sub ? `<div class="cs">${esc(sub)}</div>` : ''}</div>`;
}

export interface HtmlExportOptions {
  maxOutputChars?: number;
  appUrl?: string;
  metrics?: SessionMetrics;
}

/** Self-contained, offline HTML report. Embeds the full normalized session for re-import. */
export function sessionToHtml(s: Session, o: HtmlExportOptions = {}): string {
  const m = o.metrics ?? computeMetrics(s);
  const maxOut = o.maxOutputChars ?? 12000;
  const ev = s.evals?.[s.evals.length - 1];
  const scoreBar = (label: string, v: number) => `<div class="sb"><span>${label}</span><div class="bar"><i style="width:${v}%"></i></div><b>${v}</b></div>`;
  const kinds = Object.entries(m.toolsByKind).filter(([, v]) => v > 0);
  const data = JSON.stringify({ exportedAt: Date.now(), sessions: [s] }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${esc(s.title)} – Agent session</title>
<meta name="generator" content="AI Agent Session Analyzer"/>
<style>
:root{--bg:#f8fafc;--fg:#0f172a;--muted:#64748b;--card:#fff;--border:#e2e8f0;--accent:#6366f1;--user:#eef2ff;--agent:#fff;--code:#f1f5f9;--add:#dcfce7;--del:#fee2e2}
@media (prefers-color-scheme:dark){:root{--bg:#0b1020;--fg:#e2e8f0;--muted:#94a3b8;--card:#121a2f;--border:#243049;--user:#1e2550;--agent:#121a2f;--code:#0e1528;--add:#0f3a24;--del:#46171a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.55 ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.wrap{max-width:1000px;margin:0 auto;padding:24px 16px 64px}
header h1{font-size:22px;margin:0 0 4px}.muted{color:var(--muted);font-size:12px}
.chips span{display:inline-block;border:1px solid var(--border);border-radius:999px;padding:2px 10px;margin:4px 6px 0 0;font-size:12px;background:var(--card)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:18px 0}
.card{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:12px}.cl{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}.cv{font-size:20px;font-weight:650}.cs{font-size:12px;color:var(--muted)}
section{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:16px;margin:16px 0}section h2{font-size:15px;margin:0 0 10px}
.sb{display:grid;grid-template-columns:110px 1fr 36px;gap:8px;align-items:center;margin:4px 0;font-size:13px}.bar{height:8px;background:var(--code);border-radius:99px;overflow:hidden}.bar i{display:block;height:100%;background:var(--accent)}
.msg{margin:14px 0}.who{font-size:12px;color:var(--muted);margin-bottom:4px}.bubble{border:1px solid var(--border);border-radius:12px;padding:10px 14px;background:var(--agent);overflow-wrap:anywhere}.user .bubble{background:var(--user)}
details{border:1px solid var(--border);border-radius:10px;margin:8px 0;background:var(--card)}details>summary{cursor:pointer;padding:8px 12px;list-style:none;display:flex;gap:8px;align-items:center;flex-wrap:wrap}details>summary::-webkit-details-marker{display:none}
.tbody,.subbody{padding:0 12px 12px}.subbody{border-left:3px solid var(--accent);margin-left:8px}
.kind{font-size:11px;font-weight:600;color:#fff;background:var(--c);border-radius:6px;padding:1px 7px}.tname{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;overflow-wrap:anywhere}
.badge{font-size:11px;border-radius:6px;padding:1px 6px}.badge.err{background:#dc2626;color:#fff}.badge.warn{background:#d97706;color:#fff}
pre.code{background:var(--code);border-radius:8px;padding:10px;overflow:auto;max-height:480px;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word;margin:4px 0}
pre.errout{border-left:3px solid #dc2626}.add{background:var(--add);display:block}.del{background:var(--del);display:block}.hunk{color:var(--accent)}
.label{font-size:11px;text-transform:uppercase;color:var(--muted);margin-top:8px}.file{font:12px ui-monospace,monospace;margin-top:6px}
.thinking,.meta{opacity:.85;font-size:13px}.thinking>div{padding:0 12px 10px;color:var(--muted)}
.sys{font-size:12px;color:var(--muted);border-left:3px solid var(--border);padding:4px 10px;margin:10px 0}.sys.error{border-color:#dc2626;color:#dc2626}.sys.warn{border-color:#d97706}
.plan ul{margin:4px 0;padding-left:18px}.plan li.completed{color:var(--muted);text-decoration:line-through}
code{background:var(--code);padding:1px 5px;border-radius:5px;font-size:12.5px}
.toolbar{position:sticky;top:0;background:var(--bg);padding:8px 0;z-index:2;display:flex;gap:8px}.toolbar button{border:1px solid var(--border);background:var(--card);color:var(--fg);border-radius:8px;padding:5px 10px;cursor:pointer}
table{border-collapse:collapse;width:100%;font-size:13px}td,th{border-bottom:1px solid var(--border);padding:6px;text-align:left}
footer{margin-top:32px;font-size:12px;color:var(--muted);text-align:center}
@media print{.toolbar{display:none}details{break-inside:avoid}pre.code{max-height:none}body{background:#fff}}
</style></head><body><div class="wrap">
<header>
<div class="muted">${esc(agentName(s.agent))} session${s.meta.startedAt ? ' · ' + esc(new Date(s.meta.startedAt).toLocaleString()) : ''}</div>
<h1>${esc(s.title)}</h1>
<div class="chips">${[s.meta.project && `📁 ${s.meta.project}`, s.meta.gitBranch && `⎇ ${s.meta.gitBranch}`, ...m.models.slice(0, 3).map((x) => `🤖 ${x}`), s.meta.agentVersion && `v${s.meta.agentVersion}`].filter(Boolean).map((c) => `<span>${esc(c)}</span>`).join('')}</div>
</header>
<div class="cards">
${card('Quality score', `${m.scores.overall}/100`, 'heuristic composite')}
${card('Duration', fmtDuration(m.durationMs), `active ${fmtDuration(m.activeMs)}`)}
${card('Tokens', fmtTokens(m.totalTokens), `cache hit ${fmtPct(m.cacheHitRatio)}`)}
${card('Cost', fmtCost(m.cost), m.costSource)}
${card('Tool calls', String(m.toolCalls), `${m.toolErrors} failed · ${m.toolDenied} denied`)}
${card('Prompts', String(m.userPrompts), `${m.corrections} corrections`)}
${card('Files edited', String(m.filesEdited.length), `${m.testRuns} test runs`)}
</div>
<section><h2>Quality breakdown</h2>
${scoreBar('Reliability', m.scores.reliability)}${scoreBar('Efficiency', m.scores.efficiency)}${scoreBar('Process', m.scores.process)}${scoreBar('Autonomy', m.scores.autonomy)}
<p class="muted">Tool mix: ${kinds.map(([k, v]) => `${esc(k)} ${v}`).join(' · ') || '–'}${m.loops.length ? ` · ⚠ ${m.loops.length} repeated-call loop(s)` : ''}</p>
</section>
${ev ? `<section><h2>LLM-as-judge · ${esc(ev.judge)} · ${esc(ev.verdict)} ${ev.overall}/100</h2><p>${miniMarkdown(ev.summary)}</p>
<table><tr><th>Criterion</th><th>Score</th><th>Rationale</th></tr>${ev.criteria.map((c) => `<tr><td>${esc(c.id)}</td><td>${c.score}/5</td><td>${esc(c.rationale)}</td></tr>`).join('')}</table>
${ev.failureModes.length ? `<p><b>Failure modes:</b> ${ev.failureModes.map((f) => `${esc(f.label)} (${f.severity})`).join(', ')}</p>` : ''}
${ev.suggestions?.length ? `<p><b>Suggestions</b></p><ul>${ev.suggestions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</section>` : ''}
${(s.insights ?? []).map((i) => `<section><h2>${esc(i.kind)} · ${esc(i.source)}</h2>${miniMarkdown(i.markdown)}</section>`).join('')}
<div class="toolbar"><button onclick="document.querySelectorAll('details').forEach(d=>d.open=true)">Expand all</button><button onclick="document.querySelectorAll('details').forEach(d=>d.open=false)">Collapse all</button><button onclick="window.print()">Print / PDF</button></div>
<section><h2>Conversation &amp; tool calls</h2>
${eventsHtml(s.events, maxOut)}
</section>
<footer>Exported by AI Agent Session Analyzer${o.appUrl ? ` · import this file at <a href="${esc(o.appUrl)}">${esc(o.appUrl)}</a> for the interactive trace view` : ''}</footer>
</div>
<script type="application/json" id="${EMBED_ID}">${data}</script>
</body></html>`;
}
