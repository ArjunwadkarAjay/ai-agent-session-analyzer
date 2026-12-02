import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { GitCompare, X, Plus, ArrowUp, ArrowDown, Minus } from 'lucide-react';
import { toolEvents, type Session, type SessionMetrics } from '@asa/core';
import { useStore, getMetrics, useSessionList } from '@/lib/store';
import { Button, Card, CardBody, CardHeader, EmptyState, PageHeader } from '@/components/ui/primitives';
import { NativeSelect, Tip } from '@/components/ui/overlay';
import { AgentIcon, KIND_META, KindBar, ScorePill, kindLabel, useLabels } from '@/components/bits';
import { tooltipStyle } from '@/components/session/MetricsView';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n';
import { useAssistantContext } from '@/lib/assistant';

// categorical slots in fixed order (identity follows position in the comparison)
const SERIES = ['var(--k-read)', 'var(--k-edit)', 'var(--k-execute)', 'var(--k-think)'];

type F = ReturnType<typeof useFormat>;
type Row = { key: string; get: (m: SessionMetrics, s: Session) => number | undefined; fmt: (f: F, v: number) => string; better: 'higher' | 'lower' | 'none'; hint?: string };

const ROWS: Row[] = [
  { key: 'quality', get: (m) => m.scores.overall, fmt: (_, v) => String(v), better: 'higher' },
  { key: 'judge', get: (_, s) => s.evals?.[s.evals.length - 1]?.overall, fmt: (_, v) => String(v), better: 'higher', hint: 'judgeHint' },
  { key: 'duration', get: (m) => m.durationMs, fmt: (f, v) => f.duration(v), better: 'lower' },
  { key: 'active', get: (m) => m.activeMs, fmt: (f, v) => f.duration(v), better: 'lower' },
  { key: 'prompts', get: (m) => m.userPrompts, fmt: (_, v) => String(v), better: 'lower', hint: 'promptsHint' },
  { key: 'llm', get: (m) => m.llmCalls, fmt: (_, v) => String(v), better: 'lower' },
  { key: 'tools', get: (m) => m.toolCalls, fmt: (_, v) => String(v), better: 'lower' },
  { key: 'errorRate', get: (m) => m.errorRate, fmt: (f, v) => f.pct(v), better: 'lower' },
  { key: 'tokens', get: (m) => m.totalTokens, fmt: (f, v) => f.tokens(v), better: 'lower' },
  { key: 'cacheHit', get: (m) => m.cacheHitRatio, fmt: (f, v) => f.pct(v), better: 'higher' },
  { key: 'cost', get: (m) => m.cost, fmt: (f, v) => f.cost(v), better: 'lower' },
  { key: 'filesEdited', get: (m) => m.filesEdited.length, fmt: (_, v) => String(v), better: 'none' },
  { key: 'readBeforeEdit', get: (m) => m.readBeforeEditRatio, fmt: (f, v) => f.pct(v), better: 'higher' },
  { key: 'tests', get: (m) => m.testRuns, fmt: (_, v) => String(v), better: 'none' },
  { key: 'loops', get: (m) => m.loops.length, fmt: (_, v) => String(v), better: 'lower' },
  { key: 'corrections', get: (m) => m.corrections, fmt: (_, v) => String(v), better: 'lower' },
  { key: 'interruptions', get: (m) => m.interruptions, fmt: (_, v) => String(v), better: 'lower' },
  { key: 'compactions', get: (m) => m.compactions, fmt: (_, v) => String(v), better: 'lower' },
];

export default function ComparePage() {
  const { t } = useTranslation();
  const f = useFormat();
  const L = useLabels();
  const nav = useNavigate();
  const ids = useStore((s) => s.compare);
  const sessionsMap = useStore((s) => s.sessions);
  const all = useSessionList();
  const sessions = ids.map((i) => sessionsMap[i]).filter(Boolean);
  const metrics = sessions.map((s) => getMetrics(s));
  useAssistantContext(sessions.length ? { kind: 'sessions', ids: sessions.map((s) => s.id), label: 'compare' } : null);

  if (sessions.length < 2) {
    return (
      <div>
        <PageHeader title={t('compare.title')} description={t('compare.desc')} />
        <Picker all={all} ids={ids} />
        <EmptyState className="mt-6" icon={<GitCompare />} title={t('compare.pick')} description={t('compare.pickBody')} action={<Button onClick={() => nav('/sessions')}>{t('compare.goSessions')}</Button>} />
      </div>
    );
  }

  const axes = ['reliability', 'efficiency', 'process', 'autonomy'] as const;
  const radar: any[] = axes.map((k) => ({ axis: L.score(k), ...Object.fromEntries(sessions.map((s, i) => [`s${i}`, metrics[i].scores[k]])) }));
  if (sessions.some((s) => s.evals?.length)) radar.push({ axis: L.score('judge'), ...Object.fromEntries(sessions.map((s, i) => [`s${i}`, s.evals?.[s.evals.length - 1]?.overall ?? 0])) });

  return (
    <div>
      <PageHeader
        title={t('compare.title')}
        description={t('compare.baseline')}
        actions={
          <Button variant="ghost" size="sm" onClick={() => useStore.getState().setCompare([])}>
            <X /> {t('common.clear')}
          </Button>
        }
      />
      <Picker all={all} ids={ids} />
      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="w-40 px-4 py-3 text-start text-xs font-medium text-muted-foreground">{t('compare.metric')}</th>
                  {sessions.map((s, i) => (
                    <th key={s.id} className="min-w-44 px-3 py-3 text-start align-top">
                      <div className="flex items-start gap-2">
                        <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: SERIES[i] }} />
                        <AgentIcon agent={s.agent} size="sm" dot={false} />
                        <div className="min-w-0">
                          <Link to={`/sessions/${encodeURIComponent(s.id)}`} className="auto-dir line-clamp-2 text-xs font-semibold hover:underline">
                            {s.title}
                          </Link>
                          <div className="truncate text-[11px] font-normal text-muted-foreground">{metrics[i].models[0] ?? ''}</div>
                        </div>
                        <Tip content={t('common.remove')}>
                          <button onClick={() => useStore.getState().toggleCompare(s.id)} className="ms-auto shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={t('common.remove')}>
                            <X className="size-3.5" />
                          </button>
                        </Tip>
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
                    <tr key={r.key} className="border-b border-border/60 transition-colors hover:bg-muted/30">
                      <td className="px-4 py-2 text-muted-foreground">
                        {r.hint ? (
                          <Tip content={t(`compare.rows.${r.hint}`)}>
                            <span className="cursor-help underline decoration-dotted underline-offset-2">{t(`compare.rows.${r.key}`)}</span>
                          </Tip>
                        ) : (
                          t(`compare.rows.${r.key}`)
                        )}
                      </td>
                      {vals.map((v, i) => {
                        const delta = i > 0 && v != null && base != null ? v - base : 0;
                        const good = r.better === 'none' || delta === 0 ? null : delta > 0 === (r.better === 'higher');
                        return (
                          <td key={i} className="px-3 py-2 tabular-nums">
                            <span className="font-medium">{v == null ? '–' : r.key === 'quality' ? <ScorePill value={v} /> : r.fmt(f, v)}</span>
                            {i > 0 && v != null && base != null && delta !== 0 && (
                              <span className={cn('ms-1.5 inline-flex items-center text-[11px]', good === null ? 'text-muted-foreground' : good ? 'text-good' : 'text-critical')}>
                                {good === null ? <Minus className="size-3" /> : delta > 0 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
                                {r.fmt(f, Math.abs(delta))}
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
        <Card className="self-start">
          <CardHeader title={t('compare.profile')} description={t('compare.profileDesc')} />
          <CardBody>
            <div className="ltr h-72">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radar} outerRadius="70%">
                  <PolarGrid stroke="var(--border)" />
                  <PolarAngleAxis dataKey="axis" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                  {sessions.map((s, i) => (
                    <Radar key={s.id} name={s.title.slice(0, 28)} dataKey={`s${i}`} stroke={SERIES[i]} strokeWidth={2} fill={SERIES[i]} fillOpacity={0.1} dot={{ r: 3 }} />
                  ))}
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>
      </div>
      <Card className="mt-4">
        <CardHeader title={t('compare.sequences')} description={t('compare.sequencesDesc')} />
        <CardBody className="space-y-5">
          {sessions.map((s, i) => {
            const tools = toolEvents(s);
            return (
              <div key={s.id}>
                <div className="mb-2 flex items-center gap-2 text-xs">
                  <span className="size-2.5 rounded-full" style={{ background: SERIES[i] }} />
                  <span className="auto-dir truncate font-medium">{s.title}</span>
                  <span className="text-muted-foreground">{t('compare.calls', { count: tools.length })}</span>
                </div>
                <div className="ltr flex flex-wrap gap-[3px]">
                  {tools.map((tl) => (
                    <Tip key={tl.id} content={`${tl.title ?? tl.name} · ${tl.status}`}>
                      <span className={cn('size-3 rounded-[3px] transition-transform hover:scale-125', tl.status === 'failed' && 'ring-2 ring-critical ring-offset-1 ring-offset-card')} style={{ background: KIND_META[tl.kind]?.color }} />
                    </Tip>
                  ))}
                </div>
                <KindBar counts={metrics[i].toolsByKind} className="mt-2 max-w-md" />
              </div>
            );
          })}
          <div className="flex flex-wrap gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
            {(['read', 'search', 'edit', 'execute', 'fetch', 'think', 'other'] as const).map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px]" style={{ background: KIND_META[k].color }} />
                {kindLabel(k)}
              </span>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function Picker({ all, ids }: { all: Session[]; ids: string[] }) {
  const { t } = useTranslation();
  const [pick, setPick] = React.useState('');
  const options = all.filter((s) => !ids.includes(s.id));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <NativeSelect value={pick} onChange={(e) => setPick(e.target.value)} className="max-w-md flex-1" aria-label={t('compare.add')}>
        <option value="">{t('compare.add')}</option>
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
        <Plus /> {t('common.add')}
      </Button>
      <span className="text-xs text-muted-foreground">{t('compare.selected', { n: ids.length })}</span>
    </div>
  );
}
