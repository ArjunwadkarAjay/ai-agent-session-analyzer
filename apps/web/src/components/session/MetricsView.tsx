import * as React from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Clock, Coins, Hash, Wrench, AlertTriangle, RefreshCw, UserX, FileCode2, FlaskConical, Database } from 'lucide-react';
import { fmtCost, fmtDuration, fmtTokens, fmtPct, llmEvents, type Session, type SessionMetrics, type ToolKind } from '@asa/core';
import { Card, CardBody, CardHeader, Progress, Badge } from '@/components/ui/primitives';
import { StatTile, KIND_META, KindBar, scoreTone } from '@/components/bits';
import { Segmented } from '@/components/ui/overlay';

export const SCORE_HELP: Record<string, string> = {
  reliability: 'Penalises failed tool calls, API errors, retry chains and repeated identical calls (loops).',
  efficiency: 'Rewards cache hits; penalises loops, heavy edit churn on one file, very long tool chains per prompt and compactions.',
  process: 'Rewards reading before editing (TRAJEVAL), verifying with tests/builds after the last edit, and keeping a plan.',
  autonomy: 'Penalises user corrections, interruptions and denied tool permissions: how much steering the agent needed.',
};

export function ScoreBars({ m }: { m: SessionMetrics }) {
  return (
    <div className="space-y-3">
      {(['reliability', 'efficiency', 'process', 'autonomy'] as const).map((k) => (
        <div key={k}>
          <div className="mb-1 flex items-baseline justify-between text-sm">
            <span className="font-medium capitalize">{k}</span>
            <span className="font-semibold tabular-nums">{m.scores[k]}</span>
          </div>
          <Progress value={m.scores[k]} tone={scoreTone(m.scores[k])} />
          <p className="mt-1 text-[11px] text-muted-foreground">{SCORE_HELP[k]}</p>
        </div>
      ))}
    </div>
  );
}

export function MetricsView({ session, m, onOpen }: { session: Session; m: SessionMetrics; onOpen: (id: string) => void }) {
  const [tokMode, setTokMode] = React.useState<'output' | 'context'>('context');
  const calls = React.useMemo(
    () =>
      llmEvents(session).map((l, i) => ({
        i: i + 1,
        id: l.id,
        uncached: l.usage?.input ?? 0,
        cacheRead: l.usage?.cacheRead ?? 0,
        cacheWrite: l.usage?.cacheWrite ?? 0,
        output: l.usage?.output ?? 0,
      })),
    [session],
  );
  const tools = Object.entries(m.toolsByName).sort((a, b) => b[1].calls - a[1].calls);
  const stageEntries = Object.entries(m.stages) as [string, number][];

  return (
    <div className="scroll-thin h-full overflow-y-auto p-4 sm:p-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <StatTile label="Duration" icon={<Clock />} value={fmtDuration(m.durationMs)} sub={`active ${fmtDuration(m.activeMs)}`} hint="Active time excludes idle gaps longer than 5 minutes." />
        <StatTile label="Tokens" icon={<Hash />} value={fmtTokens(m.totalTokens)} sub={`${fmtPct(m.cacheHitRatio)} cache hit`} />
        <StatTile label="Cost" icon={<Coins />} value={fmtCost(m.cost)} sub={m.costSource} hint="Estimated costs use the editable price table in Settings." />
        <StatTile label="Tool calls" icon={<Wrench />} value={m.toolCalls} sub={`${m.toolErrors} failed · ${m.toolDenied} denied`} />
        <StatTile label="Files edited" icon={<FileCode2 />} value={m.filesEdited.length} sub={`${m.filesRead.length} read`} />
        <StatTile label="Tests / builds" icon={<FlaskConical />} value={`${m.testRuns} / ${m.buildRuns}`} sub={m.verifiedAfterLastEdit ? 'verified after last edit' : 'not verified after last edit'} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title={`Quality score · ${m.scores.overall}/100`} description="Deterministic heuristics; weights are editable in Settings" />
          <CardBody>
            <ScoreBars m={m} />
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader
            title="Tokens per model call"
            description={tokMode === 'context' ? 'Input side, split into uncached, cache read and cache write' : 'Output tokens per call'}
            action={<Segmented value={tokMode} onChange={setTokMode} options={[{ value: 'context', label: 'Input' }, { value: 'output', label: 'Output' }]} />}
          />
          <CardBody>
            {calls.length ? (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={calls} margin={{ top: 4, right: 4, left: -12, bottom: 0 }} onClick={(e: any) => e?.activePayload?.[0] && onOpen(e.activePayload[0].payload.id)}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="i" tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={false} />
                    <YAxis tickFormatter={(v) => fmtTokens(v)} tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={false} width={44} />
                    <Tooltip cursor={{ fill: 'var(--muted)' }} contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--foreground)' }} formatter={(v: any, n: any) => [fmtTokens(Number(v)), n]} labelFormatter={(l) => `Call #${l}`} />
                    {tokMode === 'context' ? (
                      <>
                        <Bar dataKey="cacheRead" name="cache read" stackId="a" fill="var(--k-read)" stroke="var(--card)" strokeWidth={1} />
                        <Bar dataKey="cacheWrite" name="cache write" stackId="a" fill="var(--k-edit)" stroke="var(--card)" strokeWidth={1} />
                        <Bar dataKey="uncached" name="uncached" stackId="a" fill="var(--k-execute)" radius={[4, 4, 0, 0]} stroke="var(--card)" strokeWidth={1} />
                      </>
                    ) : (
                      <Bar dataKey="output" name="output" fill="var(--k-read)" radius={[4, 4, 0, 0]} />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No token usage recorded.</p>
            )}
            {tokMode === 'context' && calls.length > 0 && (
              <div className="mt-2 flex gap-4 text-xs text-muted-foreground" aria-label="Legend">
                <span className="inline-flex items-center gap-1"><span className="h-2 w-3 rounded-sm bg-[var(--k-read)]" />cache read</span>
                <span className="inline-flex items-center gap-1"><span className="h-2 w-3 rounded-sm bg-[var(--k-edit)]" />cache write</span>
                <span className="inline-flex items-center gap-1"><span className="h-2 w-3 rounded-sm bg-[var(--k-execute)]" />uncached</span>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Stage mix" description="Share of tool calls by stage (TRAJEVAL: search → read → edit → execute)" />
          <CardBody className="space-y-2">
            <KindBar counts={m.toolsByKind} height={10} />
            {stageEntries.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between text-sm">
                <span className="capitalize">{k}</span>
                <span className="tabular-nums text-muted-foreground">{fmtPct(v)}</span>
              </div>
            ))}
            <div className="border-t border-border pt-2 text-xs text-muted-foreground">
              Read-before-edit: <b className="text-foreground">{fmtPct(m.readBeforeEditRatio)}</b>
              {m.timeToFirstEditMs != null && (
                <>
                  {' '}
                  · first edit after <b className="text-foreground">{fmtDuration(m.timeToFirstEditMs)}</b>
                </>
              )}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Friction & risks" />
          <CardBody className="space-y-2 text-sm">
            <Row icon={<RefreshCw />} label="Repeated-call loops" value={m.loops.length} warn={m.loops.length > 0} />
            <Row icon={<AlertTriangle />} label="Retry chains after failure" value={m.retryChains} warn={m.retryChains > 2} />
            <Row icon={<UserX />} label="User corrections" value={m.corrections} warn={m.corrections > 0} />
            <Row icon={<UserX />} label="Interruptions" value={m.interruptions} warn={m.interruptions > 0} />
            <Row icon={<Database />} label="Context compactions" value={m.compactions} warn={m.compactions > 1} />
            <Row icon={<AlertTriangle />} label="API / system errors" value={m.apiErrors} warn={m.apiErrors > 0} />
            {m.loops.slice(0, 3).map((l) => (
              <button key={l.signature} onClick={() => onOpen(l.eventIds[0])} className="block w-full cursor-pointer truncate rounded-md bg-warning-bg px-2 py-1 text-left font-mono text-[11px] text-warning hover:underline" title={l.signature}>
                {l.count}× {l.signature.slice(0, 90)}
              </button>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Edit churn" description="Files edited most often" />
          <CardBody>
            {m.editChurn.length ? (
              <ul className="space-y-1.5">
                {m.editChurn.slice(0, 8).map((f) => (
                  <li key={f.path} className="flex items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate font-mono" title={f.path}>
                      {f.path.split('/').slice(-2).join('/')}
                    </span>
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-[var(--k-edit)]" style={{ width: `${Math.min(100, (f.edits / (m.editChurn[0].edits || 1)) * 100)}%` }} />
                    </div>
                    <span className="w-5 text-right tabular-nums">{f.edits}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No edits.</p>
            )}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Tools" description="Calls and failures per tool" />
        <CardBody>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-1.5 font-semibold">Tool</th>
                  <th className="py-1.5 font-semibold">Kind</th>
                  <th className="py-1.5 text-right font-semibold">Calls</th>
                  <th className="py-1.5 text-right font-semibold">Failed</th>
                  <th className="py-1.5 text-right font-semibold">Error rate</th>
                </tr>
              </thead>
              <tbody>
                {tools.map(([name, t]) => (
                  <tr key={name} className="border-b border-border/60">
                    <td className="py-1.5 font-mono text-xs">{name}</td>
                    <td className="py-1.5">
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <span className="size-2 rounded-[3px]" style={{ background: KIND_META[t.kind as ToolKind]?.color }} />
                        {t.kind}
                      </span>
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{t.calls}</td>
                    <td className="py-1.5 text-right tabular-nums">{t.errors || '–'}</td>
                    <td className="py-1.5 text-right">{t.errors ? <Badge variant={t.errors / t.calls > 0.3 ? 'critical' : 'warning'}>{fmtPct(t.errors / t.calls)}</Badge> : <span className="text-muted-foreground">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function Row({ icon, label, value, warn }: { icon: React.ReactNode; label: string; value: number; warn?: boolean }) {
  return (
    <div className="flex items-center gap-2 [&_svg]:size-3.5 [&_svg]:text-muted-foreground">
      {icon}
      <span className="flex-1">{label}</span>
      <span className={warn ? 'font-semibold text-warning' : 'tabular-nums text-muted-foreground'}>{value}</span>
    </div>
  );
}
