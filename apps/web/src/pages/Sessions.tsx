import * as React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Search, GitCompare, ArrowUp, ArrowDown, FolderOpen, Upload, GitBranch, AlertTriangle, Trash2, X, Gavel, SearchX, ArrowUpRight, Plus, Minus } from 'lucide-react';
import type { AgentId } from '@asa/core';
import { useStore, useSessionList, getMetrics, type ParsableAgent } from '@/lib/store';
import { Button, Input, PageHeader, EmptyState, Badge, Toolbar } from '@/components/ui/primitives';
import { Checkbox, NativeSelect, Tip, FilterChip } from '@/components/ui/overlay';
import { AgentIcon, AGENT_META, KindBar, ScorePill, useLabels } from '@/components/bits';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n';
import { useAssistantContext } from '@/lib/assistant';

type SortKey = 'date' | 'duration' | 'tokens' | 'cost' | 'score' | 'tools';

export default function SessionsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const L = useLabels();
  const nav = useNavigate();
  const all = useSessionList();
  const compare = useStore((s) => s.compare);
  useAssistantContext(compare.length ? { kind: 'sessions', ids: compare, label: 'selection' } : all.length ? { kind: 'dashboard' } : null);
  const version = useStore((s) => s.metricsVersion);
  const agentFilter = useStore((s) => s.agentFilter);
  const busy = useStore((s) => s.busy);
  const [q, setQ] = React.useState('');
  const [project, setProject] = React.useState('');
  const [sort, setSort] = React.useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: -1 });
  const [minScore, setMinScore] = React.useState(0);

  const agents = React.useMemo(() => [...new Set(all.map((s) => s.agent))], [all]);
  const projects = React.useMemo(() => [...new Set(all.map((s) => s.meta.project).filter(Boolean) as string[])].sort(), [all]);
  const filtered = !!q || !!project || minScore > 0 || agentFilter.length > 0;

  const rows = React.useMemo(() => {
    const needle = q.toLowerCase().trim();
    const list = all
      .filter((s) => !agentFilter.length || agentFilter.includes(s.agent as ParsableAgent))
      .filter((s) => !project || s.meta.project === project)
      .filter((s) => !needle || `${s.title} ${s.meta.project ?? ''} ${s.meta.gitBranch ?? ''} ${s.meta.models.join(' ')}`.toLowerCase().includes(needle))
      .map((s) => ({ s, m: getMetrics(s) }))
      .filter((r) => r.m.scores.overall >= minScore);
    const val = (r: (typeof list)[number]): number =>
      ({ date: r.s.meta.startedAt ?? 0, duration: r.m.durationMs, tokens: r.m.totalTokens, cost: r.m.cost, score: r.m.scores.overall, tools: r.m.toolCalls })[sort.key];
    return list.sort((a, b) => (val(a) - val(b)) * sort.dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, q, project, sort, minScore, agentFilter, version]);

  const parentRef = React.useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => 64, overscan: 12 });

  const clearFilters = () => {
    setQ('');
    setProject('');
    setMinScore(0);
    useStore.getState().setAgentFilter([]);
  };

  if (!all.length)
    return (
      <EmptyState
        icon={<FolderOpen />}
        title={t('sessions.emptyTitle')}
        description={t('sessions.emptyBody')}
        action={
          <>
            <Button onClick={() => nav('/sources')}>
              <FolderOpen /> {t('start.connect')}
            </Button>
            <Button variant="outline" onClick={() => nav('/import')}>
              <Upload /> {t('start.import')}
            </Button>
          </>
        }
      />
    );

  const H = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => {
    const active = sort.key === k;
    return (
      <button
        onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? ((-s.dir) as 1 | -1) : -1 }))}
        className={cn('group inline-flex cursor-pointer items-center gap-1 hover:text-foreground', active && 'text-foreground', className)}
        aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
      >
        {children}
        {active ? sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowDown className="size-3 opacity-0 group-hover:opacity-40" />}
      </button>
    );
  };

  const grid = 'md:grid-cols-[28px_minmax(0,1fr)_96px_80px_150px_72px_72px_64px]';

  return (
    <div className="flex h-[calc(100vh-7.5rem)] flex-col">
      <PageHeader title={t('sessions.title')} description={t('sessions.summary', { shown: rows.length, total: all.length, agents: agents.length })} />
      <Toolbar>
        <Input icon={<Search />} wrapperClassName="w-full sm:w-72" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('sessions.search')} aria-label={t('common.search')} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Agents">
          {agents.map((a) => {
            const on = agentFilter.includes(a as ParsableAgent);
            return (
              <FilterChip key={a} active={on} onClick={() => useStore.getState().setAgentFilter(on ? agentFilter.filter((x) => x !== a) : [...agentFilter, a as ParsableAgent])}>
                <span className="size-2 rounded-full" style={{ background: AGENT_META[a as AgentId].dot }} />
                {AGENT_META[a as AgentId].short}
              </FilterChip>
            );
          })}
        </div>
        <NativeSelect value={project} onChange={(e) => setProject(e.target.value)} aria-label={t('sessions.allProjects')}>
          <option value="">{t('sessions.allProjects')}</option>
          {projects.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={minScore} onChange={(e) => setMinScore(Number(e.target.value))} aria-label={t('sessions.anyScore')}>
          <option value={0}>{t('sessions.anyScore')}</option>
          <option value={50}>{t('sessions.scoreAtLeast', { n: 50 })}</option>
          <option value={75}>{t('sessions.scoreAtLeast', { n: 75 })}</option>
        </NativeSelect>
        {filtered && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <X /> {t('sessions.clearFilters')}
          </Button>
        )}
      </Toolbar>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-ui-lg border border-border bg-card shadow-ui-sm">
        <div className={cn('hidden items-center gap-3 border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground md:grid', grid)}>
          <span />
          <span>{t('sessions.colSession')}</span>
          <H k="date">{t('sessions.colStarted')}</H>
          <H k="duration">{t('sessions.colTime')}</H>
          <H k="tools">{t('sessions.colTools')}</H>
          <H k="tokens">{t('sessions.colTokens')}</H>
          <H k="cost">{t('sessions.colCost')}</H>
          <H k="score" className="justify-end">
            {t('sessions.colScore')}
          </H>
        </div>
        {rows.length === 0 ? (
          <EmptyState
            className="m-6 border-0"
            icon={<SearchX />}
            title={t('sessions.noMatch')}
            description={t('sessions.noMatchBody')}
            action={
              <Button variant="outline" size="sm" onClick={clearFilters}>
                {t('sessions.clearFilters')}
              </Button>
            }
          />
        ) : (
          <div ref={parentRef} className="scroll-thin min-h-0 flex-1 overflow-y-auto">
            <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
              {virt.getVirtualItems().map((vi) => {
                const { s, m } = rows[vi.index];
                const checked = compare.includes(s.id);
                const lastEval = s.evals?.[s.evals.length - 1];
                const href = `/sessions/${encodeURIComponent(s.id)}`;
                return (
                  <div
                    key={s.id}
                    className={cn('group absolute inset-x-0 grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/70 px-4 transition-colors hover:bg-muted/50', grid, checked && 'bg-accent/60 hover:bg-accent/70')}
                    style={{ top: vi.start, height: vi.size }}
                  >
                    <Checkbox checked={checked} onCheckedChange={() => useStore.getState().toggleCompare(s.id)} aria-label={t('sessions.selectCompare')} />
                    <Link to={href} className="flex min-w-0 items-center gap-3 outline-none">
                      <AgentIcon agent={s.agent} />
                      <div className="min-w-0">
                        <div className="auto-dir truncate text-sm font-medium group-hover:underline group-hover:decoration-border-strong group-hover:underline-offset-4">{s.title}</div>
                        <div className="flex items-center gap-2 truncate text-xs text-muted-foreground">
                          {s.meta.project && <span className="truncate">{s.meta.project}</span>}
                          {s.meta.gitBranch && (
                            <span className="hidden items-center gap-0.5 sm:inline-flex">
                              <GitBranch className="size-3" />
                              {s.meta.gitBranch}
                            </span>
                          )}
                          <span className="hidden truncate lg:inline">{m.models[0]}</span>
                          {m.loops.length > 0 && (
                            <Badge variant="warning">
                              <AlertTriangle /> {t('sessions.loop')}
                            </Badge>
                          )}
                          {lastEval && (
                            <Badge variant={lastEval.verdict === 'success' ? 'good' : lastEval.verdict === 'failure' ? 'critical' : 'warning'}>
                              <Gavel /> {L.verdict(lastEval.verdict)}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </Link>
                    <span className="hidden text-xs text-muted-foreground md:block">{f.relative(s.meta.startedAt)}</span>
                    <span className="hidden text-xs tabular-nums md:block">{f.duration(m.durationMs)}</span>
                    <div className="hidden md:block">
                      <div className="mb-1 flex justify-between text-xs tabular-nums">
                        <span>{m.toolCalls}</span>
                        {m.toolErrors > 0 && <span className="text-critical">{t('common.failedCount', { count: m.toolErrors })}</span>}
                      </div>
                      <KindBar counts={m.toolsByKind} />
                    </div>
                    <span className="hidden text-xs tabular-nums md:block">{f.tokens(m.totalTokens)}</span>
                    <Tip content={m.costSource === 'estimated' ? t('sessions.costEstimated') : m.costSource === 'reported' ? t('sessions.costReported') : m.costSource}>
                      <span className="hidden text-xs tabular-nums md:block">{f.cost(m.cost)}</span>
                    </Tip>
                    <div className="relative flex justify-end">
                      <ScorePill value={m.scores.overall} className="transition-opacity group-hover:opacity-0" />
                      <div className="absolute inset-y-0 end-0 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <Tip content={checked ? t('detail.removeCompare') : t('detail.addCompare')}>
                          <Button variant="ghost" size="icon-xs" onClick={() => useStore.getState().toggleCompare(s.id)} aria-label={checked ? t('detail.removeCompare') : t('detail.addCompare')}>
                            {checked ? <Minus /> : <Plus />}
                          </Button>
                        </Tip>
                        <Tip content={t('common.open')}>
                          <Button variant="ghost" size="icon-xs" onClick={() => nav(href)} aria-label={t('common.open')}>
                            <ArrowUpRight className="rtl:-scale-x-100" />
                          </Button>
                        </Tip>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground">
        <span>{t('sessions.compareHint')}</span>
        <button
          className="inline-flex cursor-pointer items-center gap-1 hover:text-critical"
          onClick={() => {
            if (confirm(t('sessions.clearConfirm'))) void useStore.getState().clearAll();
          }}
        >
          <Trash2 className="size-3" /> {t('sessions.clearAll')}
        </button>
      </div>

      {compare.length > 0 && (
        <div className="fixed inset-x-0 bottom-6 z-30 flex justify-center px-4 animate-slide-up" role="region" aria-label={t('sessions.selected', { count: compare.length })}>
          <div className="flex items-center gap-2 rounded-full border border-border bg-card py-1.5 ps-4 pe-1.5 shadow-ui-lg">
            <span className="text-sm font-medium tabular-nums">{t('sessions.selected', { count: compare.length })}</span>
            <span className="mx-1 h-4 w-px bg-border" />
            <Button variant="ghost" size="sm" className="rounded-full" onClick={() => useStore.getState().setCompare([])}>
              {t('common.clear')}
            </Button>
            <Button size="sm" className="rounded-full" disabled={compare.length < 2} onClick={() => nav('/compare')}>
              <GitCompare /> {t('sessions.compare')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
