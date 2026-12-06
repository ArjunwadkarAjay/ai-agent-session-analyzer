import * as React from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FolderOpen, Gavel, FileText, Wand2, Lightbulb, Terminal, CheckCircle2, Download, PackagePlus, Play, Search, Shield, Circle, AlertTriangle, Check, Loader2, ChevronDown, BookOpen, XCircle } from 'lucide-react';
import { jobCommands, extractJson, normalizeEval, redactSession, type JobType, type RecommendedSkill, type Session } from '@asa/core';
import { BUNDLED_SKILLS } from '@asa/skills';
import { useStore, useSessionList } from '@/lib/store';
import { Button, Card, CardBody, CardHeader, Badge, Input, PageHeader, EmptyState, Callout } from '@/components/ui/primitives';
import { Checkbox, Segmented, Switch, Dialog, DialogContent, Tip } from '@/components/ui/overlay';
import { AgentIcon } from '@/components/bits';
import { CopyButton, Markdown, CodeBlock } from '@/components/content';
import { CommandLine, SkillsInstall, EnginePicker } from '@/components/connect';
import { pickDirectory, ensurePermission } from '@/lib/fs';
import { createFileJob, pollFileJob, pollBridgeJob, installSkill, loadJobs, saveJob, applyResult, enqueueBridgeJob, cancelBridgeJob, retryJob, type JobRecord } from '@/lib/jobs';
import { judgeSession, summarizeSession, optimizeSession, recommendSkills } from '@/lib/llm';
import { useConnection } from '@/lib/connection';
import { cn, download, supportsDirectoryPicker } from '@/lib/utils';
import { useFormat } from '@/i18n';

const JOB_TYPES: { id: JobType; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'judge', icon: Gavel },
  { id: 'recommend-skills', icon: Lightbulb },
  { id: 'optimize', icon: Wand2 },
  { id: 'summarize', icon: FileText },
];

function Step({ n, title, description, children, done, id }: { n: number; title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; done?: boolean; id?: string }) {
  return (
    <section className="relative ps-10" id={id} aria-labelledby={`lab-step-${n}`}>
      <span className={cn('absolute start-0 top-0 flex size-7 items-center justify-center rounded-full border text-xs font-semibold tabular-nums transition-colors', done ? 'border-foreground bg-foreground text-background' : 'border-border-strong bg-card')}>{done ? <Check className="size-3.5" /> : n}</span>
      <span className="absolute start-3.5 top-9 bottom-0 w-px bg-border" aria-hidden />
      <h2 id={`lab-step-${n}`} className="text-[15px] font-semibold tracking-tight">
        {title}
      </h2>
      {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-3 pb-9">{children}</div>
    </section>
  );
}

export default function LabPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const [params] = useSearchParams();
  const sessions = useSessionList();
  const workspace = useStore((s) => s.workspace);
  const apiKey = useStore((s) => s.apiKey);
  const settings = useStore((s) => s.settings);
  const engine = useConnection((s) => s.engine);
  const bridgeStatus = useConnection((s) => s.status);
  const bridgeAgent = useConnection((s) => s.agent);
  const [type, setType] = React.useState<JobType>((params.get('job') as JobType) || 'judge');
  const [selected, setSelected] = React.useState<string[]>(() => (params.get('ids') ? params.get('ids')!.split(',') : []));
  const [q, setQ] = React.useState('');
  const [redact, setRedact] = React.useState(settings.redact);
  const [privacyOpen, setPrivacyOpen] = React.useState(false);
  const [advanced, setAdvanced] = React.useState(false);
  const [jobs, setJobs] = React.useState<JobRecord[]>([]);
  const [active, setActive] = React.useState<JobRecord | null>(null);
  const [log, setLog] = React.useState<string[]>([]);
  const [running, setRunning] = React.useState(false);
  const [wsPerm, setWsPerm] = React.useState(true);

  React.useEffect(() => {
    void loadJobs().then((loaded) => {
      setJobs(loaded);
      const requested = params.get('open');
      setActive((requested && loaded.find((j) => j.id === requested)) || loaded.find((j) => j.state === 'waiting' || j.state === 'running') || null);
    });
  }, [params]);
  React.useEffect(() => {
    if (workspace) void ensurePermission(workspace, 'readwrite').then(setWsPerm);
  }, [workspace]);
  React.useEffect(() => {
    if (type === 'recommend-skills' && selected.length === 0) setSelected(sessions.slice(0, 40).map((s) => s.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  React.useEffect(() => {
    if (!active || active.runner !== 'file' || active.state === 'done' || active.state === 'error' || active.state === 'cancelled' || !workspace) return;
    const timer = setInterval(async () => {
      const next = await pollFileJob(workspace, active);
      if (next.state !== active.state || next.message !== active.message) {
        setActive(next);
        setJobs(await loadJobs());
        if (next.state === 'done') toast.success(t('lab.agentFinished'), { description: next.message });
        if (next.state === 'error') toast.error(t('lab.jobFailed'), { description: next.message });
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [active, workspace, t]);

  // Bridge jobs continue in the module-level queue while this page is unmounted.
  // Refresh the persisted record when returning to Lab or while it remains open.
  React.useEffect(() => {
    if (!active || active.runner !== 'bridge' || active.state === 'done' || active.state === 'error' || active.state === 'cancelled') return;
    const timer = setInterval(() => {
      void pollBridgeJob(active).then(async (next) => {
        if (next.state !== active.state || next.message !== active.message) await saveJob(next);
        const loaded = await loadJobs();
        setJobs(loaded);
        const latest = loaded.find((j) => j.id === active.id) ?? next;
        setActive(latest);
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [active]);

  const chooseWorkspace = async () => {
    const h = await pickDirectory('asa-workspace', 'readwrite');
    if (!h) return;
    const ok = await ensurePermission(h, 'readwrite', true);
    if (!ok) return toast.error(t('lab.writeNeeded'));
    useStore.getState().setWorkspace(h);
    setWsPerm(true);
    toast.success(t('lab.workspaceConnected', { name: h.name }));
  };

  const chosen = sessions.filter((s) => selected.includes(s.id));
  const prepare = (list: Session[]) => (Object.values(redact).some(Boolean) ? list.map((s) => redactSession(s, redact)) : list);

  const runFile = async () => {
    if (!chosen.length) return toast.error(t('lab.selectOne'));
    if (!workspace) return toast.error(t('lab.chooseWorkspaceFirst'));
    if (!(await ensurePermission(workspace, 'readwrite', true))) return toast.error(t('lab.writeDenied'));
    setLog([]);
    const job = await createFileJob(workspace, type, chosen, redact);
    setActive(job);
    setJobs(await loadJobs());
    toast.success(t('lab.jobWritten'));
  };

  const cancelActive = async () => {
    if (!active || active.runner !== 'bridge') return;
    const next = await cancelBridgeJob(active.id);
    if (next) {
      setActive(next);
      setJobs(await loadJobs());
      toast.success(t('common.cancel'));
    }
  };

  const retry = async (job: JobRecord) => {
    const input = job.sessionIds.map((id) => useStore.getState().sessions[id]).filter(Boolean);
    try {
      const next = await retryJob(job, input, job.agent || bridgeAgent, settings.redact);
      setActive(next);
      setJobs(await loadJobs());
    } catch (e: any) {
      toast.error(t('lab.failed'), { description: e.message });
    }
  };

  const run = async () => {
    if (!chosen.length) return toast.error(t('lab.selectOne'));
    setLog([]);
    setRunning(true);
    const runner = engine === 'api' ? 'api' : 'bridge';
    const job: JobRecord = { id: `${Date.now().toString(36)}-${type}`, type, createdAt: Date.now(), sessionIds: chosen.map((s) => s.id), runner, state: runner === 'bridge' ? 'waiting' : 'running' };
    setActive(job);
    const input = prepare(chosen);
    try {
      if (runner === 'api') {
        if (type === 'recommend-skills') {
          const r = await recommendSkills(input);
          const done = { ...job, state: 'done' as const, finishedAt: Date.now(), skills: r.skills, notes: r.notes, agent: `${settings.provider}:${r.model}` };
          await saveJob(done);
          setActive(done);
        } else {
          let n = 0;
          for (const s of input) {
            setLog((l) => [...l, `→ ${s.title}`]);
            if (type === 'judge') useStore.getState().addEval(s.id, await judgeSession(s));
            else {
              const r = type === 'summarize' ? await summarizeSession(s) : await optimizeSession(s);
              useStore.getState().addInsight(s.id, { id: `ins_${Date.now()}`, createdAt: Date.now(), source: `${settings.provider}:${r.model}`, kind: type === 'summarize' ? 'Summary' : 'Optimization', markdown: r.markdown });
            }
            n++;
            setLog((l) => [...l, `  ✓ (${n}/${input.length})`]);
          }
          const done = { ...job, state: 'done' as const, finishedAt: Date.now(), message: `${n}`, agent: settings.provider };
          await saveJob(done);
          setActive(done);
        }
      } else {
        const done = await enqueueBridgeJob(job, bridgeAgent, chosen, redact);
        setActive(done);
      }
      toast.success(t('lab.complete'));
    } catch (e: any) {
      const failed = { ...job, state: 'error' as const, message: e.message };
      setActive(failed);
      await saveJob(failed);
      toast.error(t('lab.failed'), { description: e.message });
    } finally {
      setRunning(false);
      setJobs(await loadJobs());
    }
  };

  const filtered = sessions.filter((s) => !q || `${s.title} ${s.meta.project ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const ready = engine === 'api' ? !!apiKey : bridgeStatus === 'connected';
  const redactCount = Object.values(redact).filter(Boolean).length;

  return (
    <div className="max-w-4xl">
      <PageHeader title={t('lab.title')} description={t('lab.desc')} />

      <Step n={1} title={t('lab.s1')} description={t('lab.s1Desc')}>
        <Card className="p-4">
          <SkillsInstall />
          <BundledSkills />
        </Card>
      </Step>

      <Step n={2} title={t('lab.s2')} description={t('lab.s2Desc')} done={ready}>
        <Card className="p-4">
          <EnginePicker />
        </Card>
      </Step>

      <Step n={3} title={t('lab.s3')} description={t('lab.s3Desc')} done={!!active && active.state === 'done'}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('lab.s3')}>
            {JOB_TYPES.map((j) => (
              <button key={j.id} type="button" role="radio" aria-checked={type === j.id} onClick={() => setType(j.id)} title={t(`lab.jobs.${j.id}Desc`)} className={cn('inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors', type === j.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:border-border-strong')}>
                <j.icon className="size-3.5" /> {t(`lab.jobs.${j.id}`)}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{t(`lab.jobs.${type}Desc`)}</p>

          {sessions.length ? (
            <Card>
              <div className="flex flex-wrap items-center gap-2 border-b border-border p-2.5">
                <Input icon={<Search />} wrapperClassName="flex-1 min-w-48" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('common.filter')} className="h-8" />
                <span className="text-xs text-muted-foreground">{t('lab.sessionsSelected', { count: selected.length })}</span>
                <div className="ms-auto flex gap-1">
                  <Button size="xs" variant="ghost" onClick={() => setSelected(filtered.map((s) => s.id))}>
                    {t('common.all')}
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setSelected([])}>
                    {t('common.none')}
                  </Button>
                </div>
              </div>
              <ul className="scroll-thin max-h-60 divide-y divide-border overflow-y-auto">
                {filtered.map((s) => (
                  <li key={s.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 transition-colors hover:bg-muted/50">
                      <Checkbox checked={selected.includes(s.id)} onCheckedChange={(v) => setSelected((sel) => (v ? [...sel, s.id] : sel.filter((x) => x !== s.id)))} />
                      <AgentIcon agent={s.agent} size="sm" />
                      <span className="auto-dir min-w-0 flex-1 truncate text-sm">{s.title}</span>
                      {s.evals?.length ? <Badge variant="good">{t('lab.judged')}</Badge> : null}
                      <span className="text-xs text-muted-foreground">{f.relative(s.meta.startedAt)}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">{type === 'recommend-skills' ? t('lab.crossHint') : t('lab.perHint')}</p>
            </Card>
          ) : (
            <EmptyState
              title={t('lab.noSessions')}
              description={t('lab.noSessionsBody')}
              action={
                <Link to="/sources">
                  <Button size="sm">{t('nav.sources')}</Button>
                </Link>
              }
            />
          )}

          <div className="rounded-ui border border-border">
            <button type="button" onClick={() => setPrivacyOpen(!privacyOpen)} aria-expanded={privacyOpen} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-start text-sm">
              <Shield className="size-4 text-muted-foreground" />
              <span className="flex-1 font-medium">{t('lab.redact')}</span>
              <span className="text-xs text-muted-foreground">{t('lab.redactOn', { count: redactCount })}</span>
              <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', privacyOpen && 'rotate-180')} />
            </button>
            {privacyOpen && (
              <div className="grid gap-2.5 border-t border-border p-3 sm:grid-cols-2">
                {(['secrets', 'emails', 'homePaths', 'thinking', 'toolOutputs'] as const).map((k) => (
                  <label key={k} className="flex cursor-pointer items-center justify-between gap-3 text-sm">
                    {t(`lab.redactOpts.${k}`)}
                    <Switch checked={redact[k]} onCheckedChange={(v) => setRedact({ ...redact, [k]: v })} />
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={run} loading={engine === 'api' && running} disabled={!ready || !selected.length || (engine === 'api' && running)}>
              {!(engine === 'api' && running) && <Play />}
              {engine === 'bridge' ? t('lab.runBridge', { agent: bridgeAgent }) : t('lab.runApi', { model: settings.model })}
            </Button>
            {!ready && <span className="text-xs text-muted-foreground">{t('lab.connectFirst')}</span>}
          </div>

          {active && <ActiveJob job={active} log={log} onCancel={() => void cancelActive()} />}

          <div className="rounded-ui border border-dashed border-border">
            <button type="button" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-start text-sm">
              <FolderOpen className="size-4 text-muted-foreground" />
              <span className="flex-1">
                <span className="font-medium">{t('lab.advanced')}</span>
                <span className="block text-xs text-muted-foreground">{t('lab.advancedDesc')}</span>
              </span>
              <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', advanced && 'rotate-180')} />
            </button>
            {advanced && (
              <div className="space-y-3 border-t border-dashed border-border p-3 text-sm">
                <p className="text-xs leading-relaxed text-muted-foreground">{t('lab.fileBridgeDesc')}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {supportsDirectoryPicker() ? (
                    <Button size="sm" variant="outline" onClick={() => void chooseWorkspace()}>
                      <FolderOpen /> {workspace ? t('lab.change') : t('lab.chooseWorkspace')}
                    </Button>
                  ) : (
                    <span className="text-xs text-warning">{t('lab.needsChromium')}</span>
                  )}
                  {workspace && <Badge variant={wsPerm ? 'good' : 'warning'}>{workspace.name}</Badge>}
                  <Button size="sm" onClick={runFile} disabled={!workspace || !selected.length}>
                    <Terminal /> {t('lab.runFile')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </Step>

      <Card>
        <CardHeader title={t('lab.history')} description={t('lab.historyDesc')} />
        <CardBody>
          {jobs.length ? (
            <ul className="divide-y divide-border">
              {jobs.map((j) => (
                <li key={j.id} className="flex items-center gap-3 py-2 text-sm">
                  {j.state === 'done' ? <CheckCircle2 className="size-4 text-good" /> : j.state === 'error' ? <AlertTriangle className="size-4 text-critical" /> : <Circle className="size-4 text-muted-foreground" />}
                  <span className="font-medium">{t(`lab.jobs.${j.type}`)}</span>
                  <Badge variant="outline">{j.runner}</Badge>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                    {t('common.sessionsCount', { count: j.sessionIds.length })}
                    {j.agent ? ` · ${j.agent}` : ''}
                    {j.message ? ` · ${j.message}` : ''}
                  </span>
                  <span className="text-xs text-muted-foreground">{f.relative(j.createdAt)}</span>
                  {(j.state === 'waiting' || j.state === 'running') && j.runner === 'bridge' && <Button size="xs" variant="ghost" onClick={() => void cancelBridgeJob(j.id).then(loadJobs).then(setJobs)}>{t('common.cancel')}</Button>}
                  {j.state === 'done' ? (
                    <Button size="xs" variant="ghost" onClick={() => setActive(j)}>{t('common.open')}</Button>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Tip content={j.message || t(`lab.states.${j.state}`, { defaultValue: j.state })}>
                        <span tabIndex={0} className="inline-flex rounded-ui-sm p-1 text-critical" aria-label={t('lab.jobFailed')}>
                          <AlertTriangle className="size-4" />
                        </span>
                      </Tip>
                      <Button size="xs" variant="ghost" onClick={() => void retry(j)}>{t('common.retry')}</Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t('lab.noJobs')}</p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function JobProgress({ job }: { job: JobRecord }) {
  const { t } = useTranslation();
  const finished = job.state === 'done';
  const steps = [t('lab.progressWritten'), t('lab.progressRunning'), t('lab.progressImported')];
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs" aria-label="Progress">
      {steps.map((s, i) => {
        const done = i === 0 || finished;
        const current = i === 1 && (job.state === 'waiting' || job.state === 'running');
        return (
          <React.Fragment key={i}>
            {i > 0 && <span className={cn('h-px w-6', done ? 'bg-foreground/50' : 'bg-border')} />}
            <li className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1', done ? 'border-foreground/30 text-foreground' : current ? 'border-border-strong text-foreground' : 'border-border text-muted-foreground')}>
              {done ? <Check className="size-3" /> : current && job.state !== 'error' ? <Loader2 className="size-3 animate-spin" /> : <Circle className="size-3" />}
              {s}
            </li>
          </React.Fragment>
        );
      })}
    </ol>
  );
}

function ActiveJob({ job, log, onCancel }: { job: JobRecord; log: string[]; onCancel: () => void }) {
  const { t } = useTranslation();
  const workspace = useStore((s) => s.workspace);
  const [pasteOpen, setPasteOpen] = React.useState(false);
  const [paste, setPaste] = React.useState('');
  const cmds = jobCommands(job.id);
  const [agentCmd, setAgentCmd] = React.useState(cmds[0].agent);
  const cmd = cmds.find((c) => c.agent === agentCmd)!;

  return (
    <Card className="animate-slide-up">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            {job.state === 'done' ? <CheckCircle2 className="size-4 text-good" /> : job.state === 'error' ? <AlertTriangle className="size-4 text-critical" /> : job.state === 'cancelled' ? <XCircle className="size-4 text-muted-foreground" /> : <Loader2 className="size-4 animate-spin" />}
            {t(`lab.jobs.${job.type}`)} · {t(`lab.states.${job.state}`, { defaultValue: job.state })}
          </span>
        }
        description={`${job.id} · ${t('common.sessionsCount', { count: job.sessionIds.length })}${job.message ? ' · ' + job.message : ''}`}
        action={job.runner === 'bridge' && (job.state === 'waiting' || job.state === 'running') ? <Button size="xs" variant="outline" onClick={onCancel}><XCircle /> {t('common.cancel')}</Button> : undefined}
      />
      <CardBody className="space-y-4">
        <JobProgress job={job} />
        {job.runner === 'file' && job.state !== 'done' && (
          <div className="space-y-2.5">
            <div className="text-sm">{t('lab.runIn', { folder: workspace?.name ?? t('lab.yourWorkspace') })}</div>
            <Segmented value={agentCmd} onChange={setAgentCmd} options={cmds.map((c) => ({ value: c.agent, label: c.label }))} className="flex-wrap" />
            <CommandLine command={cmd.command} />
            <p className="text-xs text-muted-foreground">
              {t('lab.pollHint')}{' '}
              <button className="font-medium text-foreground underline underline-offset-2" onClick={() => setPasteOpen(true)}>
                {t('lab.paste')}
              </button>
            </p>
          </div>
        )}
        {log.length > 0 && <CodeBlock value={log.join('\n')} title={t('lab.progress')} language="text" maxHeight={180} />}
        {job.state === 'done' && job.type !== 'recommend-skills' && (
          <Callout tone="good" icon={<CheckCircle2 />}>
            {t('lab.resultsAdded')}{' '}
            {job.sessionIds.slice(0, 5).map((id) => (
              <Link key={id} to={`/sessions/${encodeURIComponent(id)}?tab=${job.type === 'judge' ? 'evals' : 'insights'}`} className="me-2 font-medium underline underline-offset-2">
                {t('common.open')}
              </Link>
            ))}
          </Callout>
        )}
        {job.skills && <RecommendedSkills skills={job.skills} notes={job.notes} />}
      </CardBody>
      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent
          title={t('lab.pasteTitle')}
          description={t('lab.pasteDesc')}
          footer={
            <>
              <Button variant="ghost" onClick={() => setPasteOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                onClick={async () => {
                  try {
                    let env: any;
                    try {
                      env = extractJson(paste);
                    } catch {
                      env = { results: Object.fromEntries(job.sessionIds.map((id) => [id, { markdown: paste }])) };
                    }
                    if (job.type === 'judge' && !env.results && job.sessionIds.length === 1) env = { results: { [job.sessionIds[0]]: normalizeEval(env, 'pasted') } };
                    await applyResult(job, env);
                    toast.success(t('lab.imported'));
                    setPasteOpen(false);
                  } catch (e: any) {
                    toast.error(e.message);
                  }
                }}
              >
                {t('common.import')}
              </Button>
            </>
          }
        >
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={12} className="ltr w-full rounded-ui-sm border border-input bg-card p-2 font-mono text-xs outline-none focus-visible:border-ring" />
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function RecommendedSkills({ skills, notes }: { skills: RecommendedSkill[]; notes?: string }) {
  const { t } = useTranslation();
  const workspace = useStore((s) => s.workspace);
  const [view, setView] = React.useState<RecommendedSkill | null>(null);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        {skills.map((s) => (
          <div key={s.name} className="rounded-ui border border-border p-3.5">
            <div className="flex items-center gap-2">
              <Lightbulb className="size-4 text-warning" />
              <span className="ltr font-mono text-sm font-semibold">{s.name}</span>
            </div>
            <p className="mt-1 text-xs">{s.description}</p>
            <p className="mt-1 text-xs text-muted-foreground">{s.why}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="xs" variant="outline" onClick={() => setView(s)}>
                {t('lab.viewSkill')}
              </Button>
              <Button size="xs" variant="outline" onClick={() => download(`${s.name}-SKILL.md`, s.skillMd, 'text/markdown')}>
                <Download /> {t('common.download')}
              </Button>
              <Button
                size="xs"
                disabled={!workspace}
                onClick={async () => {
                  if (!workspace) return;
                  await installSkill(workspace, s.name, s.skillMd);
                  toast.success(t('lab.installed', { name: s.name }), { description: `${workspace.name}/.claude/skills/${s.name}/SKILL.md` });
                }}
                title={workspace ? '' : t('lab.needWorkspace')}
              >
                <PackagePlus /> {t('lab.installWs')}
              </Button>
            </div>
          </div>
        ))}
      </div>
      {notes && (
        <div className="rounded-ui border border-border p-3.5">
          <Markdown>{notes}</Markdown>
        </div>
      )}
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        {view && (
          <DialogContent wide title={view.name} description={t('lab.reviewSkill')}>
            <CodeBlock value={view.skillMd} language="text" title="SKILL.md" maxHeight={520} />
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

function BundledSkills() {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const [view, setView] = React.useState<(typeof BUNDLED_SKILLS)[number] | null>(null);
  return (
    <div className="mt-3 border-t border-border pt-3">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
        <BookOpen className="size-3.5" /> {t('lab.bundled', { count: BUNDLED_SKILLS.length })}
        <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {BUNDLED_SKILLS.map((s) => (
            <li key={s.name}>
              <button type="button" onClick={() => setView(s)} className="w-full cursor-pointer rounded-ui-sm border border-border px-2.5 py-1.5 text-start transition-colors hover:border-border-strong hover:bg-muted/40">
                <span className="ltr block font-mono text-xs font-semibold">{s.name}</span>
                <span className="block text-[11px] text-muted-foreground">{s.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        {view && (
          <DialogContent
            wide
            title={view.name}
            description={view.title}
            footer={
              <Button size="sm" variant="outline" onClick={() => download(`${view.name}-SKILL.md`, view.content, 'text/markdown')}>
                <Download /> {t('common.download')}
              </Button>
            }
          >
            <div dir="ltr">
              <Markdown>{view.content.replace(/^---[\s\S]*?---/, '')}</Markdown>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
