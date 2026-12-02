import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Brain, ChevronDown, Clock, Coins, Hash, User, Bot, Layers, ListChecks, Info } from 'lucide-react';
import { costOf, agentName, type Span, type Session, type LlmEvent, type ToolEvent } from '@asa/core';
import { Badge, SectionTitle, Callout } from '@/components/ui/primitives';
import { KindIcon, KeyValue, StatusIcon, kindLabel } from '@/components/bits';
import { CodeBlock, DiffView, Markdown, CopyButton } from '@/components/content';
import { useStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n';

export function Collapsible({ title, children, defaultOpen = true, icon, right }: { title: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; icon?: React.ReactNode; right?: React.ReactNode }) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <div className="overflow-hidden rounded-ui border border-border">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-start text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground [&_svg]:size-3.5" aria-expanded={open}>
        <ChevronDown className={cn('transition-transform', !open && '-rotate-90 rtl:rotate-90')} />
        {icon}
        <span className="flex-1">{title}</span>
        {right}
      </button>
      <div className={cn('grid transition-[grid-template-rows] duration-200', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
        <div className="overflow-hidden">
          <div className="border-t border-border p-3">{children}</div>
        </div>
      </div>
    </div>
  );
}

function Mini({ label, value, sub, icon }: { label: string; value: string; sub?: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-ui border border-border bg-card px-3 py-2.5">
      <div className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground [&_svg]:size-3">
        {icon}
        {label}
      </div>
      <div className="mt-0.5 text-base font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function SpanDetail({ span, session }: { span: Span; session: Session }) {
  const { t } = useTranslation();
  const f = useFormat();
  const prices = useStore((s) => s.settings.priceOverrides);
  const catalog = useStore((s) => s.priceCatalog);
  const ev = span.event;
  const dur = span.end && span.start ? span.end - span.start : undefined;

  const header = (
    <div className="mb-5">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">{t(`trace.kinds.${span.kind}`)}</Badge>
        {span.start && <span>{f.date(span.start)}</span>}
        {dur ? (
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3" />
            {f.duration(dur)}
          </span>
        ) : null}
      </div>
      <h2 className={cn('auto-dir mt-2 text-base font-semibold leading-snug tracking-tight break-words', span.kind === 'tool' && 'ltr text-start font-mono text-[14px]')}>{span.kind === 'llm' ? span.model ?? t('trace.modelCall') : span.name}</h2>
    </div>
  );

  if (!ev || span.kind === 'session' || span.kind === 'turn') {
    return (
      <div>
        {header}
        {span.kind === 'turn' && ev?.type === 'user' && (
          <div className="mb-5">
            <SectionTitle>
              <span className="inline-flex items-center gap-1.5">
                <User className="size-3.5" /> {t('trace.userPrompt')}
              </span>
            </SectionTitle>
            <div className="rounded-ui border border-border bg-muted/50 p-3.5">
              <Markdown>{ev.text}</Markdown>
            </div>
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-3">
          <Mini label={t('trace.children')} value={String(span.children.length)} icon={<Layers />} />
          <Mini label={t('metrics.tokens')} value={f.tokens((span.usage?.input ?? 0) + (span.usage?.output ?? 0) + (span.usage?.cacheRead ?? 0) + (span.usage?.cacheWrite ?? 0))} icon={<Hash />} />
          <Mini label={t('metrics.duration')} value={f.duration(dur)} icon={<Clock />} />
        </div>
        {span.kind === 'session' && (
          <div className="mt-5 rounded-ui border border-border px-3.5 py-1.5">
            <KeyValue k={t('trace.agent')} v={agentName(session.agent)} />
            <KeyValue k={t('trace.workingDir')} v={session.meta.cwd ?? '–'} mono />
            <KeyValue k={t('trace.branch')} v={session.meta.gitBranch ?? '–'} />
            <KeyValue k={t('trace.models')} v={session.meta.models.join(', ') || '–'} />
            <KeyValue k={t('trace.agentVersion')} v={session.meta.agentVersion ?? '–'} />
            <KeyValue k={t('trace.sourceFile')} v={session.meta.sourcePath ?? '–'} mono />
            {session.meta.branches ? <KeyValue k={t('trace.branches')} v={session.meta.branches} /> : null}
          </div>
        )}
      </div>
    );
  }

  if (ev.type === 'llm') {
    const l = ev as LlmEvent;
    const cost = l.reportedCost ?? costOf(l.usage, l.model ?? session.meta.models[0], prices, catalog);
    return (
      <div className="space-y-5">
        {header}
        <div className="grid gap-2 sm:grid-cols-4">
          <Mini label={t('trace.input')} value={f.tokens(l.usage?.input)} sub={t('trace.uncached')} />
          <Mini label={t('trace.cacheRead')} value={f.tokens(l.usage?.cacheRead)} sub={`${t('trace.write')} ${f.tokens(l.usage?.cacheWrite)}`} />
          <Mini label={t('trace.output')} value={f.tokens(l.usage?.output)} sub={l.usage?.reasoning ? `${f.tokens(l.usage.reasoning)} ${t('trace.reasoning')}` : undefined} />
          <Mini label={t('metrics.cost')} value={f.cost(cost)} sub={l.reportedCost != null ? t('common.reported') : t('common.estimated')} icon={<Coins />} />
        </div>
        {l.stopReason && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            <Badge variant="outline" className="ltr">
              stop: {l.stopReason}
            </Badge>
          </div>
        )}
        {l.thinking && (
          <Collapsible title={t('trace.thinking')} icon={<Brain />} defaultOpen={false}>
            <div className="text-muted-foreground">
              <Markdown>{l.thinking}</Markdown>
            </div>
          </Collapsible>
        )}
        {l.text ? (
          <div>
            <SectionTitle action={<CopyButton text={l.text} />}>
              <span className="inline-flex items-center gap-1.5">
                <Bot className="size-3.5" /> {t('trace.response')}
              </span>
            </SectionTitle>
            <div className="rounded-ui border border-border p-3.5">
              <Markdown>{l.text}</Markdown>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t('trace.noText', { count: span.children.length })}</p>
        )}
        {span.children.length > 0 && (
          <div>
            <SectionTitle>{t('trace.toolCalls')}</SectionTitle>
            <ul className="space-y-1.5">
              {span.children.map((c) => (
                <li key={c.id} className="flex items-center gap-2 text-sm">
                  {c.toolKind && <KindIcon kind={c.toolKind} />}
                  <span className="ltr truncate font-mono text-xs">{c.name}</span>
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
    const tl = ev as ToolEvent;
    return (
      <div className="space-y-4">
        {header}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-xs">
            <KindIcon kind={tl.kind} className="size-4 [&_svg]:size-2.5" /> {kindLabel(tl.kind)}
          </span>
          <Badge variant="outline" className="ltr font-mono">
            {tl.name}
          </Badge>
          <Badge variant={tl.status === 'completed' ? 'good' : tl.status === 'failed' ? 'critical' : tl.status === 'denied' ? 'warning' : 'default'}>
            <StatusIcon status={tl.status} className="size-3" /> {tl.status}
          </Badge>
          {tl.exitCode != null && <Badge variant={tl.exitCode === 0 ? 'outline' : 'critical'}>{t('trace.exit', { code: tl.exitCode })}</Badge>}
          <span className="ltr font-mono text-[11px] text-muted-foreground">{tl.callId}</span>
        </div>
        {tl.files?.length ? (
          <div className="flex flex-wrap gap-1">
            {tl.files.map((x) => (
              <code key={x} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
                {x}
              </code>
            ))}
          </div>
        ) : null}
        <CodeBlock value={tl.input ?? {}} title={t('trace.input')} language={typeof tl.input === 'string' ? 'text' : 'json'} maxHeight={300} />
        {tl.diffs?.map((d, i) => <DiffView key={i} diff={d} />)}
        {tl.output != null && tl.output !== '' && <CodeBlock value={tl.output} title={tl.status === 'failed' ? t('trace.outputError') : t('trace.output')} language="text" className={cn(tl.status === 'failed' && 'border-critical/50')} />}
      </div>
    );
  }

  if (ev.type === 'subagent') {
    return (
      <div className="space-y-3">
        {header}
        <p className="text-sm text-muted-foreground">
          {ev.agentType && <Badge variant="outline" className="me-2">{ev.agentType}</Badge>}
          {t('trace.subagentInfo', { count: ev.events.length })}
        </p>
      </div>
    );
  }

  if (ev.type === 'plan') {
    return (
      <div>
        {header}
        <ul className="space-y-2">
          {ev.entries.map((e, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <ListChecks className={cn('mt-0.5 size-4 shrink-0', e.status === 'completed' ? 'text-good' : e.status === 'in_progress' ? 'text-warning' : 'text-muted-foreground')} />
              <span className={cn(e.status === 'completed' && 'text-muted-foreground line-through')}>{e.content}</span>
              <Badge variant="outline" className="ms-auto">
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
          <Callout tone="neutral" icon={<Info />}>
            {t('trace.compacted')}
            {ev.tokensBefore ? ` (${f.tokens(ev.tokensBefore)})` : ''}
          </Callout>
          {ev.summary && <CodeBlock value={ev.summary} title={t('trace.carried')} language="text" />}
        </>
      )}
      {ev.type === 'system' && <CodeBlock value={ev.text} title={`${ev.level}${ev.subtype ? ` · ${ev.subtype}` : ''}`} language="text" />}
      {ev.type === 'user' && <CodeBlock value={ev.text} title={t('trace.injected')} language="text" />}
    </div>
  );
}
