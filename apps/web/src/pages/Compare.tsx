import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { GitCompare, X, Plus, ArrowUp, ArrowDown, Minus } from 'lucide-react';
import { fmtCost, fmtDuration, fmtTokens, fmtPct, toolEvents, type Session, type SessionMetrics } from '@asa/core';
import { useStore, getMetrics, useSessionList } from '@/lib/store';
import { Button, Card, CardBody, CardHeader, EmptyState, PageHeader } from '@/components/ui/primitives';
import { NativeSelect, Tip } from '@/components/ui/overlay';
import { AgentIcon, KIND_META, KindBar, ScorePill } from '@/components/bits';
import { cn } from '@/lib/utils';

// categorical slots in fixed order (identity follows the session's position in the comparison)
const SERIES = ['var(--k-read)', 'var(--k-edit)', 'var(--k-execute)', 'var(--k-think)'];

type Row = { label: string; get: (m: SessionMetrics, s: Session) => number | undefined; fmt: (v: number) => string; better: 'higher' | 'lower' | 'none'; hint?: string };

const ROWS: Row[] = [
  { label: 'Quality score', get: (m) => m.scores.overall, fmt: String, better: 'higher' },
  { label: 'Judge score', get: (_, s) => s.evals?.[s.evals.length - 1]?.overall, fmt: String, better: 'higher', hint: 'Latest LLM-as-judge result' },
  { label: 'Duration', get: (m) => m.durationMs, fmt: fmtDuration, better: 'lower' },
  { label: 'Active time', get: (m) => m.activeMs, fmt: fmtDuration, better: 'lower' },
  { label: 'User prompts', get: (m) => m.userPrompts, fmt: String, better: 'lower', hint: 'Fewer prompts for the same task means less steering was needed' },
  { label: 'Model calls', get: (m) => m.llmCalls, fmt: String, better: 'lower' },
  { label: 'Tool calls', get: (m) => m.toolCalls, fmt: String, better: 'lower' },
  { label: 'Tool error rate', get: (m) => m.errorRate, fmt: fmtPct, better: 'lower' },
  { label: 'Total tokens', get: (m) => m.totalTokens, fmt: fmtTokens, better: 'lower' },
  { label: 'Cache hit ratio', get: (m) => m.cacheHitRatio, fmt: fmtPct, better: 'higher' },
  { label: 'Cost', get: (m) => m.cost, fmt: fmtCost, better: 'lower' },
  { label: 'Files edited', get: (m) => m.filesEdited.length, fmt: String, better: 'none' },
  { label: 'Read-before-edit', get: (m) => m.readBeforeEditRatio, fmt: fmtPct, better: 'higher' },
  { label: 'Test runs', get: (m) => m.testRuns, fmt: String, better: 'none' },
  { label: 'Loops', get: (m) => m.loops.length, fmt: String, better: 'lower' },
  { label: 'Corrections', get: (m) => m.corrections, fmt: String, better: 'lower' },
  { label: 'Interruptions', get: (m) => m.interruptions, fmt: String, better: 'lower' },
  { label: 'Compactions', get: (m) => m.compactions, fmt: String, better: 'lower' },
];

export default function ComparePage() {
  const nav = useNavigate();
  const ids = useStore((s) => s.compare);
  const sessionsMap = useStore((s) => s.sessions);
  const all = useSessionList();
  const sessions = ids.map((i) => sessionsMap[i]).filter(Boolean);
  const metrics = sessions.map((s) => getMetrics(s));

  if (sessions.length < 2) {
    return (
      <div>
        <PageHeader title="Compare sessions" description="Compare 2 to 4 sessions side by side: quality, cost, efficiency, tool usage and judge scores." />
        <Picker all={all} ids={ids} />
        <EmptyState className="mt-6" icon={<GitCompare />} title="Pick at least two sessions" description="Select sessions above, or tick them in the Sessions list. A typical use is comparing the same task run by two agents or two models." action={<Button onClick={() => nav('/sessions')}>Go to sessions</Button>} />
      </div>
    );
  }

  const radar = (['reliability', 'efficiency', 'process', 'autonomy'] as const).map((k) => ({ axis: k, ...Object.fromEntries(sessions.map((s, i) => [`s${i}`, metrics[i].scores[k]])) }));
  const hasJudge = sessions.some((s) => s.evals?.length);
  if (hasJudge) radar.push({ axis: 'judge', ...Object.fromEntries(sessions.map((s, i) => [`s${i}`, s.evals?.[s.evals.length - 1]?.overall ?? 0])) } as any);

  return (
    <div>
      <PageHeader title="Compare sessions" description="The first column is the baseline; arrows show whether each other session is better or worse than it." actions={<Button variant="ghost" size="sm" onClick={() => useStore.getState().setCompare([])}><X /> Clear</Button>} />
      <Picker all={all} ids={ids} />
      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="w-40 px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Metric</th>
                  {sessions.map((s, i) => (
                    <th key={s.id} className="min-w-44 px-3 py-3 text-left align-top">
                      <div className="flex items-start gap-2">
                        <span className="mt-1 size-2.5 shrink-0 rounded-full" style={{ background: SERIES[i] }} />
                        <AgentIcon agent={s.agent} size="sm" />
                        <div className="min-w-0">
                          <Link to={`/sessions/${encodeURIComponent(s.id)}`} className="line-clamp-2 text-xs font-semibold hover:underline">
                            {s.title}
                          </Link>
                          <div className="truncate text-[11px] font-normal text-muted-foreground">{metrics[i].models[0] ?? ''}</div>
                        </div>
                        <button onClick={() => useStore.getState().toggleCompare(s.id)} className="ml-auto shrink-0 text-muted-foreground hover:text-foreground" aria-label="Remove">
                          <X className="size-3.5" />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r) => {
                  const vals = sessions.map((s, i) => r.get(metrics[i], s));
                  if (vals.every((v) => v == null)) return null;
                  const base = vals[0];
                  return (
                    <tr key={r.label} className="border-b border-border/60">
                      <td className="px-4 py-2 text-muted-foreground">
                        {r.hint ? (
                          <Tip content={r.hint}>
                            <span className="cursor-help underline decoration-dotted underline-offset-2">{r.label}</span>
                          </Tip>
                        ) : (
                          r.label
                        )}
                      </td>
                      {vals.map((v, i) => {
                        const delta = i > 0 && v != null && base != null ? v - base : 0;
                        const good = r.better === 'none' || delta === 0 ? null : (delta > 0) === (r.better === 'higher');
                        return (
                          <td key={i} className="px-3 py-2 tabular-nums">
                            <span className="font-medium">{v == null ? '–' : r.label === 'Quality score' ? <ScorePill value={v} /> : r.fmt(v)}</span>
                            {i > 0 && v != null && base != null && delta !== 0 && (
                              <span className={cn('ml-1.5 inline-flex items-center text-[11px]', good === null ? 'text-muted-foreground' : good ? 'text-good' : 'text-critical')}>
                                {good === null ? <Minus className="size-3" /> : delta > 0 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
                                {r.fmt(Math.abs(delta))}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Score profile" description="Heuristic sub-scores (0–100) plus the judge score when available" />
            <CardBody>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radar} outerRadius="72%">
                    <PolarGrid stroke="var(--border)" />
                    <PolarAngleAxis dataKey="axis" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
                    <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                    {sessions.map((s, i) => (
                      <Radar key={s.id} name={s.title.slice(0, 28)} dataKey={`s${i}`} stroke={SERIES[i]} strokeWidth={2} fill={SERIES[i]} fillOpacity={0.12} dot={{ r: 3 }} />
                    ))}
                    <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--foreground)' }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
      <Card className="mt-4">
        <CardHeader title="Tool-call sequences" description="Each square is one tool call, in order, coloured by ACP tool kind. A red outline marks a failure. Long same-coloured runs usually mean loops." />
        <CardBody className="space-y-4">
          {sessions.map((s, i) => {
            const tools = toolEvents(s);
            return (
              <div key={s.id}>
                <div className="mb-1.5 flex items-center gap-2 text-xs">
                  <span className="size-2.5 rounded-full" style={{ background: SERIES[i] }} />
                  <span className="truncate font-medium">{s.title}</span>
                  <span className="text-muted-foreground">{tools.length} calls</span>
                </div>
                <div className="flex flex-wrap gap-[3px]">
                  {tools.map((t) => (
                    <Tip key={t.id} content={`${t.title ?? t.name} · ${t.status}`}>
                      <span className={cn('size-3 rounded-[3px]', t.status === 'failed' && 'ring-2 ring-critical ring-offset-1 ring-offset-card')} style={{ background: KIND_META[t.kind]?.color }} />
                    </Tip>
                  ))}
                </div>
                <KindBar counts={metrics[i].toolsByKind} className="mt-2 max-w-md" />
              </div>
            );
          })}
          <div className="flex flex-wrap gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
            {(['read', 'search', 'edit', 'execute', 'fetch', 'think', 'other'] as const).map((k) => (
              <span key={k} className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-[3px]" style={{ background: KIND_META[k].color }} />
                {k}
              </span>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function Picker({ all, ids }: { all: Session[]; ids: string[] }) {
  const [pick, setPick] = React.useState('');
  const options = all.filter((s) => !ids.includes(s.id));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <NativeSelect value={pick} onChange={(e) => setPick(e.target.value)} className="max-w-md flex-1" aria-label="Add session">
        <option value="">Add a session to compare…</option>
        {options.map((s) => (
          <option key={s.id} value={s.id}>
            {s.title.slice(0, 80)} · {s.meta.project ?? s.agent}
          </option>
        ))}
      </NativeSelect>
      <Button
        size="sm"
        variant="outline"
        disabled={!pick || ids.length >= 4}
        onClick={() => {
          useStore.getState().toggleCompare(pick);
          setPick('');
        }}
      >
        <Plus /> Add
      </Button>
      <span className="text-xs text-muted-foreground">{ids.length}/4 selected</span>
    </div>
  );
}
