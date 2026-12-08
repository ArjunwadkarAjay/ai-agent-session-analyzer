import * as React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import i18n from 'i18next';
import { toast } from 'sonner';
import { Activity, AlertTriangle, CheckCircle2, Download, Eye, Gavel, Lightbulb, ListChecks, FileText, Wand2, XCircle, Search, Loader2, Filter, Plus, Trash2, X } from 'lucide-react';
import { redactSession, type JobType, type RecommendedSkill } from '@asa/core';
import { loadJobs, cancelBridgeJob, retryJob, saveJob, enqueueBridgeJob, type JobRecord } from '@/lib/jobs';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Input, PageHeader } from '@/components/ui/primitives';
import { Checkbox, Dialog, DialogContent, NativeSelect, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/overlay';
import { AgentIcon } from '@/components/bits';
import { CodeBlock, CopyButton, Markdown } from '@/components/content';
import { getMetrics, useStore, useSessionList } from '@/lib/store';
import { useConnection } from '@/lib/connection';
import { judgeSession, summarizeSession, optimizeSession, recommendSkills } from '@/lib/llm';
import { useFormat } from '@/i18n';
import { cn } from '@/lib/utils';
import { shortcutLabel } from '@/lib/shortcuts';

type JobFilterColumn = 'started' | 'duration' | 'tools' | 'tokens' | 'cost' | 'score';
type JobFilterOperator = 'gte' | 'lte' | 'eq' | 'gt' | 'lt';
type JobColumnFilter = { id: number; column: JobFilterColumn; operator: JobFilterOperator; value: string };

const JOB_FILTER_COLUMNS: { value: JobFilterColumn }[] = [
  { value: 'started' },
  { value: 'duration' },
  { value: 'tools' },
  { value: 'tokens' },
  { value: 'cost' },
  { value: 'score' },
];
const JOB_FILTER_OPERATORS: { value: JobFilterOperator }[] = [
  { value: 'gte' },
  { value: 'lte' },
  { value: 'eq' },
  { value: 'gt' },
  { value: 'lt' },
];

function JobFilterBuilder({ filters, setFilters }: { filters: JobColumnFilter[]; setFilters: React.Dispatch<React.SetStateAction<JobColumnFilter[]>> }) {
  const { t } = useTranslation();
  const activeCount = filters.filter((f) => f.value.trim() !== '').length;
  const update = (id: number, patch: Partial<JobColumnFilter>) => setFilters((current) => current.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant={activeCount ? 'secondary' : 'outline'} size="sm" aria-label={t('filters.open')}>
          <Filter /> {t('filters.button')}{activeCount > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 text-primary-foreground">{activeCount}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(22rem,calc(100vw-2rem))]" align="end">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div><div className="text-sm font-semibold">{t('filters.title')}</div><p className="mt-0.5 text-xs text-muted-foreground">{t('filters.desc')}</p></div>
          {activeCount > 0 && <button type="button" onClick={() => setFilters([])} className="text-xs font-medium text-primary hover:underline">{t('filters.clearAll')}</button>}
        </div>
        <div className="space-y-2">
          {filters.map((filter) => <div key={filter.id} className="flex items-center gap-1.5">
            <NativeSelect className="min-w-0 flex-1" value={filter.column} onChange={(e) => update(filter.id, { column: e.target.value as JobFilterColumn })} aria-label={t('filters.column')}>
              {JOB_FILTER_COLUMNS.map((column) => <option key={column.value} value={column.value}>{t(`filters.columns.${column.value}`)}</option>)}
            </NativeSelect>
            <NativeSelect className="min-w-0 flex-[1.15]" value={filter.operator} onChange={(e) => update(filter.id, { operator: e.target.value as JobFilterOperator })} aria-label={t('filters.operator')}>
              {JOB_FILTER_OPERATORS.map((operator) => <option key={operator.value} value={operator.value}>{t(`filters.ops.${operator.value}`)}</option>)}
            </NativeSelect>
            <input type={filter.column === 'started' ? 'datetime-local' : 'number'} min={filter.column === 'started' ? undefined : 0} step={filter.column === 'started' ? 60 : filter.column === 'cost' ? 0.01 : 1} value={filter.value} onChange={(e) => update(filter.id, { value: e.target.value })} placeholder={filter.column === 'started' ? undefined : t('filters.valuePlaceholder')} aria-label={t('filters.value')} className={cn('h-9 rounded-ui-sm border border-input bg-card px-2 text-xs shadow-ui-sm outline-none focus:border-ring', filter.column === 'started' ? 'w-40' : 'w-20')} />
            <button type="button" onClick={() => setFilters((current) => current.filter((f) => f.id !== filter.id))} className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-ui-sm text-muted-foreground hover:bg-muted hover:text-critical" aria-label={t('filters.remove')}><Trash2 className="size-3.5" /></button>
          </div>)}
        </div>
        <Button variant="ghost" size="sm" onClick={() => setFilters((current) => [...current, { id: Date.now() + current.length, column: 'tools', operator: 'gte', value: '' }])} className="mt-3 w-full border border-dashed border-border-strong"><Plus /> {t('filters.add')}</Button>
      </PopoverContent>
    </Popover>
  );
}

const JOB_TYPES: { id: JobType; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'judge', icon: Gavel },
  { id: 'recommend-skills', icon: Lightbulb },
  { id: 'optimize', icon: Wand2 },
  { id: 'summarize', icon: FileText },
];

function StatusIcon({ state }: { state: JobRecord['state'] }) {
  if (state === 'done') return <CheckCircle2 className="size-4 text-good" />;
  if (state === 'error') return <AlertTriangle className="size-4 text-critical" />;
  if (state === 'cancelled') return <XCircle className="size-4 text-muted-foreground" />;
  return <Loader2 className="size-4 animate-spin text-primary" />;
}

export default function JobsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const sessions = useSessionList();
  const allSessions = useStore((s) => s.sessions);
  const redact = useStore((s) => s.settings.redact);
  const settings = useStore((s) => s.settings);
  const engine = useConnection((s) => s.engine);
  const bridgeStatus = useConnection((s) => s.status);
  const bridgeAgent = useConnection((s) => s.agent);
  const apiKey = useStore((s) => s.apiKey);
  const [jobs, setJobs] = React.useState<JobRecord[]>([]);
  const [type, setType] = React.useState<JobType>('judge');
  const [selected, setSelected] = React.useState<string[]>([]);
  const [query, setQuery] = React.useState('');
  const [project, setProject] = React.useState('');
  const [columnFilters, setColumnFilters] = React.useState<JobColumnFilter[]>([]);
  const [running, setRunning] = React.useState(false);
  const [openJob, setOpenJob] = React.useState<JobRecord | null>(null);
  const [expandedJobId, setExpandedJobId] = React.useState<string | null>(null);
  const [openResultJobId, setOpenResultJobId] = React.useState<string | null>(null);

  const refresh = React.useCallback(() => void loadJobs().then((loaded) => {
    setJobs(loaded);
    setOpenJob((current) => current ? loaded.find((j) => j.id === current.id) ?? current : current);
  }), []);
  React.useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 1000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const projects = React.useMemo(() => [...new Set(sessions.map((s) => s.meta.project).filter(Boolean) as string[])].sort(), [sessions]);
  const activeColumnFilters = columnFilters.filter((filter) => filter.value.trim() !== '' && (filter.column === 'started' ? Number.isFinite(Date.parse(filter.value)) : Number.isFinite(Number(filter.value))));
  const filtered = sessions.filter((s) => {
    if (project && s.meta.project !== project) return false;
    if (query && !`${s.title} ${s.meta.project ?? ''}`.toLowerCase().includes(query.toLowerCase())) return false;
    const metrics = getMetrics(s);
    return activeColumnFilters.every((filter) => {
      const value = filter.column === 'started' ? Date.parse(filter.value) : Number(filter.value);
      const actual = { started: s.meta.startedAt ?? 0, duration: metrics.durationMs / 1000, tools: metrics.toolCalls, tokens: metrics.totalTokens, cost: metrics.cost, score: metrics.scores.overall }[filter.column];
      if (filter.column === 'started' && filter.operator === 'eq') return actual >= value && actual < value + 60_000;
      return filter.operator === 'gte' ? actual >= value : filter.operator === 'lte' ? actual <= value : filter.operator === 'eq' ? actual === value : filter.operator === 'gt' ? actual > value : actual < value;
    });
  });
  const chosen = sessions.filter((s) => selected.includes(s.id));
  const ready = engine === 'api' ? !!apiKey : bridgeStatus === 'connected';

  const clearSessionFilters = () => {
    setQuery('');
    setProject('');
    setColumnFilters([]);
  };

  const run = async () => {
    if (!chosen.length) return toast.error(t('lab.selectOne'));
    setRunning(true);
    const runner = engine === 'api' ? 'api' : 'bridge';
    const job: JobRecord = { id: `${Date.now().toString(36)}-${type}`, type, createdAt: Date.now(), sessionIds: chosen.map((s) => s.id), runner, state: runner === 'bridge' ? 'waiting' : 'running' };
    setOpenJob(job);
    const input = chosen.map((s) => (Object.values(redact).some(Boolean) ? redactSession(s, redact) : s));
    let apiOutput = '';
    let apiActivity = [i18n.t('jobs.status.apiStarted')];
    let apiLastPersist = 0;
    let apiPersist: Promise<void> = Promise.resolve();
    const apiSnapshot = (message = i18n.t('jobs.status.generating')): JobRecord => ({ ...job, state: 'running', message, liveOutput: apiOutput, activity: apiActivity });
    const onApiText = (text: string) => {
      apiOutput += text;
      apiActivity = [...apiActivity.filter((x) => x !== i18n.t('jobs.status.receiving')), i18n.t('jobs.status.receiving')];
      setOpenJob(apiSnapshot());
      const now = Date.now();
      if (now - apiLastPersist > 250) {
        apiLastPersist = now;
        const snapshot = apiSnapshot();
        apiPersist = apiPersist.then(() => saveJob(snapshot));
      }
    };
    try {
      if (runner === 'bridge') {
        const next = await enqueueBridgeJob(job, bridgeAgent, chosen, redact);
        setOpenJob(next);
      } else if (type === 'recommend-skills') {
        await saveJob(apiSnapshot());
        const r = await recommendSkills(input, onApiText);
        await apiPersist;
        const done = { ...apiSnapshot(i18n.t('jobs.status.apiDone')), state: 'done' as const, finishedAt: Date.now(), skills: r.skills, notes: r.notes, agent: `${settings.provider}:${r.model}` };
        await saveJob(done);
        setOpenJob(done);
      } else {
        await saveJob(apiSnapshot());
        let n = 0;
        for (const session of input) {
          apiActivity = [...apiActivity, `Analyzing: ${session.title}`].slice(-80);
          if (type === 'judge') useStore.getState().addEval(session.id, await judgeSession(session, onApiText));
          else {
            const result = type === 'summarize' ? await summarizeSession(session, onApiText) : await optimizeSession(session, onApiText);
            useStore.getState().addInsight(session.id, { id: `ins_${Date.now()}_${n}`, createdAt: Date.now(), source: `${settings.provider}:${result.model}`, kind: type === 'summarize' ? 'Summary' : 'Optimization', markdown: result.markdown });
          }
          n++;
        }
        await apiPersist;
        const done = { ...apiSnapshot(`${n} result(s) imported`), state: 'done' as const, finishedAt: Date.now(), message: `${n}`, agent: settings.provider };
        await saveJob(done);
        setOpenJob(done);
      }
      toast.success(t('lab.complete'));
    } catch (e: any) {
      await apiPersist;
      const failed = runner === 'api'
        ? { ...apiSnapshot(), state: 'error' as const, finishedAt: Date.now(), message: e?.message ?? String(e) }
        : { ...job, state: 'error' as const, finishedAt: Date.now(), message: e?.message ?? String(e) };
      await saveJob(failed);
      setOpenJob(failed);
      toast.error(t('lab.failed'), { description: e?.message });
    } finally {
      setRunning(false);
      refresh();
    }
  };

  const retry = async (job: JobRecord) => {
    try {
      const input = job.sessionIds.map((id) => allSessions[id]).filter(Boolean);
      const next = await retryJob(job, input, job.agent || bridgeAgent, redact);
      setOpenJob(next);
      refresh();
    } catch (e: any) {
      toast.error(t('lab.failed'), { description: e.message });
    }
  };

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader title={t('nav.lab')} description={t('lab.desc').replace('⌘J', shortcutLabel('j'))} actions={<Link to="/lab"><Button size="sm" variant="outline">{t('nav.jobs')}</Button></Link>} />

      <Card>
        <CardHeader title={t('lab.s3')} description={t('lab.s3Desc')} />
        <CardBody className="space-y-3">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('lab.s3')}>
            {JOB_TYPES.map((item) => (
              <button key={item.id} type="button" role="radio" aria-checked={type === item.id} onClick={() => setType(item.id)} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${type === item.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:border-border-strong'}`}>
                <item.icon className="size-3.5" /> {t(`lab.jobs.${item.id}`)}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{t(`lab.jobs.${type}Desc`)}</p>
          {sessions.length ? (
            <Card>
              <div className="flex flex-wrap items-center gap-2 border-b border-border p-2.5">
                <Input icon={<Search />} wrapperClassName="min-w-48 flex-1" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('common.filter')} className="h-8" />
                <NativeSelect className="h-8 w-full sm:w-auto sm:min-w-36" value={project} onChange={(e) => setProject(e.target.value)} aria-label={t('filters.project')}>
                  <option value="">{t('filters.allProjects')}</option>
                  {projects.map((item) => <option key={item} value={item}>{item}</option>)}
                </NativeSelect>
                <JobFilterBuilder filters={columnFilters} setFilters={setColumnFilters} />
                {(query || project || activeColumnFilters.length > 0) && <Button size="xs" variant="ghost" onClick={clearSessionFilters}><X /> {t('filters.clear')}</Button>}
                <span className="text-xs text-muted-foreground">{t('lab.sessionsSelected', { count: selected.length })}</span>
                <Button size="xs" variant="ghost" onClick={() => setSelected(filtered.map((s) => s.id))}>{t('common.all')}</Button>
                <Button size="xs" variant="ghost" onClick={() => setSelected([])}>{t('common.none')}</Button>
              </div>
              <ul className="scroll-thin max-h-60 divide-y divide-border overflow-y-auto">
                {filtered.map((s) => <li key={s.id}><label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50"><Checkbox checked={selected.includes(s.id)} onCheckedChange={(value) => setSelected((current) => value ? [...new Set([...current, s.id])] : current.filter((id) => id !== s.id))} /><AgentIcon agent={s.agent} size="sm" /><span className="min-w-0 flex-1 truncate text-sm">{s.title}</span><span className="text-xs text-muted-foreground">{f.relative(s.meta.startedAt)}</span></label></li>)}
              </ul>
            </Card>
          ) : <EmptyState icon={<ListChecks />} title={t('lab.noSessions')} description={t('lab.noSessionsBody')} />}
          <Button onClick={() => void run()} loading={running} disabled={!ready || !selected.length}>{engine === 'api' ? t('lab.runApi', { model: settings.model }) : t('lab.runBridge', { agent: bridgeAgent })}</Button>
          {!ready && <span className="ms-2 text-xs text-muted-foreground">{t('lab.connectFirst')}</span>}
          {openJob && <JobDetails job={openJob} />}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={t('lab.history')} description={t('lab.historyDesc')} />
        <CardBody>
          {jobs.length ? <ul className="divide-y divide-border">{jobs.map((job) => {
            const canOpenResult = job.state === 'done' && ((job.type === 'recommend-skills' && Boolean(job.skills?.length || job.notes)) || (job.type !== 'recommend-skills' && job.sessionIds.length > 0));
            const expanded = expandedJobId === job.id;
            const toggleDetails = () => setExpandedJobId((current) => current === job.id ? null : job.id);
            return <li key={job.id}>
              <div className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <StatusIcon state={job.state} />
                <span className="font-medium">{t(`lab.jobs.${job.type}`)}</span>
                <Badge variant="outline">{job.runner}</Badge>
                <span className="min-w-32 flex-1 text-xs text-muted-foreground">{t(`lab.states.${job.state}`, { defaultValue: job.state })} · {t('common.sessionsCount', { count: job.sessionIds.length })}{job.agent ? ` · ${job.agent}` : ''}{job.message ? ` · ${job.message}` : ''}{job.state === 'running' && job.activity?.length ? <span className="ltr mt-0.5 block truncate font-mono text-[11px] text-foreground/70">{job.activity[job.activity.length - 1].replace(/^Thinking:\s*/, '')}</span> : null}</span>
                <span className="text-xs text-muted-foreground">{f.relative(job.createdAt)}</span>
                {(job.activity?.length || job.liveOutput) && <Button size="xs" variant="ghost" title={t('jobs.showActivity')} aria-label={t('jobs.showActivity')} aria-expanded={expanded} onClick={toggleDetails}><Activity /></Button>}
                {(job.state === 'waiting' || job.state === 'running') && job.runner === 'bridge' && <Button size="xs" variant="ghost" onClick={() => void cancelBridgeJob(job.id).then(refresh)}>{t('common.cancel')}</Button>}
                {canOpenResult && (job.type === 'recommend-skills' ? <Button size="xs" variant="ghost" aria-expanded={openResultJobId === job.id} onClick={() => setOpenResultJobId((current) => current === job.id ? null : job.id)}>{t('common.open')}</Button> : <Link to={jobResultPath(job)}><Button size="xs" variant="ghost">{t('common.open')}</Button></Link>)}
                {(job.state === 'error' || job.state === 'cancelled') && <Button size="xs" variant="ghost" onClick={() => void retry(job)}>{t('common.retry')}</Button>}
              </div>
              {(expanded || openResultJobId === job.id) && <div className="pb-3"><JobDetails job={job} inline showResult={openResultJobId === job.id} showActivity={expanded} /></div>}
            </li>;
          })}</ul> : <EmptyState icon={<ListChecks />} title={t('lab.noJobs')} description={t('lab.historyDesc')} />}
        </CardBody>
      </Card>
    </div>
  );
}

export function JobDetails({ job, inline = false, showResult = true, showActivity = true }: { job: JobRecord; inline?: boolean; showResult?: boolean; showActivity?: boolean }) {
  const { t } = useTranslation();
  const active = job.state === 'waiting' || job.state === 'running';
  return <Card className={`border-dashed ${inline ? 'bg-muted/20' : ''}`}><CardBody className="space-y-3 pt-4">
    <div className="flex items-center gap-2 text-sm font-medium"><StatusIcon state={job.state} />{t(`lab.jobs.${job.type}`)} · {t(`lab.states.${job.state}`, { defaultValue: job.state })}{active && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}</div>
    {job.message && <p className="text-xs text-muted-foreground">{job.message}</p>}
    {showActivity && (job.activity?.length || job.liveOutput) ? <div className="grid items-stretch gap-3 lg:grid-cols-2">
      {job.activity?.length ? <ActivityFeed activity={job.activity} title={job.runner === 'bridge' ? t('jobs.acpActivity') : t('jobs.activity')} /> : <div />}
      {job.liveOutput && <CodeBlock value={job.liveOutput} language="json" title={t('jobs.modelOutput')} maxHeight={300} className="h-[340px]" wrapDefault={false} />}
    </div> : showActivity && active ? <p className="rounded-ui-sm bg-muted px-3 py-2 text-xs text-muted-foreground">{t('jobs.starting')}</p> : null}
    {showResult && job.type === 'recommend-skills' && job.state === 'done' && <RecommendedSkills skills={job.skills ?? []} notes={job.notes} />}
    {job.state === 'done' && job.type !== 'recommend-skills' && <p className="text-xs text-muted-foreground">{t('lab.resultsAdded')}</p>}
  </CardBody></Card>;
}

function parseSkillMarkdown(value: string) {
  const normalized = value.replace(/^\uFEFF/, '').replace(/\\n/g, '\n');
  const match = normalized.match(/^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/);
  if (!match) return { frontmatter: [] as { key: string; value: string }[], body: normalized };
  const frontmatter = match[1].split('\n').flatMap((line) => {
    const separator = line.indexOf(':');
    if (separator < 1) return [];
    const key = line.slice(0, separator).trim();
    let item = line.slice(separator + 1).trim();
    if ((item.startsWith('"') && item.endsWith('"')) || (item.startsWith("'") && item.endsWith("'"))) item = item.slice(1, -1);
    return [{ key, value: item }];
  });
  return { frontmatter, body: normalized.slice(match[0].length).trim() };
}

function downloadSkill(skill: RecommendedSkill) {
  const blob = new Blob([skill.skillMd], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${skill.name || 'skill'}-SKILL.md`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function RecommendedSkills({ skills, notes }: { skills: RecommendedSkill[]; notes?: string }) {
  const { t } = useTranslation();
  const [selected, setSelected] = React.useState<RecommendedSkill | null>(null);
  if (!skills.length && !notes) return <p className="text-xs text-muted-foreground">{t('jobs.noSkills')}</p>;
  return <>
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{t('jobs.recommended')}</h3>
          <p className="text-xs text-muted-foreground">{t('jobs.recommendedDesc')}</p>
        </div>
        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">{skills.length} {skills.length === 1 ? 'skill' : 'skills'}</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {skills.map((skill) => <div key={`${skill.name}-${skill.skillMd}`} className="rounded-ui border border-border bg-muted/20 p-3">
          <div className="flex items-start gap-2">
            <FileText className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-mono text-sm font-semibold">{skill.name}</div>
              <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{skill.description || t('jobs.skillFallback')}</p>
            </div>
          </div>
          {skill.why && <p className="mt-2 border-t border-border/70 pt-2 text-xs leading-relaxed text-muted-foreground"><span className="font-medium text-foreground/75">{t('jobs.why')}</span>{skill.why}</p>}
          <div className="mt-3 flex gap-2">
            <Button size="xs" variant="outline" onClick={() => setSelected(skill)}><Eye /> {t('common.open')}</Button>
            <Button size="xs" variant="ghost" onClick={() => downloadSkill(skill)}><Download /> {t('common.download')}</Button>
          </div>
        </div>)}
      </div>
      {notes && <div className="rounded-ui border border-border bg-muted/30 p-3"><div className="mb-1 text-xs font-semibold">{t('jobs.notes')}</div><Markdown className="text-xs">{notes}</Markdown></div>}
    </div>
    <SkillPreviewDialog skill={selected} onOpenChange={(open) => { if (!open) setSelected(null); }} />
  </>;
}

function SkillPreviewDialog({ skill, onOpenChange }: { skill: RecommendedSkill | null; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation();
  const parsed = skill ? parseSkillMarkdown(skill.skillMd) : null;
  return <Dialog open={!!skill} onOpenChange={onOpenChange}>
    <DialogContent wide title={skill ? <span className="font-mono">{skill.name}/SKILL.md</span> : t('jobs.preview')} description={t('jobs.previewDesc')} footer={skill ? <Button onClick={() => downloadSkill(skill)}><Download /> {t('jobs.downloadSkill')}</Button> : undefined}>
      {skill && parsed && <div className="space-y-4">
        <section className="overflow-hidden rounded-ui border border-border bg-muted/20">
          <div className="border-b border-border bg-muted/50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t('jobs.frontmatter')}</div>
          <dl className="divide-y divide-border/70">
            {parsed.frontmatter.length ? parsed.frontmatter.map((item) => <div key={item.key} className="grid gap-1 px-3 py-2 sm:grid-cols-[9rem_1fr] sm:gap-3"><dt className="font-mono text-xs font-semibold text-primary">{item.key}</dt><dd className="break-words text-sm text-foreground/85">{item.value || <span className="text-muted-foreground">—</span>}</dd></div>) : <div className="px-3 py-3 text-sm text-muted-foreground">{t('jobs.noFrontmatter')}</div>}
          </dl>
        </section>
        <section>
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t('jobs.instructions')}</div>
          {parsed.body ? <Markdown>{parsed.body}</Markdown> : <p className="text-sm text-muted-foreground">{t('jobs.noInstructions')}</p>}
        </section>
      </div>}
    </DialogContent>
  </Dialog>;
}

function ActivityFeed({ activity, title }: { activity: string[]; title: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex h-[340px] min-h-0 flex-col overflow-hidden rounded-ui border border-border bg-code" dir="ltr">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-2.5 py-1">
        <span className="truncate text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{title}</span>
        <CopyButton text={activity.join('\n')} />
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-auto p-2">
        <ul className="space-y-1.5">
          {activity.map((entry, index) => {
            const thinking = entry.startsWith('Thinking:');
            const body = thinking ? entry.slice('Thinking:'.length).trim() : entry;
            return (
              <li key={`${index}-${entry}`} className="rounded-ui-sm border border-border/60 bg-muted/45 px-2.5 py-1.5 text-[11px] leading-relaxed">
                {thinking ? <span className="me-1.5 rounded-full bg-primary/10 px-1.5 py-0.5 font-sans text-[10px] font-medium text-primary">{t('jobs.thinking')}</span> : <span className="me-1.5 text-muted-foreground">›</span>}
                <span className="text-foreground/85">{body}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function jobResultPath(job: JobRecord) {
  const tab = job.type === 'judge' ? 'evals' : 'insights';
  return `/sessions/${encodeURIComponent(job.sessionIds[0])}?tab=${tab}`;
}
