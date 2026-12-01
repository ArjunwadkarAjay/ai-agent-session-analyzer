import * as React from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FolderOpen, Plug, KeyRound, Gavel, FileText, Wand2, Lightbulb, Terminal, CheckCircle2, Download, PackagePlus, Play, Search, Shield, Circle, AlertTriangle, RefreshCw, Unplug, Eye, EyeOff, Info, Check, Loader2 } from 'lucide-react';
import { jobCommands, extractJson, normalizeEval, type JobType, type RecommendedSkill } from '@asa/core';
import { BUNDLED_SKILLS } from '@asa/skills';
import { useStore, useSessionList, DEFAULT_MODELS, type LlmProvider } from '@/lib/store';
import { Button, Card, CardBody, CardHeader, Badge, Input, PageHeader, EmptyState, Stepper, Callout } from '@/components/ui/primitives';
import { Checkbox, Segmented, Switch, NativeSelect, Tip, Dialog, DialogContent } from '@/components/ui/overlay';
import { AgentIcon } from '@/components/bits';
import { CopyButton, Markdown, CodeBlock } from '@/components/content';
import { pickDirectory, ensurePermission } from '@/lib/fs';
import { createFileJob, pollFileJob, installSkills, installSkill, loadJobs, saveJob, applyResult, systemFor, promptsFor, type JobRecord } from '@/lib/jobs';
import { judgeSession, summarizeSession, optimizeSession, recommendSkills } from '@/lib/llm';
import { bridge, type BridgeAgent } from '@/lib/bridge';
import { cn, download, supportsDirectoryPicker } from '@/lib/utils';
import { useFormat } from '@/i18n';

type Runner = 'file' | 'bridge' | 'api';
const JOB_TYPES: { id: JobType; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'judge', icon: Gavel },
  { id: 'recommend-skills', icon: Lightbulb },
  { id: 'optimize', icon: Wand2 },
  { id: 'summarize', icon: FileText },
];

export default function LabPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const [params] = useSearchParams();
  const sessions = useSessionList();
  const workspace = useStore((s) => s.workspace);
  const apiKey = useStore((s) => s.apiKey);
  const settings = useStore((s) => s.settings);
  const [runner, setRunner] = React.useState<Runner>(apiKey ? 'api' : 'file');
  const [type, setType] = React.useState<JobType>((params.get('job') as JobType) || 'judge');
  const [selected, setSelected] = React.useState<string[]>(() => (params.get('ids') ? params.get('ids')!.split(',') : []));
  const [q, setQ] = React.useState('');
  const [redact, setRedact] = React.useState(settings.redact);
  const [jobs, setJobs] = React.useState<JobRecord[]>([]);
  const [active, setActive] = React.useState<JobRecord | null>(null);
  const [log, setLog] = React.useState<string[]>([]);
  const [running, setRunning] = React.useState(false);
  const [wsPerm, setWsPerm] = React.useState(true);
  const [bridgeState, setBridgeState] = React.useState<{ connected: boolean; agents: BridgeAgent[]; agent: string; token: string; error?: string }>({ connected: bridge.connected, agents: bridge.agents, agent: 'claude-code', token: '' });

  React.useEffect(() => {
    void loadJobs().then(setJobs);
  }, []);
  React.useEffect(() => {
    if (workspace) void ensurePermission(workspace, 'readwrite').then(setWsPerm);
  }, [workspace]);
  React.useEffect(() => {
    if (type === 'recommend-skills' && selected.length === 0) setSelected(sessions.slice(0, 40).map((s) => s.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  React.useEffect(() => {
    if (!active || active.runner !== 'file' || active.state === 'done' || active.state === 'error' || !workspace) return;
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

  const chooseWorkspace = async () => {
    const h = await pickDirectory('asa-workspace', 'readwrite');
    if (!h) return;
    const ok = await ensurePermission(h, 'readwrite', true);
    if (!ok) return toast.error(t('lab.writeNeeded'));
    useStore.getState().setWorkspace(h);
    setWsPerm(true);
    await installSkills(h);
    toast.success(t('lab.workspaceConnected', { name: h.name }), { description: t('lab.skillsInstalled', { count: BUNDLED_SKILLS.length }) });
  };

  const connectBridge = async () => {
    try {
      const agents = await bridge.connect(settings.bridgeUrl, bridgeState.token.trim());
      bridge.onClose = () => setBridgeState((b) => ({ ...b, connected: false }));
      const firstAvail = agents.find((a) => a.available)?.id ?? bridgeState.agent;
      setBridgeState((b) => ({ ...b, connected: true, agents, agent: firstAvail, error: undefined }));
      toast.success(t('lab.bridgeConnected'));
    } catch (e: any) {
      setBridgeState((b) => ({ ...b, connected: false, error: e.message }));
    }
  };

  const chosen = sessions.filter((s) => selected.includes(s.id));

  const run = async () => {
    if (!chosen.length) return toast.error(t('lab.selectOne'));
    setLog([]);
    if (runner === 'file') {
      if (!workspace) return toast.error(t('lab.chooseWorkspaceFirst'));
      if (!(await ensurePermission(workspace, 'readwrite', true))) return toast.error(t('lab.writeDenied'));
      const job = await createFileJob(workspace, type, chosen, redact);
      setActive(job);
      setJobs(await loadJobs());
      toast.success(t('lab.jobWritten'));
      return;
    }
    setRunning(true);
    const job: JobRecord = { id: `${Date.now().toString(36)}-${type}`, type, createdAt: Date.now(), sessionIds: chosen.map((s) => s.id), runner, state: 'running' };
    setActive(job);
    try {
      if (runner === 'api') {
        if (type === 'recommend-skills') {
          const r = await recommendSkills(chosen);
          const done = { ...job, state: 'done' as const, finishedAt: Date.now(), skills: r.skills, notes: r.notes, agent: `${settings.provider}:${r.model}` };
          await saveJob(done);
          setActive(done);
        } else {
          let n = 0;
          for (const s of chosen) {
            setLog((l) => [...l, `→ ${s.title}`]);
            if (type === 'judge') useStore.getState().addEval(s.id, await judgeSession(s));
            else {
              const r = type === 'summarize' ? await summarizeSession(s) : await optimizeSession(s);
              useStore.getState().addInsight(s.id, { id: `ins_${Date.now()}`, createdAt: Date.now(), source: `${settings.provider}:${r.model}`, kind: type === 'summarize' ? 'Summary' : 'Optimization', markdown: r.markdown });
            }
            n++;
            setLog((l) => [...l, `  ✓ (${n}/${chosen.length})`]);
          }
          const done = { ...job, state: 'done' as const, finishedAt: Date.now(), message: `${n}`, agent: settings.provider };
          await saveJob(done);
          setActive(done);
        }
      } else {
        if (!bridge.connected) throw new Error(t('lab.connectFirst'));
        const prompts = promptsFor(type, chosen);
        const results: Record<string, any> = {};
        let recResult: any;
        for (const p of prompts) {
          setLog((l) => [...l, `→ ${bridgeState.agent}: ${p.sessionId ?? '*'}`]);
          const fullPrompt = `${systemFor(type)}\n\nDo not use tools or modify files; answer directly.\n\n${p.text}`;
          const r = await bridge.run(bridgeState.agent, fullPrompt, (u) => {
            if (u?.sessionUpdate === 'tool_call') setLog((l) => [...l, `  · tool: ${u.title ?? u.kind}`]);
            if (u?.sessionUpdate === 'agent_thought_chunk') setLog((l) => (l[l.length - 1]?.startsWith('  …') ? l : [...l, '  …']));
          });
          if (type === 'recommend-skills') recResult = extractJson(r.text);
          else results[p.sessionId!] = type === 'judge' ? extractJson(r.text) : { markdown: r.text };
          setLog((l) => [...l, '  ✓']);
        }
        const done = await applyResult({ ...job, runner: 'bridge' }, { agent: bridgeState.agent + ' (ACP bridge)', results, result: recResult });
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
  const runnerReady = runner === 'file' ? !!workspace && wsPerm : runner === 'bridge' ? bridgeState.connected : !!apiKey;

  const step1 = (
    <div className="grid gap-3 lg:grid-cols-3">
      <RunnerCard active={runner === 'file'} onClick={() => setRunner('file')} icon={<FolderOpen />} title={t('lab.fileBridge')} subtitle={t('lab.fileBridgeSub')} ready={!!workspace && wsPerm}>
        <p className="text-xs leading-relaxed text-muted-foreground">{t('lab.fileBridgeDesc')}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
          {supportsDirectoryPicker() ? (
            <Button size="sm" variant={workspace ? 'outline' : 'default'} onClick={() => void chooseWorkspace()}>
              <FolderOpen /> {workspace ? t('lab.change') : t('lab.chooseWorkspace')}
            </Button>
          ) : (
            <span className="text-xs text-warning">{t('lab.needsChromium')}</span>
          )}
          {workspace && (
            <>
              <Badge variant={wsPerm ? 'good' : 'warning'}>{workspace.name}</Badge>
              {!wsPerm && (
                <Button size="xs" onClick={async () => setWsPerm(await ensurePermission(workspace, 'readwrite', true))}>
                  {t('sources.allow')}
                </Button>
              )}
              <Tip content={t('lab.reinstall')}>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  onClick={async () => {
                    await installSkills(workspace);
                    toast.success(t('lab.reinstalled'));
                  }}
                  aria-label={t('lab.reinstall')}
                >
                  <RefreshCw />
                </Button>
              </Tip>
            </>
          )}
        </div>
      </RunnerCard>
      <RunnerCard active={runner === 'bridge'} onClick={() => setRunner('bridge')} icon={<Plug />} title={t('lab.bridge')} subtitle={t('lab.bridgeSub')} ready={bridgeState.connected}>
        <p className="text-xs leading-relaxed text-muted-foreground">{t('lab.bridgeDesc')}</p>
        <div className="mt-3 flex gap-2" onClick={(e) => e.stopPropagation()}>
          <Input value={bridgeState.token} onChange={(e) => setBridgeState((b) => ({ ...b, token: e.target.value }))} placeholder={t('lab.token')} className="ltr h-8 font-mono text-xs" aria-label={t('lab.token')} />
          {bridgeState.connected ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                bridge.close();
                setBridgeState((b) => ({ ...b, connected: false }));
              }}
            >
              <Unplug /> {t('lab.disconnect')}
            </Button>
          ) : (
            <Button size="sm" onClick={connectBridge}>
              <Plug /> {t('lab.connect')}
            </Button>
          )}
        </div>
        {bridgeState.error && <p className="mt-1.5 text-[11px] text-critical">{bridgeState.error}</p>}
        {bridgeState.connected && (
          <div className="mt-2" onClick={(e) => e.stopPropagation()}>
            <NativeSelect className="w-full" value={bridgeState.agent} onChange={(e) => setBridgeState((b) => ({ ...b, agent: e.target.value }))} aria-label="Agent">
              {bridgeState.agents.map((a) => (
                <option key={a.id} value={a.id} disabled={!a.available}>
                  {a.name}
                  {a.available ? '' : ` (${t('lab.notInstalled')})`}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
      </RunnerCard>
      <RunnerCard active={runner === 'api'} onClick={() => setRunner('api')} icon={<KeyRound />} title={t('lab.apiKey')} subtitle={t('lab.apiKeySub')} ready={!!apiKey}>
        <ApiKeyForm />
      </RunnerCard>
    </div>
  );

  const step2 = (
    <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
      {JOB_TYPES.map((j) => (
        <Card key={j.id} interactive selected={type === j.id} role="radio" aria-checked={type === j.id} tabIndex={0} onClick={() => setType(j.id)} onKeyDown={(e) => e.key === 'Enter' && setType(j.id)} className="p-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <j.icon className="size-4 text-muted-foreground" />
            <span className="flex-1">{t(`lab.jobs.${j.id}`)}</span>
            {type === j.id && <Check className="size-4" />}
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{t(`lab.jobs.${j.id}Desc`)}</p>
        </Card>
      ))}
    </div>
  );

  const step3 = sessions.length ? (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-2.5">
        <Input icon={<Search />} wrapperClassName="flex-1 min-w-48" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('common.filter')} className="h-8" />
        <span className="text-xs text-muted-foreground">{type === 'recommend-skills' ? t('lab.crossHint') : t('lab.perHint')}</span>
        <div className="ms-auto flex gap-1">
          <Button size="xs" variant="ghost" onClick={() => setSelected(filtered.map((s) => s.id))}>
            {t('common.all')}
          </Button>
          <Button size="xs" variant="ghost" onClick={() => setSelected([])}>
            {t('common.none')}
          </Button>
        </div>
      </div>
      <ul className="scroll-thin max-h-72 divide-y divide-border overflow-y-auto">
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
  );

  const step4 = (
    <Card className="max-w-xl p-4">
      <div className="mb-2.5 flex items-center gap-1.5 text-[13px] font-semibold">
        <Shield className="size-4 text-muted-foreground" /> {t('lab.redact')}
      </div>
      <div className="space-y-2.5">
        {(['secrets', 'emails', 'homePaths', 'thinking', 'toolOutputs'] as const).map((k) => (
          <label key={k} className="flex cursor-pointer items-center justify-between text-sm">
            {t(`lab.redactOpts.${k}`)}
            <Switch checked={redact[k]} onCheckedChange={(v) => setRedact({ ...redact, [k]: v })} />
          </label>
        ))}
      </div>
      <Button className="mt-4 w-full" onClick={run} loading={running} disabled={!runnerReady || !selected.length}>
        {!running && <Play />}
        {runner === 'file' ? t('lab.runFile') : runner === 'bridge' ? t('lab.runBridge', { agent: bridgeState.agent }) : t('lab.runApi', { model: settings.model })}
      </Button>
      {!runnerReady && <p className="mt-2 text-center text-xs text-muted-foreground">{t('lab.connectFirst')}</p>}
    </Card>
  );

  return (
    <div>
      <PageHeader title={t('lab.title')} description={t('lab.desc')} />
      <Stepper
        steps={[
          { title: t('lab.step1'), description: t('lab.step1Desc'), done: runnerReady, content: step1 },
          { title: t('lab.step2'), done: runnerReady, content: step2 },
          { title: `${t('lab.step3')} · ${t('lab.sessionsSelected', { count: selected.length })}`, done: runnerReady && selected.length > 0, content: step3 },
          { title: t('lab.step4'), done: !!active && active.state === 'done', content: step4 },
        ]}
      />

      {active && <ActiveJob job={active} log={log} />}

      <Card className="mt-8">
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
                  <Button size="xs" variant="ghost" onClick={() => setActive(j)}>
                    {t('common.open')}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t('lab.noJobs')}</p>
          )}
        </CardBody>
      </Card>

      <BundledSkills />
    </div>
  );
}

function RunnerCard({ active, onClick, icon, title, subtitle, ready, children }: { active: boolean; onClick: () => void; icon: React.ReactNode; title: string; subtitle: string; ready: boolean; children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <Card interactive selected={active} role="radio" aria-checked={active} tabIndex={0} onClick={onClick} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onClick()} className="p-4">
      <div className="mb-3 flex items-center gap-2.5">
        <div className="flex size-8 items-center justify-center rounded-ui-sm border border-border bg-muted/60 [&_svg]:size-4">{icon}</div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{title}</div>
          <div className="text-[11px] text-muted-foreground">{subtitle}</div>
        </div>
        <Badge variant={ready ? 'good' : 'outline'}>
          {ready ? (
            <>
              <CheckCircle2 /> {t('common.ready')}
            </>
          ) : (
            t('common.notSetUp')
          )}
        </Badge>
      </div>
      {children}
    </Card>
  );
}

function ApiKeyForm() {
  const { t } = useTranslation();
  const apiKey = useStore((s) => s.apiKey);
  const settings = useStore((s) => s.settings);
  const [show, setShow] = React.useState(false);
  return (
    <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
      <div className="flex gap-2">
        <NativeSelect className="w-36 shrink-0" value={settings.provider} onChange={(e) => useStore.getState().setSettings({ provider: e.target.value as LlmProvider, model: DEFAULT_MODELS[e.target.value as LlmProvider] })} aria-label={t('lab.provider')}>
          <option value="anthropic">Anthropic</option>
          <option value="openai">OpenAI</option>
          <option value="openrouter">OpenRouter</option>
        </NativeSelect>
        <Input value={settings.model} onChange={(e) => useStore.getState().setSettings({ model: e.target.value })} className="ltr h-9 font-mono text-xs" aria-label={t('lab.model')} />
      </div>
      <div className="relative">
        <Input type={show ? 'text' : 'password'} value={apiKey} onChange={(e) => useStore.getState().setApiKey(e.target.value)} placeholder={t('lab.key')} className="ltr h-9 pe-9 font-mono text-xs" autoComplete="off" aria-label={t('lab.key')} />
        <button className="absolute end-2.5 top-2.5 text-muted-foreground hover:text-foreground" onClick={() => setShow(!show)} aria-label={show ? t('lab.hideKey') : t('lab.showKey')}>
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      <label className="flex cursor-pointer items-center justify-between text-xs text-muted-foreground">
        {t('lab.rememberKey')}
        <Switch checked={settings.rememberKey} onCheckedChange={(v) => useStore.getState().setSettings({ rememberKey: v })} />
      </label>
      <p className="flex gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
        <Info className="mt-px size-3 shrink-0" /> {t('lab.keyNote')}
      </p>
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

function ActiveJob({ job, log }: { job: JobRecord; log: string[] }) {
  const { t } = useTranslation();
  const workspace = useStore((s) => s.workspace);
  const [pasteOpen, setPasteOpen] = React.useState(false);
  const [paste, setPaste] = React.useState('');
  const cmds = jobCommands(job.id);
  const [agentCmd, setAgentCmd] = React.useState(cmds[0].agent);
  const cmd = cmds.find((c) => c.agent === agentCmd)!;

  return (
    <Card className="mt-8 animate-slide-up">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            {job.state === 'done' ? <CheckCircle2 className="size-4 text-good" /> : job.state === 'error' ? <AlertTriangle className="size-4 text-critical" /> : <Loader2 className="size-4 animate-spin" />}
            {t(`lab.jobs.${job.type}`)} · {t(`lab.states.${job.state}`)}
          </span>
        }
        description={`${job.id} · ${t('common.sessionsCount', { count: job.sessionIds.length })}${job.message ? ' · ' + job.message : ''}`}
      />
      <CardBody className="space-y-4">
        <JobProgress job={job} />
        {job.runner === 'file' && job.state !== 'done' && (
          <div className="space-y-2.5">
            <div className="text-sm">{t('lab.runIn', { folder: workspace?.name ?? t('lab.yourWorkspace') })}</div>
            <Segmented value={agentCmd} onChange={setAgentCmd} options={cmds.map((c) => ({ value: c.agent, label: c.label }))} className="flex-wrap" />
            <div className="ltr flex items-center gap-2 rounded-ui-sm border border-border bg-foreground px-3 py-2.5 text-background shadow-ui-sm">
              <Terminal className="size-4 shrink-0 opacity-60" />
              <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs">{cmd.command}</code>
              <CopyButton text={cmd.command} className="text-background/70 hover:bg-background/10 hover:text-background" />
            </div>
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
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={12} className="ltr w-full rounded-ui-sm border border-input bg-card p-2 font-mono text-xs" />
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
  const [view, setView] = React.useState<(typeof BUNDLED_SKILLS)[number] | null>(null);
  return (
    <Card className="mt-4">
      <CardHeader title={t('lab.bundled')} description={t('lab.bundledDesc')} />
      <CardBody className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {BUNDLED_SKILLS.map((s) => (
          <Card key={s.name} interactive onClick={() => setView(s)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setView(s)} className="p-3 shadow-none">
            <div className="ltr text-start font-mono text-xs font-semibold">{s.name}</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">{s.title}</div>
          </Card>
        ))}
      </CardBody>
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
    </Card>
  );
}
