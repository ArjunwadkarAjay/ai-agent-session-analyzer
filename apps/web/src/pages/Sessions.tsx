import * as React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Search, GitCompare, ArrowUp, ArrowDown, ArrowUpDown, Filter, FolderOpen, Upload, FileDown, GitBranch, AlertTriangle, X, Gavel, SearchX, ArrowUpRight, Plus, Minus, Trash2 } from 'lucide-react';
import type { AgentId } from '@asa/core';
import { useStore, useSessionList, getMetrics, type ParsableAgent } from '@/lib/store';
import { Button, Input, PageHeader, EmptyState, Badge } from '@/components/ui/primitives';
import { Checkbox, NativeSelect, Tip, FilterChip, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/overlay';
import { AgentIcon, AGENT_META, KindBar, ScorePill, useLabels } from '@/components/bits';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n';
import { useAssistantContext } from '@/lib/assistant';

type SortKey = 'date' | 'duration' | 'tokens' | 'cost' | 'score' | 'tools';
type FilterColumn = 'started' | 'duration' | 'tools' | 'tokens' | 'cost' | 'score';
type FilterOperator = 'gte' | 'lte' | 'eq' | 'gt' | 'lt';
type ColumnFilter = { id: number; column: FilterColumn; operator: FilterOperator; value: string };

const FILTER_COLUMNS: { value: FilterColumn; label: string }[] = [
  { value: 'started', label: 'Started' },
  { value: 'duration', label: 'Duration (seconds)' },
  { value: 'tools', label: 'Tools' },
  { value: 'tokens', label: 'Tokens' },
  { value: 'cost', label: 'Cost' },
  { value: 'score', label: 'Score' },
];
const FILTER_OPERATORS: { value: FilterOperator; label: string }[] = [
  { value: 'gte', label: 'At least' },
  { value: 'lte', label: 'At most' },
  { value: 'eq', label: 'Equals' },
  { value: 'gt', label: 'Greater than' },
  { value: 'lt', label: 'Less than' },
];

function FilterBuilder({ filters, setFilters }: { filters: ColumnFilter[]; setFilters: React.Dispatch<React.SetStateAction<ColumnFilter[]>> }) {
  const activeCount = filters.filter((f) => f.value.trim() !== '').length;
  const addFilter = () => setFilters((current) => [...current, { id: Date.now() + current.length, column: 'tools', operator: 'gte', value: '' }]);
  const updateFilter = (id: number, patch: Partial<ColumnFilter>) => setFilters((current) => current.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant={activeCount ? 'secondary' : 'outline'} size="sm" aria-label="Open filters">
          <Filter /> Filter{activeCount > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 text-primary-foreground">{activeCount}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(22rem,calc(100vw-2rem))]" align="end">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">Filters</div>
            <p className="mt-0.5 text-xs text-muted-foreground">Add one or more rules. All rules must match.</p>
          </div>
          {activeCount > 0 && (
            <button type="button" onClick={() => setFilters([])} className="text-xs font-medium text-primary hover:underline">
              Clear all
            </button>
          )}
        </div>
        <div className="space-y-2">
          {filters.map((filter) => (
            <div key={filter.id} className="flex items-center gap-1.5">
              <NativeSelect className="min-w-0 flex-1" value={filter.column} onChange={(e) => updateFilter(filter.id, { column: e.target.value as FilterColumn })} aria-label="Filter column">
                {FILTER_COLUMNS.map((column) => (
                  <option key={column.value} value={column.value}>{column.label}</option>
                ))}
              </NativeSelect>
              <NativeSelect className="min-w-0 flex-[1.15]" value={filter.operator} onChange={(e) => updateFilter(filter.id, { operator: e.target.value as FilterOperator })} aria-label="Filter operator">
                {FILTER_OPERATORS.map((operator) => (
                  <option key={operator.value} value={operator.value}>{operator.label}</option>
                ))}
              </NativeSelect>
              <input type={filter.column === 'started' ? 'datetime-local' : 'number'} min={filter.column === 'started' ? undefined : 0} step={filter.column === 'started' ? 60 : filter.column === 'cost' ? 0.01 : 1} value={filter.value} onChange={(e) => updateFilter(filter.id, { value: e.target.value })} placeholder={filter.column === 'started' ? undefined : 'Value'} aria-label="Filter value" className={cn('h-9 rounded-ui-sm border border-input bg-card px-2 text-xs shadow-ui-sm outline-none focus:border-ring', filter.column === 'started' ? 'w-40' : 'w-20')} />
              <button type="button" onClick={() => setFilters((current) => current.filter((f) => f.id !== filter.id))} className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-ui-sm text-muted-foreground hover:bg-muted hover:text-critical" aria-label="Remove filter">
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={addFilter} className="mt-3 w-full border border-dashed border-border-strong">
          <Plus /> Add filter
        </Button>
      </PopoverContent>
    </Popover>
  );
}

export default function SessionsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const L = useLabels();
  const nav = useNavigate();
  const all = useSessionList();
  const compare = useStore((s) => s.compare);
  const sessionSource = useStore((s) => s.sessionSource);
  const sources = useStore((s) => s.sources);
  useAssistantContext(compare.length ? { kind: 'sessions', ids: compare, label: 'selection' } : all.length ? { kind: 'dashboard' } : null);
  const version = useStore((s) => s.metricsVersion);
  const agentFilter = useStore((s) => s.agentFilter);
  const busy = useStore((s) => s.busy);
  const [q, setQ] = React.useState('');
  const [project, setProject] = React.useState('');
  const [importedOnly, setImportedOnly] = React.useState(false);
  const [sort, setSort] = React.useState<{ key: SortKey | null; dir: 1 | -1 }>({ key: 'date', dir: -1 });
  const [columnFilters, setColumnFilters] = React.useState<ColumnFilter[]>([]);

  const agents = React.useMemo(() => [...new Set(all.map((s) => s.agent))], [all]);
  const projects = React.useMemo(() => [...new Set(all.map((s) => s.meta.project).filter(Boolean) as string[])].sort(), [all]);
  const activeColumnFilters = columnFilters.filter((filter) => filter.value.trim() !== '' && (filter.column === 'started' ? Number.isFinite(Date.parse(filter.value)) : Number.isFinite(Number(filter.value))));
  const importedIds = React.useMemo(() => {
    const importedSourceIds = new Set(sources.filter((source) => source.kind === 'import').map((source) => source.id));
    return new Set(Object.entries(sessionSource).filter(([, sourceId]) => importedSourceIds.has(sourceId)).map(([sessionId]) => sessionId));
  }, [sessionSource, sources]);
  const filtered = !!q || !!project || importedOnly || agentFilter.length > 0 || activeColumnFilters.length > 0;

  const rows = React.useMemo(() => {
    const needle = q.toLowerCase().trim();
    const list = all
      .filter((s) => !agentFilter.length || agentFilter.includes(s.agent as ParsableAgent))
      .filter((s) => !importedOnly || importedIds.has(s.id))
      .filter((s) => !project || s.meta.project === project)
      .filter((s) => !needle || `${s.title} ${s.meta.project ?? ''} ${s.meta.gitBranch ?? ''} ${s.meta.models.join(' ')}`.toLowerCase().includes(needle))
      .map((s) => ({ s, m: getMetrics(s) }))
      .filter((r) =>
        activeColumnFilters.every((filter) => {
          const value = filter.column === 'started' ? Date.parse(filter.value) : Number(filter.value);
          const actual = { started: r.s.meta.startedAt ?? 0, duration: r.m.durationMs / 1000, tools: r.m.toolCalls, tokens: r.m.totalTokens, cost: r.m.cost, score: r.m.scores.overall }[filter.column];
          if (filter.column === 'started' && filter.operator === 'eq') return actual >= value && actual < value + 60_000;
          return filter.operator === 'gte' ? actual >= value : filter.operator === 'lte' ? actual <= value : filter.operator === 'eq' ? actual === value : filter.operator === 'gt' ? actual > value : actual < value;
        }),
      );
    if (!sort.key) return list;
    const sortKey = sort.key;
    const val = (r: (typeof list)[number]): number =>
      ({ date: r.s.meta.startedAt ?? 0, duration: r.m.durationMs, tokens: r.m.totalTokens, cost: r.m.cost, score: r.m.scores.overall, tools: r.m.toolCalls })[sortKey];
    return list.sort((a, b) => (val(a) - val(b)) * sort.dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, q, project, sort, activeColumnFilters, agentFilter, importedOnly, importedIds, version]);

  const parentRef = React.useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => 64, overscan: 12 });

  const clearFilters = () => {
    setQ('');
    setProject('');
    setImportedOnly(false);
    setColumnFilters([]);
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

  const H = ({ k, children, className, filter }: { k: SortKey; children: React.ReactNode; className?: string; filter?: React.ReactNode }) => {
    const active = sort.key === k;
    return (
      <div className={cn('inline-flex items-center gap-0.5', className)}>
        <button
          onClick={() => setSort((s) => (s.key !== k ? { key: k, dir: -1 } : s.dir === -1 ? { key: k, dir: 1 } : { key: null, dir: -1 }))}
          className={cn('group inline-flex cursor-pointer items-center gap-1 hover:text-foreground', active && 'text-foreground')}
          aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
          title={active ? (sort.dir === -1 ? 'Ascending next' : 'Clear sort') : 'Sort descending'}
        >
          {children}
          {active ? sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-50 group-hover:opacity-100" />}
        </button>
        {filter}
      </div>
    );
  };

  const grid = 'md:grid-cols-[28px_minmax(0,1fr)_96px_80px_150px_72px_72px_64px]';

  const filters = (
    <div className="w-full space-y-2">
      <div className="grid w-full gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end lg:flex-nowrap">
        <Input icon={<Search />} wrapperClassName="w-full sm:w-64 lg:w-72" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('sessions.search')} aria-label={t('common.search')} />
        <NativeSelect className="w-full sm:w-auto sm:min-w-36 lg:min-w-40" value={project} onChange={(e) => setProject(e.target.value)} aria-label={t('sessions.allProjects')}>
          <option value="">{t('sessions.allProjects')}</option>
          {projects.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </NativeSelect>
        <FilterBuilder filters={columnFilters} setFilters={setColumnFilters} />
        {filtered && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="justify-self-start sm:justify-self-auto">
            <X /> {t('sessions.clearFilters')}
          </Button>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap gap-1.5 sm:justify-end" role="group" aria-label="Agents">
        {agents.map((a) => {
          const on = agentFilter.includes(a as ParsableAgent);
          return (
            <FilterChip key={a} active={on} onClick={() => useStore.getState().setAgentFilter(on ? agentFilter.filter((x) => x !== a) : [...agentFilter, a as ParsableAgent])}>
              <span className="size-2 rounded-full" style={{ background: AGENT_META[a as AgentId].dot }} />
              {AGENT_META[a as AgentId].short}
            </FilterChip>
          );
        })}
        {importedIds.size > 0 && (
          <FilterChip active={importedOnly} onClick={() => setImportedOnly((value) => !value)}>
            <FileDown className="size-3.5" />
            Imported
          </FilterChip>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100vh-7.5rem)] flex-col">
      <PageHeader title={t('sessions.title')} description={t('sessions.summary', { shown: rows.length, total: all.length, agents: agents.length })} actions={filters} align="start" />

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
                          {importedIds.has(s.id) && (
                            <Badge variant="info">
                              <FileDown /> Imported
                            </Badge>
                          )}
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
