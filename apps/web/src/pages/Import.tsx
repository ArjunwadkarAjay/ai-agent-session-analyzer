import { FileCode2, QrCode, Mail, Upload, Share2, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/primitives';
import { DropZone } from './Sources';

export default function ImportPage() {
  const { t } = useTranslation();
  const title = (Icon: typeof Share2, text: string) => (
    <span className="flex items-center gap-2">
      <Icon className="size-4 text-muted-foreground" /> {text}
    </span>
  );
  return (
    <div>
      <PageHeader title={t('import.title')} description={t('import.desc')} />
      <DropZone />
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader title={title(Share2, t('import.shareTitle'))} />
          <CardBody className="text-sm leading-relaxed text-muted-foreground">
            {t('import.shareBody')}
            <Link to="/sessions" className="mt-3 flex items-center gap-1 font-medium text-foreground hover:underline">
              {t('import.pick')} <ArrowRight className="size-3.5 rtl:rotate-180" />
            </Link>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={title(QrCode, t('import.qrTitle'))} />
          <CardBody className="space-y-2 text-sm leading-relaxed text-muted-foreground">
            <p>{t('import.qrScan')}</p>
            <p>{t('import.qrClick')}</p>
            <p className="text-xs">{t('import.qrLimit')}</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={title(FileCode2, t('import.openTitle'))} />
          <CardBody className="space-y-2 text-sm leading-relaxed text-muted-foreground">
            <p>{t('import.openBody')}</p>
            <p className="flex items-center gap-1.5 text-xs">
              <Mail className="size-3.5 shrink-0" /> {t('import.mail')}
            </p>
            <p className="flex items-center gap-1.5 text-xs">
              <Upload className="size-3.5 shrink-0" /> {t('import.formats')}
            </p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
