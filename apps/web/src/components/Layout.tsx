import * as React from 'react';
import { NavLink, Outlet, useNavigate, useLocation, Link, matchPath } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Command } from 'cmdk';
import { Rocket, ListTree, GitCompare, LayoutDashboard, FlaskConical, BookOpenText, Upload, Settings, Search, Menu, ShieldCheck, Activity, PanelLeftClose, PanelLeftOpen, Database, Keyboard, ChevronRight, Sun, Moon, Monitor, Languages, Palette, Sparkles, ListChecks, Info, X } from 'lucide-react';
import { useStore, useSessionList } from '@/lib/store';
import { useAiAvailability, useConnection } from '@/lib/connection';
import { useAppearance, ACCENTS } from '@/lib/theme';
import { LANGUAGES, setLanguage, useFormat } from '@/i18n';
import { cn } from '@/lib/utils';
import { lsGet, lsSet } from '@/lib/db';
import { Kbd, Button } from './ui/primitives';
import { Tip, Popover, PopoverContent, PopoverTrigger, Dialog, DialogContent } from './ui/overlay';
import { AgentIcon } from './bits';
import { ThemeMenu } from './ThemeMenu';
import { AssistantPanel } from './assistant/AssistantPanel';
import { useAssistant } from '@/lib/assistant';

type NavItem = { to: string; key: string; icon: React.ComponentType<{ className?: string }>; end?: boolean; shortcut?: string };
const GROUPS: { key: string; items: NavItem[] }[] = [
  {
    key: 'nav.explore',
    items: [
      { to: '/sessions', key: 'nav.sessions', icon: ListTree, shortcut: 's' },
      { to: '/dashboard', key: 'nav.dashboard', icon: LayoutDashboard, shortcut: 'd' },
      { to: '/compare', key: 'nav.compare', icon: GitCompare, shortcut: 'c' },
    ],
  },
  {
    key: 'nav.analyze',
    items: [
      { to: '/lab', key: 'nav.lab', icon: FlaskConical, shortcut: 'l' },
      { to: '/jobs', key: 'nav.jobs', icon: ListChecks },
      { to: '/methodology', key: 'nav.methodology', icon: BookOpenText },
    ],
  },
  {
    key: 'nav.data',
    items: [
      { to: '/sources', key: 'nav.sources', icon: Database, shortcut: 'o' },
      { to: '/import', key: 'nav.import', icon: Upload },
      { to: '/settings', key: 'nav.settings', icon: Settings },
    ],
  },
];
const ALL_ITEMS = GROUPS.flatMap((g) => g.items);

function BrowserGuidance() {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(() => !lsGet('asa-browser-guidance-seen', false));
  if (!open) return null;
  const close = () => {
    setOpen(false);
    lsSet('asa-browser-guidance-seen', true);
  };
  return (
    <div className="mx-auto mb-5 flex max-w-7xl items-start gap-3 rounded-ui border border-info/25 bg-info-bg px-3.5 py-3 text-sm shadow-ui-sm" role="status">
      <Info className="mt-0.5 size-4 shrink-0 text-info" />
      <p className="min-w-0 flex-1 leading-relaxed text-foreground/80">
        <span className="font-medium text-foreground">{t('app.browserGuidanceTitle', { defaultValue: 'For the best experience, use the desktop version in Chrome.' })}</span>{' '}
        {t('app.browserGuidanceBody', { defaultValue: 'Desktop is recommended for session analysis and connecting an AI agent. On mobile, use the app mainly to view exported files.' })}
      </p>
      <button type="button" onClick={close} className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-ui-sm text-muted-foreground hover:bg-info/10 hover:text-foreground" aria-label={t('common.close', { defaultValue: 'Dismiss' })}>
        <X className="size-4" />
      </button>
    </div>
  );
}

function PrivacyChip({ collapsed }: { collapsed: boolean }) {
  const { t } = useTranslation();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className={cn('flex w-full cursor-pointer items-center gap-2 rounded-ui-sm px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground', collapsed && 'justify-center px-0')} aria-label={t('app.localOnly')}>
          <ShieldCheck className="size-4 text-good" />
          {!collapsed && t('app.localOnly')}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <div className="mb-1 flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck className="size-4 text-good" /> {t('app.localOnlyTitle')}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{t('app.localOnlyBody')}</p>
      </PopoverContent>
    </Popover>
  );
}

function Sidebar({ collapsed, onNavigate, onToggle }: { collapsed: boolean; onNavigate?: () => void; onToggle?: () => void }) {
  const { t } = useTranslation();
  const count = useStore((s) => Object.keys(s.sessions).length);
  const compare = useStore((s) => s.compare.length);
  const link = (n: NavItem) => {
    const el = (
      <NavLink
        key={n.to}
        to={n.to}
        end={n.end}
        onClick={onNavigate}
        className={({ isActive }) =>
          cn(
            'group relative flex h-8 items-center gap-2.5 rounded-ui-sm px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
            isActive && 'bg-muted text-foreground before:absolute before:inset-y-1.5 before:-start-3 before:w-0.5 before:rounded-full before:bg-primary',
            collapsed && 'justify-center px-0',
          )
        }
      >
        <n.icon className="size-4 shrink-0" />
        {!collapsed && <span className="flex-1 truncate">{t(n.key)}</span>}
        {!collapsed && n.to === '/sessions' && count > 0 && <span className="text-[11px] tabular-nums text-muted-foreground">{count}</span>}
        {n.to === '/compare' && compare > 0 && <span className={cn('rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground', collapsed && 'absolute -top-0.5 -end-0.5')}>{compare}</span>}
      </NavLink>
    );
    return collapsed ? (
      <Tip key={n.to} content={t(n.key)} side="right">
        {el}
      </Tip>
    ) : (
      el
    );
  };
  return (
    <nav className="flex h-full flex-col p-3" aria-label="Main">
      <div className={cn('mb-5 flex items-center gap-2.5 px-1 pt-1', collapsed && 'justify-center px-0')}>
        <Link to="/" className="flex size-8 shrink-0 items-center justify-center rounded-ui-sm bg-primary text-primary-foreground shadow-ui-sm transition-colors" aria-label={t('app.name')}>
          <Activity className="size-4" />
        </Link>
        {!collapsed && (
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold tracking-tight text-foreground">{t('app.name')}</div>
            <div className="truncate text-[11px] text-muted-foreground">{t('app.tagline')}</div>
          </div>
        )}
      </div>
      {count === 0 && (
        <div className="mb-3">
          {link({ to: '/', key: 'nav.start', icon: Rocket, end: true })}
        </div>
      )}
      <div className="flex-1 space-y-5 overflow-y-auto">
        {GROUPS.map((g) => (
          <div key={g.key}>
            {!collapsed ? <div className="mb-1 px-2.5 text-[11px] font-medium text-muted-foreground/80">{t(g.key)}</div> : <div className="mx-auto mb-2 h-px w-5 bg-border" />}
            <div className="space-y-0.5">{g.items.map(link)}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 space-y-1 border-t border-border pt-3">
        <PrivacyChip collapsed={collapsed} />
        {onToggle && (
          <Tip content={collapsed ? t('nav.expand') : t('nav.collapse')} side="right">
            <button onClick={onToggle} className={cn('flex w-full cursor-pointer items-center gap-2 rounded-ui-sm px-2.5 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground', collapsed && 'justify-center px-0')} aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}>
              {collapsed ? <PanelLeftOpen className="size-4 rtl:rotate-180" /> : <PanelLeftClose className="size-4 rtl:rotate-180" />}
              {!collapsed && t('nav.collapse')}
            </button>
          </Tip>
        )}
      </div>
    </nav>
  );
}

const groupCls = '[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground';
const itemCls = 'flex cursor-pointer items-center gap-2.5 rounded-ui-sm px-2.5 py-2 text-sm data-[selected=true]:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground';

function CommandPalette({ open, setOpen, onHelp }: { open: boolean; setOpen: (v: boolean) => void; onHelp: () => void }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const sessions = useSessionList();
  const f = useFormat();
  const { setMode, setAccent } = useAppearance();
  const go = (to: string) => {
    setOpen(false);
    nav(to);
  };
  const run = (fn: () => void) => () => {
    fn();
    setOpen(false);
  };
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-[var(--overlay)] px-4 pt-[12vh] animate-fade-in" onClick={() => setOpen(false)}>
      <Command className="w-full max-w-xl overflow-hidden rounded-ui-lg border border-border bg-card shadow-ui-lg" onClick={(e) => e.stopPropagation()} label="Command palette" loop>
        <div className="flex items-center gap-2 border-b border-border px-3.5">
          <Search className="size-4 text-muted-foreground" />
          <Command.Input autoFocus placeholder={t('palette.placeholder')} className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
          <Kbd>esc</Kbd>
        </div>
        <Command.List className="scroll-thin max-h-[55vh] overflow-y-auto p-1.5">
          <Command.Empty className="px-3 py-8 text-center text-sm text-muted-foreground">{t('palette.empty')}</Command.Empty>
          <Command.Group heading={t('palette.pages')} className={groupCls}>
            {ALL_ITEMS.map((n) => (
              <Command.Item key={n.to} value={`page ${t(n.key)} ${n.to}`} onSelect={() => go(n.to)} className={itemCls}>
                <n.icon /> <span className="flex-1">{t(n.key)}</span>
                {n.shortcut && (
                  <span className="flex gap-1">
                    <Kbd>g</Kbd>
                    <Kbd>{n.shortcut}</Kbd>
                  </span>
                )}
              </Command.Item>
            ))}
          </Command.Group>
          <Command.Group heading={t('palette.actions')} className={groupCls}>
            {(['light', 'dark', 'system'] as const).map((m) => (
              <Command.Item key={m} value={`theme ${m} ${t(`appearance.${m}`)}`} onSelect={run(() => setMode(m))} className={itemCls}>
                {m === 'light' ? <Sun /> : m === 'dark' ? <Moon /> : <Monitor />} {t('palette.theme', { mode: t(`appearance.${m}`) })}
              </Command.Item>
            ))}
            {ACCENTS.map((a) => (
              <Command.Item key={a.id} value={`accent color ${a.id} ${t(`appearance.accents.${a.id}`)}`} onSelect={run(() => setAccent(a.id))} className={itemCls}>
                <Palette /> <span className="size-3 rounded-full" style={{ background: a.swatch }} /> {t('palette.accent', { accent: t(`appearance.accents.${a.id}`) })}
              </Command.Item>
            ))}
            {LANGUAGES.map((l) => (
              <Command.Item key={l.code} value={`language ${l.code} ${l.name}`} onSelect={run(() => void setLanguage(l.code))} className={itemCls}>
                <Languages /> {t('palette.language', { name: l.name })}
              </Command.Item>
            ))}
            <Command.Item value="assistant ai chat ask" onSelect={run(() => useAssistant.getState().setOpen(true))} className={itemCls}>
              <Sparkles /> {t('assistant.title')}
            </Command.Item>
            <Command.Item value="keyboard shortcuts help" onSelect={run(onHelp)} className={itemCls}>
              <Keyboard /> {t('nav.shortcuts')}
            </Command.Item>
          </Command.Group>
          {sessions.length > 0 && (
            <Command.Group heading={t('palette.sessions')} className={groupCls}>
              {sessions.slice(0, 200).map((s) => (
                <Command.Item key={s.id} value={`${s.title} ${s.meta.project ?? ''} ${s.id}`} onSelect={() => go(`/sessions/${encodeURIComponent(s.id)}`)} className={itemCls}>
                  <AgentIcon agent={s.agent} size="sm" dot={false} />
                  <span className="auto-dir min-w-0 flex-1 truncate">{s.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{f.relative(s.meta.startedAt)}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}
        </Command.List>
      </Command>
    </div>
  );
}

function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useTranslation();
  const rows: [React.ReactNode, string][] = [
    [<><Kbd>⌘</Kbd><Kbd>K</Kbd></>, t('shortcuts.palette')],
    [<><Kbd>⌘</Kbd><Kbd>J</Kbd></>, t('shortcuts.assistant')],
    [<><Kbd>g</Kbd><Kbd>s</Kbd></>, t('shortcuts.goSessions')],
    [<><Kbd>g</Kbd><Kbd>d</Kbd></>, t('shortcuts.goDashboard')],
    [<><Kbd>g</Kbd><Kbd>c</Kbd></>, t('shortcuts.goCompare')],
    [<><Kbd>g</Kbd><Kbd>l</Kbd></>, t('shortcuts.goLab')],
    [<><Kbd>g</Kbd><Kbd>o</Kbd></>, t('shortcuts.goSources')],
    [<><Kbd>↑</Kbd><Kbd>↓</Kbd></>, t('shortcuts.treeNav')],
    [<><Kbd>←</Kbd><Kbd>→</Kbd></>, t('shortcuts.treeToggle')],
    [<Kbd>?</Kbd>, t('shortcuts.help')],
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('shortcuts.title')}>
        <ul className="divide-y divide-border">
          {rows.map(([k, label], i) => (
            <li key={i} className="flex items-center justify-between py-2 text-sm">
              <span>{label}</span>
              <span className="flex gap-1">{k}</span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function Breadcrumbs() {
  const { t } = useTranslation();
  const loc = useLocation();
  const m = matchPath('/sessions/:id', loc.pathname);
  const session = useStore((s) => (m?.params.id ? s.sessions[decodeURIComponent(m.params.id)] : undefined));
  const item = ALL_ITEMS.find((n) => loc.pathname === n.to || loc.pathname.startsWith(n.to + '/'));
  const crumbs: { label: string; to?: string }[] = [];
  if (m) {
    crumbs.push({ label: t('nav.sessions'), to: '/sessions' });
    crumbs.push({ label: session?.title ?? '…' });
  } else if (item) crumbs.push({ label: t(item.key) });
  else crumbs.push({ label: t('nav.start') });
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-[13px] md:flex">
      {crumbs.map((c, i) => (
        <React.Fragment key={i}>
          {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />}
          {c.to ? (
            <Link to={c.to} className="shrink-0 text-muted-foreground hover:text-foreground">
              {c.label}
            </Link>
          ) : (
            <span className="auto-dir truncate font-medium" aria-current="page">
              {c.label}
            </span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}

function AssistantButton() {
  const { t } = useTranslation();
  const open = useAssistant((s) => s.open);
  return (
    <Tip content={<span className="flex items-center gap-1.5">{t('assistant.title')} <Kbd>⌘J</Kbd></span>}>
      <Button variant={open ? 'default' : 'outline'} size="sm" onClick={() => useAssistant.getState().toggle()} aria-pressed={open} aria-label={t('assistant.title')} className="gap-1.5">
        <Sparkles /> <span className="hidden md:inline">{t('assistant.short')}</span>
      </Button>
    </Tip>
  );
}

function AiStatus() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { bridgeReady, apiReady, configured } = useAiAvailability();
  const bridgeAgent = useConnection((s) => s.agent);
  const label = configured ? t('connect.aiConnected', { defaultValue: 'AI connected' }) : t('connect.noAi', { defaultValue: 'No AI connected' });
  const provider = bridgeReady ? bridgeAgent : apiReady ? 'API' : '';
  const tooltip = configured ? `${label} · ${provider}. ${t('connect.openLab', { defaultValue: 'Click to open Agent Lab.' })}` : t('connect.configureAi', { defaultValue: 'Configure an AI provider or local agent' });
  const open = () => {
    const conn = useConnection.getState();
    conn.setEngine(bridgeReady ? 'bridge' : 'api');
    nav('/lab');
  };
  return (
    <Tip content={tooltip} side="bottom">
      <button type="button" onClick={open} className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:border-border-strong', configured ? 'border-good/30 bg-good-bg text-good' : 'border-border text-muted-foreground')} aria-label={tooltip}>
        <span className={cn('size-1.5 shrink-0 rounded-full', configured ? 'bg-good' : 'bg-muted-foreground/50')} />
        <span className="shrink-0 sm:hidden">AI</span>
        <span className="hidden shrink-0 sm:inline">{label}</span>
        {configured && <span className="hidden max-w-24 min-w-0 truncate text-[10px] opacity-75 md:inline">{provider}</span>}
      </button>
    </Tip>
  );
}

export function Layout() {
  const { t } = useTranslation();
  const busy = useStore((s) => s.busy);
  const nav = useNavigate();
  const [cmd, setCmd] = React.useState(false);
  const [help, setHelp] = React.useState(false);
  const [mobile, setMobile] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(() => lsGet('asa-sidebar-collapsed', false));
  const loc = useLocation();

  React.useEffect(() => lsSet('asa-sidebar-collapsed', collapsed), [collapsed]);
  React.useEffect(() => {
    let pendingG = 0;
    const on = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement;
      const typing = tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmd((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        useAssistant.getState().toggle();
        return;
      }
      if (e.key === 'Escape') setCmd(false);
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '?') {
        setHelp(true);
        return;
      }
      if (e.key === 'g') {
        pendingG = Date.now();
        return;
      }
      if (Date.now() - pendingG < 900) {
        const item = ALL_ITEMS.find((n) => n.shortcut === e.key);
        if (item) nav(item.to);
        pendingG = 0;
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [nav]);
  React.useEffect(() => setMobile(false), [loc.pathname]);
  const wide = /^\/sessions\/.+/.test(loc.pathname);

  return (
    <div className="flex h-full">
      <aside className={cn('hidden shrink-0 border-e border-border bg-sidebar transition-[width] duration-200 lg:block', collapsed ? 'w-16' : 'w-60')}>
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      </aside>
      {mobile && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setMobile(false)}>
          <div className="absolute inset-0 bg-[var(--overlay)] animate-fade-in" />
          <aside className="absolute inset-y-0 start-0 w-64 border-e border-border bg-sidebar shadow-ui-lg animate-slide-in-start" onClick={(e) => e.stopPropagation()}>
            <Sidebar collapsed={false} onNavigate={() => setMobile(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-md">
          <Button variant="ghost" size="icon-sm" className="lg:hidden" onClick={() => setMobile(true)} aria-label={t('nav.openMenu')}>
            <Menu />
          </Button>
          <Breadcrumbs />
          <div className="ms-auto flex items-center gap-1.5">
            <button onClick={() => setCmd(true)} className="flex h-8 w-40 cursor-pointer items-center gap-2 rounded-ui-sm border border-border bg-card px-2.5 text-[13px] text-muted-foreground shadow-ui-sm transition-colors hover:border-border-strong sm:w-64">
              <Search className="size-3.5" />
              <span className="flex-1 truncate text-start">{t('nav.search')}</span>
              <Kbd className="hidden sm:inline-flex">⌘K</Kbd>
            </button>
            <Tip content={t('nav.shortcuts')}>
              <Button variant="ghost" size="icon-sm" onClick={() => setHelp(true)} aria-label={t('nav.shortcuts')} className="hidden sm:inline-flex">
                <Keyboard />
              </Button>
            </Tip>
            <ThemeMenu />
            <AiStatus />
            <AssistantButton />
          </div>
          {busy && (
            <div className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-transparent" role="progressbar" aria-label={busy.message}>
              <div className="h-full w-1/3 animate-indeterminate bg-primary" />
            </div>
          )}
          <span className="sr-only" aria-live="polite">
            {busy?.message ?? ''}
          </span>
        </header>
        <main className={cn('scroll-thin min-h-0 flex-1 overflow-y-auto', wide ? '' : 'px-4 py-7 sm:px-6 lg:px-10')}>
          <BrowserGuidance />
          <div key={wide ? 'detail' : loc.pathname} className={cn('page-enter', wide ? 'h-full' : 'mx-auto max-w-7xl')}>
            <React.Suspense fallback={<div className="p-8 text-sm text-muted-foreground">{t('app.loading')}</div>}>
              <Outlet />
            </React.Suspense>
          </div>
        </main>
      </div>
      <AssistantPanel />
      <CommandPalette open={cmd} setOpen={setCmd} onHelp={() => setHelp(true)} />
      <ShortcutsDialog open={help} onOpenChange={setHelp} />
    </div>
  );
}
