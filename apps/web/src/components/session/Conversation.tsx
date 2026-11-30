import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { User, Bot, Brain, Users, Archive, AlertTriangle, ListChecks, ChevronDown, Info, ChevronsUpDown, ChevronsDownUp, ArrowUpRight } from 'lucide-react';
import type { SessionEvent, ToolEvent } from '@asa/core';
import { KindIcon, StatusIcon } from '@/components/bits';
import { CodeBlock, DiffView, Markdown } from '@/components/content';
import { Badge, Button } from '@/components/ui/primitives';
import { useStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n';

const ExpandCtx = React.createContext<{ v: number; open: boolean }>({ v: 0, open: false });

function ToolCard({ t: tool, onOpen }: { t: ToolEvent; onOpen?: (id: string) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const ctx = React.useContext(ExpandCtx);
  const [open, setOpen] = React.useState(ctx.open);
  React.useEffect(() => setOpen(ctx.open), [ctx.v, ctx.open]);
  return (
    <div id={`ev-${tool.id}`} className={cn('overflow-hidden rounded-ui border bg-card transition-colors', tool.status === 'failed' ? 'border-critical/40' : tool.status === 'denied' ? 'border-warning/40' : 'border-border hover:border-border-strong')}>
      <button onClick={() => setOpen(!open)} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-start" aria-expanded={open}>
        <ChevronDown className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', !open && '-rotate-90 rtl:rotate-90')} />
        <KindIcon kind={tool.kind} />
        <span className="ltr min-w-0 flex-1 truncate text-start font-mono text-[12px]">{tool.title ?? tool.name}</span>
        {tool.end && tool.ts ? <span className="text-[11px] tabular-nums text-muted-foreground">{f.duration(tool.end - tool.ts)}</span> : null}
        <StatusIcon status={tool.status} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-border p-3 animate-fade-in">
          <CodeBlock value={tool.input ?? {}} title={t('trace.input')} maxHeight={260} language={typeof tool.input === 'string' ? 'text' : 'json'} />
          {tool.diffs?.map((d, i) => <DiffView key={i} diff={d} />)}
          {tool.output && <CodeBlock value={tool.output} title={`${t('trace.output')}${tool.exitCode != null ? ` · ${t('trace.exit', { code: tool.exitCode })}` : ''}`} language="text" maxHeight={300} />}
          {onOpen && (
            <Button variant="link" size="xs" onClick={() => onOpen(tool.id)}>
              {t('conversation.openTrace')} <ArrowUpRight className="rtl:-scale-x-100" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function Avatar({ kind }: { kind: 'user' | 'agent' }) {
  return (
    <div className={cn('flex size-7 shrink-0 items-center justify-center rounded-full border', kind === 'user' ? 'border-border bg-muted text-foreground/70' : 'border-foreground/10 bg-foreground text-background')}>
      {kind === 'user' ? <User className="size-3.5" /> : <Bot className="size-3.5" />}
    </div>
  );
}

export function EventList({ events, onOpen, depth = 0 }: { events: SessionEvent[]; onOpen?: (id: string) => void; depth?: number }) {
  const { t } = useTranslation();
  const f = useFormat();
  const hideInjected = useStore((s) => s.settings.hideInjected);
  return (
    <div className="space-y-4">
      {events.map((e) => {
        switch (e.type) {
          case 'user':
            if (e.meta && hideInjected) return null;
            return (
              <div key={e.id} id={`ev-${e.id}`} className="flex gap-3">
                <Avatar kind="user" />
                <div className="min-w-0 flex-1">
                  <div className="mb-1 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{e.meta ? t('conversation.injected') : depth ? t('conversation.task') : t('conversation.user')}</span> {e.ts && `· ${f.time(e.ts)}`}
                  </div>
                  <div className={cn('rounded-ui border border-border px-4 py-2.5', e.meta ? 'bg-muted/40 text-muted-foreground' : 'bg-muted/70')}>
                    <Markdown>{e.text}</Markdown>
                  </div>
                </div>
              </div>
            );
          case 'llm':
            if (!e.text && !e.thinking) return null;
            return (
              <div key={e.id} id={`ev-${e.id}`} className="flex gap-3">
                <Avatar kind="agent" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{t('conversation.agent')}</span>
                    {e.model ? ` · ${e.model}` : ''}
                    {e.usage ? ` · ${f.tokens(e.usage.output)} out` : ''}
                  </div>
                  {e.thinking && (
                    <details className="group rounded-ui border border-dashed border-border px-3 py-1.5 text-sm text-muted-foreground">
                      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs">
                        <Brain className="size-3.5" /> {t('trace.thinking')}
                      </summary>
                      <div className="pt-1.5">
                        <Markdown>{e.thinking}</Markdown>
                      </div>
                    </details>
                  )}
                  {e.text && (
                    <div className="px-0.5">
                      <Markdown>{e.text}</Markdown>
                    </div>
                  )}
                </div>
              </div>
            );
          case 'tool':
            return (
              <div key={e.id} className="ms-10">
                <ToolCard t={e} onOpen={onOpen} />
              </div>
            );
          case 'subagent':
            return (
              <details key={e.id} className="ms-10 overflow-hidden rounded-ui border border-border bg-card">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm hover:bg-muted/40">
                  <Users className="size-4 text-[var(--k-other)]" />
                  <span className="font-medium">{t('conversation.subagent', { title: e.title })}</span>
                  {e.agentType && <Badge variant="outline">{e.agentType}</Badge>}
                  <span className="ms-auto text-xs text-muted-foreground">{t('conversation.events', { count: e.events.length })}</span>
                </summary>
                <div className="border-t border-border p-3">
                  <EventList events={e.events} onOpen={onOpen} depth={depth + 1} />
                </div>
              </details>
            );
          case 'compaction':
            return (
              <div key={e.id} className="flex items-center gap-2 py-1 text-xs text-muted-foreground">
                <div className="h-px flex-1 bg-border" />
                <Archive className="size-3.5" /> {t('conversation.compacted')}
                {e.tokensBefore ? ` (${f.tokens(e.tokensBefore)})` : ''}
                <div className="h-px flex-1 bg-border" />
              </div>
            );
          case 'system':
            return (
              <div key={e.id} className={cn('ms-10 flex items-start gap-2 rounded-ui-sm px-3 py-1.5 text-xs', e.level === 'error' ? 'bg-critical-bg text-critical' : e.level === 'warn' ? 'bg-warning-bg text-warning' : 'bg-muted text-muted-foreground')}>
                {e.level === 'info' ? <Info className="mt-px size-3.5 shrink-0" /> : <AlertTriangle className="mt-px size-3.5 shrink-0" />}
                <span className="break-words">{e.text}</span>
              </div>
            );
          case 'plan':
            return (
              <div key={e.id} className="ms-10 rounded-ui border border-border bg-card px-3 py-2">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <ListChecks className="size-3.5" /> {t('conversation.plan')}
                </div>
                <ul className="space-y-0.5 text-sm">
                  {e.entries.map((p, i) => (
                    <li key={i} className={cn('flex gap-2', p.status === 'completed' && 'text-muted-foreground line-through')}>
                      <span aria-hidden>{p.status === 'completed' ? '☑' : p.status === 'in_progress' ? '◐' : '☐'}</span>
                      {p.content}
                    </li>
                  ))}
                </ul>
              </div>
            );
        }
      })}
    </div>
  );
}

export function Conversation({ events, onOpen }: { events: SessionEvent[]; onOpen?: (id: string) => void }) {
  const { t } = useTranslation();
  const hideInjected = useStore((s) => s.settings.hideInjected);
  const [expand, setExpand] = React.useState({ v: 0, open: false });
  const injected = events.filter((e) => e.type === 'user' && e.meta).length;
  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          {injected > 0 ? (
            <Button variant="ghost" size="xs" onClick={() => useStore.getState().setSettings({ hideInjected: !hideInjected })}>
              {hideInjected ? t('conversation.showInjected', { count: injected }) : t('conversation.hideInjected')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="outline" size="xs" onClick={() => setExpand((x) => ({ v: x.v + 1, open: !x.open }))}>
            {expand.open ? <ChevronsDownUp /> : <ChevronsUpDown />}
            {expand.open ? t('conversation.collapseTools') : t('conversation.expandTools')}
          </Button>
        </div>
        <ExpandCtx.Provider value={expand}>
          <EventList events={events} onOpen={onOpen} />
        </ExpandCtx.Provider>
      </div>
    </div>
  );
}
