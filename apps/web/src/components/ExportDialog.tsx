import * as React from 'react';
import QRCode from 'qrcode';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FileCode2, FileText, Braces, Network, Download, Loader2, QrCode, Mail, Copy, Info, Share2 } from 'lucide-react';
import { sessionToHtml, toOtlp, redactSession, sessionSummary, summaryMailto, SESSION_SCHEMA, type Session, type HtmlLabels } from '@asa/core';
import { Dialog, DialogContent, Switch, Tip } from '@/components/ui/overlay';
import { Button, Badge, Textarea, Card, Callout } from '@/components/ui/primitives';
import { useStore, getMetrics } from '@/lib/store';
import { download, fileSafe, copyText } from '@/lib/utils';

type Fmt = 'html' | 'pdf' | 'json' | 'otlp';

const FORMATS: { id: Fmt; icon: React.ComponentType<{ className?: string }>; recommended?: boolean }[] = [
  { id: 'html', icon: FileCode2, recommended: true },
  { id: 'pdf', icon: FileText },
  { id: 'json', icon: Braces },
  { id: 'otlp', icon: Network },
];

export function ExportDialog({ session, open, onOpenChange }: { session: Session; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t, i18n } = useTranslation();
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
    QRCode.toDataURL(url, { errorCorrectionLevel: 'L', margin: 1, width: 260, color: { dark: '#09090b', light: '#ffffff' } })
      .then(setQr)
      .catch(() => setQr(''));
  }, [summary, open, session.title]);

  const htmlBlob = () =>
    new Blob([sessionToHtml(prepared, { appUrl: settings.appUrl, metrics: m, lang: i18n.language, labels: t('exportHtml', { returnObjects: true }) as Partial<HtmlLabels> })], { type: 'text/html' });

  const exportAs = async (f: Fmt) => {
    setBusy(f);
    try {
      if (f === 'html') download(`${base}.html`, htmlBlob());
      if (f === 'json') download(`${base}.asa.json`, JSON.stringify({ schema: SESSION_SCHEMA, exportedAt: Date.now(), sessions: [prepared] }, null, 1), 'application/json');
      if (f === 'otlp') download(`${base}.otlp.json`, JSON.stringify(toOtlp([prepared])), 'application/json');
      if (f === 'pdf') {
        const { renderSessionPdf } = await import('@/pdf/SessionPdf');
        download(`${base}.pdf`, await renderSessionPdf(prepared, m, t('exportHtml', { returnObjects: true }) as Partial<HtmlLabels>));
      }
      toast.success(t('export.exported', { fmt: f.toUpperCase() }));
    } catch (e: any) {
      toast.error(t('export.failed'), { description: e.message });
    } finally {
      setBusy(null);
    }
  };

  /** Click on the QR: share the full HTML via the OS share sheet; fall back to download + mail draft. */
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
    toast.info(t('export.attachHint'), { duration: 6000 });
    setTimeout(() => (window.location.href = mailto), 600);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide title={t('export.title')} description={t('export.desc')}>
        <div className="grid gap-5 md:grid-cols-[1fr_300px]">
          <div className="space-y-5">
            <div className="grid gap-2.5 sm:grid-cols-2">
              {FORMATS.map((f) => (
                <Card key={f.id} interactive role="button" tabIndex={0} aria-label={t(`export.${f.id}`)} onClick={() => !busy && exportAs(f.id)} onKeyDown={(e) => e.key === 'Enter' && !busy && exportAs(f.id)} className="group p-3.5">
                  <div className="flex items-center gap-2">
                    <f.icon className="size-4 text-muted-foreground" />
                    <span className="text-sm font-semibold">{t(`export.${f.id}`)}</span>
                    {f.recommended && <Badge variant="primary">{t('export.recommended')}</Badge>}
                    <span className="ms-auto text-muted-foreground transition-colors group-hover:text-foreground">{busy === f.id ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{t(`export.${f.id}Desc`)}</p>
                  {f.id === 'pdf' && !i18n.language.startsWith('en') && <p className="mt-1 text-[11px] text-muted-foreground/80">{t('export.pdfNote')}</p>}
                </Card>
              ))}
            </div>
            <div className="rounded-ui border border-border p-3.5">
              <div className="mb-2.5 text-[13px] font-semibold">{t('export.redact')}</div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {(['secrets', 'emails', 'homePaths', 'thinking', 'toolOutputs'] as const).map((k) => (
                  <label key={k} className="flex cursor-pointer items-center gap-2.5 text-sm">
                    <Switch checked={redact[k]} onCheckedChange={(v) => setRedact({ ...redact, [k]: v })} />
                    {t(`export.redactOpts.${k}`)}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[13px] font-semibold">{t('export.summary')}</span>
                <Button variant="ghost" size="xs" onClick={async () => (await copyText(summary)) && toast.success(t('export.summaryCopied'))}>
                  <Copy /> {t('common.copy')}
                </Button>
              </div>
              <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={9} className="ltr font-mono text-xs" dir="auto" />
            </div>
          </div>

          <div className="flex flex-col items-center rounded-ui-lg border border-border bg-muted/40 p-4 text-center">
            <div className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
              <QrCode className="size-4" /> {t('export.qrTitle')}
            </div>
            <Callout tone="info" icon={<Info />} title={t('export.qrNoticeTitle')} className="mb-3 text-start text-xs">
              <span className="text-xs">{t('export.qrNotice')}</span>
            </Callout>
            <Tip content={t('export.qrTip')}>
              <button onClick={shareFull} className="cursor-pointer rounded-ui bg-white p-2 shadow-ui-sm ring-1 ring-border transition-all hover:shadow-ui-md hover:ring-foreground/40" aria-label={t('export.shareFull')}>
                {qr ? <img src={qr} alt={t('export.qrAlt')} className="size-48" /> : <div className="flex size-48 items-center justify-center text-xs text-muted-foreground">{t('export.generating')}</div>}
              </button>
            </Tip>
            <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground">{t('export.qrHelp')}</p>
            <div className="mt-3 flex w-full flex-col gap-2">
              <Button size="sm" onClick={shareFull}>
                <Share2 /> {t('export.shareFull')}
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" onClick={() => (window.location.href = mailto)}>
                  <Mail /> {t('export.email')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => qr && download(`${base}-qr.png`, dataUrlToBlob(qr))} disabled={!qr}>
                  <Download /> {t('export.qrPng')}
                </Button>
              </div>
            </div>
            <p className="mt-2 text-[10px] tabular-nums text-muted-foreground">{t('export.bytes', { n: mailto.length })}</p>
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
