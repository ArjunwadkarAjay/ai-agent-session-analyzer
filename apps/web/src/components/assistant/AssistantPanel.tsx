import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Sparkles, X, ArrowUp, Square, RotateCcw, Copy, Check, Trash2, Settings2, ListTree, Layers, LayoutDashboard, BookmarkPlus, Loader2, Wrench, AlertTriangle } from 'lucide-react';
import { useAssistant, type ChatMessage } from '@/lib/assistant';
import { useConnection, useEngineReady } from '@/lib/connection';
import { useStore } from '@/lib/store';
import { Button, Kbd } from '@/components/ui/primitives';
import { Tip } from '@/components/ui/overlay';
import { EnginePicker } from '@/components/connect';
import { cn } from '@/lib/utils';
import { shortcutLabel } from '@/lib/shortcuts';

/** Turn [#event-id] citations into links the Markdown renderer keeps (relative hash URLs survive sanitising). */
const linkCitations = (md: string) => md.replace(/\[#([A-Za-z0-9_.:\-]+)\](?!\()/g, (_m, id) => `[#${id}](#cite-${encodeURIComponent(id)})`);

function Answer({ text, onCite }: { text: string; onCite: (id: string) => void }) {
  return (
    <div className="prose-asa text-[13px]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node, href, children, ...p }) =>
            href?.startsWith('#cite-') ? (
              <button type="button" onClick={() => onCite(decodeURIComponent(href.slice(6)))} className="ltr mx-0.5 inline-flex cursor-pointer items-center rounded border border-border bg-muted px-1 font-mono text-[11px] leading-4 text-foreground no-underline hover:border-border-strong" data-testid="citation">
                {children}
              </button>
            ) : (
              <a href={href} {...p} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ),
        }}
      >
        {linkCitations(text)}
      </ReactMarkdown>
    </div>
  );
}

function MessageView({ m, last, onCite }: { m: ChatMessage; last: boolean; onCite: (id: string) => void }) {
  const { t } = useTranslation();
  const [copied, setCopied] = React.useState(false);
  const context = useAssistant((s) => s.context);
  if (m.role === 'user')
    return (
      <div className="flex justify-end">
        <div className="auto-dir max-w-[85%] whitespace-pre-wrap rounded-ui rounded-ee-sm bg-foreground px-3 py-2 text-[13px] text-background">{m.content}</div>
      </div>
    );
  return (
    <div className="group space-y-1.5" data-testid="assistant-message">
      {m.activity && m.activity.length > 0 && m.status === 'streaming' && (
        <div className="space-y-0.5 text-[11px] text-muted-foreground">
          {m.activity.map((a, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <Wrench className="size-3" /> <span className="truncate">{a}</span>
            </div>
          ))}
        </div>
      )}
      {m.content ? (
        <Answer text={m.content} onCite={onCite} />
      ) : m.status === 'streaming' ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> {t('assistant.thinking')}
        </div>
      ) : null}
      {m.status === 'error' && (
        <div className="flex gap-1.5 rounded-ui-sm border border-critical/30 bg-critical/5 p-2 text-xs text-critical" role="alert">
          <AlertTriangle className="mt-px size-3.5 shrink-0" /> {m.error}
        </div>
      )}
      {m.status !== 'streaming' && (
        <div className={cn('flex items-center gap-0.5 text-muted-foreground transition-opacity', last ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100')}>
          {m.engine && <span className="me-1 truncate text-[10px]">{m.engine}</span>}
          {m.content && (
            <Tip content={copied ? t('common.copied') : t('common.copy')}>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={t('common.copy')}
                onClick={() => {
                  void navigator.clipboard.writeText(m.content);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1200);
                }}
              >
                {copied ? <Check /> : <Copy />}
              </Button>
            </Tip>
          )}
          {last && (
            <Tip content={t('assistant.retry')}>
              <Button size="icon-xs" variant="ghost" aria-label={t('assistant.retry')} onClick={() => void useAssistant.getState().retry()}>
                <RotateCcw />
              </Button>
            </Tip>
          )}
          {context?.kind === 'session' && m.content && (
            <Tip content={t('assistant.saveInsight')}>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={t('assistant.saveInsight')}
                onClick={() => {
                  useStore.getState().addInsight(context.sessionId, { id: `ins_${Date.now()}`, createdAt: Date.now(), source: m.engine ?? 'assistant', kind: 'Assistant', markdown: m.content });
                  toast.success(t('assistant.saved'));
                }}
              >
                <BookmarkPlus />
              </Button>
            </Tip>
          )}
        </div>
      )}
    </div>
  );
}

function ContextChip() {
  const { t } = useTranslation();
  const context = useAssistant((s) => s.context);
  const muted = useAssistant((s) => s.muted);
  const sessions = useStore((s) => s.sessions);
  if (!context) return <span className="text-[11px] text-muted-foreground">{t('assistant.noContext')}</span>;
  const label =
    context.kind === 'session'
      ? (sessions[context.sessionId]?.title ?? context.sessionId)
      : context.kind === 'sessions'
        ? t('assistant.ctxSessions', { count: context.ids.length })
        : t('assistant.ctxDashboard', { count: Object.keys(sessions).length });
  const Icon = context.kind === 'session' ? ListTree : context.kind === 'sessions' ? Layers : LayoutDashboard;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <span
        className={cn('inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px]', muted ? 'border-dashed border-border text-muted-foreground line-through' : 'border-border bg-muted/60')}
        data-testid="assistant-context"
      >
        <Icon className="size-3 shrink-0" />
        <span className="auto-dir truncate">{label}</span>
        <button type="button" onClick={() => useAssistant.getState().setMuted(!muted)} className="cursor-pointer rounded-full text-muted-foreground hover:text-foreground" aria-label={muted ? t('assistant.include') : t('assistant.exclude')}>
          {muted ? <Check className="size-3" /> : <X className="size-3" />}
        </button>
      </span>
      {context.kind === 'session' && context.spanId && context.spanId !== 'root' && !muted && <span className="ltr rounded-full border border-border px-2 py-0.5 font-mono text-[10px] text-muted-foreground">#{context.spanId.slice(0, 18)}</span>}
    </div>
  );
}

export function AssistantPanel() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const open = useAssistant((s) => s.open);
  const width = useAssistant((s) => s.width);
  const thread = useAssistant((s) => s.thread);
  const busy = useAssistant((s) => s.busy);
  const context = useAssistant((s) => s.context);
  const muted = useAssistant((s) => s.muted);
  const { engine, ready } = useEngineReady();
  const agent = useConnection((s) => s.agent);
  const provider = useStore((s) => s.settings.provider);
  const [text, setText] = React.useState('');
  const [setup, setSetup] = React.useState(false);
  const scroller = React.useRef<HTMLDivElement>(null);
  const input = React.useRef<HTMLTextAreaElement>(null);
  const [isDesktop, setDesktop] = React.useState(() => window.matchMedia('(min-width: 1024px)').matches);

  React.useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setDesktop(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  React.useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [thread.messages]);
  React.useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 50);
  }, [open]);
  React.useEffect(() => {
    if (!ready) setSetup(true);
  }, [ready]);

  if (!open) return null;

  const onCite = (id: string) => {
    const sid = context?.kind === 'session' ? context.sessionId : Object.values(useStore.getState().sessions).find((s) => JSON.stringify(s.events).includes(`"id":"${id}"`))?.id;
    if (!sid) return toast.error(t('assistant.citeMissing', { id }));
    nav(`/sessions/${encodeURIComponent(sid)}?tab=trace&ev=${encodeURIComponent(id)}`);
  };

  const suggestions =
    context?.kind === 'session' && !muted
      ? [t('assistant.qWhatHappened'), t('assistant.qWhyScore'), t('assistant.qMistakes'), t('assistant.qImprove')]
      : context?.kind === 'sessions' && !muted
        ? [t('assistant.qCompare'), t('assistant.qWhichBetter'), t('assistant.qCommon')]
        : context?.kind === 'dashboard' && !muted
          ? [t('assistant.qPatterns'), t('assistant.qSkills'), t('assistant.qCost')]
          : [t('assistant.qGeneral1'), t('assistant.qGeneral2')];

  const submit = (q = text) => {
    if (!q.trim() || busy) return;
    if (!ready) {
      setSetup(true);
      return;
    }
    setText('');
    void useAssistant.getState().send(q);
  };

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const rtl = document.documentElement.dir === 'rtl';
    const startX = e.clientX;
    const startW = width;
    const move = (ev: PointerEvent) => useAssistant.getState().setWidth(startW + (rtl ? ev.clientX - startX : startX - ev.clientX));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const panel = (
    <aside className={cn('relative flex h-full flex-col border-s border-border bg-sidebar', !isDesktop && 'w-full max-w-md shadow-ui-lg animate-slide-in-end')} style={isDesktop ? { width } : undefined} aria-label={t('assistant.title')} data-testid="assistant-panel">
      {isDesktop && <div onPointerDown={startResize} className="absolute inset-y-0 -start-1 z-10 w-2 cursor-col-resize hover:bg-primary/20" role="separator" aria-orientation="vertical" aria-label={t('assistant.resize')} />}
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3">
        <Sparkles className="size-4" />
        <span className="text-sm font-semibold">{t('assistant.title')}</span>
        <button type="button" onClick={() => setSetup(!setup)} className="ms-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:border-border-strong hover:text-foreground" aria-expanded={setup} data-testid="assistant-engine">
          <span className={cn('size-1.5 rounded-full', ready ? 'bg-good' : 'bg-warning')} />
          {engine === 'bridge' ? agent : provider}
          <Settings2 className="size-3" />
        </button>
        <div className="ms-auto flex items-center gap-0.5">
          {thread.messages.length > 0 && (
            <Tip content={t('assistant.clear')}>
              <Button size="icon-sm" variant="ghost" onClick={() => useAssistant.getState().clear()} aria-label={t('assistant.clear')} disabled={busy}>
                <Trash2 />
              </Button>
            </Tip>
          )}
          <Tip content={t('assistant.close')}>
            <Button size="icon-sm" variant="ghost" onClick={() => useAssistant.getState().setOpen(false)} aria-label={t('assistant.close')}>
              <X />
            </Button>
          </Tip>
        </div>
      </div>

      {setup && (
        <div className="scroll-thin max-h-[55%] shrink-0 overflow-y-auto border-b border-border bg-card p-3">
          <p className="mb-2.5 text-xs text-muted-foreground">{t('assistant.setupHint')}</p>
          <EnginePicker compact />
          {ready && (
            <Button size="xs" variant="outline" className="mt-3 w-full" onClick={() => setSetup(false)}>
              {t('assistant.done')}
            </Button>
          )}
        </div>
      )}

      <div ref={scroller} className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto p-3" aria-live="polite">
        {thread.messages.length === 0 ? (
          <div className="flex h-full flex-col justify-end gap-3 pb-2">
            <div>
              <div className="text-sm font-semibold">{t('assistant.emptyTitle')}</div>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{t('assistant.emptyBody')}</p>
            </div>
            <div className="flex flex-col items-start gap-1.5">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => submit(s)} className="auto-dir cursor-pointer rounded-ui-sm border border-border bg-card px-2.5 py-1.5 text-start text-xs transition-colors hover:border-border-strong hover:bg-muted/50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          thread.messages.map((m, i) => <MessageView key={m.id} m={m} last={i === thread.messages.length - 1} onCite={onCite} />)
        )}
      </div>

      <div className="shrink-0 border-t border-border p-3">
        <div className="mb-2">
          <ContextChip />
        </div>
        <div className="flex items-end gap-2 rounded-ui border border-input bg-card p-1.5 shadow-ui-sm focus-within:border-ring">
          <textarea
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            rows={Math.min(6, Math.max(1, text.split('\n').length))}
            placeholder={t('assistant.placeholder')}
            aria-label={t('assistant.placeholder')}
            className="auto-dir max-h-40 min-h-8 flex-1 resize-none bg-transparent px-1.5 py-1 text-[13px] outline-none placeholder:text-muted-foreground"
          />
          {busy ? (
            <Button size="icon-sm" variant="outline" onClick={() => useAssistant.getState().stop()} aria-label={t('assistant.stop')}>
              <Square className="fill-current" />
            </Button>
          ) : (
            <Button size="icon-sm" onClick={() => submit()} disabled={!text.trim()} aria-label={t('assistant.send')}>
              <ArrowUp />
            </Button>
          )}
        </div>
        <p className="mt-1.5 flex items-center gap-1 text-[10px] text-muted-foreground">
          <Kbd>{shortcutLabel('j')}</Kbd> {t('assistant.hint')}
        </p>
      </div>
    </aside>
  );

  if (isDesktop) return panel;
  return (
    <div className="fixed inset-0 z-50 flex justify-end" onClick={() => useAssistant.getState().setOpen(false)}>
      <div className="absolute inset-0 bg-[var(--overlay)] animate-fade-in" />
      <div className="relative h-full w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        {panel}
      </div>
    </div>
  );
}
