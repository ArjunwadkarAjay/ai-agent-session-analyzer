import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronRight, ChevronDown, MessageSquare, Bot, Users, Archive, Info, ListChecks, Workflow, AlertTriangle, Search, ChevronsDownUp, ChevronsUpDown, ChevronUp } from 'lucide-react';
import type { Span, Session, ToolKind } from '@asa/core';
import { Input, Button } from '@/components/ui/primitives';
import { Tip, Segmented, FilterChip } from '@/components/ui/overlay';
import { KindIcon, StatusIcon, KIND_META, KindDot, kindLabel } from '@/components/bits';
import { SpanDetail } from './SpanDetail';
import { cn } from '@/lib/utils';
import { lsGet, lsSet } from '@/lib/db';
import { useFormat } from '@/i18n';

const SPAN_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  session: Workflow,
  turn: MessageSquare,
  llm: Bot,
  subagent: Users,
  compaction: Archive,
  system: Info,
  plan: ListChecks,
};

/** Model calls use the neutral foreground; tools keep their data colors. */
export function spanColor(s: Span) {
  if (s.kind === 'tool') return KIND_META[s.toolKind ?? 'other'].color;
  if (s.kind === 'llm') return 'var(--chart-1)';
  if (s.kind === 'subagent') return 'var(--k-other)';
  return 'var(--muted-foreground)';
}

function matches(s: Span, q: string, kinds: Set<string>, errorsOnly: boolean): boolean {
  const self = (!q || s.name.toLowerCase().includes(q)) && (!kinds.size || (s.kind === 'tool' && kinds.has(s.toolKind ?? 'other'))) && (!errorsOnly || s.status === 'error' || s.status === 'denied');
  return self || s.children.some((c) => matches(c, q, kinds, errorsOnly));
}

export function TraceView({ session, root, selectedId, onSelect }: { session: Session; root: Span; selectedId: string; onSelect: (id: string) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const [collapsed, setCollapsed] = React.useState<Set<string>>(() => new Set());
  const [q, setQ] = React.useState('');
  const [kinds, setKinds] = React.useState<Set<string>>(new Set());
  const [mode, setMode] = React.useState<'all' | 'errors'>('all');
  const [width, setWidth] = React.useState<number>(() => lsGet('asa-trace-width', 46));
  const containerRef = React.useRef<HTMLDivElement>(null);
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
  const parentRef = React.useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => 34, overscan: 20 });

  const toggle = (id: string) =>
    setCollapsed((c) => {
      const n = new Set(c);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const idx = rows.findIndex((r) => r.id === selectedId);
  const step = (d: number) => {
    const n = Math.max(0, Math.min(rows.length - 1, idx + d));
    if (rows[n]) {
      onSelect(rows[n].id);
      virt.scrollToIndex(n, { align: 'auto' });
    }
  };
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
  const onKey = (e: React.KeyboardEvent) => {
    const collapseKey = rtl ? 'ArrowRight' : 'ArrowLeft';
    const expandKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    if (e.key === 'ArrowDown' || e.key === 'j') {
      e.preventDefault();
      step(1);
    } else if (e.key === 'ArrowUp' || e.key === 'k') {
      e.preventDefault();
      step(-1);
    } else if (e.key === collapseKey && rows[idx]?.children.length) {
      setCollapsed((c) => new Set(c).add(rows[idx].id));
    } else if (e.key === expandKey && rows[idx]) {
      setCollapsed((c) => {
        const n = new Set(c);
        n.delete(rows[idx].id);
        return n;
      });
    }
  };

  const startDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    const move = (ev: PointerEvent) => {
      const x = rtl ? box.right - ev.clientX : ev.clientX - box.left;
      const pct = Math.max(28, Math.min(72, (x / box.width) * 100));
      setWidth(pct);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setWidth((w) => {
        lsSet('asa-trace-width', w);
        return w;
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const selected = byId.get(selectedId) ?? root;
  const presentKinds = React.useMemo(() => {
    const s = new Set<ToolKind>();
    byId.forEach((sp) => sp.kind === 'tool' && sp.toolKind && s.add(sp.toolKind));
    return [...s];
  }, [byId]);

  return (
    <div ref={containerRef} className="flex h-full min-h-0 flex-col lg:flex-row" style={{ ['--trace-w' as any]: `${width}%` }}>
      <div className="flex min-h-[45%] flex-col border-b border-border lg:min-h-0 lg:w-[var(--trace-w)] lg:shrink-0 lg:border-b-0">
        <div className="space-y-2 border-b border-border p-2.5">
          <div className="flex items-center gap-1.5">
            <Input icon={<Search />} wrapperClassName="flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('trace.filter')} className="h-8 text-xs" />
            <Segmented value={mode} onChange={setMode} options={[{ value: 'all', label: t('trace.all') }, { value: 'errors', label: t('trace.errors'), icon: <AlertTriangle /> }]} />
            <Tip content={t('trace.expandAll')}>
              <Button variant="ghost" size="icon-sm" onClick={() => setCollapsed(new Set())} aria-label={t('trace.expandAll')}>
                <ChevronsUpDown />
              </Button>
            </Tip>
            <Tip content={t('trace.collapseAll')}>
              <Button variant="ghost" size="icon-sm" onClick={() => setCollapsed(new Set(root.children.map((c) => c.id)))} aria-label={t('trace.collapseAll')}>
                <ChevronsDownUp />
              </Button>
            </Tip>
          </div>
          {presentKinds.length > 1 && (
            <div className="flex flex-wrap gap-1" role="group" aria-label={t('a11y.toolKinds')}>
              {presentKinds.map((k) => {
                const on = kinds.has(k);
                return (
                  <FilterChip
                    key={k}
                    active={on}
                    className="h-6 px-2 text-[11px]"
                    onClick={() =>
                      setKinds((s) => {
                        const n = new Set(s);
                        on ? n.delete(k) : n.add(k);
                        return n;
                      })
                    }
                  >
                    <KindDot kind={k} />
                    {kindLabel(k)}
                  </FilterChip>
                );
              })}
            </div>
          )}
        </div>
        <div ref={parentRef} tabIndex={0} onKeyDown={onKey} className="scroll-thin min-h-0 flex-1 overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40" role="tree" aria-label={t('a11y.spanTree')}>
          <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
            {virt.getVirtualItems().map((vi) => {
              const s = rows[vi.index];
              const Icon = SPAN_ICON[s.kind];
              const sel = s.id === selectedId;
              const left = s.start ? ((s.start - t0) / total) * 100 : 0;
              const w = s.start && s.end ? Math.max(0.8, ((s.end - s.start) / total) * 100) : 0.8;
              return (
                <div
                  key={s.id}
                  role="treeitem"
                  aria-selected={sel}
                  aria-level={s.depth + 1}
                  aria-expanded={s.children.length ? !collapsed.has(s.id) : undefined}
                  onClick={() => onSelect(s.id)}
                  className={cn('absolute inset-x-0 flex cursor-pointer items-center gap-1.5 pe-2.5 text-[13px] transition-colors hover:bg-muted/60', sel && 'bg-muted shadow-[inset_2px_0_0_var(--primary)] rtl:shadow-[inset_-2px_0_0_var(--primary)]')}
                  style={{ top: vi.start, height: vi.size, paddingInlineStart: 6 + s.depth * 14 }}
                >
                  <button
                    className={cn('flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground', !s.children.length && 'invisible')}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle(s.id);
                    }}
                    aria-label={t('a11y.toggle')}
                    tabIndex={-1}
                  >
                    {collapsed.has(s.id) ? <ChevronRight className="size-3.5 rtl:rotate-180" /> : <ChevronDown className="size-3.5" />}
                  </button>
                  {s.kind === 'tool' ? (
                    <KindIcon kind={s.toolKind ?? 'other'} />
                  ) : (
                    <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-[5px] border border-border bg-card', s.kind === 'subagent' ? 'text-[var(--k-other)]' : 'text-foreground/70')}>{Icon && <Icon className="size-3" />}</span>
                  )}
                  <span className={cn('auto-dir min-w-0 flex-1 truncate', s.kind === 'turn' && 'font-medium', s.kind === 'tool' && 'ltr text-start font-mono text-[12px]')}>{s.kind === 'llm' ? s.model ?? t('trace.modelCall') : s.name}</span>
                  {(s.status === 'error' || s.status === 'denied') && <StatusIcon status={s.status} />}
                  {s.kind === 'llm' && (s.usage?.output ?? 0) > 0 && <span className="hidden w-11 shrink-0 text-end text-[11px] tabular-nums text-muted-foreground sm:block">{f.tokens(s.usage?.output)}</span>}
                  <div className="ltr relative hidden h-2 w-20 shrink-0 rounded-full bg-muted sm:block" aria-hidden>
                    <div className="absolute top-0 h-full rounded-full" style={{ left: `${left}%`, width: `${Math.min(w, 100 - left)}%`, background: spanColor(s), opacity: s.kind === 'turn' || s.kind === 'session' ? 0.35 : 0.9 }} />
                  </div>
                  <span className="w-12 shrink-0 text-end text-[11px] tabular-nums text-muted-foreground">{s.start && s.end && s.end > s.start ? f.duration(s.end - s.start) : ''}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">{t('trace.footer', { count: rows.length })}</div>
      </div>
      <div role="separator" aria-orientation="vertical" aria-label={t('trace.resize')} onPointerDown={startDrag} className="group relative hidden w-px shrink-0 cursor-col-resize bg-border lg:block">
        <span className="absolute inset-y-0 -start-1.5 -end-1.5 transition-colors group-hover:bg-ring/20" />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-end gap-1 border-b border-border px-3 py-1.5">
          <span className="me-auto text-[11px] tabular-nums text-muted-foreground">{idx >= 0 ? `${idx + 1} / ${rows.length}` : ''}</span>
          <Tip content={t('trace.prevSpan')}>
            <Button variant="ghost" size="icon-xs" onClick={() => step(-1)} disabled={idx <= 0} aria-label={t('trace.prevSpan')}>
              <ChevronUp />
            </Button>
          </Tip>
          <Tip content={t('trace.nextSpan')}>
            <Button variant="ghost" size="icon-xs" onClick={() => step(1)} disabled={idx >= rows.length - 1} aria-label={t('trace.nextSpan')}>
              <ChevronDown />
            </Button>
          </Tip>
        </div>
        <div key={selected.id} className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4 animate-fade-in sm:p-6">
          <SpanDetail span={selected} session={session} />
        </div>
      </div>
    </div>
  );
}
