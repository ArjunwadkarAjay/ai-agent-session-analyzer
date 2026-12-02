import * as React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import { LayoutDashboard, Coins, Hash, Wrench, Gauge, Clock, Lightbulb, AlertTriangle, Terminal, FolderOpen } from 'lucide-react';
import { aggregate, type AgentId, type ToolKind } from '@asa/core';
import { useStore, useSessionList, getMetrics } from '@/lib/store';
import { Button, Card, CardBody, CardHeader, EmptyState, PageHeader, Badge } from '@/components/ui/primitives';
import { Segmented } from '@/components/ui/overlay';
import { StatTile, AGENT_META, AgentIcon, KIND_META, ScorePill, kindLabel } from '@/components/bits';
import { tooltipStyle, axisTick } from '@/components/session/MetricsView';
import { useFormat } from '@/i18n';
import { useAssistantContext } from '@/lib/assistant';

export default function DashboardPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const nav = useNavigate();
  const sessions = useSessionList();
  useAssistantContext(sessions.length ? { kind: 'dashboard' } : null);
  const version = useStore((s) => s.metricsVersion);
  const [metric, setMetric] = React.useState<'sessions' | 'tokens' | 'cost' | 'score'>('sessions');
  const agg = React.useMemo(() => aggregate(sessions, new Map(sessions.map((s) => [s.id, getMetrics(s)]))), [sessions, version]);
  const worst = React.useMemo(
    () =>
      sessions
        .map((s) => ({ s, m: getMetrics(s) }))
        .sort((a, b) => a.m.scores.overall - b.m.scores.overall)
        .slice(0, 5),
    [sessions, version],
  );

  if (!sessions.length)
    return (
      <EmptyState
        icon={<LayoutDashboard />}
        title={t('dashboard.emptyTitle')}
        description={t('dashboard.emptyBody')}
        action={
          <Button onClick={() => nav('/sources')}>
            <FolderOpen /> {t('start.connect')}
          </Button>
        }
      />
    );

  const kindData = (Object.entries(agg.toolKinds) as [ToolKind, number][])
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => ({ kind: kindLabel(k), calls: v, fill: KIND_META[k]?.color }));
  const fmtMetric = (v: number) => (metric === 'cost' ? f.cost(v) : metric === 'tokens' ? f.tokens(v) : String(v));
  const metricLabel = { sessions: t('dashboard.metricSessions'), tokens: t('dashboard.metricTokens'), cost: t('dashboard.metricCost'), score: t('dashboard.metricScore') }[metric];

  return (
    <div>
      <PageHeader
        title={t('dashboard.title')}
        description={t('dashboard.desc', { sessions: agg.sessions, agents: Object.keys(agg.byAgent).length })}
        actions={
          <Button onClick={() => nav('/lab?job=recommend-skills')}>
            <Lightbulb /> {t('dashboard.recommend')}
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatTile label={t('dashboard.avgQuality')} icon={<Gauge />} value={agg.avgScore} sub={t('dashboard.heuristic')} />
        <StatTile label={t('dashboard.activeTime')} icon={<Clock />} value={f.duration(agg.totals.durationMs)} sub={t('dashboard.prompts', { count: agg.totals.prompts })} />
        <StatTile label={t('dashboard.tokens')} icon={<Hash />} value={f.tokens(agg.totals.tokens)} />
        <StatTile label={t('dashboard.cost')} icon={<Coins />} value={f.cost(agg.totals.cost)} sub={t('dashboard.costSub')} />
        <StatTile label={t('dashboard.toolCalls')} icon={<Wrench />} value={f.num(agg.totals.toolCalls)} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title={t('dashboard.activity')}
            description={t('dashboard.daily')}
            action={
              <Segmented
                value={metric}
                onChange={setMetric}
                options={[
                  { value: 'sessions', label: t('dashboard.metricSessions') },
                  { value: 'tokens', label: t('dashboard.metricTokens') },
                  { value: 'cost', label: t('dashboard.metricCost') },
                  { value: 'score', label: t('dashboard.metricScore') },
                ]}
              />
            }
          />
          <CardBody>
            <div className="ltr h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={agg.daily} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="fillA" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.18} />
                      <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="day" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(d) => d.slice(5)} />
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} width={48} tickFormatter={fmtMetric} domain={metric === 'score' ? [0, 100] : undefined} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [fmtMetric(Number(v)), metricLabel]} cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: 3 }} />
                  <Area type="monotone" dataKey={metric} stroke="var(--chart-1)" strokeWidth={2} fill="url(#fillA)" connectNulls dot={{ r: 3, fill: 'var(--chart-1)', stroke: 'var(--card)', strokeWidth: 2 }} activeDot={{ r: 5 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t('dashboard.byKind')} />
          <CardBody>
            <div className="ltr h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={kindData} layout="vertical" margin={{ top: 0, right: 16, left: 4, bottom: 0 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="kind" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={false} width={60} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--muted)' }} />
                  <Bar dataKey="calls" radius={[0, 4, 4, 0]} barSize={14} label={{ position: 'right', fontSize: 10, fill: 'var(--muted-foreground)' }}>
                    {kindData.map((d) => (
                      <Cell key={d.kind} fill={d.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title={t('dashboard.byAgent')} />
          <CardBody className="space-y-2">
            {Object.entries(agg.byAgent).map(([a, n]) => (
              <div key={a} className="flex items-center gap-2.5 text-sm">
                <AgentIcon agent={a as AgentId} size="sm" />
                <span className="flex-1">{AGENT_META[a as AgentId].name}</span>
                <span className="tabular-nums text-muted-foreground">{n}</span>
              </div>
            ))}
            <div className="border-t border-border pt-3 text-xs font-medium text-muted-foreground">{t('dashboard.topProjects')}</div>
            {agg.byProject.slice(0, 6).map((p) => (
              <div key={p.project} className="flex items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate">{p.project}</span>
                <span className="text-muted-foreground">{t('dashboard.sess', { count: p.sessions })}</span>
                <span className="w-16 text-end tabular-nums">{f.cost(p.cost)}</span>
              </div>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t('dashboard.errorTools')} description={t('dashboard.errorToolsDesc')} />
          <CardBody>
            {agg.errorProneTools.length ? (
              <ul className="space-y-2">
                {agg.errorProneTools.slice(0, 8).map((tl) => (
                  <li key={tl.name} className="flex items-center gap-2 text-xs">
                    <AlertTriangle className="size-3.5 text-warning" />
                    <span className="ltr min-w-0 flex-1 truncate text-start font-mono">{tl.name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {tl.errors}/{tl.calls}
                    </span>
                    <Badge variant={tl.rate > 0.3 ? 'critical' : 'warning'}>{f.pct(tl.rate)}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t('dashboard.noFailures')}</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t('dashboard.attention')} description={t('dashboard.attentionDesc')} />
          <CardBody>
            <ul className="-mx-1.5 space-y-0.5">
              {worst.map(({ s, m }) => (
                <li key={s.id}>
                  <Link to={`/sessions/${encodeURIComponent(s.id)}`} className="flex items-center gap-2 rounded-ui-sm px-1.5 py-1 text-xs transition-colors hover:bg-muted">
                    <AgentIcon agent={s.agent} size="sm" dot={false} />
                    <span className="auto-dir min-w-0 flex-1 truncate">{s.title}</span>
                    <ScorePill value={m.scores.overall} />
                  </Link>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('dashboard.workflows')} description={t('dashboard.workflowsDesc')} />
          <CardBody>
            {agg.patterns.length ? (
              <ul className="divide-y divide-border">
                {agg.patterns.slice(0, 14).map((p) => (
                  <li key={p.kind + p.key} className="flex items-center gap-2 py-2 text-xs">
                    <Badge variant="outline">{p.kind}</Badge>
                    <span className="ltr min-w-0 flex-1 truncate text-start font-mono" title={p.example ?? p.key}>
                      {p.key}
                    </span>
                    <span className="text-muted-foreground">{t('dashboard.inSessions', { count: p.sessions.length, times: p.count })}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t('dashboard.noPatterns')}</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title={t('dashboard.candidates')}
            description={t('dashboard.candidatesDesc')}
            action={
              <Button size="xs" variant="outline" onClick={() => nav('/lab?job=recommend-skills')}>
                <Terminal /> {t('dashboard.refine')}
              </Button>
            }
          />
          <CardBody>
            {agg.candidates.length ? (
              <ul className="space-y-2">
                {agg.candidates.map((c) => (
                  <li key={c.name} className="rounded-ui border border-border p-3">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <Lightbulb className="size-3.5 text-warning" />
                      <span className="ltr font-mono">{c.name}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{c.why}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t('dashboard.noCandidates')}</p>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
