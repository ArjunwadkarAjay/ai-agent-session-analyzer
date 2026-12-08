import * as React from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Share2, GitCompare, GitBranch, FolderGit2, Trash2, ListTree, GanttChart, MessagesSquare, FileStack, BarChart3, Gavel, Sparkles, MoreHorizontal, Terminal, FileJson, Calendar, FileDown, AlertTriangle } from 'lucide-react';
import { buildSpanTree, SESSION_SCHEMA, type Span } from '@asa/core';
import { useStore, useMetrics } from '@/lib/store';
import { Button, Badge, EmptyState } from '@/components/ui/primitives';
import { Tabs, TabsList, TabsTrigger, TabsContent, Tip, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, CountPill } from '@/components/ui/overlay';
import { AgentIcon, AGENT_META, ScoreRing, useLabels } from '@/components/bits';
import { TraceView } from '@/components/session/TraceView';
import { Timeline } from '@/components/session/Timeline';
import { Conversation } from '@/components/session/Conversation';
import { FilesView } from '@/components/session/FilesView';
import { MetricsView } from '@/components/session/MetricsView';
import { EvalsView, InsightsView } from '@/components/session/EvalsView';
import { ExportDialog } from '@/components/ExportDialog';
import { download, fileSafe } from '@/lib/utils';
import { useFormat } from '@/i18n';
import { useAssistantContext } from '@/lib/assistant';

function findSpan(root: Span, id: string): Span | null {
  if (root.id === id || (root.event && root.event.id === id)) return root;
  for (const c of root.children) {
    const f = findSpan(c, id);
    if (f) return f;
  }
  return null;
}

export default function SessionDetailPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const L = useLabels();
  const { id = '' } = useParams();
  const sid = decodeURIComponent(id);
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const session = useStore((s) => s.sessions[sid]);
  const compare = useStore((s) => s.compare);
  const imported = useStore((s) => {
    const src = s.sessionSource[sid];
    return !!src && s.sources.some((x) => x.id === src && x.kind === 'import');
  });
  const m = useMetrics(session);
  const root = React.useMemo(() => (session ? buildSpanTree(session) : null), [session]);
  const [selected, setSelected] = React.useState('root');
  const [exportOpen, setExportOpen] = React.useState(false);
  const tab = params.get('tab') ?? 'trace';
  const setTab = (v: string) =>
    setParams(
      (p) => {
        p.set('tab', v);
        return p;
      },
      { replace: true },
    );

  React.useEffect(() => setSelected('root'), [sid]);
  useAssistantContext(session ? { kind: 'session', sessionId: session.id, spanId: selected } : null);
  // Citation links from the assistant: ?ev=<event id> selects that span in the trace.
  const ev = params.get('ev');
  React.useEffect(() => {
    if (!ev || !root) return;
    const sp = findSpan(root, ev);
    if (sp) setSelected(sp.id);
    setParams(
      (p) => {
        p.delete('ev');
        p.set('tab', 'trace');
        return p;
      },
      { replace: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ev, root]);

  if (!session || !root || !m)
    return (
      <div className="p-8">
        <EmptyState title={t('detail.notFound')} description={t('detail.notFoundBody')} action={<Button onClick={() => nav('/sessions')}>{t('detail.back')}</Button>} />
      </div>
    );

  const openEvent = (evId: string) => {
    const sp = findSpan(root, evId);
    if (sp) setSelected(sp.id);
    setTab('trace');
  };

  const lastEval = session.evals?.[session.evals.length - 1];
  const inCompare = compare.includes(session.id);
  const fileCount = new Set([...m.filesRead, ...m.filesEdited]).size;
  const stats: [string, string][] = [
    [t('detail.duration'), f.duration(m.durationMs)],
    [t('detail.tokens'), f.tokens(m.totalTokens)],
    [t('detail.cost'), f.cost(m.cost)],
    [t('detail.tools'), `${m.toolCalls}${m.toolErrors ? ` · ${t('common.failedCount', { count: m.toolErrors })}` : ''}`],
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border px-4 pt-4 sm:px-6">
        <div className="flex flex-wrap items-start gap-3">
          <AgentIcon agent={session.agent} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="auto-dir truncate text-lg font-semibold leading-tight tracking-tight" title={session.title}>
              {session.title}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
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
              <span className="inline-flex items-center gap-1">
                <Calendar className="size-3" />
                {f.date(session.meta.startedAt)}
              </span>
              {m.models.slice(0, 2).map((x) => (
                <Badge key={x} variant="outline" className="ltr">
                  {x}
                </Badge>
              ))}
              {imported && (
                <Badge variant="info">
                  <FileDown /> {t('sessions.importedTag')}
                </Badge>
              )}
              {m.loops.length > 0 && (
                <button type="button" onClick={() => setTab('metrics')} className="cursor-pointer">
                  <Badge variant="warning">
                    <AlertTriangle /> {t('sessions.loop')}
                  </Badge>
                </button>
              )}
              {lastEval && (
                <button type="button" onClick={() => setTab('evals')} className="cursor-pointer">
                  <Badge variant={lastEval.verdict === 'success' ? 'good' : lastEval.verdict === 'failure' ? 'critical' : 'warning'}>
                    <Gavel /> {L.verdict(lastEval.verdict)}
                  </Badge>
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Tip content={t('detail.qualityScore')}>
              <span>
                <ScoreRing value={m.scores.overall} size={40} label={t('detail.qualityScore')} />
              </span>
            </Tip>
            {lastEval && (
              <Tip content={t('detail.judgeScore', { verdict: L.verdict(lastEval.verdict) })}>
                <span>
                  <ScoreRing value={lastEval.overall} size={40} label={t('a11y.judgeScore')} />
                </span>
              </Tip>
            )}
            <Button size="sm" onClick={() => setExportOpen(true)}>
              <Share2 /> <span className="hidden sm:inline">{t('detail.export')}</span>
            </Button>
            <DropdownMenu>
              <Tip content={t('common.more')}>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon-sm" aria-label={t('common.more')}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
              </Tip>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => useStore.getState().toggleCompare(session.id)}>
                  <GitCompare /> {inCompare ? t('detail.removeCompare') : t('detail.addCompare')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => nav('/jobs')}>
                  <Terminal /> {t('detail.analyze')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => download(`${fileSafe(session.title)}.asa.json`, JSON.stringify({ schema: SESSION_SCHEMA, sessions: [session] }, null, 1), 'application/json')}>
                  <FileJson /> {t('detail.downloadJson')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-critical [&_svg]:text-critical"
                  onSelect={async () => {
                    await useStore.getState().removeSession(session.id);
                    nav('/sessions');
                  }}
                >
                  <Trash2 /> {t('detail.delete')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <div className="mt-3 inline-flex flex-wrap divide-x divide-border rounded-ui-sm border border-border bg-card text-xs shadow-ui-sm rtl:divide-x-reverse">
          {stats.map(([l, v]) => (
            <div key={l} className="px-3 py-1.5">
              <span className="text-muted-foreground">{l}</span> <span className="ms-1 font-semibold tabular-nums">{v}</span>
            </div>
          ))}
        </div>
        <Tabs value={tab} onValueChange={setTab} className="mt-2">
          <TabsList value={tab}>
            <TabsTrigger value="trace">
              <ListTree /> {t('detail.tabs.trace')}
            </TabsTrigger>
            <TabsTrigger value="timeline">
              <GanttChart /> {t('detail.tabs.timeline')}
            </TabsTrigger>
            <TabsTrigger value="conversation">
              <MessagesSquare /> {t('detail.tabs.conversation')}
            </TabsTrigger>
            <TabsTrigger value="files">
              <FileStack /> {t('detail.tabs.files')} <CountPill>{fileCount}</CountPill>
            </TabsTrigger>
            <TabsTrigger value="metrics">
              <BarChart3 /> {t('detail.tabs.metrics')}
            </TabsTrigger>
            <TabsTrigger value="evals">
              <Gavel /> {t('detail.tabs.evals')} <CountPill>{session.evals?.length}</CountPill>
            </TabsTrigger>
            <TabsTrigger value="insights">
              <Sparkles /> {t('detail.tabs.insights')} <CountPill>{session.insights?.length}</CountPill>
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <Tabs value={tab} className="min-h-0 flex-1">
        <TabsContent value="trace" className="h-full">
          <TraceView session={session} root={root} selectedId={selected} onSelect={setSelected} />
        </TabsContent>
        <TabsContent value="timeline" className="h-full">
          <Timeline
            root={root}
            selectedId={selected}
            onSelect={(i) => {
              setSelected(i);
              setTab('trace');
            }}
          />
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
          <InsightsView session={session} onOpen={openEvent} />
        </TabsContent>
      </Tabs>
      <ExportDialog session={session} open={exportOpen} onOpenChange={setExportOpen} />
    </div>
  );
}
