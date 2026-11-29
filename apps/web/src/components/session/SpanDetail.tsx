import * as React from 'react';
import { Brain, ChevronDown, ChevronRight, Clock, Coins, Hash, User, Bot, Layers, ListChecks, Info } from 'lucide-react';
import { fmtDuration, fmtTokens, fmtCost, costOf, agentName, type Span, type Session, type LlmEvent, type ToolEvent } from '@asa/core';
import { Badge, SectionTitle } from '@/components/ui/primitives';
import { KindIcon, KeyValue, StatusIcon, KIND_META } from '@/components/bits';
import { CodeBlock, DiffView, Markdown, CopyButton } from '@/components/content';
import { useStore } from '@/lib/store';
import { cn } from '@/lib/utils';

export function Collapsible({ title, children, defaultOpen = true, icon, right }: { title: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; icon?: React.ReactNode; right?: React.ReactNode }) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <div className="rounded-lg border border-border">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-xs font-medium text-muted-foreground hover:text-foreground [&_svg]:size-3.5" aria-expanded={open}>
        {open ? <ChevronDown /> : <ChevronRight />}
        {icon}
        <span className="flex-1">{title}</span>
        {right}
      </button>
      {open && <div className="border-t border-border p-3">{children}</div>}
    </div>
  );
}

export function SpanDetail({ span, session }: { span: Span; session: Session }) {
  const prices = useStore((s) => s.settings.prices);
  const ev = span.event;
  const dur = span.end && span.start ? span.end - span.start : undefined;

  const header = (
    <div className="mb-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">{span.kind}</Badge>
        {span.start && <span>{new Date(span.start).toLocaleString()}</span>}
        {dur ? (
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3" />
            {fmtDuration(dur)}
          </span>
        ) : null}
      </div>
      <h2 className="mt-1.5 text-base font-semibold leading-snug break-words">{span.name}</h2>
    </div>
  );

  if (!ev || span.kind === 'session' || span.kind === 'turn') {
    return (
      <div>
        {header}
        {span.kind === 'turn' && ev?.type === 'user' && (
          <div className="mb-4">
            <SectionTitle>
              <span className="inline-flex items-center gap-1">
                <User className="size-3" /> User prompt
              </span>
            </SectionTitle>
            <div className="rounded-lg border border-border bg-accent/40 p-3">
              <Markdown>{ev.text}</Markdown>
            </div>
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-3">
          <Mini label="Children" value={String(span.children.length)} icon={<Layers />} />
          <Mini label="Tokens" value={fmtTokens((span.usage?.input ?? 0) + (span.usage?.output ?? 0) + (span.usage?.cacheRead ?? 0) + (span.usage?.cacheWrite ?? 0))} icon={<Hash />} />
          <Mini label="Duration" value={fmtDuration(dur)} icon={<Clock />} />
        </div>
        {span.kind === 'session' && (
          <div className="mt-4 rounded-lg border border-border p-3">
            <KeyValue k="Agent" v={agentName(session.agent)} />
            <KeyValue k="Working dir" v={session.meta.cwd ?? '–'} mono />
            <KeyValue k="Git branch" v={session.meta.gitBranch ?? '–'} />
            <KeyValue k="Models" v={session.meta.models.join(', ') || '–'} />
            <KeyValue k="Agent version" v={session.meta.agentVersion ?? '–'} />
            <KeyValue k="Source file" v={session.meta.sourcePath ?? '–'} mono />
            {session.meta.branches ? <KeyValue k="Branches" v={session.meta.branches} /> : null}
          </div>
        )}
      </div>
    );
  }

  if (ev.type === 'llm') {
    const l = ev as LlmEvent;
    const cost = l.reportedCost ?? costOf(l.usage, l.model ?? session.meta.models[0], prices);
    return (
      <div className="space-y-4">
        {header}
        <div className="grid gap-2 sm:grid-cols-4">
          <Mini label="Input" value={fmtTokens(l.usage?.input)} sub="uncached" />
          <Mini label="Cache read" value={fmtTokens(l.usage?.cacheRead)} sub={`write ${fmtTokens(l.usage?.cacheWrite)}`} />
          <Mini label="Output" value={fmtTokens(l.usage?.output)} sub={l.usage?.reasoning ? `${fmtTokens(l.usage.reasoning)} reasoning` : undefined} />
          <Mini label="Cost" value={fmtCost(cost)} sub={l.reportedCost != null ? 'reported' : 'estimated'} icon={<Coins />} />
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {l.model && <Badge variant="primary">{l.model}</Badge>}
          {l.stopReason && <Badge variant="outline">stop: {l.stopReason}</Badge>}
        </div>
        {l.thinking && (
          <Collapsible title="Thinking" icon={<Brain />} defaultOpen={false}>
            <div className="text-muted-foreground">
              <Markdown>{l.thinking}</Markdown>
            </div>
          </Collapsible>
        )}
        {l.text ? (
          <div>
            <SectionTitle action={<CopyButton text={l.text} />}>
              <span className="inline-flex items-center gap-1">
                <Bot className="size-3" /> Response
              </span>
            </SectionTitle>
            <div className="rounded-lg border border-border p-3">
              <Markdown>{l.text}</Markdown>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No text output. This call only requested tools ({span.children.length}).</p>
        )}
        {span.children.length > 0 && (
          <div>
            <SectionTitle>Tool calls requested</SectionTitle>
            <ul className="space-y-1">
              {span.children.map((c) => (
                <li key={c.id} className="flex items-center gap-2 text-sm">
                  {c.toolKind && <KindIcon kind={c.toolKind} />}
                  <span className="truncate font-mono text-xs">{c.name}</span>
                  <StatusIcon status={c.status} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  if (ev.type === 'tool') {
    const t = ev as ToolEvent;
    return (
      <div className="space-y-4">
        {header}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs">
            <KindIcon kind={t.kind} /> {KIND_META[t.kind]?.label ?? t.kind}
          </span>
          <Badge variant="outline" className="font-mono">
            {t.name}
          </Badge>
          <Badge variant={t.status === 'completed' ? 'good' : t.status === 'failed' ? 'critical' : t.status === 'denied' ? 'warning' : 'default'}>
            <StatusIcon status={t.status} className="size-3" /> {t.status}
          </Badge>
          {t.exitCode != null && <Badge variant={t.exitCode === 0 ? 'outline' : 'critical'}>exit {t.exitCode}</Badge>}
          <span className="font-mono text-[11px] text-muted-foreground">{t.callId}</span>
        </div>
        {t.files?.length ? (
          <div className="flex flex-wrap gap-1">
            {t.files.map((f) => (
              <code key={f} className="rounded bg-code px-1.5 py-0.5 font-mono text-[11px]">
                {f}
              </code>
            ))}
          </div>
        ) : null}
        <CodeBlock value={t.input ?? {}} title="Input" language={typeof t.input === 'string' ? 'text' : 'json'} maxHeight={300} />
        {t.diffs?.map((d, i) => <DiffView key={i} diff={d} />)}
        {t.output != null && t.output !== '' && <CodeBlock value={t.output} title={t.status === 'failed' ? 'Output (error)' : 'Output'} language="text" className={cn(t.status === 'failed' && 'border-critical/50')} />}
      </div>
    );
  }

  if (ev.type === 'subagent') {
    return (
      <div className="space-y-3">
        {header}
        <p className="text-sm text-muted-foreground">
          Sub-agent{ev.agentType ? ` of type ${ev.agentType}` : ''} with {ev.events.length} events. Expand it in the tree to inspect its own model calls and tools.
        </p>
      </div>
    );
  }

  if (ev.type === 'plan') {
    return (
      <div>
        {header}
        <ul className="space-y-1.5">
          {ev.entries.map((e, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <ListChecks className={cn('mt-0.5 size-4 shrink-0', e.status === 'completed' ? 'text-good' : e.status === 'in_progress' ? 'text-warning' : 'text-muted-foreground')} />
              <span className={cn(e.status === 'completed' && 'text-muted-foreground line-through')}>{e.content}</span>
              <Badge variant="outline" className="ml-auto">
                {e.status}
              </Badge>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {header}
      {ev.type === 'compaction' && (
        <>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Info className="size-4" /> The agent compacted its context here{ev.tokensBefore ? ` (${fmtTokens(ev.tokensBefore)} tokens before)` : ''}. Details from before this point may have been lost.
          </p>
          {ev.summary && <CodeBlock value={ev.summary} title="Summary carried forward" language="text" />}
        </>
      )}
      {ev.type === 'system' && <CodeBlock value={ev.text} title={`System · ${ev.level}${ev.subtype ? ` · ${ev.subtype}` : ''}`} language="text" />}
      {ev.type === 'user' && <CodeBlock value={ev.text} title="Injected context" language="text" />}
    </div>
  );
}

function Mini({ label, value, sub, icon }: { label: string; value: string; sub?: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground [&_svg]:size-3">
        {icon}
        {label}
      </div>
      <div className="text-sm font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}
