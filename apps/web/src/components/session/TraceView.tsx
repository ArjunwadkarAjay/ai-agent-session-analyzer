import * as React from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronRight, ChevronDown, MessageSquare, Bot, Users, Archive, Info, ListChecks, Workflow, AlertTriangle, Search, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { fmtDuration, fmtTokens, type Span, type Session, type ToolKind } from '@asa/core';
import { Input } from '@/components/ui/primitives';
import { Tip, Segmented } from '@/components/ui/overlay';
import { KindIcon, StatusIcon, KIND_META } from '@/components/bits';
import { SpanDetail } from './SpanDetail';
import { cn } from '@/lib/utils';

const SPAN_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  session: Workflow,
  turn: MessageSquare,
  llm: Bot,
  subagent: Users,
  compaction: Archive,
  system: Info,
  plan: ListChecks,
};

function matches(s: Span, q: string, kinds: Set<string>, errorsOnly: boolean): boolean {
  const self = (!q || s.name.toLowerCase().includes(q)) && (!kinds.size || (s.kind === 'tool' && kinds.has(s.toolKind ?? 'other'))) && (!errorsOnly || s.status === 'error' || s.status === 'denied');
  return self || s.children.some((c) => matches(c, q, kinds, errorsOnly));
}

export function TraceView({ session, root, selectedId, onSelect }: { session: Session; root: Span; selectedId: string; onSelect: (id: string) => void }) {
  const [collapsed, setCollapsed] = React.useState<Set<string>>(() => new Set());
  const [q, setQ] = React.useState('');
  const [kinds, setKinds] = React.useState<Set<string>>(new Set());
  const [mode, setMode] = React.useState<'all' | 'errors'>('all');
  const errorsOnly = mode === 'errors';

  const byId = React.useMemo(() => {
    const m = new Map<string, Span>();
    const v = (s: Span) => {
      m.set(s.id, s);
      s.children.forEach(v);
    };
    v(root);
    return m;
  }, [root]);

  const filtering = !!q || kinds.size > 0 || errorsOnly;
  const rows = React.useMemo(() => {
    const out: Span[] = [];
    const ql = q.toLowerCase();
    const visit = (s: Span) => {
      if (filtering && !matches(s, ql, kinds, errorsOnly)) return;
      out.push(s);
      if (!collapsed.has(s.id) || filtering) s.children.forEach(visit);
    };
    visit(root);
    return out;
  }, [root, collapsed, q, kinds, errorsOnly, filtering]);

  const t0 = root.start ?? 0;
  const total = Math.max(1, (root.end ?? t0) - t0);
  const maxTok = React.useMemo(() => Math.max(1, ...rows.filter((r) => r.kind === 'llm').map((r) => (r.usage?.output ?? 0) + (r.usage?.input ?? 0))), [rows]);

  const parentRef = React.useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => 34, overscan: 20 });

  const toggle = (id: string) =>
    setCollapsed((c) => {
      const n = new Set(c);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const onKey = (e: React.KeyboardEvent) => {
    const i = rows.findIndex((r) => r.id === selectedId);
    if (e.key === 'ArrowDown' || e.key === 'j') {
      e.preventDefault();
      const n = rows[Math.min(rows.length - 1, i + 1)];
      if (n) {
        onSelect(n.id);
        virt.scrollToIndex(Math.min(rows.length - 1, i + 1));
      }
    } else if (e.key === 'ArrowUp' || e.key === 'k') {
      e.preventDefault();
      const n = rows[Math.max(0, i - 1)];
      if (n) {
        onSelect(n.id);
        virt.scrollToIndex(Math.max(0, i - 1));
      }
    } else if (e.key === 'ArrowLeft' && rows[i]?.children.length) {
      setCollapsed((c) => new Set(c).add(rows[i].id));
    } else if (e.key === 'ArrowRight' && rows[i]) {
      setCollapsed((c) => {
        const n = new Set(c);
        n.delete(rows[i].id);
        return n;
      });
    }
  };

  const selected = byId.get(selectedId) ?? root;
  const presentKinds = React.useMemo(() => {
    const s = new Set<ToolKind>();
    byId.forEach((sp) => sp.kind === 'tool' && sp.toolKind && s.add(sp.toolKind));
    return [...s];
  }, [byId]);

  return (
    <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[minmax(360px,44%)_1fr]">
      <div className="flex min-h-0 flex-col border-b border-border lg:border-r lg:border-b-0">
        <div className="space-y-2 border-b border-border p-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter spans…" className="h-8 pl-8 text-xs" />
            </div>
            <Segmented value={mode} onChange={setMode} options={[{ value: 'all', label: 'All' }, { value: 'errors', label: 'Errors', icon: <AlertTriangle /> }]} />
            <Tip content="Expand all">
              <button className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" onClick={() => setCollapsed(new Set())} aria-label="Expand all">
                <ChevronsUpDown className="size-4" />
              </button>
            </Tip>
            <Tip content="Collapse turns">
              <button className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" onClick={() => setCollapsed(new Set(root.children.map((c) => c.id)))} aria-label="Collapse all">
                <ChevronsDownUp className="size-4" />
              </button>
            </Tip>
          </div>
          {presentKinds.length > 1 && (
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by tool kind">
              {presentKinds.map((k) => {
                const on = kinds.has(k);
                return (
                  <button
                    key={k}
                    onClick={() =>
                      setKinds((s) => {
                        const n = new Set(s);
                        on ? n.delete(k) : n.add(k);
                        return n;
                      })
                    }
                    className={cn('inline-flex cursor-pointer items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px]', on ? 'border-primary bg-accent text-accent-foreground' : 'border-border text-muted-foreground hover:bg-muted')}
                    aria-pressed={on}
                  >
                    <span className="size-2 rounded-[3px]" style={{ background: KIND_META[k].color }} />
                    {KIND_META[k].label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div ref={parentRef} tabIndex={0} onKeyDown={onKey} className="scroll-thin min-h-0 flex-1 overflow-y-auto outline-none" role="tree" aria-label="Span tree">
          <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
            {virt.getVirtualItems().map((vi) => {
              const s = rows[vi.index];
              const Icon = SPAN_ICON[s.kind];
              const sel = s.id === selectedId;
              const left = s.start ? ((s.start - t0) / total) * 100 : 0;
              const width = s.start && s.end ? Math.max(0.6, ((s.end - s.start) / total) * 100) : 0.6;
              const tok = (s.usage?.output ?? 0) + (s.usage?.input ?? 0);
              return (
                <div
                  key={s.id}
                  role="treeitem"
                  aria-selected={sel}
                  aria-expanded={s.children.length ? !collapsed.has(s.id) : undefined}
                  onClick={() => onSelect(s.id)}
                  className={cn('absolute inset-x-0 flex cursor-pointer items-center gap-1.5 border-l-2 border-transparent pr-2 text-[13px] hover:bg-muted/70', sel && 'border-primary bg-accent/70')}
                  style={{ top: vi.start, height: vi.size, paddingLeft: 6 + s.depth * 14 }}
                >
                  <button
                    className={cn('flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground', !s.children.length && 'invisible')}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle(s.id);
                    }}
                    aria-label="toggle"
                    tabIndex={-1}
                  >
                    {collapsed.has(s.id) ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                  </button>
                  {s.kind === 'tool' ? (
                    <KindIcon kind={s.toolKind ?? 'other'} />
                  ) : (
                    <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-md', s.kind === 'llm' ? 'bg-primary/15 text-primary' : s.kind === 'subagent' ? 'bg-[var(--k-other)]/15 text-[var(--k-other)]' : 'bg-muted text-muted-foreground')}>
                      {Icon && <Icon className="size-3" />}
                    </span>
                  )}
                  <span className={cn('min-w-0 flex-1 truncate', s.kind === 'turn' && 'font-medium', s.kind === 'tool' && 'font-mono text-[12px]')}>{s.name}</span>
                  {(s.status === 'error' || s.status === 'denied') && <StatusIcon status={s.status} />}
                  {s.kind === 'llm' && tok > 0 && (
                    <Tip content={`${fmtTokens(s.usage?.input)} in · ${fmtTokens(s.usage?.cacheRead)} cached · ${fmtTokens(s.usage?.output)} out`}>
                      <span className="hidden w-12 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground sm:block">{fmtTokens(s.usage?.output)}</span>
                    </Tip>
                  )}
                  <div className="relative hidden h-2.5 w-24 shrink-0 rounded-sm bg-muted/70 sm:block" aria-hidden>
                    <div className="absolute top-0 h-full rounded-sm" style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%`, background: s.kind === 'tool' ? KIND_META[s.toolKind ?? 'other'].color : s.kind === 'llm' ? 'var(--primary)' : 'var(--muted-foreground)', opacity: s.kind === 'turn' || s.kind === 'session' ? 0.35 : 0.85 }} />
                  </div>
                  <span className="w-12 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">{s.start && s.end && s.end > s.start ? fmtDuration(s.end - s.start) : ''}</span>
                  {s.kind === 'llm' && <div className="hidden h-1 w-6 shrink-0 overflow-hidden rounded bg-muted xl:block"><div className="h-full bg-primary/60" style={{ width: `${(tok / maxTok) * 100}%` }} /></div>}
                </div>
              );
            })}
          </div>
        </div>
        <div className="border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">
          {rows.length} spans · ↑↓ navigate · ←→ collapse/expand
        </div>
      </div>
      <div className="scroll-thin min-h-0 overflow-y-auto p-4 sm:p-5">
        <SpanDetail span={selected} session={session} />
      </div>
    </div>
  );
}
