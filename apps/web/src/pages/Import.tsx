import { FileCode2, QrCode, Mail, Upload, Share2, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/primitives';
import { DropZone } from './Sources';

export default function ImportPage() {
  return (
    <div>
      <PageHeader title="Import & share" description="Open sessions someone shared with you, or learn how sharing works. Imports are parsed locally and never uploaded." />
      <DropZone />
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><Share2 className="size-4 text-primary" /> Share a session</span>} />
          <CardBody className="text-sm text-muted-foreground">
            Open any session and click <b className="text-foreground">Export / Share</b>. You can download it as HTML, PDF, JSON or OpenTelemetry, with optional redaction of secrets, e-mail addresses and paths.
            <Link to="/sessions" className="mt-2 flex items-center gap-1 text-primary hover:underline">
              Pick a session <ArrowRight className="size-3.5" />
            </Link>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><QrCode className="size-4 text-primary" /> QR quick share</span>} />
          <CardBody className="space-y-2 text-sm text-muted-foreground">
            <p>
              <b className="text-foreground">Scan</b> it with a phone to open an e-mail draft that holds a <b className="text-foreground">summary</b> of the session: goal, outcome, cost, scores and judge verdict.
            </p>
            <p>
              <b className="text-foreground">Click</b> it on this device to open the share sheet with the <b className="text-foreground">full HTML report attached</b>. If the share sheet is unavailable, the report downloads and a mail draft opens.
            </p>
            <p className="text-xs">A QR code holds about 2 KB, so it cannot carry the full session.</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><FileCode2 className="size-4 text-primary" /> Open a shared report</span>} />
          <CardBody className="space-y-2 text-sm text-muted-foreground">
            <p>A received <code className="font-mono text-xs">.html</code> report opens offline in any browser. Drop it above to get the interactive trace, timeline, metrics and compare views.</p>
            <p className="flex items-center gap-1.5 text-xs">
              <Mail className="size-3.5" /> Works for e-mail attachments too: save the file, then drop it here.
            </p>
            <p className="flex items-center gap-1.5 text-xs">
              <Upload className="size-3.5" /> Also accepts <code className="font-mono">.asa.json</code> and OTLP JSON.
            </p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
