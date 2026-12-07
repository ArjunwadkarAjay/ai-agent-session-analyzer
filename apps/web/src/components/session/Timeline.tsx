import * as React from 'react';
import { useTranslation } from 'react-i18next';
import type { Span } from '@asa/core';
import { Switch } from '@/components/ui/overlay';
import { KIND_META, KindIcon, kindLabel } from '@/components/bits';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n';
import { spanColor } from './TraceView';

const GAP_CAP = 20_000; // idle gaps longer than this are compressed to this length

interface Row {
  span: Span;
  turn: number;
}

function buildScale(spans: Span[], compress: boolean) {
  const points = spans.flatMap((s) => [s.start, s.end ?? s.start]).filter((x): x is number => x != null).sort((a, b) => a - b);
  if (!points.length) return { map: (t: number) => t, total: 1, breaks: [] as number[] };
  const t0 = points[0];
  if (!compress) return { map: (t: number) => t - t0, total: Math.max(1, points[points.length - 1] - t0), breaks: [] as number[] };
  const segs: { from: number; to: number; offset: number }[] = [];
  let offset = 0;
  let segStart = t0;
  let prev = t0;
  const breaks: number[] = [];
  for (const p of points) {
    if (p - prev > GAP_CAP) {
      segs.push({ from: segStart, to: prev, offset });
      offset += prev - segStart + GAP_CAP;
      breaks.push(offset - GAP_CAP / 2);
      segStart = p;
    }
    prev = p;
  }
  segs.push({ from: segStart, to: prev, offset });
  const total = Math.max(1, offset + (prev - segStart));
  const map = (t: number) => {
    for (const s of segs) if (t <= s.to) return s.offset + Math.max(0, t - s.from);
    return total;
  };
  return { map, total, breaks };
}

export function Timeline({ root, onSelect, selectedId }: { root: Span; onSelect: (id: string) => void; selectedId: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const [compress, setCompress] = React.useState(true);
  const [hover, setHover] = React.useState<{ span: Span; x: number; y: number } | null>(null);
  const [cross, setCross] = React.useState<number | null>(null);
  const rows = React.useMemo(() => {
    const out: Row[] = [];
    root.children.forEach((turn, ti) => {
      const visit = (s: Span) => {
        if (s.kind !== 'turn') out.push({ span: s, turn: ti });
        s.children.forEach(visit);
      };
      turn.children.forEach(visit);
    });
    return out.filter((r) => r.span.start != null);
  }, [root]);
  const scale = React.useMemo(() => buildScale(rows.map((r) => r.span), compress), [rows, compress]);
  const pct = (v?: number) => (v == null ? 0 : (scale.map(v) / scale.total) * 100);
  const ROW = 24;

  if (!rows.length) return <p className="p-6 text-sm text-muted-foreground">{t('timeline.noTimestamps')}</p>;

  const ticks = 6;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-4 border-b border-border px-4 py-2.5 text-xs">
        <label className="flex cursor-pointer items-center gap-2">
          <Switch checked={compress} onCheckedChange={setCompress} /> {t('timeline.compress', { s: GAP_CAP / 1000 })}
        </label>
        <div className="flex flex-wrap items-center gap-3 text-muted-foreground" aria-label={t('a11y.legend')}>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-sm" style={{ background: 'var(--chart-1)' }} /> {t('trace.modelCall')}
          </span>
          {(['read', 'search', 'edit', 'execute', 'fetch', 'think', 'other'] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className="h-2 w-3 rounded-sm" style={{ background: KIND_META[k].color }} /> {kindLabel(k)}
            </span>
          ))}
        </div>
        <span className="ms-auto text-muted-foreground">{t('timeline.spans', { count: rows.length, time: f.duration((root.end ?? 0) - (root.start ?? 0)) })}</span>
      </div>
      <div className="scroll-thin relative min-h-0 flex-1 overflow-auto" onMouseLeave={() => (setHover(null), setCross(null))}>
        <div className="relative min-w-[760px]">
          <div className="sticky top-0 z-10 grid grid-cols-[260px_1fr] border-b border-border bg-card/95 text-[10px] text-muted-foreground backdrop-blur">
            <div className="sticky start-0 px-3 py-1.5">{t('timeline.span')}</div>
            <div className="ltr relative me-10 h-6">
              {Array.from({ length: ticks + 1 }, (_, i) => (
                <span key={i} className="absolute top-1.5 -translate-x-1/2 tabular-nums" style={{ left: `${(i / ticks) * 100}%` }}>
                  {i === 0 ? '0' : f.duration((scale.total * i) / ticks)}
                </span>
              ))}
            </div>
          </div>
          {rows.map((r, i) => {
            const s = r.span;
            const left = pct(s.start);
            const right = pct(s.end ?? s.start);
            const color = spanColor(s);
            const newTurn = i === 0 || rows[i - 1].turn !== r.turn;
            return (
              <div key={s.id} className={cn('grid grid-cols-[260px_1fr] text-xs', newTurn && i > 0 && 'border-t border-border', s.id === selectedId && 'bg-muted')} style={{ height: ROW }}>
                <button onClick={() => onSelect(s.id)} className="sticky start-0 z-[1] flex min-w-0 cursor-pointer items-center gap-1.5 bg-inherit px-3 text-start hover:bg-muted" style={{ paddingInlineStart: 12 + Math.max(0, s.depth - 2) * 10 }}>
                  {s.kind === 'tool' ? <KindIcon kind={s.toolKind ?? 'other'} className="size-4 [&_svg]:size-2.5" /> : <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />}
                  <span className={cn('truncate', s.kind === 'tool' && 'ltr font-mono text-[11px]')}>{s.kind === 'llm' ? s.model ?? t('trace.modelCall') : s.name}</span>
                </button>
                <div
                  className="ltr relative me-10"
                  onMouseMove={(e) => {
                    const box = e.currentTarget.getBoundingClientRect();
                    setCross(((e.clientX - box.left) / box.width) * 100);
                  }}
                >
                  {i % 2 === 0 && <div className="absolute inset-0 bg-muted/30" />}
                  {scale.breaks.map((b) => (
                    <div key={b} className="absolute inset-y-0 w-px border-l border-dashed border-border-strong" style={{ left: `${(b / scale.total) * 100}%` }} />
                  ))}
                  {cross != null && <div className="pointer-events-none absolute inset-y-0 w-px bg-foreground/25" style={{ left: `${cross}%` }} />}
                  <button
                    onClick={() => onSelect(s.id)}
                    onMouseMove={(e) => setHover({ span: s, x: e.clientX, y: e.clientY })}
                    onMouseLeave={() => setHover(null)}
                    className={cn('absolute top-1/2 h-3 -translate-y-1/2 cursor-pointer rounded-[4px] ring-2 ring-card transition-[filter] hover:brightness-110', s.status === 'error' && 'outline outline-2 outline-critical')}
                    style={{ left: `min(${left}%, calc(100% - 6px))`, width: `max(6px, ${right - left}%)`, background: color }}
                    aria-label={`${s.name} ${s.end && s.start ? f.duration(s.end - s.start) : ''}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
        {hover && (
          <div className="pointer-events-none fixed z-50 max-w-xs rounded-ui-sm bg-tooltip px-3 py-2 text-xs text-tooltip-foreground shadow-ui-lg" style={{ left: hover.x + 14, top: hover.y + 12 }}>
            <div className="font-medium break-words">{hover.span.kind === 'llm' ? hover.span.model ?? t('trace.modelCall') : hover.span.name}</div>
            <div className="mt-1 opacity-75">
              {t(`trace.kinds.${hover.span.kind}`)}
              {hover.span.toolKind ? ` · ${kindLabel(hover.span.toolKind)}` : ''} · {hover.span.start && hover.span.end ? f.duration(hover.span.end - hover.span.start) : t('timeline.instant')}
            </div>
            {hover.span.usage && (
              <div className="opacity-75">
                {f.tokens(hover.span.usage.input + hover.span.usage.cacheRead + hover.span.usage.cacheWrite)} in · {f.tokens(hover.span.usage.output)} out
              </div>
            )}
            {hover.span.start && <div className="opacity-75">{f.time(hover.span.start)}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
