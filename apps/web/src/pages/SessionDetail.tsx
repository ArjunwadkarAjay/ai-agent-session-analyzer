import * as React from 'react';
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Share2, GitCompare, GitBranch, FolderGit2, Trash2, ListTree, GanttChart, MessagesSquare, FileStack, BarChart3, Gavel, Sparkles, Clock, Hash, Coins, Wrench, MoreHorizontal, Terminal, FileJson } from 'lucide-react';
import { buildSpanTree, fmtCost, fmtDuration, fmtTokens, fmtDate, type Span } from '@asa/core';
import { useStore, useMetrics } from '@/lib/store';
import { Button, Badge, EmptyState } from '@/components/ui/primitives';
import { Tabs, TabsList, TabsTrigger, TabsContent, Tip, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/overlay';
import { AgentIcon, AGENT_META, ScoreRing } from '@/components/bits';
import { TraceView } from '@/components/session/TraceView';
import { Timeline } from '@/components/session/Timeline';
import { Conversation } from '@/components/session/Conversation';
import { FilesView } from '@/components/session/FilesView';
import { MetricsView } from '@/components/session/MetricsView';
import { EvalsView, InsightsView } from '@/components/session/EvalsView';
import { ExportDialog } from '@/components/ExportDialog';
import { download, fileSafe } from '@/lib/utils';
import { SESSION_SCHEMA } from '@asa/core';

function findSpan(root: Span, id: string): Span | null {
  if (root.id === id || (root.event && root.event.id === id)) return root;
  for (const c of root.children) {
    const f = findSpan(c, id);
    if (f) return f;
  }
  return null;
}

export default function SessionDetailPage() {
  const { id = '' } = useParams();
  const sid = decodeURIComponent(id);
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const session = useStore((s) => s.sessions[sid]);
  const compare = useStore((s) => s.compare);
  const m = useMetrics(session);
  const root = React.useMemo(() => (session ? buildSpanTree(session) : null), [session]);
  const [selected, setSelected] = React.useState('root');
  const [exportOpen, setExportOpen] = React.useState(false);
  const tab = params.get('tab') ?? 'trace';
  const setTab = (t: string) => setParams((p) => { p.set('tab', t); return p; }, { replace: true });

  React.useEffect(() => setSelected('root'), [sid]);

  if (!session || !root || !m)
    return (
      <div className="p-8">
        <EmptyState title="Session not found" description="It may have been removed, or its source has not been loaded in this browser yet." action={<Button onClick={() => nav('/sessions')}>Back to sessions</Button>} />
      </div>
    );

  const openEvent = (evId: string) => {
    const sp = findSpan(root, evId);
    if (sp) setSelected(sp.id);
    setTab('trace');
  };

  const lastEval = session.evals?.[session.evals.length - 1];
  const inCompare = compare.includes(session.id);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border bg-card/60 px-4 pt-3 sm:px-6">
        <div className="flex flex-wrap items-start gap-3">
          <Tip content="Back to sessions">
            <Button variant="ghost" size="icon-sm" onClick={() => nav('/sessions')} aria-label="Back">
              <ArrowLeft />
            </Button>
          </Tip>
          <AgentIcon agent={session.agent} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold leading-tight" title={session.title}>
              {session.title}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>{AGENT_META[session.agent].name}</span>
              {session.meta.project && (
                <span className="inline-flex items-center gap-1">
                  <FolderGit2 className="size-3" />
                  {session.meta.project}
                </span>
              )}
              {session.meta.gitBranch && (
                <span className="inline-flex items-center gap-1">
                  <GitBranch className="size-3" />
                  {session.meta.gitBranch}
                </span>
              )}
              <span>{fmtDate(session.meta.startedAt)}</span>
              {m.models.slice(0, 2).map((x) => (
                <Badge key={x} variant="outline">
                  {x}
                </Badge>
              ))}
            </div>
          </div>
          <div className="hidden items-center gap-4 rounded-xl border border-border bg-card px-3 py-1.5 text-xs xl:flex">
            <Stat icon={<Clock />} v={fmtDuration(m.durationMs)} l="duration" />
            <Stat icon={<Hash />} v={fmtTokens(m.totalTokens)} l="tokens" />
            <Stat icon={<Coins />} v={fmtCost(m.cost)} l={m.costSource === 'estimated' ? 'est. cost' : 'cost'} />
            <Stat icon={<Wrench />} v={`${m.toolCalls}`} l={`tools · ${m.toolErrors} failed`} />
          </div>
          <Tip content="Heuristic quality score (see Metrics tab)">
            <div className="flex items-center gap-2">
              <ScoreRing value={m.scores.overall} size={42} label="quality score" />
              {lastEval && (
                <Tip content={`LLM judge: ${lastEval.verdict}`}>
                  <span>
                    <ScoreRing value={lastEval.overall} size={42} label="judge score" />
                  </span>
                </Tip>
              )}
            </div>
          </Tip>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => setExportOpen(true)}>
              <Share2 /> Export / Share
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon-sm" aria-label="More actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => useStore.getState().toggleCompare(session.id)}>
                  <GitCompare /> {inCompare ? 'Remove from comparison' : 'Add to comparison'}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => nav(`/lab?job=judge&ids=${encodeURIComponent(session.id)}`)}>
                  <Terminal /> Analyze with local agent
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => download(`${fileSafe(session.title)}.asa.json`, JSON.stringify({ schema: SESSION_SCHEMA, sessions: [session] }, null, 1), 'application/json')}>
                  <FileJson /> Download JSON
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-critical"
                  onSelect={async () => {
                    await useStore.getState().removeSession(session.id);
                    nav('/sessions');
                  }}
                >
                  <Trash2 /> Remove from this browser
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <Tabs value={tab} onValueChange={setTab} className="mt-3">
          <TabsList className="border-0">
            <TabsTrigger value="trace">
              <ListTree /> Trace
            </TabsTrigger>
            <TabsTrigger value="timeline">
              <GanttChart /> Timeline
            </TabsTrigger>
            <TabsTrigger value="conversation">
              <MessagesSquare /> Conversation
            </TabsTrigger>
            <TabsTrigger value="files">
              <FileStack /> Files <span className="text-xs text-muted-foreground">{new Set([...m.filesRead, ...m.filesEdited]).size || ''}</span>
            </TabsTrigger>
            <TabsTrigger value="metrics">
              <BarChart3 /> Metrics
            </TabsTrigger>
            <TabsTrigger value="evals">
              <Gavel /> Evals {session.evals?.length ? <span className="text-xs text-muted-foreground">{session.evals.length}</span> : null}
            </TabsTrigger>
            <TabsTrigger value="insights">
              <Sparkles /> Insights
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <Tabs value={tab} className="min-h-0 flex-1">
        <TabsContent value="trace" className="h-full">
          <TraceView session={session} root={root} selectedId={selected} onSelect={setSelected} />
        </TabsContent>
        <TabsContent value="timeline" className="h-full">
          <Timeline root={root} selectedId={selected} onSelect={(i) => { setSelected(i); setTab('trace'); }} />
        </TabsContent>
        <TabsContent value="conversation" className="h-full">
          <Conversation events={session.events} onOpen={openEvent} />
        </TabsContent>
        <TabsContent value="files" className="h-full">
          <FilesView session={session} onOpen={openEvent} />
        </TabsContent>
        <TabsContent value="metrics" className="h-full">
          <MetricsView session={session} m={m} onOpen={openEvent} />
        </TabsContent>
        <TabsContent value="evals" className="h-full">
          <EvalsView session={session} onOpen={openEvent} />
        </TabsContent>
        <TabsContent value="insights" className="h-full">
          <InsightsView session={session} />
        </TabsContent>
      </Tabs>
      <ExportDialog session={session} open={exportOpen} onOpenChange={setExportOpen} />
      <span className="sr-only">
        <Link to="/sessions">sessions</Link>
      </span>
    </div>
  );
}

function Stat({ icon, v, l }: { icon: React.ReactNode; v: string; l: string }) {
  return (
    <div className="flex items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:text-muted-foreground">
      {icon}
      <div className="leading-tight">
        <div className="font-semibold tabular-nums">{v}</div>
        <div className="text-[10px] text-muted-foreground">{l}</div>
      </div>
    </div>
  );
}
