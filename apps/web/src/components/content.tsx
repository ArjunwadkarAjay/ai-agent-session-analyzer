import * as React from 'react';
import { useTranslation } from 'react-i18next';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { diffLines } from 'diff';
import { Copy, Check, WrapText, WandSparkles } from 'lucide-react';
import type { FileDiff } from '@asa/core';
import { cn, copyText } from '@/lib/utils';
import { Tip } from './ui/overlay';

/** Turn [#event-id] citations into links the Markdown renderer keeps (relative hash URLs survive sanitising). */
export const linkCitations = (md: string) => md.replace(/\[#([A-Za-z0-9_.:\-]+)\](?!\()/g, (_m, id) => `[#${id}](#cite-${encodeURIComponent(id)})`);

/** `onCite` makes [#event-id] references clickable chips; without it they stay plain text. */
export function Markdown({ children, className, onCite }: { children: string; className?: string; onCite?: (id: string) => void }) {
  return (
    <div className={cn('prose-asa', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node, href, children: label, ...p }) =>
            onCite && href?.startsWith('#cite-') ? (
              <button type="button" onClick={() => onCite(decodeURIComponent(href.slice(6)))} className="ltr mx-0.5 inline-flex cursor-pointer items-center rounded border border-border bg-muted px-1 font-mono text-[11px] leading-4 text-foreground no-underline hover:border-border-strong" data-testid="citation">
                {label}
              </button>
            ) : (
              <a href={href} {...p} target="_blank" rel="noopener noreferrer">
                {label}
              </a>
            ),
        }}
      >
        {onCite ? linkCitations(children) : children}
      </ReactMarkdown>
    </div>
  );
}

export function CopyButton({ text, className, label = 'Copy' }: { text: string; className?: string; label?: string }) {
  const [done, setDone] = React.useState(false);
  return (
    <Tip content={done ? 'Copied' : label}>
      <button
        type="button"
        onClick={async (e) => {
          e.stopPropagation();
          if (await copyText(text)) {
            setDone(true);
            setTimeout(() => setDone(false), 1200);
          }
        }}
        className={cn('inline-flex size-6 cursor-pointer items-center justify-center rounded-[5px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground', className)}
        aria-label={label}
      >
        {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
    </Tip>
  );
}

function highlightJson(json: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(json))) {
    if (m.index > last) out.push(json.slice(last, m.index));
    const t = m[0];
    const cls = /^"/.test(t) ? (/:$/.test(t) ? 'json-key' : 'json-str') : /true|false|null/.test(t) ? 'json-lit' : 'json-num';
    out.push(
      <span key={i++} className={cls}>
        {t}
      </span>,
    );
    last = re.lastIndex;
    if (out.length > 6000) break;
  }
  out.push(json.slice(last));
  return out;
}

export function CodeBlock({ value, language, className, maxHeight = 420, title, wrapDefault = true }: { value: unknown; language?: 'json' | 'text' | 'shell'; className?: string; maxHeight?: number; title?: React.ReactNode; wrapDefault?: boolean }) {
  const { t } = useTranslation();
  const [wrap, setWrap] = React.useState(wrapDefault);
  const [full, setFull] = React.useState(false);
  const [formatted, setFormatted] = React.useState(true);
  const rawText = typeof value === 'string' ? value : JSON.stringify(value, null, 2) ?? '';
  const prettyText = language === 'json' && typeof value === 'string' ? formatJson(rawText) : rawText;
  const text = language === 'json' && formatted ? prettyText : rawText;
  const isJson = language === 'json' || (language == null && typeof value !== 'string');
  const LIMIT = 60_000;
  const shown = full ? text : text.slice(0, LIMIT);
  return (
    <div className={cn('group relative overflow-hidden rounded-ui border border-border bg-code', className)} dir="ltr">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-2.5 py-1">
        <span className="truncate text-[11px] font-medium text-muted-foreground">{title ?? (isJson ? 'JSON' : 'text')}</span>
        <div className="flex items-center gap-0.5">
          {isJson && <Tip content={t('content.prettify')}>
            <button type="button" onClick={() => setFormatted(true)} className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted" aria-label={t('content.prettify')}>
              <WandSparkles className="size-3.5" />
            </button>
          </Tip>}
          <Tip content={wrap ? t('content.noWrap') : t('content.wrap')}>
            <button type="button" onClick={() => setWrap(!wrap)} className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted" aria-label={t('content.toggleWrap')}>
              <WrapText className="size-3.5" />
            </button>
          </Tip>
          <CopyButton text={text} />
        </div>
      </div>
      <pre className={cn('scroll-thin overflow-auto px-3 py-2 font-mono text-[12px] leading-relaxed', wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre')} style={{ maxHeight }}>
        {isJson ? highlightJson(shown) : shown}
        {!full && text.length > LIMIT && (
          <button type="button" onClick={() => setFull(true)} className="mt-2 block cursor-pointer text-xs text-primary hover:underline">
            {t('content.showMore', { count: Math.round((text.length - LIMIT) / 1000) })}
          </button>
        )}
      </pre>
    </div>
  );
}

function formatJson(value: string) {
  const candidates = [value.trim()];
  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  if (fenced) candidates.push(fenced.trim());
  const start = value.search(/[\[{]/);
  const end = Math.max(value.lastIndexOf('}'), value.lastIndexOf(']'));
  if (start >= 0 && end > start) candidates.push(value.slice(start, end + 1));
  for (const candidate of candidates) {
    try {
      return JSON.stringify(JSON.parse(candidate), null, 2);
    } catch {
      // Keep trying common model-output wrappers before falling back to raw text.
    }
  }
  return value;
}

export function DiffView({ diff }: { diff: FileDiff }) {
  const lines = React.useMemo(() => {
    if (diff.patch) {
      return diff.patch.split('\n').map((l) => ({ t: l.startsWith('+') && !l.startsWith('+++') ? 'add' : l.startsWith('-') && !l.startsWith('---') ? 'del' : l.startsWith('@@') ? 'hunk' : 'ctx', l }));
    }
    const parts = diffLines(diff.oldText ?? '', diff.newText ?? '');
    const out: { t: string; l: string }[] = [];
    for (const p of parts) {
      const ls = p.value.replace(/\n$/, '').split('\n');
      for (const l of ls) out.push({ t: p.added ? 'add' : p.removed ? 'del' : 'ctx', l: (p.added ? '+ ' : p.removed ? '- ' : '  ') + l });
    }
    // collapse long unchanged runs
    const res: { t: string; l: string }[] = [];
    let run: { t: string; l: string }[] = [];
    const flush = () => {
      if (run.length > 8) res.push(...run.slice(0, 3), { t: 'hunk', l: `  ⋯ ${run.length - 6} unchanged lines` }, ...run.slice(-3));
      else res.push(...run);
      run = [];
    };
    for (const x of out) {
      if (x.t === 'ctx') run.push(x);
      else {
        flush();
        res.push(x);
      }
    }
    flush();
    return res;
  }, [diff]);
  const adds = lines.filter((l) => l.t === 'add').length;
  const dels = lines.filter((l) => l.t === 'del').length;
  return (
    <div className="overflow-hidden rounded-ui border border-border bg-code" dir="ltr">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-2.5 py-1 text-[11px]">
        <span className="truncate font-mono font-medium">{diff.path}</span>
        <span className="shrink-0 font-mono">
          <span className="text-good">+{adds}</span> <span className="text-critical">−{dels}</span>
        </span>
      </div>
      <pre className="scroll-thin max-h-[420px] overflow-auto py-1 font-mono text-[12px] leading-relaxed">
        {lines.map((x, i) => (
          <div key={i} className={cn('px-3 whitespace-pre-wrap break-words', x.t === 'add' && 'bg-[var(--add-bg)]', x.t === 'del' && 'bg-[var(--del-bg)]', x.t === 'hunk' && 'text-primary')}>
            {x.l || ' '}
          </div>
        ))}
      </pre>
    </div>
  );
}
