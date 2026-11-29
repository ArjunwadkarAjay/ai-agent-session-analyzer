import * as React from 'react';
import { User, Bot, Brain, Users, Archive, AlertTriangle, ListChecks, ChevronRight, ChevronDown, Info } from 'lucide-react';
import { fmtTokens, fmtDuration, type SessionEvent, type ToolEvent } from '@asa/core';
import { KindIcon, StatusIcon } from '@/components/bits';
import { CodeBlock, DiffView, Markdown } from '@/components/content';
import { Badge } from '@/components/ui/primitives';
import { useStore } from '@/lib/store';
import { cn } from '@/lib/utils';

function ToolCard({ t, onOpen }: { t: ToolEvent; onOpen?: (id: string) => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div id={`ev-${t.id}`} className={cn('rounded-lg border bg-card', t.status === 'failed' ? 'border-critical/40' : t.status === 'denied' ? 'border-warning/40' : 'border-border')}>
      <button onClick={() => setOpen(!open)} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left" aria-expanded={open}>
        {open ? <ChevronDown className="size-3.5 text-muted-foreground" /> : <ChevronRight className="size-3.5 text-muted-foreground" />}
        <KindIcon kind={t.kind} />
        <span className="min-w-0 flex-1 truncate font-mono text-[12px]">{t.title ?? t.name}</span>
        {t.end && t.ts ? <span className="text-[11px] text-muted-foreground">{fmtDuration(t.end - t.ts)}</span> : null}
        <StatusIcon status={t.status} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-border p-3">
          <CodeBlock value={t.input ?? {}} title="Input" maxHeight={260} language={typeof t.input === 'string' ? 'text' : 'json'} />
          {t.diffs?.map((d, i) => <DiffView key={i} diff={d} />)}
          {t.output && <CodeBlock value={t.output} title={`Output${t.exitCode != null ? ` · exit ${t.exitCode}` : ''}`} language="text" maxHeight={300} />}
          {onOpen && (
            <button className="text-xs text-primary hover:underline" onClick={() => onOpen(t.id)}>
              Open in trace →
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function EventList({ events, onOpen, depth = 0 }: { events: SessionEvent[]; onOpen?: (id: string) => void; depth?: number }) {
  const hideInjected = useStore((s) => s.settings.hideInjected);
  return (
    <div className="space-y-3">
      {events.map((e) => {
        switch (e.type) {
          case 'user':
            if (e.meta && hideInjected) return null;
            return (
              <div key={e.id} id={`ev-${e.id}`} className="flex gap-3">
                <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                  <User className="size-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="mb-1 text-xs text-muted-foreground">
                    {e.meta ? 'Injected context' : depth ? 'Task from parent agent' : 'User'} {e.ts && `· ${new Date(e.ts).toLocaleTimeString()}`}
                  </div>
                  <div className={cn('rounded-2xl rounded-tl-sm border border-border px-4 py-2.5', e.meta ? 'bg-muted/50 text-muted-foreground' : 'bg-accent/50')}>
                    <Markdown>{e.text}</Markdown>
                  </div>
                </div>
              </div>
            );
          case 'llm':
            if (!e.text && !e.thinking) return null;
            return (
              <div key={e.id} id={`ev-${e.id}`} className="flex gap-3">
                <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <Bot className="size-3.5" />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-xs text-muted-foreground">
                    Agent{e.model ? ` · ${e.model}` : ''}
                    {e.usage ? ` · ${fmtTokens(e.usage.output)} out` : ''}
                  </div>
                  {e.thinking && (
                    <details className="group rounded-lg border border-dashed border-border px-3 py-1.5 text-sm text-muted-foreground">
                      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs">
                        <Brain className="size-3.5" /> Thinking
                      </summary>
                      <div className="pt-1.5">
                        <Markdown>{e.thinking}</Markdown>
                      </div>
                    </details>
                  )}
                  {e.text && (
                    <div className="rounded-2xl rounded-tl-sm border border-border bg-card px-4 py-2.5">
                      <Markdown>{e.text}</Markdown>
                    </div>
                  )}
                </div>
              </div>
            );
          case 'tool':
            return (
              <div key={e.id} className="ml-10">
                <ToolCard t={e} onOpen={onOpen} />
              </div>
            );
          case 'subagent':
            return (
              <details key={e.id} className="ml-10 rounded-xl border border-[var(--k-other)]/40 bg-card">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm">
                  <Users className="size-4 text-[var(--k-other)]" />
                  <span className="font-medium">Sub-agent: {e.title}</span>
                  {e.agentType && <Badge variant="outline">{e.agentType}</Badge>}
                  <span className="ml-auto text-xs text-muted-foreground">{e.events.length} events</span>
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
                <Archive className="size-3.5" /> Context compacted{e.tokensBefore ? ` (${fmtTokens(e.tokensBefore)} tokens)` : ''}
                <div className="h-px flex-1 bg-border" />
              </div>
            );
          case 'system':
            return (
              <div key={e.id} className={cn('ml-10 flex items-start gap-2 rounded-lg px-3 py-1.5 text-xs', e.level === 'error' ? 'bg-critical-bg text-critical' : e.level === 'warn' ? 'bg-warning-bg text-warning' : 'bg-muted text-muted-foreground')}>
                {e.level === 'info' ? <Info className="mt-px size-3.5 shrink-0" /> : <AlertTriangle className="mt-px size-3.5 shrink-0" />}
                <span className="break-words">{e.text}</span>
              </div>
            );
          case 'plan':
            return (
              <div key={e.id} className="ml-10 rounded-lg border border-border bg-card px-3 py-2">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <ListChecks className="size-3.5" /> Plan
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
  const hideInjected = useStore((s) => s.settings.hideInjected);
  const injected = events.filter((e) => e.type === 'user' && e.meta).length;
  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-6">
        {injected > 0 && (
          <button className="mb-4 text-xs text-muted-foreground hover:text-foreground" onClick={() => useStore.getState().setSettings({ hideInjected: !hideInjected })}>
            {hideInjected ? `Show ${injected} injected context message(s)` : 'Hide injected context'}
          </button>
        )}
        <EventList events={events} onOpen={onOpen} />
      </div>
    </div>
  );
}
