import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { AlertTriangle, CircleDot, Coins, Eye, FileCode2, FlaskConical, Hash, Pause, Play, Radio, RefreshCw, Repeat, X, ThumbsDown, ThumbsUp, Wrench } from 'lucide-react';
import { sessionReport, type LiveFinding } from '@asa/core';
import { Badge, Button, Callout, Card, CardBody, CardHeader, EmptyState, PageHeader } from '@/components/ui/primitives';
import { NativeSelect } from '@/components/ui/overlay';
import { StatTile } from '@/components/bits';
import { CopyButton } from '@/components/content';
import { useSessionList } from '@/lib/store';
import { bridge, type LiveSessionInfo } from '@/lib/bridge';
import { useConnection } from '@/lib/connection';
import { feedbackSummary, LIVE_AGENTS, saveLiveSession, useLive, type LiveAgentId, type LiveFeedback } from '@/lib/live';
import { useFormat } from '@/i18n';
import { cn } from '@/lib/utils';

const FOLLOW = '__follow__';

/** Live page: follow a running coding-agent session through the bridge. Observe-only. */
export default function LivePage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const status = useConnection((s) => s.status);
  const live = useLive();
  const [agent, setAgent] = React.useState<LiveAgentId>('claude-code');
  const [sessions, setSessions] = React.useState<LiveSessionInfo[]>([]);
  const [project, setProject] = React.useState<string | null>(null);
  const [choice, setChoice] = React.useState(FOLLOW);
  const connected = status === 'connected';
  const supported = connected && bridge.canLive;

  const refresh = React.useCallback(async () => {
    try {
      const r = await bridge.liveSessions(agent);
      setSessions(r.sessions);
      setProject(r.project);
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    }
  }, [agent]);
  React.useEffect(() => {
    if (supported) void refresh();
  }, [supported, refresh]);

  const openEvidence = async (eventId?: string) => {
    const id = await saveLiveSession();
    if (id) nav(`/sessions/${encodeURIComponent(id)}${eventId ? `?ev=${encodeURIComponent(eventId)}` : ''}`);
  };

  if (!connected)
    return (
      <EmptyState
        icon={<Radio />}
        title={t('live.noBridgeTitle')}
        description={t('live.noBridgeBody')}
        action={<Button onClick={() => nav('/lab')}>{t('live.connect')}</Button>}
      />
    );
  if (!supported) return <EmptyState icon={<Radio />} title={t('live.oldBridgeTitle')} description={t('live.oldBridgeBody')} />;

  const watching = live.status === 'watching';
  return (
    <div>
      <PageHeader
        title={t('live.title')}
        description={t('live.desc')}
        align="start"
        actions={
          <div className="flex flex-nowrap items-center gap-2">
            <NativeSelect value={agent} onChange={(e) => { setAgent(e.target.value as LiveAgentId); setChoice(FOLLOW); }} aria-label={t('live.pickAgent')} className="w-44 min-w-0 shrink" disabled={watching}>
              {LIVE_AGENTS.filter((a) => a.id === 'claude-code' || (bridge.info?.protocol ?? 0) >= 5).map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </NativeSelect>
            <NativeSelect value={choice} onChange={(e) => setChoice(e.target.value)} aria-label={t('live.pick')} className="w-64 min-w-0 shrink" disabled={watching}>
              <option value={FOLLOW}>{agent === 'claude-code' && project ? t('live.followProject') : t('live.followAny')}</option>
              {sessions.map((s) => (
                <option key={s.path} value={s.path}>
                  {s.project.replace(/^-/, '').split('-').slice(-2).join('-')} · {s.sessionId.slice(0, 8)} · {new Date(s.mtime).toLocaleString()}
                </option>
              ))}
            </NativeSelect>
            <Button variant="ghost" size="icon-sm" onClick={refresh} aria-label={t('live.refresh')} disabled={watching}>
              <RefreshCw />
            </Button>
            {watching ? (
              <Button variant="outline" className="shrink-0" onClick={() => live.stop()}>
                <Pause /> {t('live.stop')}
              </Button>
            ) : (
              <Button className="shrink-0" onClick={() => void live.start(choice === FOLLOW ? undefined : choice, agent)} data-testid="live-start">
                <Play /> {t('live.start')}
              </Button>
            )}
            {(live.session || live.status === 'error') && (
              <Button variant="ghost" className="shrink-0" onClick={() => live.clear()} data-testid="live-clear">
                <X /> {t('live.clear')}
              </Button>
            )}
          </div>
        }
      />
      <Callout tone="neutral" icon={<Eye />} className="mb-4">
        {t('live.observeOnly')}
      </Callout>
      {live.status === 'error' && (
        <Callout tone="warning" icon={<AlertTriangle />} className="mb-4">
          {live.error}
        </Callout>
      )}
      {live.status !== 'error' && !live.session && (
        <Card>
          <CardBody className="pt-4 text-sm text-muted-foreground">{watching ? (live.file === null ? t('live.noSession') : t('live.waiting')) : t('live.idle')}</CardBody>
        </Card>
      )}
      {live.session && live.metrics && live.checks && <LiveBody onOpen={openEvidence} />}
    </div>
  );
}

function LiveBody({ onOpen }: { onOpen: (eventId?: string) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { session, metrics: m, checks, lastLineAt, status, feedback, setFeedback } = useLive();
  // re-render every few seconds so "last activity" stays current
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    const i = setInterval(tick, 5000);
    return () => clearInterval(i);
  }, []);
  if (!session || !m || !checks) return null;
  const showReport = status !== 'watching' || checks.turnEnded;
  const summary = feedbackSummary(feedback);
  return (
    <div className="space-y-4" data-testid="live-body">
      <Card>
        <CardHeader
          title={session.title}
          description={[session.meta.project ?? session.meta.cwd, session.meta.gitBranch].filter(Boolean).join(' · ')}
          action={
            <div className="flex items-center gap-2">
              <Badge variant={status === 'watching' ? (checks.turnEnded ? 'info' : 'good') : 'outline'}>
                <CircleDot className={cn('size-3', status === 'watching' && !checks.turnEnded && 'animate-pulse')} />
                {status !== 'watching' ? t('live.stopped') : checks.turnEnded ? t('live.waitingForUser') : t('live.working')}
              </Badge>
              <span className="text-xs text-muted-foreground">{t('live.lastActivity', { time: f.relative(lastLineAt) })}</span>
              <Button variant="outline" size="sm" onClick={() => onOpen()}>
                {t('live.openFull')}
              </Button>
            </div>
          }
        />
      </Card>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label={t('metrics.toolCalls')} icon={<Wrench />} value={m.toolCalls} sub={t('common.failedCount', { count: m.toolErrors })} />
        <StatTile label={t('live.editsSinceVerify')} icon={<FileCode2 />} value={checks.editsSinceVerify} sub={t('live.editsSinceVerifySub')} />
        <StatTile label={t('live.worstFailure')} icon={<Repeat />} value={checks.worstFailureCount} sub={t('live.worstFailureSub')} />
        <StatTile label={t('metrics.tests')} icon={<FlaskConical />} value={`${m.testRuns} / ${m.buildRuns}`} sub={m.verifiedAfterLastEdit ? t('metrics.verified') : t('metrics.notVerified')} />
        <StatTile label={t('metrics.tokens')} icon={<Hash />} value={f.tokens(m.totalTokens)} sub={t('metrics.cacheHit', { pct: f.pct(m.cacheHitRatio) })} />
        <StatTile label={t('metrics.cost')} icon={<Coins />} value={f.cost(m.cost)} sub={m.costSource === 'estimated' ? t('common.estimated') : m.costSource === 'reported' ? t('common.reported') : m.costSource} />
      </div>
      <Card>
        <CardHeader title={t('live.checksTitle')} description={t('live.checksDesc')} />
        <CardBody className="space-y-2">
          {!checks.findings.length && <p className="text-sm text-muted-foreground">{t('live.noFindings')}</p>}
          {checks.findings.map((x) => (
            <FindingRow key={x.key} finding={x} verdict={feedback[x.key]} onVerdict={(v) => setFeedback(x.key, v)} onOpen={onOpen} />
          ))}
          {Object.keys(summary).length > 0 && (
            <p className="pt-2 text-xs text-muted-foreground">
              {Object.entries(summary)
                .map(([check, c]) => t('live.precision', { check: t(`live.check.${check}`), useful: c.useful, total: c.useful + c.noise }))
                .join(' · ')}
            </p>
          )}
        </CardBody>
      </Card>
      {showReport && <ReportCard />}
    </div>
  );
}

/** End-of-session report: reusable changes only when a check fired across sessions of this project. */
function ReportCard() {
  const { t } = useTranslation();
  const session = useLive((s) => s.session);
  const history = useSessionList();
  const report = React.useMemo(() => (session ? sessionReport(session, history) : undefined), [session, history]);
  if (!report) return null;
  return (
    <Card data-testid="live-report">
      <CardHeader title={t('live.reportTitle')} description={t('live.reportDesc', { min: report.minSessions })} />
      <CardBody className="space-y-3">
        {!report.recommendations.length && <p className="text-sm text-muted-foreground">{t('live.reportNone', { min: report.minSessions, compared: report.compared })}</p>}
        {report.recommendations.map((r) => (
          <div key={r.id} className="rounded-ui-sm border border-border p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t(`live.check.${r.check}`)}</div>
            <div className="mt-1 flex items-start gap-2">
              <code className="flex-1 whitespace-pre-wrap rounded bg-muted px-2 py-1.5 text-[12px]">{r.instruction}</code>
              <CopyButton text={r.instruction} label={t('live.copyInstruction')} />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">{t('live.reportSessions', { sessions: r.sessions.map((x) => x.title).slice(0, 5).join(' · ') })}</p>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">{t('live.reportReview')}</p>
      </CardBody>
    </Card>
  );
}

function FindingRow({ finding: x, verdict, onVerdict, onOpen }: { finding: LiveFinding; verdict?: LiveFeedback; onVerdict: (v: LiveFeedback | null) => void; onOpen: (eventId?: string) => void }) {
  const { t } = useTranslation();
  const text =
    x.check === 'repeated_failure'
      ? t(x.changedBetween ? 'live.repeatedFailureChanged' : 'live.repeatedFailure', { count: x.eventIds.length, tool: x.tool, call: x.call })
      : t('live.unverifiedEdits', { count: x.eventIds.length, files: (x.files ?? []).slice(0, 3).join(', ') || '—' });
  return (
    <div className="rounded-ui-sm border border-border p-3" data-testid={`finding-${x.check}`}>
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t(`live.check.${x.check}`)}</div>
          <p className="mt-0.5 break-words text-sm">{text}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            <span className="text-xs text-muted-foreground">{t('live.evidence')}</span>
            {x.eventIds.slice(0, 8).map((id) => (
              <button key={id} onClick={() => onOpen(id)} className="cursor-pointer rounded bg-muted px-1.5 font-mono text-[11px] hover:underline">
                {id.slice(-8)}
              </button>
            ))}
            {x.eventIds.length > 8 && <span className="text-xs text-muted-foreground">+{x.eventIds.length - 8}</span>}
          </div>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button variant={verdict === 'useful' ? 'secondary' : 'ghost'} size="icon-xs" aria-pressed={verdict === 'useful'} aria-label={t('live.useful')} title={t('live.useful')} onClick={() => onVerdict(verdict === 'useful' ? null : 'useful')}>
            <ThumbsUp />
          </Button>
          <Button variant={verdict === 'noise' ? 'secondary' : 'ghost'} size="icon-xs" aria-pressed={verdict === 'noise'} aria-label={t('live.noise')} title={t('live.noise')} onClick={() => onVerdict(verdict === 'noise' ? null : 'noise')}>
            <ThumbsDown />
          </Button>
        </div>
      </div>
    </div>
  );
}
