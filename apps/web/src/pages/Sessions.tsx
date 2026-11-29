import * as React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Search, GitCompare, ArrowUpDown, FolderOpen, Sparkles, GitBranch, AlertTriangle, Trash2, X, Gavel } from 'lucide-react';
import { fmtCost, fmtDuration, fmtTokens, fmtRelative, type AgentId } from '@asa/core';
import { useStore, useSessionList, getMetrics, type ParsableAgent } from '@/lib/store';
import { Button, Input, PageHeader, EmptyState, Badge } from '@/components/ui/primitives';
import { Checkbox, NativeSelect, Tip } from '@/components/ui/overlay';
import { AgentIcon, AGENT_META, KindBar, ScorePill } from '@/components/bits';
import { cn } from '@/lib/utils';

type SortKey = 'date' | 'duration' | 'tokens' | 'cost' | 'score' | 'tools' | 'errors';

export default function SessionsPage() {
  const nav = useNavigate();
  const all = useSessionList();
  const compare = useStore((s) => s.compare);
  const version = useStore((s) => s.metricsVersion);
  const agentFilter = useStore((s) => s.agentFilter);
  const [q, setQ] = React.useState('');
  const [project, setProject] = React.useState('');
  const [sort, setSort] = React.useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: -1 });
  const [minScore, setMinScore] = React.useState(0);

  const agents = React.useMemo(() => [...new Set(all.map((s) => s.agent))], [all]);
  const projects = React.useMemo(() => [...new Set(all.map((s) => s.meta.project).filter(Boolean) as string[])].sort(), [all]);

  const rows = React.useMemo(() => {
    const needle = q.toLowerCase().trim();
    const list = all
      .filter((s) => !agentFilter.length || agentFilter.includes(s.agent as ParsableAgent))
      .filter((s) => !project || s.meta.project === project)
      .filter((s) => !needle || `${s.title} ${s.meta.project ?? ''} ${s.meta.gitBranch ?? ''} ${s.meta.models.join(' ')}`.toLowerCase().includes(needle))
      .map((s) => ({ s, m: getMetrics(s) }))
      .filter((r) => r.m.scores.overall >= minScore);
    const val = (r: (typeof list)[number]): number => {
      switch (sort.key) {
        case 'date':
          return r.s.meta.startedAt ?? 0;
        case 'duration':
          return r.m.durationMs;
        case 'tokens':
          return r.m.totalTokens;
        case 'cost':
          return r.m.cost;
        case 'score':
          return r.m.scores.overall;
        case 'tools':
          return r.m.toolCalls;
        case 'errors':
          return r.m.toolErrors;
      }
    };
    return list.sort((a, b) => (val(a) - val(b)) * sort.dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, q, project, sort, minScore, agentFilter, version]);

  const parentRef = React.useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => 64, overscan: 12 });

  if (!all.length)
    return (
      <EmptyState
        icon={<FolderOpen />}
        title="No sessions yet"
        description="Connect an agent's session folder, drop files, or load the bundled samples to explore the viewer."
        action={
          <>
            <Button onClick={() => nav('/')}>
              <FolderOpen /> Connect agents
            </Button>
            <Button variant="outline" onClick={async () => { await useStore.getState().loadSamples(); }}>
              <Sparkles /> Load samples
            </Button>
          </>
        }
      />
    );

  const H = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <button onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? ((-s.dir) as 1 | -1) : -1 }))} className={cn('inline-flex cursor-pointer items-center gap-1 hover:text-foreground', sort.key === k && 'text-foreground', className)}>
      {children}
      <ArrowUpDown className="size-3" />
    </button>
  );

  return (
    <div className="flex h-[calc(100vh-7.5rem)] flex-col">
      <PageHeader
        title="Sessions"
        description={`${rows.length} of ${all.length} sessions across ${agents.length} agent${agents.length === 1 ? '' : 's'}`}
        actions={
          <>
            {compare.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => useStore.getState().setCompare([])}>
                <X /> Clear selection
              </Button>
            )}
            <Button size="sm" disabled={compare.length < 2} onClick={() => nav('/compare')}>
              <GitCompare /> Compare {compare.length > 0 ? `(${compare.length})` : ''}
            </Button>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by title, project, model…" className="pl-8" />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by agent">
          {agents.map((a) => {
            const on = agentFilter.includes(a as ParsableAgent);
            return (
              <button
                key={a}
                onClick={() => useStore.getState().setAgentFilter(on ? agentFilter.filter((x) => x !== a) : [...agentFilter, a as ParsableAgent])}
                className={cn('inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2 text-xs font-medium', on ? 'border-primary bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted')}
                aria-pressed={on}
              >
                <AgentIcon agent={a as AgentId} size="sm" className="size-5" />
                {AGENT_META[a as AgentId].short}
              </button>
            );
          })}
        </div>
        <NativeSelect value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project">
          <option value="">All projects</option>
          {projects.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={minScore} onChange={(e) => setMinScore(Number(e.target.value))} aria-label="Minimum score">
          <option value={0}>Any score</option>
          <option value={50}>Score ≥ 50</option>
          <option value={75}>Score ≥ 75</option>
        </NativeSelect>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card">
        <div className="hidden grid-cols-[28px_minmax(0,1fr)_110px_80px_150px_80px_70px_64px] items-center gap-3 border-b border-border px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground md:grid">
          <span />
          <span>Session</span>
          <H k="date">Started</H>
          <H k="duration">Time</H>
          <H k="tools">Tools</H>
          <H k="tokens">Tokens</H>
          <H k="cost">Cost</H>
          <H k="score" className="justify-end">Score</H>
        </div>
        <div ref={parentRef} className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
            {virt.getVirtualItems().map((vi) => {
              const { s, m } = rows[vi.index];
              const checked = compare.includes(s.id);
              const lastEval = s.evals?.[s.evals.length - 1];
              return (
                <div
                  key={s.id}
                  className={cn('absolute inset-x-0 grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/70 px-4 hover:bg-muted/60 md:grid-cols-[28px_minmax(0,1fr)_110px_80px_150px_80px_70px_64px]', checked && 'bg-accent/50')}
                  style={{ top: vi.start, height: vi.size }}
                >
                  <Checkbox checked={checked} onCheckedChange={() => useStore.getState().toggleCompare(s.id)} aria-label="Select for comparison" />
                  <Link to={`/sessions/${encodeURIComponent(s.id)}`} className="flex min-w-0 items-center gap-3">
                    <AgentIcon agent={s.agent} />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{s.title}</div>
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
                            <AlertTriangle /> loop
                          </Badge>
                        )}
                        {lastEval && (
                          <Badge variant={lastEval.verdict === 'success' ? 'good' : lastEval.verdict === 'failure' ? 'critical' : 'warning'}>
                            <Gavel /> {lastEval.verdict}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </Link>
                  <span className="hidden text-xs text-muted-foreground md:block">{fmtRelative(s.meta.startedAt)}</span>
                  <span className="hidden text-xs tabular-nums md:block">{fmtDuration(m.durationMs)}</span>
                  <div className="hidden md:block">
                    <div className="mb-1 flex justify-between text-xs tabular-nums">
                      <span>{m.toolCalls}</span>
                      {m.toolErrors > 0 && <span className="text-critical">{m.toolErrors} failed</span>}
                    </div>
                    <KindBar counts={m.toolsByKind} />
                  </div>
                  <span className="hidden text-xs tabular-nums md:block">{fmtTokens(m.totalTokens)}</span>
                  <Tip content={m.costSource === 'estimated' ? 'Estimated from token counts × list prices (Settings → Pricing)' : m.costSource === 'reported' ? 'Reported by the agent' : m.costSource}>
                    <span className="hidden text-xs tabular-nums md:block">{fmtCost(m.cost)}</span>
                  </Tip>
                  <div className="flex justify-end">
                    <ScorePill value={m.scores.overall} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-muted-foreground">
        <span>Tick up to 4 sessions to compare them.</span>
        <button className="inline-flex cursor-pointer items-center gap-1 hover:text-critical" onClick={() => { if (confirm('Remove all sessions from this browser? Your files on disk are not touched.')) void useStore.getState().clearAll(); }}>
          <Trash2 className="size-3" /> Clear all local data
        </button>
      </div>
    </div>
  );
}
