import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { RotateCcw, Plus, Trash2, Sparkles, RefreshCw, ExternalLink, Search, Download, Upload, Cloud, Save, Eye, CheckCircle2, CircleSlash2, ChevronDown } from 'lucide-react';
import { DEFAULT_WEIGHTS, CRITERIA, JUDGE_SYSTEM, SUMMARY_SYSTEM, OPTIMIZE_SYSTEM, RECOMMEND_SYSTEM, LITELLM_PRICES_URL, resolvePrice, type Price } from '@asa/core';
import { useStore } from '@/lib/store';
import { useFormat } from '@/i18n';
import { Button, Card, CardBody, CardHeader, Input, PageHeader, Badge, Textarea } from '@/components/ui/primitives';
import { Slider, Switch, Segmented } from '@/components/ui/overlay';
import { AppearanceControls } from '@/components/ThemeMenu';
import { ScorePill, useLabels } from '@/components/bits';
import { useConnection } from '@/lib/connection';
import { bridge } from '@/lib/bridge';
import { loadJobs, restoreJobs, type JobRecord } from '@/lib/jobs';
import { exportAssistantData, importAssistantData, type AssistantBackup } from '@/lib/assistant';
import { useAppearance, type Accent, type Density, type ThemeMode } from '@/lib/theme';
import { exportIndexedDb, importIndexedDb, lsGet, lsSet, type IndexedDbBackup } from '@/lib/db';
import { BUNDLED_SKILLS } from '@asa/skills';

function Preview() {
  const { t } = useTranslation();
  const [seg, setSeg] = React.useState<'a' | 'b'>('a');
  return (
    <div className="flex flex-col gap-3 rounded-ui border border-dashed border-border-strong p-4">
      <div className="text-xs font-medium text-muted-foreground">{t('appearance.preview')}</div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm">
          <Sparkles /> {t('common.save')}
        </Button>
        <Button size="sm" variant="outline">
          {t('common.cancel')}
        </Button>
        <Badge variant="primary">{t('export.recommended')}</Badge>
        <ScorePill value={86} />
      </div>
      <Input placeholder={t('common.search')} />
      <div className="flex items-center gap-3">
        <Segmented value={seg} onChange={setSeg} options={[{ value: 'a', label: t('appearance.light') }, { value: 'b', label: t('appearance.dark') }]} />
        <Switch defaultChecked aria-label={t('appearance.preview')} />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { t } = useTranslation();
  const L = useLabels();
  const settings = useStore((s) => s.settings);
  const set = useStore.getState().setSettings;
  const w = settings.weights;
  const sum = w.reliability + w.efficiency + w.process + w.autonomy;
  const [tab, setTab] = React.useState<'general' | 'ai' | 'data'>('general');

  return (
    <div className="max-w-4xl">
      <PageHeader title={t('settings.title')} description={t('settings.desc')} />
      <div className="mb-5 flex gap-1 overflow-x-auto rounded-ui-sm border border-border bg-muted/50 p-1" role="tablist" aria-label={t('settings.tabsLabel')}>
        {(['general', 'ai', 'data'] as const).map((x) => <button key={x} role="tab" aria-selected={tab === x} className={`whitespace-nowrap rounded-ui-sm px-4 py-2 text-sm transition-colors ${tab === x ? 'bg-card font-medium text-foreground shadow-ui-sm' : 'text-muted-foreground hover:bg-card/60 hover:text-foreground'}`} onClick={() => setTab(x)}>{t(`settings.tabs.${x}`)}</button>)}
      </div>
      {tab === 'general' && <>
      <Card>
        <CardHeader title={t('appearance.title')} />
        <CardBody className="grid gap-6 md:grid-cols-2">
          <AppearanceControls />
          <Preview />
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader
          title={t('settings.weights')}
          description={t('settings.weightsDesc')}
          action={
            <Button size="xs" variant="ghost" onClick={() => set({ weights: DEFAULT_WEIGHTS })}>
              <RotateCcw /> {t('common.reset')}
            </Button>
          }
        />
        <CardBody className="grid gap-5 sm:grid-cols-2">
          {(Object.keys(w) as (keyof typeof w)[]).map((k) => (
            <div key={k}>
              <div className="mb-2 flex justify-between text-sm">
                <span>{L.score(k)}</span>
                <span className="tabular-nums text-muted-foreground">{Math.round((w[k] / (sum || 1)) * 100)}%</span>
              </div>
              <Slider value={[w[k]]} min={0} max={1} step={0.05} onValueChange={([v]) => set({ weights: { ...w, [k]: v } })} aria-label={L.score(k)} />
            </div>
          ))}
        </CardBody>
      </Card>

      <PricingCard />

      <Card className="mt-4">
        <CardHeader title={t('settings.sharing')} />
        <CardBody className="space-y-4">
          <label className="block text-sm">
            <span className="mb-1.5 block text-muted-foreground">{t('settings.appUrl')}</span>
            <Input value={settings.appUrl} onChange={(e) => set({ appUrl: e.target.value })} className="ltr" />
          </label>
          <label className="block text-sm">
            <span className="mb-1.5 block text-muted-foreground">{t('settings.bridgeUrl')}</span>
            <Input value={settings.bridgeUrl} onChange={(e) => set({ bridgeUrl: e.target.value })} className="ltr font-mono text-xs" />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-4 text-sm">
            {t('settings.hideInjected')}
            <Switch checked={settings.hideInjected} onCheckedChange={(v) => set({ hideInjected: v })} />
          </label>
          <div>
            <div className="mb-2 text-sm text-muted-foreground">{t('settings.redactDefault')}</div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {(Object.keys(settings.redact) as (keyof typeof settings.redact)[]).map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <Switch checked={settings.redact[k]} onCheckedChange={(v) => set({ redact: { ...settings.redact, [k]: v } })} />
                  {t(`export.redactOpts.${k}`)}
                </label>
              ))}
            </div>
          </div>
        </CardBody>
      </Card>

      </>}
      {tab === 'ai' && <AiControls />}
      {tab === 'data' && <DataBackup />}
    </div>
  );
}

function AiControls() {
  const { t } = useTranslation();
  const L = useLabels();
  const settings = useStore((s) => s.settings);
  const set = useStore.getState().setSettings;
  const connection = useConnection();
  const [skill, setSkill] = React.useState(settings.skills[0]?.content ?? '# asa-run-job\n\nAdd local agent instructions here.');
  const [skillName, setSkillName] = React.useState(settings.skills[0]?.name ?? 'asa-run-job');
  const [scope, setScope] = React.useState<'project' | 'global'>('project');
  const [busy, setBusy] = React.useState(false);
  const [showPromptDefaults, setShowPromptDefaults] = React.useState(false);
  const [showMetricDefaults, setShowMetricDefaults] = React.useState(false);
  const [showSkillDefault, setShowSkillDefault] = React.useState(false);
  const bridgeReady = connection.status === 'connected';
  const bundledSkill = BUNDLED_SKILLS.find((saved) => saved.name === skillName)?.content ?? '';
  const updatePrompt = (task: keyof typeof settings.systemPrompts, value: string) => set({ systemPrompts: { ...settings.systemPrompts, [task]: value } });
  const saveSkill = () => { const name = skillName.trim() || 'custom-skill'; set({ skills: [...settings.skills.filter((s) => s.name !== name), { name, content: skill, updatedAt: Date.now() }] }); toast.success(t('settings.toast.skillSaved', { name })); };
  const savePromptSettings = () => { set({ systemPrompts: { ...settings.systemPrompts } }); toast.success(t('settings.toast.promptsSaved')); };
  const saveMetricSettings = () => { set({ customMetrics: [...settings.customMetrics] }); toast.success(t('settings.toast.metricsSaved')); };
  const syncPromptSettings = () => { set({ systemPrompts: { ...settings.systemPrompts } }); toast.success(t('settings.toast.promptsSynced')); };
  const syncMetricSettings = () => { set({ customMetrics: [...settings.customMetrics] }); toast.success(t('settings.toast.metricsSynced')); };
  const selectSkill = (name: string) => { const saved = settings.skills.find((s) => s.name === name); if (!saved) return; setSkillName(saved.name); setSkill(saved.content); };
  const loadBridgeSkill = async () => { setBusy(true); try { const r = await bridge.readSkill(connection.agent, scope, skillName); setSkill(r.content); toast.success(t('settings.toast.skillLoaded', { path: r.path ?? 'bridge' })); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } };
  const syncBridgeSkill = async () => { setBusy(true); try { saveSkill(); const r = await bridge.writeSkill(connection.agent, scope, skill, skillName); await useConnection.getState().refreshSkills(); toast.success(t('settings.toast.skillSynced', { path: r.path })); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } };
  const defaults: Record<keyof typeof settings.systemPrompts, string> = { judge: JUDGE_SYSTEM, summary: SUMMARY_SYSTEM, optimize: OPTIMIZE_SYSTEM, recommend: RECOMMEND_SYSTEM, assistant: 'You are the analysis assistant inside AI Agent Session Analyzer. Explain session evidence clearly, cite event IDs, and do not modify files.' };
  return <div className="space-y-3">
    <SettingsAccordion title={t('settings.aiPrompts')} description={t('settings.aiPromptsDesc')} defaultOpen action={<SectionActions bridgeReady={bridgeReady} onSave={savePromptSettings} onSync={syncPromptSettings} showDefault={showPromptDefaults} onShowDefault={setShowPromptDefaults} /> }>
      <CardBody className="grid gap-3 md:grid-cols-2">
        {(['judge', 'summary', 'optimize', 'recommend', 'assistant'] as const).map((task) => <PromptEditor key={task} task={task} value={settings.systemPrompts[task]} defaultValue={defaults[task]} showDefault={showPromptDefaults} onChange={(value) => updatePrompt(task, value)} />)}
      </CardBody>
    </SettingsAccordion>
    <SettingsAccordion title={t('settings.extraMetrics')} description={t('settings.extraMetricsDesc')} action={<div className="flex flex-wrap items-center justify-end gap-2"><SectionActions bridgeReady={bridgeReady} onSave={saveMetricSettings} onSync={syncMetricSettings} showDefault={showMetricDefaults} onShowDefault={setShowMetricDefaults} /><Button size="xs" onClick={() => set({ customMetrics: [...settings.customMetrics, { id: `custom_${Date.now()}`, label: '', description: '' }] })}><Plus /> {t('settings.addMetric')}</Button></div>}>
      <CardBody className="space-y-3">
        {showMetricDefaults && <div className="rounded-ui-lg border border-dashed border-border-strong bg-muted/20 p-3"><div className="mb-2 flex items-center justify-between gap-2"><div><div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('settings.defaultMetrics')}</div><p className="mt-1 text-xs text-muted-foreground">{t('settings.defaultMetricsDesc')}</p></div><Badge variant="outline">{t('settings.criteriaCount', { count: CRITERIA.length })}</Badge></div><div className="grid gap-2 sm:grid-cols-2">{CRITERIA.map((metric) => <div key={metric.id} className="rounded-ui border border-border bg-card px-3 py-2.5"><div className="text-sm font-medium">{L.criterion(metric.id)}</div><div className="mt-1 text-xs leading-relaxed text-muted-foreground">{metric.desc}</div></div>)}</div></div>}
        <div className="flex items-center justify-between gap-2 pt-1"><div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('settings.customMetrics')}</div>{settings.customMetrics.length > 0 && <Badge variant="outline">{settings.customMetrics.length}</Badge>}</div>
        {settings.customMetrics.length ? settings.customMetrics.map((m, i) => <MetricEditor key={m.id} index={i} metric={m} onChange={(next) => set({ customMetrics: settings.customMetrics.map((x, j) => j === i ? next : x) })} onRemove={() => set({ customMetrics: settings.customMetrics.filter((_, j) => j !== i) })} />) : <div className="rounded-ui border border-dashed border-border-strong p-5 text-center"><p className="text-sm font-medium">{t('settings.noMetrics')}</p><p className="mt-1 text-xs text-muted-foreground">{t('settings.noMetricsBody')}</p></div>}
      </CardBody>
    </SettingsAccordion>
    <SettingsAccordion title={t('settings.skillsBridge')} description={t('settings.skillsBridgeDesc')} action={<Badge variant={connection.status === 'connected' ? 'good' : 'outline'}>{connection.status === 'connected' ? <><CheckCircle2 /> {t('settings.bridgeConnected')}</> : <><CircleSlash2 /> {t('settings.bridgeOffline')}</>}</Badge>}>
      <CardBody className="space-y-3"><div className="rounded-ui border border-border bg-muted/25 p-3"><div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto]"><label className="min-w-0 text-xs font-semibold" htmlFor="skill-name">{t('settings.skill.name')}<Input id="skill-name" className="mt-2 ltr font-mono text-xs" value={skillName} onChange={(e) => setSkillName(e.target.value)} placeholder="my-skill" /></label><label className="text-xs font-semibold" htmlFor="bridge-scope">{t('settings.skill.scope')}<div className="relative mt-2 w-36"><select id="bridge-scope" aria-label={t('settings.skill.scopeLabel')} className="h-9 w-full appearance-none rounded-ui-sm border border-input bg-card px-2 pe-7 text-xs" value={scope} onChange={(e) => setScope(e.target.value as any)}><option value="project">{t('settings.skill.project')}</option><option value="global">{t('settings.skill.global')}</option></select><ChevronDown className="pointer-events-none absolute end-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" /></div></label></div><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><div className="flex min-w-0 gap-1 overflow-x-auto">{settings.skills.map((saved) => <button key={saved.name} className={`whitespace-nowrap rounded-ui-sm px-2.5 py-1 text-xs ${saved.name === skillName ? 'bg-card font-medium shadow-ui-sm' : 'text-muted-foreground hover:text-foreground'}`} onClick={() => selectSkill(saved.name)}>{saved.name}</button>)}</div><span className="text-[11px] text-muted-foreground">{t('settings.skill.unsynced')}</span></div></div><div className="space-y-1.5"><div className="flex items-center justify-between"><label className="text-xs font-semibold" htmlFor="skill-markdown">{t('settings.skill.instructions')}</label><span className="text-[11px] text-muted-foreground">Markdown · SKILL.md</span></div><Textarea id="skill-markdown" aria-label={t('settings.skill.markdown')} className="ltr h-56 min-h-32 max-h-[28rem] resize-y border-border/70 bg-card font-mono text-xs leading-relaxed" value={skill} onChange={(e) => setSkill(e.target.value)} rows={8} />{showSkillDefault && bundledSkill && <div className="max-h-48 overflow-auto rounded-ui border border-dashed border-border-strong bg-muted/20 p-3"><div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t('settings.builtinDefault')}</div><pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-muted-foreground">{bundledSkill}</pre></div>}</div><div className="flex flex-wrap items-center gap-2 border-t border-border pt-3"><Button size="sm" onClick={saveSkill}><Save /> {t('settings.skill.saveLocal')}</Button><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" title={t('settings.skill.loadTitle')} disabled={!bridgeReady || busy} loading={busy} onClick={() => void loadBridgeSkill()}><Cloud /> {t('settings.skill.load')}</Button><Button size="sm" variant="outline" title={t('settings.skill.syncTitle')} disabled={!bridgeReady || busy} loading={busy} onClick={() => void syncBridgeSkill()}><Cloud /> {t('settings.skill.sync')}</Button></div><label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground sm:ms-auto"><Eye className="size-3.5" /> {t('settings.skill.showDefault')} <Switch checked={showSkillDefault} onCheckedChange={setShowSkillDefault} /></label>{!bridgeReady && <span className="basis-full text-xs text-muted-foreground">{t('settings.skill.connectFirst')}</span>}</div></CardBody>
    </SettingsAccordion>
  </div>;
}

function SectionActions({ bridgeReady, onSave, onSync, showDefault, onShowDefault }: { bridgeReady: boolean; onSave: () => void; onSync: () => void; showDefault: boolean; onShowDefault: (value: boolean) => void }) {
  const { t } = useTranslation();
  return <div className="flex flex-wrap items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
    <Button size="xs" variant="ghost" onClick={onSave}><Save /> {t('common.save')}</Button>
    <Button size="xs" variant="outline" disabled={!bridgeReady} title={bridgeReady ? t('settings.syncTitle') : t('settings.syncDisabled')} onClick={onSync}><Cloud /> {t('settings.sync')}</Button>
    <label className="flex cursor-pointer items-center gap-1.5 px-1 text-xs text-muted-foreground"><Eye className="size-3.5" /> {t('settings.defaults')} <Switch checked={showDefault} onCheckedChange={onShowDefault} /></label>
  </div>;
}

function SettingsAccordion({ title, description, action, defaultOpen, children }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; defaultOpen?: boolean; children: React.ReactNode }) {
  return <details className="group overflow-hidden rounded-ui-lg border border-border bg-card shadow-ui-sm" open={defaultOpen}>
    <summary className="flex cursor-pointer flex-wrap list-none items-center gap-3 px-4 py-3.5 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
      <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      <span className="min-w-0 flex-1 basis-[min(100%,24rem)] text-start"><span className="block text-sm font-semibold leading-tight">{title}</span>{description && <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{description}</span>}</span>
      {action && <span className="w-full shrink-0 sm:w-auto" onClick={(e) => e.stopPropagation()}>{action}</span>}
    </summary>
    <div className="border-t border-border bg-background/35 pt-4">{children}</div>
  </details>;
}

function MetricEditor({ index, metric, onChange, onRemove }: { index: number; metric: { id: string; label: string; description: string }; onChange: (metric: { id: string; label: string; description: string }) => void; onRemove: () => void }) {
  const { t } = useTranslation();
  const id = metric.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || metric.id;
  return <div className="rounded-ui-lg border border-border bg-muted/20 p-3"><div className="flex items-start gap-3"><span className="mt-1 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{index + 1}</span><div className="grid min-w-0 flex-1 gap-2"><Input value={metric.label} onChange={(e) => onChange({ ...metric, label: e.target.value, id })} placeholder={t('settings.metric.namePlaceholder')} aria-label={t('settings.metric.name')} /><Textarea value={metric.description} onChange={(e) => onChange({ ...metric, description: e.target.value })} placeholder={t('settings.metric.descPlaceholder')} rows={2} aria-label={t('settings.metric.desc')} /></div><Button size="icon-sm" variant="ghost" onClick={onRemove} aria-label={t('settings.metric.remove')}><Trash2 /></Button></div><div className="mt-2 ps-9 font-mono text-[10px] text-muted-foreground">id: {id}</div></div>;
}

function PromptEditor({ task, value, defaultValue, showDefault, onChange }: { task: string; value: string; defaultValue: string; showDefault: boolean; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  const name = t(`settings.tasks.${task}`);
  const lines = value ? value.split('\n').length : 0;
  return <div className="group rounded-ui-lg border border-border bg-muted/25 p-3 transition-colors focus-within:border-ring/60 focus-within:bg-card focus-within:shadow-ui-sm">
    <div className="mb-2 flex items-center justify-between gap-2"><div><div className="text-sm font-semibold">{name}</div><div className="text-[11px] text-muted-foreground">{t('settings.prompt.yours')}</div></div><span className="rounded-full border border-border bg-card px-2 py-0.5 font-mono text-[10px] text-muted-foreground">{t('settings.prompt.lines', { count: lines })}</span></div>
    <Textarea value={value} onChange={(e) => onChange(e.target.value)} placeholder={t('settings.prompt.placeholder', { task: name })} rows={5} className="resize-y border-border/70 bg-card font-mono text-xs leading-relaxed shadow-none focus:border-ring/70" />
    {showDefault && <div className="mt-2 rounded-ui border border-dashed border-border-strong/70 bg-background/70 p-2.5"><div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t('settings.builtinDefault')}</div><p className="max-h-28 overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">{defaultValue}</p></div>}
  </div>;
}

function DataBackup() {
  const { t } = useTranslation();
  const sessions = useStore((s) => s.sessions);
  const sessionSource = useStore((s) => s.sessionSource);
  const sources = useStore((s) => s.sources);
  const settings = useStore((s) => s.settings);
  const appearance = useAppearance();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const exportData = async () => {
    const [jobs, assistant, database] = await Promise.all([loadJobs(), exportAssistantData(), exportIndexedDb()]);
    const conn = useConnection.getState();
    const payload = {
      format: 'asa-local-backup', version: 2, exportedAt: new Date().toISOString(),
      sessions: Object.values(sessions).map((session) => ({ session, sourceId: sessionSource[session.id] ?? 'import' })),
      sources: sources.map(({ handle, needsPermission, ...source }) => source),
      settings,
      jobs,
      connection: { engine: conn.engine, agent: conn.agent },
      assistant,
      database,
      appearance: { mode: appearance.mode, accent: appearance.accent, density: appearance.density },
      preferences: {
        traceWidth: lsGet('asa-trace-width', 46),
        sidebarCollapsed: lsGet('asa-sidebar-collapsed', false),
        browserGuidanceSeen: lsGet('asa-browser-guidance-seen', false),
        selectedAgents: lsGet('asa-selected-agents', ['claude-code', 'codex']),
      },
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `asa-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); URL.revokeObjectURL(url);
    toast.success(t('settings.data.exported', { sessions: Object.keys(sessions).length, jobs: jobs.length }));
  };
  const importData = async (file: File) => { try {
    const data = JSON.parse(await file.text());
    await importIndexedDb(data.database as IndexedDbBackup | undefined);
    const r = await useStore.getState().importBackup(data);
    if (Array.isArray(data.jobs)) await restoreJobs(data.jobs as JobRecord[]);
    if (data.connection?.engine === 'api' || data.connection?.engine === 'bridge') useConnection.getState().setEngine(data.connection.engine);
    if (typeof data.connection?.agent === 'string') useConnection.getState().setAgent(data.connection.agent);
    await importAssistantData(data.assistant as AssistantBackup | undefined);
    if (data.appearance) {
      if (['light', 'dark', 'system'].includes(data.appearance.mode)) appearance.setMode(data.appearance.mode as ThemeMode);
      if (['graphite', 'teal', 'blue', 'amber', 'rose', 'violet'].includes(data.appearance.accent)) appearance.setAccent(data.appearance.accent as Accent);
      if (['compact', 'default', 'round'].includes(data.appearance.density)) appearance.setDensity(data.appearance.density as Density);
    }
    const p = data.preferences;
    if (p && typeof p === 'object') {
      if (typeof p.traceWidth === 'number') lsSet('asa-trace-width', p.traceWidth);
      if (typeof p.sidebarCollapsed === 'boolean') lsSet('asa-sidebar-collapsed', p.sidebarCollapsed);
      if (typeof p.browserGuidanceSeen === 'boolean') lsSet('asa-browser-guidance-seen', p.browserGuidanceSeen);
      if (Array.isArray(p.selectedAgents)) lsSet('asa-selected-agents', p.selectedAgents);
    }
    toast.success(t('settings.data.restored', { sessions: r.sessions, jobs: Array.isArray(data.jobs) ? data.jobs.length : 0 }));
  } catch (e: any) { toast.error(e.message); } finally { if (fileRef.current) fileRef.current.value = ''; } };
  return <Card>
    <CardHeader title={t('settings.data.title')} description={t('settings.data.desc')} />
    <CardBody className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void exportData()}><Download /> {t('settings.data.export')}</Button>
        <Button variant="outline" onClick={() => fileRef.current?.click()}><Upload /> {t('settings.data.import')}</Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importData(f); }} />
        <p className="basis-full text-xs text-muted-foreground">{t('settings.data.cached', { count: Object.keys(sessions).length })}</p>
      </div>
      <div className="rounded-ui-sm border border-critical/25 bg-critical-bg/35 p-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-sm font-semibold">{t('sessions.clearAll')}</div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t('sessions.clearConfirm')}</p>
          </div>
          <Button
            variant="destructive"
            size="sm"
          onClick={() => {
            if (confirm(t('sessions.clearConfirm'))) void useStore.getState().clearAll();
          }}
          >
            <Trash2 /> {t('sessions.clearAll')}
          </Button>
        </div>
      </div>
    </CardBody>
  </Card>;
}

function PricingCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const settings = useStore((s) => s.settings);
  const info = useStore((s) => s.priceInfo);
  const catalog = useStore((s) => s.priceCatalog);
  const sessions = useStore((s) => s.sessions);
  const [rows, setRows] = React.useState<Price[]>(settings.priceOverrides);
  const [refreshing, setRefreshing] = React.useState(false);
  const [q, setQ] = React.useState('');
  const models = React.useMemo(() => {
    const set = new Set<string>();
    for (const s of Object.values(sessions)) for (const m of s.meta.models) if (m) set.add(m);
    return [...set].sort();
  }, [sessions]);
  const query = q.trim();
  const shown = query ? [query, ...models.filter((m) => m.toLowerCase().includes(query.toLowerCase()) && m !== query)] : models;
  const usd = (n?: number) => (n == null ? '—' : `$${n < 0.01 ? n.toPrecision(2) : +n.toFixed(4)}`);
  const tone = info.status === 'live' ? 'good' : info.status === 'fallback' ? 'warning' : 'outline';
  return (
    <Card className="mt-4">
      <CardHeader
        title={t('settings.pricing')}
        description={t('settings.pricingDesc')}
        action={
          <Button
            size="xs"
            variant="outline"
            loading={refreshing}
            onClick={async () => {
              setRefreshing(true);
              await useStore.getState().refreshPrices();
              setRefreshing(false);
            }}
          >
            {!refreshing && <RefreshCw />} {t('settings.refresh')}
          </Button>
        }
      />
      <CardBody className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid="price-status">
          <Badge variant={tone}>{t(`settings.priceStatus.${info.status}`)}</Badge>
          {info.count > 0 && <span>{t('settings.priceCount', { count: info.count, when: f.relative(info.fetchedAt) })}</span>}
          <a href={LITELLM_PRICES_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline">
            {t('settings.priceSourceLink')} <ExternalLink className="size-3" />
          </a>
          {info.error && <span className="w-full text-warning">{t('settings.fetchFailed', { error: info.error })}</span>}
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{t('settings.usedModels')}</span>
            <Input icon={<Search />} wrapperClassName="ms-auto w-full sm:w-64" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('settings.lookup')} className="ltr h-8 font-mono text-xs" />
          </div>
          {shown.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th className="pb-2 text-start font-medium">{t('settings.model')}</th>
                    <th className="pb-2 text-end font-medium">{t('settings.input')}</th>
                    <th className="pb-2 text-end font-medium">{t('settings.output')}</th>
                    <th className="pb-2 text-end font-medium">{t('settings.cacheRead')}</th>
                    <th className="pb-2 text-end font-medium">{t('settings.cacheWrite')}</th>
                    <th className="pb-2 ps-3 text-start font-medium">{t('settings.source')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shown.slice(0, 60).map((m) => {
                    const r = resolvePrice(m, settings.priceOverrides, catalog);
                    return (
                      <tr key={m}>
                        <td className="ltr py-1.5 pe-3 font-mono text-xs">{m}</td>
                        {r ? (
                          <>
                            <td className="py-1.5 text-end tabular-nums">{usd(r.price.input)}</td>
                            <td className="py-1.5 text-end tabular-nums">{usd(r.price.output)}</td>
                            <td className="py-1.5 text-end tabular-nums">{usd(r.price.cacheRead)}</td>
                            <td className="py-1.5 text-end tabular-nums">{usd(r.price.cacheWrite)}</td>
                            <td className="py-1.5 ps-3">
                              <Badge variant={r.source === 'litellm' ? 'outline' : 'warning'}>{t(`settings.priceSrc.${r.source}`)}</Badge>
                            </td>
                          </>
                        ) : (
                          <td colSpan={5} className="py-1.5 text-end text-xs text-muted-foreground">
                            {t('settings.unknownPrice')}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">{t('settings.noModels')}</p>
          )}
        </div>

        <div className="border-t border-border pt-4">
          <div className="mb-1 flex items-center gap-2">
            <span className="text-sm font-medium">{t('settings.overrides')}</span>
            <Button
              size="xs"
              className="ms-auto"
              onClick={() => {
                useStore.getState().setSettings({ priceOverrides: rows });
                toast.success(t('settings.pricesSaved'));
              }}
            >
              {t('common.save')}
            </Button>
          </div>
          <p className="mb-2 text-xs text-muted-foreground">{t('settings.overridesDesc')}</p>
          {rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th className="pb-2 text-start font-medium">{t('settings.pattern')}</th>
                    <th className="pb-2 text-start font-medium">{t('settings.input')}</th>
                    <th className="pb-2 text-start font-medium">{t('settings.output')}</th>
                    <th className="pb-2 text-start font-medium">{t('settings.cacheRead')}</th>
                    <th className="pb-2 text-start font-medium">{t('settings.cacheWrite')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p, i) => (
                    <tr key={i}>
                      <td className="py-1 pe-2">
                        <Input value={p.match} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, match: e.target.value } : x)))} className="ltr h-8 font-mono text-xs" aria-label={t('settings.pattern')} />
                      </td>
                      {(['input', 'output', 'cacheRead', 'cacheWrite'] as const).map((k) => (
                        <td key={k} className="py-1 pe-2">
                          <Input type="number" step="0.01" value={p[k] ?? ''} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value === '' ? undefined : Number(e.target.value) } : x)))} className="h-8 w-24 text-xs" aria-label={t(`settings.${k}`)} />
                        </td>
                      ))}
                      <td>
                        <Button size="icon-sm" variant="ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t('settings.removeRow')}>
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Button size="xs" variant="outline" className="mt-2" onClick={() => setRows([...rows, { match: 'my-model', input: 1, output: 4 }])}>
            <Plus /> {t('settings.addRow')}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
