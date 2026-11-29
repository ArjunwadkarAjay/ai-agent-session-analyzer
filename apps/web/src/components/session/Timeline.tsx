import * as React from 'react';
import { fmtDuration, fmtTokens, type Span } from '@asa/core';
import { Switch } from '@/components/ui/overlay';
import { KIND_META, KindIcon } from '@/components/bits';
import { cn } from '@/lib/utils';

const GAP_CAP = 20_000; // idle gaps longer than this are compressed to this length

interface Row {
  span: Span;
  turn: number;
}

function buildScale(spans: Span[], compress: boolean) {
  const points = spans.flatMap((s) => [s.start, s.end ?? s.start]).filter((x): x is number => x != null).sort((a, b) => a - b);
  if (!points.length) return { map: (t: number) => t, total: 1, t0: 0, breaks: [] as number[] };
  const t0 = points[0];
  if (!compress) return { map: (t: number) => t - t0, total: Math.max(1, points[points.length - 1] - t0), t0, breaks: [] as number[] };
  // build piecewise mapping removing large gaps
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
  return { map, total, t0, breaks };
}

export function Timeline({ root, onSelect, selectedId }: { root: Span; onSelect: (id: string) => void; selectedId: string }) {
  const [compress, setCompress] = React.useState(true);
  const [hover, setHover] = React.useState<{ span: Span; x: number; y: number } | null>(null);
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
  const pct = (t?: number) => (t == null ? 0 : (scale.map(t) / scale.total) * 100);
  const ROW = 22;

  if (!rows.length) return <p className="p-6 text-sm text-muted-foreground">This session has no timestamps, so there is no timeline to draw.</p>;

  const ticks = 6;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-4 border-b border-border px-4 py-2 text-xs">
        <label className="flex items-center gap-2">
          <Switch checked={compress} onCheckedChange={setCompress} aria-label="Compress idle gaps" /> Compress idle gaps &gt; {GAP_CAP / 1000}s
        </label>
        <div className="flex flex-wrap items-center gap-3 text-muted-foreground" aria-label="Legend">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-3 rounded-sm bg-primary" /> model call
          </span>
          {(['read', 'search', 'edit', 'execute', 'fetch', 'think', 'other'] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span className="h-2 w-3 rounded-sm" style={{ background: KIND_META[k].color }} /> {k}
            </span>
          ))}
        </div>
        <span className="ml-auto text-muted-foreground">{rows.length} spans · wall clock {fmtDuration((root.end ?? 0) - (root.start ?? 0))}</span>
      </div>
      <div className="scroll-thin relative min-h-0 flex-1 overflow-auto" onMouseLeave={() => setHover(null)}>
        <div className="relative min-w-[720px]">
          <div className="sticky top-0 z-10 grid grid-cols-[260px_1fr] border-b border-border bg-card text-[10px] text-muted-foreground">
            <div className="px-3 py-1.5">Span</div>
            <div className="relative mr-8 h-6">
              {Array.from({ length: ticks + 1 }, (_, i) => (
                <span key={i} className="absolute top-1.5 -translate-x-1/2 tabular-nums" style={{ left: `${(i / ticks) * 100}%` }}>
                  {fmtDuration((scale.total * i) / ticks) === '–' ? '0s' : fmtDuration((scale.total * i) / ticks)}
                </span>
              ))}
            </div>
          </div>
          {rows.map((r, i) => {
            const s = r.span;
            const left = pct(s.start);
            const right = pct(s.end ?? s.start);
            const color = s.kind === 'tool' ? KIND_META[s.toolKind ?? 'other'].color : s.kind === 'llm' ? 'var(--primary)' : s.kind === 'subagent' ? 'var(--k-other)' : 'var(--muted-foreground)';
            const newTurn = i === 0 || rows[i - 1].turn !== r.turn;
            return (
              <div key={s.id} className={cn('grid grid-cols-[260px_1fr] text-xs', newTurn && 'border-t border-border', s.id === selectedId && 'bg-accent/60')} style={{ height: ROW }}>
                <button onClick={() => onSelect(s.id)} className="flex min-w-0 cursor-pointer items-center gap-1.5 px-3 text-left hover:bg-muted" style={{ paddingLeft: 12 + Math.max(0, s.depth - 2) * 10 }}>
                  {s.kind === 'tool' ? <KindIcon kind={s.toolKind ?? 'other'} className="size-4 [&_svg]:size-2.5" /> : <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />}
                  <span className={cn('truncate', s.kind === 'tool' && 'font-mono text-[11px]')}>{s.name}</span>
                </button>
                <div className="relative mr-8">
                  {i % 2 === 0 && <div className="absolute inset-0 bg-muted/30" />}
                  {scale.breaks.map((b) => (
                    <div key={b} className="absolute inset-y-0 w-px border-l border-dashed border-border" style={{ left: `${(b / scale.total) * 100}%` }} />
                  ))}
                  <button
                    onClick={() => onSelect(s.id)}
                    onMouseMove={(e) => setHover({ span: s, x: e.clientX, y: e.clientY })}
                    className={cn('absolute top-1/2 h-3 -translate-y-1/2 cursor-pointer rounded-[4px] ring-2 ring-card', s.status === 'error' && 'outline outline-2 outline-critical')}
                    style={{ left: `min(${left}%, calc(100% - 6px))`, width: `max(6px, ${right - left}%)`, background: color }}
                    aria-label={`${s.name} ${s.end && s.start ? fmtDuration(s.end - s.start) : ''}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
        {hover && (
          <div className="pointer-events-none fixed z-50 max-w-xs rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-xl" style={{ left: hover.x + 14, top: hover.y + 12 }}>
            <div className="font-medium break-words">{hover.span.name}</div>
            <div className="mt-1 text-muted-foreground">
              {hover.span.kind}
              {hover.span.toolKind ? ` · ${hover.span.toolKind}` : ''} · {hover.span.start && hover.span.end ? fmtDuration(hover.span.end - hover.span.start) : 'instant'}
            </div>
            {hover.span.usage && (
              <div className="text-muted-foreground">
                {fmtTokens(hover.span.usage.input + hover.span.usage.cacheRead + hover.span.usage.cacheWrite)} in · {fmtTokens(hover.span.usage.output)} out
              </div>
            )}
            {hover.span.start && <div className="text-muted-foreground">{new Date(hover.span.start).toLocaleTimeString()}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
