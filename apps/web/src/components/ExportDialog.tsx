import * as React from 'react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { FileCode2, FileText, Braces, Network, Download, Loader2, QrCode, Mail, Copy, Info, Share2 } from 'lucide-react';
import { sessionToHtml, toOtlp, redactSession, sessionSummary, summaryMailto, SESSION_SCHEMA, type Session } from '@asa/core';
import { Dialog, DialogContent, Switch, Tip } from '@/components/ui/overlay';
import { Button, Badge, Textarea } from '@/components/ui/primitives';
import { useStore, getMetrics } from '@/lib/store';
import { cn, download, fileSafe, copyText } from '@/lib/utils';

type Fmt = 'html' | 'pdf' | 'json' | 'otlp';

const FORMATS: { id: Fmt; label: string; icon: React.ComponentType<{ className?: string }>; desc: string; badge?: string }[] = [
  { id: 'html', label: 'HTML report', icon: FileCode2, desc: 'A single offline file with the full conversation, tool calls, diffs, metrics and evals. It can be imported back into this app.', badge: 'Recommended' },
  { id: 'pdf', label: 'PDF report', icon: FileText, desc: 'Printable report with a summary, scores, judge verdict and the transcript. Long tool outputs are truncated.' },
  { id: 'json', label: 'JSON (.asa.json)', icon: Braces, desc: 'Lossless normalized session. Best for archiving or for feeding to other tools.' },
  { id: 'otlp', label: 'OpenTelemetry (OTLP)', icon: Network, desc: 'GenAI semantic-convention spans for Arize Phoenix, MLflow, Langfuse or any OTLP collector.' },
];

export function ExportDialog({ session, open, onOpenChange }: { session: Session; open: boolean; onOpenChange: (v: boolean) => void }) {
  const settings = useStore((s) => s.settings);
  const [redact, setRedact] = React.useState(settings.redact);
  const [busy, setBusy] = React.useState<Fmt | null>(null);
  const [qr, setQr] = React.useState<string>('');
  const [mailto, setMailto] = React.useState('');

  const prepared = React.useMemo(() => (Object.values(redact).some(Boolean) ? redactSession(session, redact) : session), [session, redact]);
  const m = React.useMemo(() => getMetrics(prepared), [prepared]);
  const [summary, setSummary] = React.useState('');
  React.useEffect(() => setSummary(sessionSummary(prepared, m, { appUrl: settings.appUrl })), [prepared, m, settings.appUrl]);
  const base = fileSafe(session.title);

  React.useEffect(() => {
    if (!open) return;
    const url = summaryMailto(`Agent session: ${session.title.slice(0, 80)}`, summary);
    setMailto(url);
    QRCode.toDataURL(url, { errorCorrectionLevel: 'L', margin: 1, width: 260, color: { dark: '#0f1729', light: '#ffffff' } })
      .then(setQr)
      .catch(() => setQr(''));
  }, [summary, open, session.title]);

  const htmlBlob = () => new Blob([sessionToHtml(prepared, { appUrl: settings.appUrl, metrics: m })], { type: 'text/html' });

  const exportAs = async (f: Fmt) => {
    setBusy(f);
    try {
      if (f === 'html') download(`${base}.html`, htmlBlob());
      if (f === 'json') download(`${base}.asa.json`, JSON.stringify({ schema: SESSION_SCHEMA, exportedAt: Date.now(), sessions: [prepared] }, null, 1), 'application/json');
      if (f === 'otlp') download(`${base}.otlp.json`, JSON.stringify(toOtlp([prepared])), 'application/json');
      if (f === 'pdf') {
        const { renderSessionPdf } = await import('@/pdf/SessionPdf');
        download(`${base}.pdf`, await renderSessionPdf(prepared, m));
      }
      toast.success(`Exported ${f.toUpperCase()}`);
    } catch (e: any) {
      toast.error('Export failed', { description: e.message });
    } finally {
      setBusy(null);
    }
  };

  /** Click on the QR: share the full HTML as an attachment via the OS share sheet; fall back to mail draft + download. */
  const shareFull = async () => {
    const file = new File([htmlBlob()], `${base}.html`, { type: 'text/html' });
    const nav = navigator as any;
    if (nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: `Agent session: ${session.title}`, text: summary });
        return;
      } catch (e: any) {
        if (e?.name === 'AbortError') return;
      }
    }
    download(file.name, file);
    toast.info('HTML downloaded. Attach it to the e-mail draft that opens next.', { duration: 6000 });
    setTimeout(() => (window.location.href = mailto), 600);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide title="Export & share session" description="Everything is generated in your browser. Choose a format, or share a quick summary by QR code.">
        <div className="grid gap-5 md:grid-cols-[1fr_300px]">
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              {FORMATS.map((f) => (
                <button key={f.id} onClick={() => exportAs(f.id)} disabled={!!busy} className="group flex cursor-pointer flex-col rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary hover:bg-accent/40 disabled:opacity-60">
                  <div className="flex items-center gap-2">
                    <f.icon className="size-4 text-primary" />
                    <span className="text-sm font-semibold">{f.label}</span>
                    {f.badge && <Badge variant="primary">{f.badge}</Badge>}
                    <span className="ml-auto text-muted-foreground group-hover:text-primary">{busy === f.id ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{f.desc}</p>
                </button>
              ))}
            </div>
            <div className="rounded-xl border border-border p-3">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Redact before export</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ['secrets', 'API keys, tokens & passwords'],
                    ['emails', 'E-mail addresses'],
                    ['homePaths', 'User names in home paths'],
                    ['thinking', 'Model thinking'],
                    ['toolOutputs', 'Tool outputs'],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2 text-sm">
                    <Switch checked={redact[k]} onCheckedChange={(v) => setRedact({ ...redact, [k]: v })} />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Summary (editable)</span>
                <Button variant="ghost" size="xs" onClick={async () => (await copyText(summary)) && toast.success('Summary copied')}>
                  <Copy /> Copy
                </Button>
              </div>
              <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={9} className="font-mono text-xs" />
            </div>
          </div>

          <div className="flex flex-col items-center rounded-xl border border-border bg-muted/40 p-4 text-center">
            <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <QrCode className="size-4" /> Quick share by QR
            </div>
            <div className="mb-3 flex items-start gap-1.5 rounded-lg bg-warning-bg px-2.5 py-1.5 text-left text-[11px] text-warning">
              <Info className="mt-px size-3.5 shrink-0" />
              <span>
                <b>Summary only.</b> Scanning opens an e-mail draft with the summary. A QR code cannot carry the full session, so download the HTML or PDF for that.
              </span>
            </div>
            <Tip content="Click to share the full HTML report (OS share sheet with attachment, or download + e-mail draft)">
              <button onClick={shareFull} className="cursor-pointer rounded-xl bg-white p-2 shadow-sm ring-1 ring-border transition hover:ring-2 hover:ring-primary" aria-label="Share full HTML report">
                {qr ? <img src={qr} alt="QR code that opens an e-mail draft with the session summary" className="size-52" /> : <div className="flex size-52 items-center justify-center text-xs text-muted-foreground">Generating…</div>}
              </button>
            </Tip>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Scan with a phone to e-mail the summary. <b>Click</b> on this device to share the full HTML as an attachment.
            </p>
            <div className="mt-3 flex w-full flex-col gap-2">
              <Button size="sm" onClick={shareFull}>
                <Share2 /> Share full HTML…
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" onClick={() => (window.location.href = mailto)}>
                  <Mail /> E-mail
                </Button>
                <Button size="sm" variant="outline" onClick={() => qr && download(`${base}-qr.png`, dataUrlToBlob(qr))} disabled={!qr}>
                  <Download /> QR PNG
                </Button>
              </div>
            </div>
            <p className={cn('mt-2 text-[10px] text-muted-foreground')}>{mailto.length} / 1800 bytes encoded</p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function dataUrlToBlob(d: string): Blob {
  const [head, b64] = d.split(',');
  const mime = head.match(/:(.*?);/)?.[1] ?? 'image/png';
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
