import * as React from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Command } from 'cmdk';
import { FolderOpen, ListTree, GitCompare, LayoutDashboard, FlaskConical, BookOpenText, Upload, Settings, Moon, Sun, Search, Menu, X, Loader2, Activity } from 'lucide-react';
import { useStore, useSessionList } from '@/lib/store';
import { cn } from '@/lib/utils';
import { Kbd } from './ui/primitives';
import { AgentIcon } from './bits';
import { fmtRelative } from '@asa/core';

const NAV = [
  { to: '/', label: 'Sources', icon: FolderOpen, end: true },
  { to: '/sessions', label: 'Sessions', icon: ListTree },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/compare', label: 'Compare', icon: GitCompare },
  { to: '/lab', label: 'Agent Lab', icon: FlaskConical },
  { to: '/import', label: 'Import / Share', icon: Upload },
  { to: '/methodology', label: 'Methodology', icon: BookOpenText },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function useTheme() {
  const [dark, setDark] = React.useState(() => document.documentElement.classList.contains('dark'));
  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('asa-theme', next ? 'dark' : 'light');
    } catch {}
    setDark(next);
  };
  return { dark, toggle };
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const count = useStore((s) => Object.keys(s.sessions).length);
  const compare = useStore((s) => s.compare.length);
  return (
    <nav className="flex h-full flex-col gap-1 p-3" aria-label="Main">
      <div className="mb-4 flex items-center gap-2.5 px-2 pt-1">
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Activity className="size-4" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold">Session Analyzer</div>
          <div className="text-[11px] text-muted-foreground">for AI coding agents</div>
        </div>
      </div>
      {NAV.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          onClick={onNavigate}
          className={({ isActive }) => cn('flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground', isActive && 'bg-accent text-accent-foreground hover:bg-accent')}
        >
          <n.icon className="size-4" />
          <span className="flex-1">{n.label}</span>
          {n.to === '/sessions' && count > 0 && <span className="text-xs tabular-nums">{count}</span>}
          {n.to === '/compare' && compare > 0 && <span className="rounded bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">{compare}</span>}
        </NavLink>
      ))}
      <div className="mt-auto rounded-xl border border-border bg-muted/50 p-3 text-[11px] leading-relaxed text-muted-foreground">
        <b className="text-foreground">100% local.</b> Session files are read in your browser and stored in IndexedDB. Nothing is uploaded.
      </div>
    </nav>
  );
}

function CommandPalette({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const nav = useNavigate();
  const sessions = useSessionList();
  const { toggle } = useTheme();
  const go = (to: string) => {
    setOpen(false);
    nav(to);
  };
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/40 px-4 pt-[12vh]" onClick={() => setOpen(false)}>
      <Command className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl" onClick={(e) => e.stopPropagation()} label="Command palette" loop>
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search className="size-4 text-muted-foreground" />
          <Command.Input autoFocus placeholder="Search sessions, pages, actions…" className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
          <Kbd>esc</Kbd>
        </div>
        <Command.List className="scroll-thin max-h-[50vh] overflow-y-auto p-1.5">
          <Command.Empty className="px-3 py-6 text-center text-sm text-muted-foreground">No results.</Command.Empty>
          <Command.Group heading="Pages" className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:text-muted-foreground">
            {NAV.map((n) => (
              <Command.Item key={n.to} value={`page ${n.label}`} onSelect={() => go(n.to)} className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm data-[selected=true]:bg-muted">
                <n.icon className="size-4 text-muted-foreground" /> {n.label}
              </Command.Item>
            ))}
            <Command.Item value="toggle theme dark light" onSelect={() => { toggle(); setOpen(false); }} className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm data-[selected=true]:bg-muted">
              <Moon className="size-4 text-muted-foreground" /> Toggle theme
            </Command.Item>
          </Command.Group>
          {sessions.length > 0 && (
            <Command.Group heading="Sessions" className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:text-muted-foreground">
              {sessions.slice(0, 200).map((s) => (
                <Command.Item key={s.id} value={`${s.title} ${s.meta.project ?? ''} ${s.id}`} onSelect={() => go(`/sessions/${encodeURIComponent(s.id)}`)} className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm data-[selected=true]:bg-muted">
                  <AgentIcon agent={s.agent} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{s.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{fmtRelative(s.meta.startedAt)}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}
        </Command.List>
      </Command>
    </div>
  );
}

export function Layout() {
  const { dark, toggle } = useTheme();
  const busy = useStore((s) => s.busy);
  const [cmd, setCmd] = React.useState(false);
  const [mobile, setMobile] = React.useState(false);
  const loc = useLocation();
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmd((v) => !v);
      }
      if (e.key === 'Escape') setCmd(false);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  React.useEffect(() => setMobile(false), [loc.pathname]);
  const wide = /^\/sessions\/.+/.test(loc.pathname);

  return (
    <div className="flex h-full">
      <aside className="hidden w-60 shrink-0 border-r border-border bg-sidebar lg:block">
        <Sidebar />
      </aside>
      {mobile && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setMobile(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-border bg-sidebar" onClick={(e) => e.stopPropagation()}>
            <Sidebar onNavigate={() => setMobile(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/80 px-4 backdrop-blur">
          <button className="rounded-md p-1.5 hover:bg-muted lg:hidden" onClick={() => setMobile(true)} aria-label="Open menu">
            {mobile ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <button onClick={() => setCmd(true)} className="flex h-9 w-full max-w-md cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground hover:bg-muted">
            <Search className="size-4" />
            <span className="flex-1 text-left">Search sessions…</span>
            <Kbd>⌘K</Kbd>
          </button>
          <div className="ml-auto flex items-center gap-2">
            {busy && (
              <span className="hidden items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 text-xs text-muted-foreground sm:inline-flex" role="status">
                <Loader2 className="size-3.5 animate-spin" /> {busy.message}
              </span>
            )}
            <button onClick={toggle} className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Toggle theme">
              {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
          </div>
        </header>
        <main className={cn('scroll-thin min-h-0 flex-1 overflow-y-auto', wide ? '' : 'px-4 py-6 sm:px-6 lg:px-8')}>
          <div className={cn(wide ? 'h-full' : 'mx-auto max-w-7xl')}>
            <React.Suspense fallback={<div className="p-8 text-sm text-muted-foreground">Loading…</div>}>
              <Outlet />
            </React.Suspense>
          </div>
        </main>
      </div>
      <CommandPalette open={cmd} setOpen={setCmd} />
    </div>
  );
}
