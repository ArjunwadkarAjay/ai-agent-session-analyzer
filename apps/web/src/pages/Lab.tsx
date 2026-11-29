import * as React from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { toast } from 'sonner';
import { FolderOpen, Plug, KeyRound, Gavel, FileText, Wand2, Lightbulb, Terminal, CheckCircle2, Loader2, Download, PackagePlus, Play, Search, Shield, Circle, AlertTriangle, RefreshCw, Unplug, Eye, EyeOff, Info } from 'lucide-react';
import { jobCommands, extractJson, normalizeEval, fmtRelative, type JobType, type RecommendedSkill } from '@asa/core';
import { BUNDLED_SKILLS } from '@asa/skills';
import { useStore, useSessionList, DEFAULT_MODELS, type LlmProvider } from '@/lib/store';
import { Button, Card, CardBody, CardHeader, Badge, Input, PageHeader, SectionTitle, EmptyState } from '@/components/ui/primitives';
import { Checkbox, Segmented, Switch, NativeSelect, Tip, Dialog, DialogContent } from '@/components/ui/overlay';
import { AgentIcon } from '@/components/bits';
import { CopyButton, Markdown, CodeBlock } from '@/components/content';
import { pickDirectory, ensurePermission } from '@/lib/fs';
import { createFileJob, pollFileJob, installSkills, installSkill, loadJobs, saveJob, applyResult, systemFor, promptsFor, JOB_LABEL, type JobRecord } from '@/lib/jobs';
import { judgeSession, summarizeSession, optimizeSession, recommendSkills } from '@/lib/llm';
import { bridge, type BridgeAgent } from '@/lib/bridge';
import { cn, download, supportsDirectoryPicker } from '@/lib/utils';

type Runner = 'file' | 'bridge' | 'api';

const JOB_TYPES: { id: JobType; label: string; icon: React.ComponentType<{ className?: string }>; desc: string }[] = [
  { id: 'judge', label: 'Evaluate (LLM judge)', icon: Gavel, desc: 'Score correctness, efficiency, tool use and safety, and label failure modes.' },
  { id: 'recommend-skills', label: 'Recommend skills', icon: Lightbulb, desc: 'Mine many sessions for repeated workflows and draft SKILL.md files.' },
  { id: 'optimize', label: 'Optimize', icon: Wand2, desc: 'Find waste and suggest prompt, CLAUDE.md/AGENTS.md and config improvements.' },
  { id: 'summarize', label: 'Summarize', icon: FileText, desc: 'Concise goal / steps / outcome / files summary.' },
];

export default function LabPage() {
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

  // poll the active file job
  React.useEffect(() => {
    if (!active || active.runner !== 'file' || active.state === 'done' || active.state === 'error' || !workspace) return;
    const t = setInterval(async () => {
      const next = await pollFileJob(workspace, active);
      if (next.state !== active.state || next.message !== active.message) {
        setActive(next);
        setJobs(await loadJobs());
        if (next.state === 'done') toast.success('Your agent finished the job', { description: next.message });
        if (next.state === 'error') toast.error('Job failed', { description: next.message });
      }
    }, 2000);
    return () => clearInterval(t);
  }, [active, workspace]);

  const chooseWorkspace = async () => {
    const h = await pickDirectory('asa-workspace', 'readwrite');
    if (!h) return;
    const ok = await ensurePermission(h, 'readwrite', true);
    if (!ok) return toast.error('Write permission is needed to install skills and write jobs.');
    useStore.getState().setWorkspace(h);
    setWsPerm(true);
    await installSkills(h);
    toast.success(`Workspace "${h.name}" connected`, { description: `Installed ${BUNDLED_SKILLS.length} skills into .claude/skills and .agents/skills` });
  };

  const connectBridge = async () => {
    try {
      const agents = await bridge.connect(settings.bridgeUrl, bridgeState.token.trim());
      bridge.onClose = () => setBridgeState((b) => ({ ...b, connected: false }));
      const firstAvail = agents.find((a) => a.available)?.id ?? bridgeState.agent;
      setBridgeState((b) => ({ ...b, connected: true, agents, agent: firstAvail, error: undefined }));
      toast.success('Local bridge connected');
    } catch (e: any) {
      setBridgeState((b) => ({ ...b, connected: false, error: e.message }));
    }
  };

  const chosen = sessions.filter((s) => selected.includes(s.id));

  const run = async () => {
    if (!chosen.length) return toast.error('Select at least one session');
    setLog([]);
    if (runner === 'file') {
      if (!workspace) return toast.error('Choose a workspace folder first');
      if (!(await ensurePermission(workspace, 'readwrite', true))) return toast.error('Write permission denied');
      const job = await createFileJob(workspace, type, chosen, redact);
      setActive(job);
      setJobs(await loadJobs());
      toast.success('Job written. Run the command in your terminal.');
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
            setLog((l) => [...l, `  ✓ done (${n}/${chosen.length})`]);
          }
          const done = { ...job, state: 'done' as const, finishedAt: Date.now(), message: `${n} result(s)`, agent: settings.provider };
          await saveJob(done);
          setActive(done);
        }
      } else {
        if (!bridge.connected) throw new Error('Connect the local bridge first');
        const prompts = promptsFor(type, chosen);
        const results: Record<string, any> = {};
        let recResult: any;
        for (const p of prompts) {
          setLog((l) => [...l, `→ ${bridgeState.agent}: ${p.sessionId ?? 'all sessions'}`]);
          const fullPrompt = `${systemFor(type)}\n\nDo not use tools or modify files; answer directly.\n\n${p.text}`;
          const r = await bridge.run(bridgeState.agent, fullPrompt, (u) => {
            if (u?.sessionUpdate === 'tool_call') setLog((l) => [...l, `  · tool: ${u.title ?? u.kind}`]);
            if (u?.sessionUpdate === 'agent_thought_chunk') setLog((l) => (l[l.length - 1]?.startsWith('  … thinking') ? l : [...l, '  … thinking']));
          });
          if (type === 'recommend-skills') recResult = extractJson(r.text);
          else results[p.sessionId!] = type === 'judge' ? extractJson(r.text) : { markdown: r.text };
          setLog((l) => [...l, '  ✓ received']);
        }
        const done = await applyResult({ ...job, runner: 'bridge' }, { agent: bridgeState.agent + ' (ACP bridge)', results, result: recResult });
        setActive(done);
      }
      toast.success('Analysis complete');
    } catch (e: any) {
      const failed = { ...job, state: 'error' as const, message: e.message };
      setActive(failed);
      await saveJob(failed);
      toast.error('Analysis failed', { description: e.message });
    } finally {
      setRunning(false);
      setJobs(await loadJobs());
    }
  };

  const filtered = sessions.filter((s) => !q || `${s.title} ${s.meta.project ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const runnerReady = runner === 'file' ? !!workspace : runner === 'bridge' ? bridgeState.connected : !!apiKey;

  return (
    <div>
      <PageHeader title="Agent Lab" description="Have your own coding agent (Claude Code, Codex, OpenCode, Pi, Copilot, Gemini) analyse sessions through installed Skills, or use an API key. Sessions never go to a server of ours, because there is none." />

      <SectionTitle>1 · Connect an analyst</SectionTitle>
      <div className="grid gap-3 lg:grid-cols-3">
        <RunnerCard active={runner === 'file'} onClick={() => setRunner('file')} icon={<FolderOpen />} title="File bridge" subtitle="No install. Works with any CLI agent" ready={!!workspace && wsPerm}>
          <p className="text-xs text-muted-foreground">Pick a workspace folder. The app installs analysis Skills there and writes jobs to <code className="font-mono">.asa/jobs/</code>. You run one command, the agent writes a result file, and the app picks it up automatically.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {supportsDirectoryPicker() ? (
              <Button size="sm" variant={workspace ? 'outline' : 'default'} onClick={(e) => { e.stopPropagation(); void chooseWorkspace(); }}>
                <FolderOpen /> {workspace ? 'Change' : 'Choose workspace'}
              </Button>
            ) : (
              <span className="text-xs text-warning">Needs a Chromium-based browser</span>
            )}
            {workspace && (
              <>
                <Badge variant={wsPerm ? 'good' : 'warning'}>{workspace.name}</Badge>
                {!wsPerm && (
                  <Button size="xs" onClick={async (e) => { e.stopPropagation(); setWsPerm(await ensurePermission(workspace, 'readwrite', true)); }}>
                    Allow
                  </Button>
                )}
                <Tip content="Re-install skills">
                  <Button size="icon-sm" variant="ghost" onClick={async (e) => { e.stopPropagation(); await installSkills(workspace); toast.success('Skills re-installed'); }} aria-label="Reinstall skills">
                    <RefreshCw />
                  </Button>
                </Tip>
              </>
            )}
          </div>
        </RunnerCard>
        <RunnerCard active={runner === 'bridge'} onClick={() => setRunner('bridge')} icon={<Plug />} title="Local bridge (ACP)" subtitle="Optional helper. Results stream live" ready={bridgeState.connected}>
          <p className="text-xs text-muted-foreground">
            Run <code className="font-mono">npx agent-session-bridge</code>. It talks to agents over the Agent Client Protocol on 127.0.0.1 only, and prints a pairing token.
          </p>
          <div className="mt-2 flex gap-2" onClick={(e) => e.stopPropagation()}>
            <Input value={bridgeState.token} onChange={(e) => setBridgeState((b) => ({ ...b, token: e.target.value }))} placeholder="pairing token" className="h-8 font-mono text-xs" />
            {bridgeState.connected ? (
              <Button size="sm" variant="outline" onClick={() => { bridge.close(); setBridgeState((b) => ({ ...b, connected: false })); }}>
                <Unplug /> Disconnect
              </Button>
            ) : (
              <Button size="sm" onClick={connectBridge}>
                <Plug /> Connect
              </Button>
            )}
          </div>
          {bridgeState.error && <p className="mt-1 text-[11px] text-critical">{bridgeState.error}</p>}
          {bridgeState.connected && (
            <div className="mt-2" onClick={(e) => e.stopPropagation()}>
              <NativeSelect value={bridgeState.agent} onChange={(e) => setBridgeState((b) => ({ ...b, agent: e.target.value }))} aria-label="Agent">
                {bridgeState.agents.map((a) => (
                  <option key={a.id} value={a.id} disabled={!a.available}>
                    {a.name}
                    {a.available ? '' : ' (not installed)'}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
        </RunnerCard>
        <RunnerCard active={runner === 'api'} onClick={() => setRunner('api')} icon={<KeyRound />} title="API key" subtitle="Direct from the browser, no CLI needed" ready={!!apiKey}>
          <ApiKeyForm />
        </RunnerCard>
      </div>

      <SectionTitle className="mt-6">2 · Choose an analysis</SectionTitle>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {JOB_TYPES.map((j) => (
          <button key={j.id} onClick={() => setType(j.id)} className={cn('cursor-pointer rounded-xl border bg-card p-3 text-left transition-colors', type === j.id ? 'border-primary ring-2 ring-primary/30' : 'border-border hover:bg-muted/60')} aria-pressed={type === j.id}>
            <div className="flex items-center gap-2 text-sm font-semibold">
              <j.icon className="size-4 text-primary" />
              {j.label}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{j.desc}</p>
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader
            title={`3 · Sessions (${selected.length} selected)`}
            description={type === 'recommend-skills' ? 'Cross-session analysis. More sessions give better patterns (up to 40 are sent, trimmed).' : 'Each selected session gets its own result.'}
            action={
              <div className="flex gap-1">
                <Button size="xs" variant="ghost" onClick={() => setSelected(filtered.map((s) => s.id))}>
                  All
                </Button>
                <Button size="xs" variant="ghost" onClick={() => setSelected([])}>
                  None
                </Button>
              </div>
            }
          />
          <CardBody>
            {sessions.length ? (
              <>
                <div className="relative mb-2">
                  <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter…" className="pl-8" />
                </div>
                <ul className="scroll-thin max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                  {filtered.map((s) => (
                    <li key={s.id}>
                      <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-muted/60">
                        <Checkbox checked={selected.includes(s.id)} onCheckedChange={(v) => setSelected((sel) => (v ? [...sel, s.id] : sel.filter((x) => x !== s.id)))} />
                        <AgentIcon agent={s.agent} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-sm">{s.title}</span>
                        {s.evals?.length ? <Badge variant="good">judged</Badge> : null}
                        <span className="text-xs text-muted-foreground">{fmtRelative(s.meta.startedAt)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <EmptyState title="No sessions loaded" description="Connect a source first." action={<Link to="/"><Button size="sm">Sources</Button></Link>} />
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="4 · Privacy & run" />
          <CardBody className="space-y-3">
            <div className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Shield className="size-3.5" /> Redact before sending
              </div>
              {(['secrets', 'emails', 'homePaths', 'thinking', 'toolOutputs'] as const).map((k) => (
                <label key={k} className="flex items-center justify-between text-sm">
                  {{ secrets: 'Secrets & tokens', emails: 'E-mail addresses', homePaths: 'Home-path user names', thinking: 'Model thinking', toolOutputs: 'Tool outputs' }[k]}
                  <Switch checked={redact[k]} onCheckedChange={(v) => setRedact({ ...redact, [k]: v })} />
                </label>
              ))}
            </div>
            <Button className="w-full" onClick={run} disabled={!runnerReady || running || !selected.length}>
              {running ? <Loader2 className="animate-spin" /> : <Play />}
              {runner === 'file' ? 'Create job for my agent' : runner === 'bridge' ? `Run with ${bridgeState.agent}` : `Run with ${settings.model}`}
            </Button>
            {!runnerReady && <p className="text-center text-xs text-muted-foreground">Connect the selected analyst in step 1 first.</p>}
          </CardBody>
        </Card>
      </div>

      {active && <ActiveJob job={active} log={log} />}

      <Card className="mt-6">
        <CardHeader title="Job history" description="Stored in this browser" />
        <CardBody>
          {jobs.length ? (
            <ul className="divide-y divide-border">
              {jobs.map((j) => (
                <li key={j.id} className="flex items-center gap-3 py-2 text-sm">
                  {j.state === 'done' ? <CheckCircle2 className="size-4 text-good" /> : j.state === 'error' ? <AlertTriangle className="size-4 text-critical" /> : <Circle className="size-4 text-muted-foreground" />}
                  <span className="font-medium">{JOB_LABEL[j.type]}</span>
                  <Badge variant="outline">{j.runner}</Badge>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                    {j.sessionIds.length} session(s){j.agent ? ` · ${j.agent}` : ''}
                    {j.message ? ` · ${j.message}` : ''}
                  </span>
                  <span className="text-xs text-muted-foreground">{fmtRelative(j.createdAt)}</span>
                  <Button size="xs" variant="ghost" onClick={() => setActive(j)}>
                    Open
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No jobs yet.</p>
          )}
        </CardBody>
      </Card>

      <BundledSkills />
    </div>
  );
}

function RunnerCard({ active, onClick, icon, title, subtitle, ready, children }: { active: boolean; onClick: () => void; icon: React.ReactNode; title: string; subtitle: string; ready: boolean; children: React.ReactNode }) {
  return (
    <div role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => e.key === 'Enter' && onClick()} className={cn('cursor-pointer rounded-xl border bg-card p-4 transition-colors', active ? 'border-primary ring-2 ring-primary/30' : 'border-border hover:bg-muted/40')} aria-pressed={active}>
      <div className="mb-2 flex items-center gap-2.5">
        <div className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-4">{icon}</div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{title}</div>
          <div className="text-[11px] text-muted-foreground">{subtitle}</div>
        </div>
        <Badge variant={ready ? 'good' : 'outline'}>{ready ? <><CheckCircle2 /> ready</> : 'not set up'}</Badge>
      </div>
      {children}
    </div>
  );
}

function ApiKeyForm() {
  const apiKey = useStore((s) => s.apiKey);
  const settings = useStore((s) => s.settings);
  const [show, setShow] = React.useState(false);
  return (
    <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
      <div className="flex gap-2">
        <NativeSelect value={settings.provider} onChange={(e) => useStore.getState().setSettings({ provider: e.target.value as LlmProvider, model: DEFAULT_MODELS[e.target.value as LlmProvider] })} aria-label="Provider">
          <option value="anthropic">Anthropic</option>
          <option value="openai">OpenAI</option>
          <option value="openrouter">OpenRouter</option>
        </NativeSelect>
        <Input value={settings.model} onChange={(e) => useStore.getState().setSettings({ model: e.target.value })} className="h-8 font-mono text-xs" aria-label="Model" />
      </div>
      <div className="relative">
        <Input type={show ? 'text' : 'password'} value={apiKey} onChange={(e) => useStore.getState().setApiKey(e.target.value)} placeholder="API key" className="h-8 pr-8 font-mono text-xs" autoComplete="off" />
        <button className="absolute right-2 top-2 text-muted-foreground" onClick={() => setShow(!show)} aria-label={show ? 'Hide key' : 'Show key'}>
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      <label className="flex items-center justify-between text-xs text-muted-foreground">
        Remember key in this browser
        <Switch checked={settings.rememberKey} onCheckedChange={(v) => useStore.getState().setSettings({ rememberKey: v })} />
      </label>
      <p className="flex gap-1 text-[11px] text-muted-foreground">
        <Info className="mt-px size-3 shrink-0" /> The key is sent only to the provider. Use a key with a spend limit. Anthropic requests enable server-side refusal fallback.
      </p>
    </div>
  );
}

function ActiveJob({ job, log }: { job: JobRecord; log: string[] }) {
  const workspace = useStore((s) => s.workspace);
  const [pasteOpen, setPasteOpen] = React.useState(false);
  const [paste, setPaste] = React.useState('');
  const cmds = jobCommands(job.id);
  const [agentCmd, setAgentCmd] = React.useState(cmds[0].agent);
  const cmd = cmds.find((c) => c.agent === agentCmd)!;

  return (
    <Card className="mt-6 border-primary/40">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            {job.state === 'done' ? <CheckCircle2 className="size-4 text-good" /> : job.state === 'error' ? <AlertTriangle className="size-4 text-critical" /> : <Loader2 className="size-4 animate-spin text-primary" />}
            {JOB_LABEL[job.type]} · {job.state === 'waiting' ? 'waiting for your agent' : job.state}
          </span>
        }
        description={`Job ${job.id} · ${job.sessionIds.length} session(s)${job.message ? ' · ' + job.message : ''}`}
      />
      <CardBody className="space-y-4">
        {job.runner === 'file' && job.state !== 'done' && (
          <div className="space-y-2">
            <div className="text-sm">
              Open a terminal in <b>{workspace?.name ?? 'your workspace'}</b> and run:
            </div>
            <Segmented value={agentCmd} onChange={setAgentCmd} options={cmds.map((c) => ({ value: c.agent, label: c.label }))} className="flex-wrap" />
            <div className="flex items-center gap-2 rounded-lg border border-border bg-code px-3 py-2">
              <Terminal className="size-4 shrink-0 text-muted-foreground" />
              <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs">{cmd.command}</code>
              <CopyButton text={cmd.command} label="Copy command" />
            </div>
            <p className="text-xs text-muted-foreground">
              The skill reads <code className="font-mono">.asa/jobs/{job.id}/job.json</code> and writes <code className="font-mono">output/result.json</code>. This page checks for it every 2 seconds.{' '}
              <button className="text-primary hover:underline" onClick={() => setPasteOpen(true)}>
                Paste a result manually
              </button>
            </p>
          </div>
        )}
        {log.length > 0 && <CodeBlock value={log.join('\n')} title="Progress" language="text" maxHeight={180} />}
        {job.state === 'done' && job.type !== 'recommend-skills' && (
          <p className="text-sm">
            Results were added to each session's <b>Evals</b> / <b>Insights</b> tab.{' '}
            {job.sessionIds.slice(0, 5).map((id) => (
              <Link key={id} to={`/sessions/${encodeURIComponent(id)}?tab=${job.type === 'judge' ? 'evals' : 'insights'}`} className="mr-2 text-primary hover:underline">
                open
              </Link>
            ))}
          </p>
        )}
        {job.skills && <RecommendedSkills skills={job.skills} notes={job.notes} />}
      </CardBody>
      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent title="Paste agent output" description="Paste the JSON (or Markdown) your agent produced for this job.">
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={12} className="w-full rounded-lg border border-input bg-card p-2 font-mono text-xs" />
          <div className="mt-3 flex justify-end">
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
                  toast.success('Result imported');
                  setPasteOpen(false);
                } catch (e: any) {
                  toast.error(e.message);
                }
              }}
            >
              Import
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function RecommendedSkills({ skills, notes }: { skills: RecommendedSkill[]; notes?: string }) {
  const workspace = useStore((s) => s.workspace);
  const [view, setView] = React.useState<RecommendedSkill | null>(null);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        {skills.map((s) => (
          <div key={s.name} className="rounded-xl border border-border p-3">
            <div className="flex items-center gap-2">
              <Lightbulb className="size-4 text-warning" />
              <span className="font-mono text-sm font-semibold">{s.name}</span>
            </div>
            <p className="mt-1 text-xs">{s.description}</p>
            <p className="mt-1 text-xs text-muted-foreground">{s.why}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="xs" variant="outline" onClick={() => setView(s)}>
                View SKILL.md
              </Button>
              <Button size="xs" variant="outline" onClick={() => download(`${s.name}-SKILL.md`, s.skillMd, 'text/markdown')}>
                <Download /> Download
              </Button>
              <Button
                size="xs"
                disabled={!workspace}
                onClick={async () => {
                  if (!workspace) return;
                  await installSkill(workspace, s.name, s.skillMd);
                  toast.success(`Installed ${s.name}`, { description: `${workspace.name}/.claude/skills/${s.name}/SKILL.md` });
                }}
                title={workspace ? '' : 'Choose a workspace (file bridge) first'}
              >
                <PackagePlus /> Install to workspace
              </Button>
            </div>
          </div>
        ))}
      </div>
      {notes && (
        <div className="rounded-xl border border-border p-3">
          <Markdown>{notes}</Markdown>
        </div>
      )}
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        {view && (
          <DialogContent wide title={view.name} description="Review the skill before installing it">
            <CodeBlock value={view.skillMd} language="text" title="SKILL.md" maxHeight={520} />
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

function BundledSkills() {
  const [view, setView] = React.useState<(typeof BUNDLED_SKILLS)[number] | null>(null);
  return (
    <Card className="mt-6">
      <CardHeader title="Bundled analysis skills" description="Installed into .claude/skills/ (Claude Code, OpenCode) and .agents/skills/ (Codex, Pi, Copilot and others) in your workspace." />
      <CardBody className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {BUNDLED_SKILLS.map((s) => (
          <button key={s.name} onClick={() => setView(s)} className="cursor-pointer rounded-lg border border-border p-2.5 text-left hover:bg-muted/60">
            <div className="font-mono text-xs font-semibold">{s.name}</div>
            <div className="text-[11px] text-muted-foreground">{s.title}</div>
          </button>
        ))}
      </CardBody>
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        {view && (
          <DialogContent wide title={view.name} description={view.title}>
            <div className="mb-2 flex justify-end">
              <Button size="xs" variant="outline" onClick={() => download(`${view.name}-SKILL.md`, view.content, 'text/markdown')}>
                <Download /> Download
              </Button>
            </div>
            <Markdown>{view.content.replace(/^---[\s\S]*?---/, '')}</Markdown>
          </DialogContent>
        )}
      </Dialog>
    </Card>
  );
}
