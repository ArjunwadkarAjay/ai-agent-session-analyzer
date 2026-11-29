import * as React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import { LayoutDashboard, Coins, Hash, Wrench, Gauge, Clock, Lightbulb, AlertTriangle, Terminal, FolderOpen } from 'lucide-react';
import { aggregate, fmtCost, fmtDuration, fmtTokens, fmtPct, type AgentId, type ToolKind } from '@asa/core';
import { useStore, useSessionList, getMetrics } from '@/lib/store';
import { Button, Card, CardBody, CardHeader, EmptyState, PageHeader, Badge } from '@/components/ui/primitives';
import { Segmented } from '@/components/ui/overlay';
import { StatTile, AGENT_META, AgentIcon, KIND_META, ScorePill } from '@/components/bits';

const tooltipStyle = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--foreground)' };

export default function DashboardPage() {
  const nav = useNavigate();
  const sessions = useSessionList();
  const version = useStore((s) => s.metricsVersion);
  const [metric, setMetric] = React.useState<'sessions' | 'tokens' | 'cost' | 'score'>('sessions');
  const agg = React.useMemo(() => aggregate(sessions, new Map(sessions.map((s) => [s.id, getMetrics(s)]))), [sessions, version]);
  const worst = React.useMemo(() => sessions.map((s) => ({ s, m: getMetrics(s) })).sort((a, b) => a.m.scores.overall - b.m.scores.overall).slice(0, 5), [sessions, version]);

  if (!sessions.length) return <EmptyState icon={<LayoutDashboard />} title="Nothing to analyse yet" description="Load sessions to see trends across all of your agents." action={<Button onClick={() => nav('/')}><FolderOpen /> Connect agents</Button>} />;

  const kindData = (Object.entries(agg.toolKinds) as [ToolKind, number][]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ kind: k, calls: v, fill: KIND_META[k]?.color }));
  const fmtMetric = (v: number) => (metric === 'cost' ? fmtCost(v) : metric === 'tokens' ? fmtTokens(v) : String(v));

  return (
    <div>
      <PageHeader title="Dashboard" description={`Patterns across ${agg.sessions} sessions from ${Object.keys(agg.byAgent).length} agent(s).`} actions={<Button onClick={() => nav('/lab?job=recommend-skills')}><Lightbulb /> Recommend skills</Button>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatTile label="Avg quality" icon={<Gauge />} value={agg.avgScore} sub="heuristic, 0–100" />
        <StatTile label="Active time" icon={<Clock />} value={fmtDuration(agg.totals.durationMs)} sub={`${agg.totals.prompts} prompts`} />
        <StatTile label="Tokens" icon={<Hash />} value={fmtTokens(agg.totals.tokens)} />
        <StatTile label="Cost" icon={<Coins />} value={fmtCost(agg.totals.cost)} sub="reported + estimated" />
        <StatTile label="Tool calls" icon={<Wrench />} value={agg.totals.toolCalls.toLocaleString()} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Activity over time" description="Daily totals" action={<Segmented value={metric} onChange={setMetric} options={[{ value: 'sessions', label: 'Sessions' }, { value: 'tokens', label: 'Tokens' }, { value: 'cost', label: 'Cost' }, { value: 'score', label: 'Score' }]} />} />
          <CardBody>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={agg.daily} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="fillA" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--k-read)" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="var(--k-read)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={false} tickFormatter={(d) => d.slice(5)} />
                  <YAxis tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={false} width={48} tickFormatter={fmtMetric} domain={metric === 'score' ? [0, 100] : undefined} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [fmtMetric(Number(v)), metric]} cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: 3 }} />
                  <Area type="monotone" dataKey={metric} stroke="var(--k-read)" strokeWidth={2} fill="url(#fillA)" dot={{ r: 3, fill: 'var(--k-read)', stroke: 'var(--card)', strokeWidth: 2 }} activeDot={{ r: 5 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Tool calls by kind" description="ACP tool kinds" />
          <CardBody>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={kindData} layout="vertical" margin={{ top: 0, right: 12, left: 4, bottom: 0 }}>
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
          <CardHeader title="By agent" />
          <CardBody className="space-y-2">
            {Object.entries(agg.byAgent).map(([a, n]) => (
              <div key={a} className="flex items-center gap-2 text-sm">
                <AgentIcon agent={a as AgentId} size="sm" />
                <span className="flex-1">{AGENT_META[a as AgentId].name}</span>
                <span className="tabular-nums text-muted-foreground">{n}</span>
              </div>
            ))}
            <div className="border-t border-border pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Top projects by cost</div>
            {agg.byProject.slice(0, 6).map((p) => (
              <div key={p.project} className="flex items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate">{p.project}</span>
                <span className="text-muted-foreground">{p.sessions} sess.</span>
                <span className="w-14 text-right tabular-nums">{fmtCost(p.cost)}</span>
              </div>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Error-prone tools" description="Most failures across all sessions" />
          <CardBody>
            {agg.errorProneTools.length ? (
              <ul className="space-y-1.5">
                {agg.errorProneTools.slice(0, 8).map((t) => (
                  <li key={t.name} className="flex items-center gap-2 text-xs">
                    <AlertTriangle className="size-3.5 text-warning" />
                    <span className="min-w-0 flex-1 truncate font-mono">{t.name}</span>
                    <span className="text-muted-foreground">
                      {t.errors}/{t.calls}
                    </span>
                    <Badge variant={t.rate > 0.3 ? 'critical' : 'warning'}>{fmtPct(t.rate)}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No tool failures 🎉</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Needs attention" description="Lowest-scoring sessions" />
          <CardBody>
            <ul className="space-y-1.5">
              {worst.map(({ s, m }) => (
                <li key={s.id}>
                  <Link to={`/sessions/${encodeURIComponent(s.id)}`} className="flex items-center gap-2 rounded-md px-1 py-0.5 text-xs hover:bg-muted">
                    <AgentIcon agent={s.agent} size="sm" />
                    <span className="min-w-0 flex-1 truncate">{s.title}</span>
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
          <CardHeader title="Repeated workflows" description="Commands, prompts and tool sequences seen in several sessions. These are the raw material for skills." />
          <CardBody>
            {agg.patterns.length ? (
              <ul className="divide-y divide-border">
                {agg.patterns.slice(0, 14).map((p) => (
                  <li key={p.kind + p.key} className="flex items-center gap-2 py-1.5 text-xs">
                    <Badge variant="outline">{p.kind}</Badge>
                    <span className="min-w-0 flex-1 truncate font-mono" title={p.example ?? p.key}>
                      {p.key}
                    </span>
                    <span className="text-muted-foreground">
                      {p.sessions.length} sessions · {p.count}×
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Patterns appear once the same command or request shows up in two or more sessions.</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Skill candidates" description="Heuristic suggestions. Run 'Recommend skills' with your agent for full SKILL.md drafts." action={<Button size="xs" variant="outline" onClick={() => nav('/lab?job=recommend-skills')}><Terminal /> Refine with agent</Button>} />
          <CardBody>
            {agg.candidates.length ? (
              <ul className="space-y-2">
                {agg.candidates.map((c) => (
                  <li key={c.name} className="rounded-lg border border-border p-2.5">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <Lightbulb className="size-3.5 text-warning" />
                      <span className="font-mono">{c.name}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{c.why}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Not enough repetition yet. Load more sessions, or ask your agent to analyse them in the Agent Lab.</p>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
