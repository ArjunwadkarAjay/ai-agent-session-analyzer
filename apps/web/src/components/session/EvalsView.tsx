import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Gavel, KeyRound, Terminal, Sparkles, FileText, Wand2 } from 'lucide-react';
import { evalIsStale, type Session, type EvalResult } from '@asa/core';
import { Button, Card, CardBody, CardHeader, Badge, EmptyState, Progress } from '@/components/ui/primitives';
import { Tip } from '@/components/ui/overlay';
import { ScoreRing, scoreTone, useLabels } from '@/components/bits';
import { Markdown } from '@/components/content';
import { useStore } from '@/lib/store';
import { useAiAvailability, useConnection } from '@/lib/connection';
import { judgeSession, summarizeSession, optimizeSession } from '@/lib/llm';
import { enqueueAgentJob, loadJobs, type JobRecord } from '@/lib/jobs';
import { JobDetails } from '@/pages/Jobs';
import { useFormat } from '@/i18n';

function EvidenceLinks({ ids, onOpen }: { ids?: string[]; onOpen: (id: string) => void }) {
  if (!ids?.length) return null;
  return (
    <span className="ms-1 inline-flex flex-wrap gap-1">
      {ids.slice(0, 4).map((id) => (
        <button key={id} onClick={() => onOpen(id.replace(/^#/, ''))} className="ltr cursor-pointer rounded bg-muted px-1 font-mono text-[10px] text-foreground/80 underline-offset-2 hover:underline">
          #{id.replace(/^#/, '').slice(-8)}
        </button>
      ))}
    </span>
  );
}

export function EvalCard({ ev, onOpen, stale }: { ev: EvalResult; onOpen: (id: string) => void; stale?: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const L = useLabels();
  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Gavel className="size-4 text-muted-foreground" /> <span className="ltr">{ev.judge}</span>
          </span>
        }
        description={f.date(ev.createdAt)}
        action={
          <div className="flex items-center gap-2">
            {stale && (
              <Tip content={t('evals.staleHint')}>
                <span>
                  <Badge variant="warning">{t('evals.stale')}</Badge>
                </span>
              </Tip>
            )}
            <Badge variant={ev.verdict === 'success' ? 'good' : ev.verdict === 'failure' ? 'critical' : 'warning'}>{L.verdict(ev.verdict)}</Badge>
            <ScoreRing value={ev.overall} size={40} label={t('a11y.judgeScore')} />
          </div>
        }
      />
      <CardBody className="space-y-5">
        <Markdown onCite={onOpen}>{ev.summary}</Markdown>
        <div className="grid gap-3 sm:grid-cols-2">
          {ev.criteria.map((c) => (
            <div key={c.id} className="rounded-ui border border-border p-3">
              <div className="mb-1.5 flex items-center justify-between text-sm">
                <span className="font-medium">{L.criterion(c.id)}</span>
                <span className="font-semibold tabular-nums">{c.score}/5</span>
              </div>
              <Progress value={(c.score / 5) * 100} tone={scoreTone((c.score - 1) * 25)} />
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                {c.rationale}
                <EvidenceLinks ids={c.evidence} onOpen={onOpen} />
              </p>
            </div>
          ))}
        </div>
        {ev.failureModes.length > 0 && (
          <div>
            <div className="mb-2 text-[13px] font-semibold">{t('evals.failureModes')}</div>
            <div className="flex flex-wrap gap-2">
              {ev.failureModes.map((fm, i) => (
                <div key={i} className="rounded-ui-sm border border-border px-2.5 py-1.5 text-xs">
                  <Badge variant={fm.severity === 'high' ? 'critical' : fm.severity === 'medium' ? 'warning' : 'outline'}>{L.severity(fm.severity)}</Badge> <span className="ltr font-mono">{fm.label}</span>
                  {fm.note && <span className="text-muted-foreground"> · {fm.note}</span>}
                  <EvidenceLinks ids={fm.evidence} onOpen={onOpen} />
                </div>
              ))}
            </div>
          </div>
        )}
        {ev.suggestions?.length ? (
          <div>
            <div className="mb-2 text-[13px] font-semibold">{t('evals.suggestions')}</div>
            <ul className="list-disc space-y-1 ps-5 text-sm">
              {ev.suggestions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

/** The newest queued or running local-agent job of this type for the session, refreshed while it streams. */
function useActiveJob(sessionId: string, type: JobRecord['type']) {
  const [job, setJob] = React.useState<JobRecord | null>(null);
  React.useEffect(() => {
    let on = true;
    const tick = () =>
      void loadJobs().then((all) => {
        if (!on) return;
        const mine = all.filter((j) => j.type === type && j.runner === 'bridge' && j.sessionIds.includes(sessionId)).sort((a, b) => b.createdAt - a.createdAt)[0];
        setJob(mine && (mine.state === 'waiting' || mine.state === 'running') ? mine : null);
      });
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => {
      on = false;
      window.clearInterval(timer);
    };
  }, [sessionId, type]);
  return job;
}

function Header({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-muted-foreground">{desc}</p>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function EvalsView({ session, onOpen }: { session: Session; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const L = useLabels();
  const nav = useNavigate();
  const apiKey = useStore((s) => s.apiKey);
  const ai = useAiAvailability();
  const agent = useConnection((s) => s.agent);
  const [busy, setBusy] = React.useState(false);
  const activeJob = useActiveJob(session.id, 'judge');
  const run = async () => {
    setBusy(true);
    try {
      const ev = await judgeSession(session);
      useStore.getState().addEval(session.id, ev);
      toast.success(t('evals.verdictToast', { verdict: L.verdict(ev.verdict), score: ev.overall }));
    } catch (e: any) {
      toast.error(t('evals.failed'), { description: e.message });
    } finally {
      setBusy(false);
    }
  };
  const evals = [...(session.evals ?? [])].reverse();
  const runWithAgent = async () => {
    if (!ai.bridgeReady) {
      useConnection.getState().setEngine(ai.apiReady ? 'api' : 'bridge');
      nav(`/jobs`);
      return;
    }
    setBusy(true);
    try {
      const redact = useStore.getState().settings.redact;
      const job = await enqueueAgentJob('judge', session, agent, redact);
      if (job.state === 'done') toast.success(t('lab.complete'));
    } catch (e: any) {
      toast.error(t('evals.failed'), { description: e.message });
    } finally {
      setBusy(false);
    }
  };
  const keyBtn = (
    <Button size="sm" onClick={run} loading={busy} disabled={!apiKey}>
      {!busy && <KeyRound />} {t('evals.withKey')}
    </Button>
  );
  return (
    <div className="scroll-thin h-full overflow-y-auto p-4 sm:p-6">
      <Header title={t('evals.title')} desc={t('evals.desc')}>
        <Button variant="outline" size="sm" onClick={() => void runWithAgent()} loading={busy} disabled={busy}>
          <Terminal /> {t('evals.withAgent')}
        </Button>
        {apiKey ? keyBtn : <Tip content={t('evals.noKey')}><span>{keyBtn}</span></Tip>}
      </Header>
      {activeJob && <div className="mb-4"><JobDetails job={activeJob} inline /></div>}
      {evals.length ? (
        <div className="space-y-4">
          {evals.map((e) => (
            <EvalCard key={e.id} ev={e} onOpen={onOpen} stale={evalIsStale(e, session)} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Gavel />}
          title={t('evals.emptyTitle')}
          description={ai.configured ? t('evals.readyNoResults') : apiKey ? t('evals.emptyKey') : t('evals.emptyNoKey')}
          action={
            <Button size="sm" onClick={() => void runWithAgent()} loading={busy} disabled={busy}>
              <Terminal /> {ai.bridgeReady ? t('evals.withAgent') : t('evals.openLab')}
            </Button>
          }
        />
      )}
    </div>
  );
}

export function InsightsView({ session, onOpen }: { session: Session; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const nav = useNavigate();
  const apiKey = useStore((s) => s.apiKey);
  const ai = useAiAvailability();
  const agent = useConnection((s) => s.agent);
  const [busy, setBusy] = React.useState<string | null>(null);
  const optimizeJob = useActiveJob(session.id, 'optimize');
  const summarizeJob = useActiveJob(session.id, 'summarize');
  const activeJob = optimizeJob ?? summarizeJob;
  const run = async (kind: 'summary' | 'optimize') => {
    // No API key but a local agent is connected: route through the agent instead of leaving the button dead.
    if (!apiKey && ai.bridgeReady) return void runWithAgent(kind === 'summary' ? 'summarize' : 'optimize');
    setBusy(kind);
    try {
      const r = kind === 'summary' ? await summarizeSession(session) : await optimizeSession(session);
      useStore.getState().addInsight(session.id, { id: `ins_${Date.now()}`, createdAt: Date.now(), source: `${useStore.getState().settings.provider}:${r.model}`, kind: kind === 'summary' ? 'Summary' : 'Optimization', markdown: r.markdown });
    } catch (e: any) {
      toast.error(t('insights.failed'), { description: e.message });
    } finally {
      setBusy(null);
    }
  };
  const items = [...(session.insights ?? [])].reverse();
  const runWithAgent = async (type: 'optimize' | 'summarize' = 'optimize') => {
    if (!ai.bridgeReady) {
      useConnection.getState().setEngine(ai.apiReady ? 'api' : 'bridge');
      nav(`/jobs`);
      return;
    }
    setBusy(type === 'summarize' ? 'summary' : 'optimize');
    try {
      const redact = useStore.getState().settings.redact;
      const job = await enqueueAgentJob(type, session, agent, redact);
      if (job.state === 'done') toast.success(t('lab.complete'));
    } catch (e: any) {
      toast.error(t('insights.failed'), { description: e.message });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="scroll-thin h-full overflow-y-auto p-4 sm:p-6">
      <Header title={t('insights.title')} desc={t('insights.desc')}>
        <Button variant="outline" size="sm" onClick={() => run('summary')} disabled={!(apiKey || ai.bridgeReady) || !!busy} loading={busy === 'summary'}>
          {busy !== 'summary' && <FileText />} {t('insights.summarize')}
        </Button>
        <Button size="sm" onClick={() => run('optimize')} disabled={!(apiKey || ai.bridgeReady) || !!busy} loading={busy === 'optimize'}>
          {busy !== 'optimize' && <Wand2 />} {t('insights.optimize')}
        </Button>
      </Header>
      {activeJob && <div className="mb-4"><JobDetails job={activeJob} inline /></div>}
      {items.length ? (
        <div className="space-y-4">
          {items.map((i) => (
            <Card key={i.id}>
              <CardHeader title={t(`insights.kinds.${i.kind}`, { defaultValue: i.kind })} description={`${i.source} · ${f.date(i.createdAt)}`} />
              <CardBody>
                <Markdown onCite={onOpen}>{i.markdown}</Markdown>
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState icon={<Sparkles />} title={t('insights.emptyTitle')} description={t('insights.emptyBody')} />
      )}
    </div>
  );
}
