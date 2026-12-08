import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Terminal, Plug, Unplug, CheckCircle2, AlertTriangle, Eye, EyeOff, Info, FolderOpen, ChevronDown, Globe, FolderGit2, RefreshCw } from 'lucide-react';
import { useStore, DEFAULT_MODELS, type LlmProvider } from '@/lib/store';
import { useConnection } from '@/lib/connection';
import { SKILL_AGENTS, skillsCommand, skillsTargets, bridgeCommand, type SkillScope } from '@/lib/skillsCmd';
import { Button, Badge, Input, Callout } from '@/components/ui/primitives';
import { Segmented, Switch, NativeSelect } from '@/components/ui/overlay';
import { CopyButton } from '@/components/content';
import { cn } from '@/lib/utils';
import { isWebKitOnlyBrowser, siteSettingsUrl } from '@/lib/browser';

/** A readable command card with a clear copy affordance. */
export function CommandLine({ command, className, testId }: { command: string; className?: string; testId?: string }) {
  const { t } = useTranslation();
  return (
    <div className={cn('command-line ltr group flex min-h-11 items-center gap-2.5 rounded-ui-sm border border-border bg-code px-3 py-2 text-foreground shadow-ui-sm transition-colors hover:border-border-strong', className)} dir="ltr">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary" aria-hidden="true">
        <Terminal className="size-4" />
      </span>
      <span className="select-none font-mono text-xs text-muted-foreground" aria-hidden="true">$</span>
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs leading-6 text-foreground" data-testid={testId}>
        {command}
      </code>
      <CopyButton text={command} label={t('common.copy')} className="shrink-0 border border-border bg-card text-muted-foreground shadow-sm hover:bg-muted hover:text-foreground" />
    </div>
  );
}

const tilde = (p: string | null | undefined, home?: string) => (p && home && p.startsWith(home) ? '~' + p.slice(home.length) : (p ?? ''));

/** Visibility of the analysis skills for one agent, as reported by the bridge. */
export function SkillsVisibility({ agent, compact }: { agent: string; compact?: boolean }) {
  const { t } = useTranslation();
  const skills = useConnection((s) => s.skills);
  const cwd = useConnection((s) => s.cwd);
  const status = useConnection((s) => s.status);
  if (status !== 'connected' || !skills) return null;
  const v = skills[agent];
  const home = useConnection((s) => s.home);
  if (!v) return null;
  if (v.visible)
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-good" data-testid="skills-visible">
        <CheckCircle2 className="size-3.5" />
        {v.project ? t('connect.skillsProject', { path: tilde(v.project, home) }) : t('connect.skillsGlobal', { path: tilde(v.global, home) })}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-warning" data-testid="skills-missing">
      <AlertTriangle className="size-3.5" />
      {compact ? t('connect.skillsMissingShort') : t('connect.skillsMissing', { cwd })}
    </span>
  );
}

/** Start + pair the local bridge, or show its status when connected. */
export function BridgeSetup({ compact }: { compact?: boolean }) {
  const { t } = useTranslation();
  const c = useConnection();
  const [help, setHelp] = React.useState(false);
  const cmd = bridgeCommand();
  const webkitOnly = isWebKitOnlyBrowser();
  const settingsUrl = siteSettingsUrl();
  React.useEffect(() => {
    void useConnection.getState().checkLocalNetwork();
  }, []);

  if (c.status === 'connected')
    return (
      <div className="space-y-3" data-testid="bridge-connected">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-good opacity-40" />
            <span className="relative inline-flex size-2.5 rounded-full bg-good" />
          </span>
          <span className="font-medium">{t('connect.connected')}</span>
          {c.version && <Badge variant="outline">v{c.version}</Badge>}
          <Button size="xs" variant="ghost" className="ms-auto" onClick={() => c.disconnect()}>
            <Unplug /> {t('lab.disconnect')}
          </Button>
        </div>
        {c.cwd && (
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <FolderOpen className="size-3.5 shrink-0" /> {t('connect.folder')}
            <code className="ltr min-w-0 truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground" dir="ltr" title={c.cwd}>
              {c.cwd}
            </code>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect className="min-w-44" value={c.agent} onChange={(e) => c.setAgent(e.target.value)} aria-label={t('connect.agent')}>
            {c.agents.map((a) => (
              <option key={a.id} value={a.id} disabled={!a.available}>
                {a.name}
                {a.available ? '' : ` (${t('lab.notInstalled')})`}
              </option>
            ))}
          </NativeSelect>
          <SkillsVisibility agent={c.agent} compact={compact} />
        </div>
      </div>
    );

  return (
    <div className="space-y-3">
      {webkitOnly && (
        <Callout tone="warning" icon={<AlertTriangle />} title={t('connect.safariTitle')}>
          <span data-testid="safari-unsupported">{t('connect.safariBody')}</span>
          <Button size="xs" variant="outline" className="mt-2" onClick={() => c.setEngine('api')}>
            {t('connect.useApiKey')}
          </Button>
        </Callout>
      )}
      <ol className="space-y-3 text-sm">
        <li>
          <div className="mb-1.5 flex gap-2">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold">1</span>
            <span>{t('connect.step1')}</span>
          </div>
          <CommandLine command={cmd} testId="bridge-command" />
        </li>
        <li>
          <div className="mb-1.5 flex gap-2">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold">2</span>
            <span>{t('connect.step2')}</span>
          </div>
          <div className="flex gap-2">
            <Input value={c.token} onChange={(e) => c.setToken(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void c.connect()} placeholder={t('lab.token')} className="ltr h-8 font-mono text-xs" aria-label={t('lab.token')} />
            <Button size="sm" onClick={() => void c.connect()} loading={c.status === 'connecting'}>
              {c.status !== 'connecting' && <Plug />} {t('lab.connect')}
            </Button>
          </div>
        </li>
      </ol>
      {webkitOnly ? null : c.localNetwork === 'denied' ? (
        <Callout tone="warning" icon={<AlertTriangle />} title={t('connect.lnaDeniedTitle')}>
          <span data-testid="lna-denied">{t('connect.lnaDeniedBody')}</span>
          {settingsUrl && (
            <span className="mt-2 block">
              <span className="block text-xs text-muted-foreground">{t('connect.lnaSettingsHint')}</span>
              <span className="mt-1 flex items-center gap-1 rounded-ui-sm border border-border bg-card px-2 py-1">
                <code className="ltr min-w-0 flex-1 truncate font-mono text-[11px]" dir="ltr" data-testid="lna-settings-url">
                  {settingsUrl}
                </code>
                <CopyButton text={settingsUrl} label={t('common.copy')} />
              </span>
            </span>
          )}
          <Button size="xs" variant="outline" className="mt-2" onClick={() => void c.connect()} loading={c.status === 'connecting'}>
            {t('common.retry')}
          </Button>
        </Callout>
      ) : (
        c.localNetwork === 'prompt' &&
        c.status !== 'connecting' && (
          <div className="flex flex-wrap items-center gap-2 rounded-ui-sm border border-border bg-muted/40 p-2.5" data-testid="lna-prompt">
            <Info className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">{t('connect.lnaPrompt')}</span>
            {c.token && (
              <Button size="xs" onClick={() => void c.connect()}>
                {t('connect.lnaAsk')}
              </Button>
            )}
          </div>
        )
      )}
      {c.error && c.localNetwork !== 'denied' && !webkitOnly && (
        <p className="text-xs text-critical" role="alert">
          {c.error}
        </p>
      )}
      <button type="button" className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => setHelp(!help)} aria-expanded={help}>
        <ChevronDown className={cn('size-3.5 transition-transform', help && 'rotate-180')} /> {t('connect.trouble')}
      </button>
      {help && (
        <ul className="list-disc space-y-1 ps-5 text-xs leading-relaxed text-muted-foreground">
          <li>{t('connect.t1')}</li>
          <li>{t('connect.t2')}</li>
          <li>{t('connect.t3')}</li>
          <li>{t('connect.t4')}</li>
          <li>{t('connect.t5')}</li>
        </ul>
      )}
    </div>
  );
}

/** `npx skills add` command builder with the global / project choice. */
export function SkillsInstall() {
  const { t } = useTranslation();
  const conn = useConnection();
  const [agents, setAgents] = React.useState<string[]>(() => [conn.agent && SKILL_AGENTS.some((a) => a.id === conn.agent) ? conn.agent : 'claude-code']);
  const [scope, setScope] = React.useState<SkillScope>('global');
  const cmd = skillsCommand(agents, scope);
  const toggle = (id: string) => setAgents((a) => (a.includes(id) ? (a.length > 1 ? a.filter((x) => x !== id) : a) : [...a, id]));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('connect.forAgents')}>
        {SKILL_AGENTS.map((a) => {
          const on = agents.includes(a.id);
          return (
            <button key={a.id} type="button" aria-pressed={on} onClick={() => toggle(a.id)} className={cn('cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition-colors', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:border-border-strong hover:text-foreground')}>
              {a.name}
            </button>
          );
        })}
      </div>
      <Segmented
        value={scope}
        onChange={setScope}
        label={t('connect.scope')}
        options={[
          { value: 'global', label: t('connect.global'), icon: <Globe className="size-3.5" /> },
          { value: 'project', label: t('connect.project'), icon: <FolderGit2 className="size-3.5" /> },
        ]}
      />
      <CommandLine command={cmd} testId="skills-command" />
      <p className="text-xs text-muted-foreground">
        {t('connect.installsTo')}{' '}
        {skillsTargets(agents, scope).map((p) => (
          <code key={p} className="ltr me-1 rounded bg-muted px-1 py-0.5 font-mono text-[11px]" dir="ltr">
            {p}
          </code>
        ))}
      </p>
      {scope === 'project' ? (
        <Callout tone="warning" icon={<AlertTriangle />} title={t('connect.projectTitle')}>
          <span data-testid="project-scope-warning">{t('connect.projectBody')}</span>
        </Callout>
      ) : (
        <p className="flex gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" /> {t('connect.globalBody')}
        </p>
      )}
      {conn.status === 'connected' && (
        <div className="flex flex-wrap items-center gap-2 rounded-ui-sm border border-border p-2.5">
          <span className="text-xs text-muted-foreground">{t('connect.bridgeSees')}</span>
          {agents.map((a) => (
            <span key={a} className="inline-flex items-center gap-1 text-xs">
              <span className="font-medium">{SKILL_AGENTS.find((x) => x.id === a)?.name}:</span> <SkillsVisibility agent={a} compact />
            </span>
          ))}
          <Button size="icon-xs" variant="ghost" className="ms-auto" onClick={() => void conn.refreshSkills()} aria-label={t('connect.recheck')}>
            <RefreshCw />
          </Button>
        </div>
      )}
    </div>
  );
}

export function ApiKeyForm() {
  const { t } = useTranslation();
  const apiKey = useStore((s) => s.apiKey);
  const settings = useStore((s) => s.settings);
  const [show, setShow] = React.useState(false);
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <NativeSelect className="w-36 shrink-0" value={settings.provider} onChange={(e) => useStore.getState().setSettings({ provider: e.target.value as LlmProvider, model: DEFAULT_MODELS[e.target.value as LlmProvider] })} aria-label={t('lab.provider')}>
          <option value="anthropic">Anthropic</option>
          <option value="openai">OpenAI</option>
          <option value="openrouter">OpenRouter</option>
          <option value="gemini">Google Gemini</option>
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

/** Engine switch + the matching setup form (used by Agent Lab and the assistant panel). */
export function EnginePicker({ compact }: { compact?: boolean }) {
  const { t } = useTranslation();
  const engine = useConnection((s) => s.engine);
  const setEngine = useConnection((s) => s.setEngine);
  const status = useConnection((s) => s.status);
  const apiKey = useStore((s) => s.apiKey);
  const dot = (ok: boolean) => <span className={cn('size-1.5 rounded-full', ok ? 'bg-good' : 'bg-muted-foreground/40')} />;
  return (
    <div className="space-y-3">
      <Segmented
        value={engine}
        onChange={setEngine}
        label={t('connect.engine')}
        className={compact ? 'w-full [&>button]:flex-1' : ''}
        options={[
          { value: 'bridge', label: t('connect.engineBridge'), icon: dot(status === 'connected') },
          { value: 'api', label: t('connect.engineApi'), icon: dot(!!apiKey) },
        ]}
      />
      {engine === 'bridge' ? <BridgeSetup compact={compact} /> : <ApiKeyForm />}
    </div>
  );
}
