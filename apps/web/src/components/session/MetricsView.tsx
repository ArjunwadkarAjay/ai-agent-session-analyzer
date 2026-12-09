import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Clock, Coins, Hash, Wrench, AlertTriangle, RefreshCw, UserX, FileCode2, FlaskConical, Database, Hand } from 'lucide-react';
import { llmEvents, type Session, type SessionMetrics, type ToolKind } from '@asa/core';
import { Card, CardBody, CardHeader, Progress, Badge } from '@/components/ui/primitives';
import { StatTile, KindBar, KindDot, kindLabel, scoreTone, useLabels } from '@/components/bits';
import { Segmented } from '@/components/ui/overlay';
import { useFormat } from '@/i18n';

export const tooltipStyle = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--foreground)', boxShadow: 'var(--shadow-md)' };
export const axisTick = { fontSize: 10, fill: 'var(--muted-foreground)' };

export function ScoreBars({ m }: { m: SessionMetrics }) {
  const { t } = useTranslation();
  const L = useLabels();
  return (
    <div className="space-y-4">
      {(['reliability', 'efficiency', 'process', 'autonomy'] as const).map((k) => (
        <div key={k}>
          <div className="mb-1.5 flex items-baseline justify-between text-sm">
            <span className="font-medium">{L.score(k)}</span>
            <span className="font-semibold tabular-nums">{m.scores[k]}</span>
          </div>
          <Progress value={m.scores[k]} tone={scoreTone(m.scores[k])} />
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{t(`metrics.scoreHelp.${k}`)}</p>
        </div>
      ))}
    </div>
  );
}

function Row({ icon, label, value, warn }: { icon: React.ReactNode; label: string; value: number; warn?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-0.5 [&_svg]:size-3.5 [&_svg]:text-muted-foreground">
      {icon}
      <span className="flex-1">{label}</span>
      <span className={warn ? 'font-semibold tabular-nums text-warning' : 'tabular-nums text-muted-foreground'}>{value}</span>
    </div>
  );
}

export function MetricsView({ session, m, onOpen }: { session: Session; m: SessionMetrics; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const [tokMode, setTokMode] = React.useState<'context' | 'output'>('context');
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
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label={t('metrics.duration')} icon={<Clock />} value={f.duration(m.durationMs)} sub={t('metrics.active', { time: f.duration(m.activeMs) })} hint={t('metrics.activeHint')} />
        <StatTile label={t('metrics.tokens')} icon={<Hash />} value={f.tokens(m.totalTokens)} sub={t('metrics.cacheHit', { pct: f.pct(m.cacheHitRatio) })} />
        <StatTile label={t('metrics.cost')} icon={<Coins />} value={f.cost(m.cost)} sub={m.costSource === 'estimated' ? t('common.estimated') : m.costSource === 'reported' ? t('common.reported') : m.costSource} hint={t('metrics.costHint')} />
        <StatTile label={t('metrics.toolCalls')} icon={<Wrench />} value={m.toolCalls} sub={`${t('common.failedCount', { count: m.toolErrors })} · ${t('common.deniedCount', { count: m.toolDenied })}`} />
        <StatTile label={t('metrics.filesEdited')} icon={<FileCode2 />} value={m.filesEdited.length} sub={t('metrics.filesRead', { count: m.filesRead.length })} />
        <StatTile label={t('metrics.tests')} icon={<FlaskConical />} value={`${m.testRuns} / ${m.buildRuns}`} sub={m.verifiedAfterLastEdit ? t('metrics.verified') : t('metrics.notVerified')} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title={t('metrics.quality', { score: m.scores.overall })} description={t('metrics.qualityDesc')} />
          <CardBody>
            <ScoreBars m={m} />
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader
            title={t('metrics.tokensPerCall')}
            description={tokMode === 'context' ? t('metrics.inputDesc') : t('metrics.outputDesc')}
            action={<Segmented value={tokMode} onChange={setTokMode} options={[{ value: 'context', label: t('metrics.inputTab') }, { value: 'output', label: t('metrics.outputTab') }]} />}
          />
          <CardBody>
            {calls.length ? (
              <div className="ltr h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={calls} margin={{ top: 4, right: 4, left: -12, bottom: 0 }} onClick={(e: any) => e?.activePayload?.[0] && onOpen(e.activePayload[0].payload.id)}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="i" tick={axisTick} tickLine={false} axisLine={false} />
                    <YAxis tickFormatter={(v) => f.tokens(v)} tick={axisTick} tickLine={false} axisLine={false} width={44} />
                    <Tooltip cursor={{ fill: 'var(--muted)' }} contentStyle={tooltipStyle} formatter={(v: any, n: any) => [f.tokens(Number(v)), n]} labelFormatter={(l) => t('metrics.callN', { n: l })} />
                    {tokMode === 'context' ? (
                      <>
                        <Bar dataKey="cacheRead" name={t('metrics.cacheRead')} stackId="a" fill="var(--k-read)" stroke="var(--card)" strokeWidth={1} />
                        <Bar dataKey="cacheWrite" name={t('metrics.cacheWrite')} stackId="a" fill="var(--k-edit)" stroke="var(--card)" strokeWidth={1} />
                        <Bar dataKey="uncached" name={t('metrics.uncached')} stackId="a" fill="var(--k-execute)" radius={[4, 4, 0, 0]} stroke="var(--card)" strokeWidth={1} />
                      </>
                    ) : (
                      <Bar dataKey="output" name={t('metrics.output')} fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t('metrics.noUsage')}</p>
            )}
            {tokMode === 'context' && calls.length > 0 && (
              <div className="mt-2 flex gap-4 text-xs text-muted-foreground" aria-label={t('a11y.legend')}>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-3 rounded-sm bg-[var(--k-read)]" />
                  {t('metrics.cacheRead')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-3 rounded-sm bg-[var(--k-edit)]" />
                  {t('metrics.cacheWrite')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-3 rounded-sm bg-[var(--k-execute)]" />
                  {t('metrics.uncached')}
                </span>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title={t('metrics.stageMix')} description={t('metrics.stageMixDesc')} />
          <CardBody className="space-y-2">
            <KindBar counts={m.toolsByKind} height={8} />
            {stageEntries.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between text-sm">
                <span>{t(`metrics.stages.${k}`)}</span>
                <span className="tabular-nums text-muted-foreground">{f.pct(v)}</span>
              </div>
            ))}
            <div className="border-t border-border pt-2 text-xs text-muted-foreground">
              {t('metrics.readBeforeEdit')}: <b className="text-foreground">{f.pct(m.readBeforeEditRatio)}</b>
              {m.timeToFirstEditMs != null && <> · {t('metrics.firstEdit', { time: f.duration(m.timeToFirstEditMs) })}</>}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t('metrics.friction')} />
          <CardBody className="space-y-1.5 text-sm">
            <Row icon={<RefreshCw />} label={t('metrics.loops')} value={m.loops.length} warn={m.loops.length > 0} />
            <Row icon={<AlertTriangle />} label={t('metrics.retries')} value={m.retryChains} warn={m.retryChains > 2} />
            <Row icon={<UserX />} label={t('metrics.corrections')} value={m.corrections} warn={m.corrections > 0} />
            <Row icon={<Hand />} label={t('metrics.interruptions')} value={m.interruptions} warn={m.interruptions > 0} />
            <Row icon={<Database />} label={t('metrics.compactions')} value={m.compactions} warn={m.compactions > 1} />
            <Row icon={<AlertTriangle />} label={t('metrics.apiErrors')} value={m.apiErrors} warn={m.apiErrors > 0} />
            <Row icon={<FlaskConical />} label={t('metrics.unverifiedClaims')} value={m.unverifiedClaims.length} warn={m.unverifiedClaims.length > 0} />
            {/* "Tests pass" said by the agent, checked against the commands it actually ran. */}
            {m.unverifiedClaims.slice(0, 3).map((c) => (
              <div key={`${c.eventId}-${c.claim}`} className="space-y-1">
                <button onClick={() => onOpen(c.eventId)} className="block w-full cursor-pointer truncate rounded-ui-sm bg-warning-bg px-2 py-1 text-start text-[11px] text-warning hover:underline" title={c.text}>
                  {t(c.kind === 'never_ran' ? 'metrics.claimNeverRan' : c.kind === 'last_run_failed' ? 'metrics.claimLastRunFailed' : 'metrics.claimStale', { claim: t(c.claim === 'tests' ? 'metrics.claimTests' : 'metrics.claimBuild') })}
                </button>
                {c.evidenceEventId && (
                  <div className="flex gap-3 ps-2 text-[11px]">
                    <button type="button" onClick={() => onOpen(c.evidenceEventId!)} className="cursor-pointer text-primary hover:underline">{t('metrics.claimRun')}</button>
                  </div>
                )}
              </div>
            ))}
            {m.loops.slice(0, 3).map((l) => (
              <div key={l.signature} className="space-y-1">
                <button onClick={() => onOpen(l.eventIds[0])} className="ltr block w-full cursor-pointer truncate rounded-ui-sm bg-warning-bg px-2 py-1 text-start font-mono text-[11px] text-warning hover:underline" title={l.signature}>
                  {l.count}× {l.signature.slice(0, 90)}
                </button>
                {/* Jump to the ends of the loop and to the call that changed a file, to see which step mattered. */}
                <div className="flex gap-3 ps-2 text-[11px]">
                  {l.editEventIds[0] && (
                    <button type="button" onClick={() => onOpen(l.editEventIds[0])} className="cursor-pointer text-primary hover:underline">{t('metrics.loopEdit')}</button>
                  )}
                  <button type="button" onClick={() => onOpen(l.eventIds[l.eventIds.length - 1])} className="cursor-pointer text-primary hover:underline">{t('metrics.loopLast')}</button>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t('metrics.churn')} description={t('metrics.churnDesc')} />
          <CardBody>
            {m.editChurn.length ? (
              <ul className="space-y-2">
                {m.editChurn.slice(0, 8).map((x) => (
                  <li key={x.path} className="flex items-center gap-2 text-xs">
                    <span className="ltr min-w-0 flex-1 truncate text-start font-mono" title={x.path}>
                      {x.path.split('/').slice(-2).join('/')}
                    </span>
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-[var(--k-edit)]" style={{ width: `${Math.min(100, (x.edits / (m.editChurn[0].edits || 1)) * 100)}%` }} />
                    </div>
                    <span className="w-5 text-end tabular-nums">{x.edits}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t('metrics.noEdits')}</p>
            )}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title={t('metrics.tools')} description={t('metrics.toolsDesc')} />
        <CardBody>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-start text-xs text-muted-foreground">
                  <th className="py-2 text-start font-medium">{t('metrics.colTool')}</th>
                  <th className="py-2 text-start font-medium">{t('metrics.colKind')}</th>
                  <th className="py-2 text-end font-medium">{t('metrics.colCalls')}</th>
                  <th className="py-2 text-end font-medium">{t('metrics.colFailed')}</th>
                  <th className="py-2 text-end font-medium">{t('metrics.colRate')}</th>
                </tr>
              </thead>
              <tbody>
                {tools.map(([name, tl]) => (
                  <tr key={name} className="border-b border-border/60 transition-colors hover:bg-muted/40">
                    <td className="ltr py-2 text-start font-mono text-xs">{name}</td>
                    <td className="py-2">
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <KindDot kind={tl.kind as ToolKind} />
                        {kindLabel(tl.kind as ToolKind)}
                      </span>
                    </td>
                    <td className="py-2 text-end tabular-nums">{tl.calls}</td>
                    <td className="py-2 text-end tabular-nums">{tl.errors || '–'}</td>
                    <td className="py-2 text-end">{tl.errors ? <Badge variant={tl.errors / tl.calls > 0.3 ? 'critical' : 'warning'}>{f.pct(tl.errors / tl.calls)}</Badge> : <span className="text-muted-foreground">–</span>}</td>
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
