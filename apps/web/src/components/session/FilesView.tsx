import * as React from 'react';
import { FileText, FilePen, Search } from 'lucide-react';
import { walkEvents, type Session, type ToolEvent } from '@asa/core';
import { Badge, EmptyState, Input } from '@/components/ui/primitives';
import { DiffView } from '@/components/content';
import { KindIcon } from '@/components/bits';
import { cn } from '@/lib/utils';

interface FileInfo {
  path: string;
  reads: number;
  edits: number;
  events: ToolEvent[];
}

export function FilesView({ session, onOpen }: { session: Session; onOpen: (id: string) => void }) {
  const files = React.useMemo(() => {
    const m = new Map<string, FileInfo>();
    for (const { ev } of walkEvents(session.events)) {
      if (ev.type !== 'tool') continue;
      for (const f of ev.files ?? []) {
        const info = m.get(f) ?? { path: f, reads: 0, edits: 0, events: [] };
        if (ev.kind === 'edit' || ev.kind === 'delete' || ev.kind === 'move') info.edits++;
        else info.reads++;
        info.events.push(ev);
        m.set(f, info);
      }
    }
    return [...m.values()].sort((a, b) => b.edits - a.edits || b.reads - a.reads);
  }, [session]);
  const [sel, setSel] = React.useState<string | null>(null);
  const [q, setQ] = React.useState('');
  const shown = files.filter((f) => !q || f.path.toLowerCase().includes(q.toLowerCase()));
  const cur = files.find((f) => f.path === sel) ?? shown[0];
  const common = React.useMemo(() => {
    const ps = files.map((f) => f.path);
    if (ps.length < 2) return '';
    let pre = ps[0];
    for (const p of ps) {
      while (pre && !p.startsWith(pre)) {
        const cut = pre.lastIndexOf('/', pre.length - 2);
        pre = cut > 0 ? pre.slice(0, cut + 1) : '';
      }
    }
    return pre.includes('/') ? pre : '';
  }, [files]);

  if (!files.length) return <EmptyState className="m-6" icon={<FileText />} title="No files touched" description="This session did not read or edit any files that the agent reported paths for." />;

  return (
    <div className="grid h-full min-h-0 grid-cols-1 md:grid-cols-[320px_1fr]">
      <div className="flex min-h-0 flex-col border-b border-border md:border-r md:border-b-0">
        <div className="border-b border-border p-2.5">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${files.length} files…`} className="h-8 pl-8 text-xs" />
          </div>
          {common && <div className="mt-1.5 truncate font-mono text-[10px] text-muted-foreground" title={common}>{common}</div>}
        </div>
        <ul className="scroll-thin min-h-0 flex-1 overflow-y-auto p-1.5">
          {shown.map((f) => (
            <li key={f.path}>
              <button onClick={() => setSel(f.path)} className={cn('flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-muted', cur?.path === f.path && 'bg-accent')}>
                {f.edits ? <FilePen className="size-3.5 shrink-0 text-[var(--k-edit)]" /> : <FileText className="size-3.5 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate font-mono text-xs" title={f.path}>
                  {common ? f.path.slice(common.length) : f.path}
                </span>
                {f.edits > 0 && <Badge variant={f.edits > 4 ? 'warning' : 'default'}>{f.edits}✎</Badge>}
                {f.reads > 0 && <Badge variant="outline">{f.reads}</Badge>}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="scroll-thin min-h-0 overflow-y-auto p-4">
        {cur && (
          <>
            <h3 className="mb-1 break-all font-mono text-sm font-semibold">{cur.path}</h3>
            <p className="mb-4 text-xs text-muted-foreground">
              {cur.reads} read/search · {cur.edits} edit{cur.edits === 1 ? '' : 's'}
              {cur.edits > 4 && ' · high churn: the agent edited this file many times'}
            </p>
            <ol className="space-y-3">
              {cur.events.map((t, i) => (
                <li key={t.id + i} className="space-y-2">
                  <button onClick={() => onOpen(t.id)} className="flex cursor-pointer items-center gap-2 text-xs hover:underline">
                    <span className="tabular-nums text-muted-foreground">#{i + 1}</span>
                    <KindIcon kind={t.kind} />
                    <span className="font-mono">{t.title ?? t.name}</span>
                    {t.ts && <span className="text-muted-foreground">{new Date(t.ts).toLocaleTimeString()}</span>}
                  </button>
                  {t.diffs?.filter((d) => d.path === cur.path || t.diffs!.length === 1).map((d, j) => <DiffView key={j} diff={d} />)}
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}
