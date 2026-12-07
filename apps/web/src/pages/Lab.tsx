import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, FlaskConical } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui/primitives';
import { SkillsInstall, EnginePicker } from '@/components/connect';
import { useConnection } from '@/lib/connection';
import { useStore } from '@/lib/store';
import { shortcutLabel } from '@/lib/shortcuts';

function SetupSection({
  title,
  description,
  children,
  ready = false,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  ready?: boolean;
}) {
  return (
    <section className="border-b border-border py-6 first:pt-0 last:border-b-0 last:pb-0" aria-labelledby={typeof title === 'string' ? undefined : undefined}>
      <div className="mb-3 flex items-start gap-3">
        <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted/40">
          {ready ? <CheckCircle2 className="size-4 text-good" /> : <FlaskConical className="size-4 text-muted-foreground" />}
        </div>
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      <div className="ms-10">{children}</div>
    </section>
  );
}

export default function LabPage() {
  const { t } = useTranslation();
  const bridgeStatus = useConnection((s) => s.status);
  const engine = useConnection((s) => s.engine);
  const apiKey = useStore((s) => s.apiKey);
  const ready = engine === 'api' ? !!apiKey : bridgeStatus === 'connected';

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader title={t('nav.jobs')} description={t('lab.desc').replace('⌘J', shortcutLabel('j'))} />

      <Card className="p-4 sm:p-5">
        <SetupSection title={t('lab.s1')} description={t('lab.s1Desc')}>
          <SkillsInstall />
        </SetupSection>
        <SetupSection title={t('lab.s2')} description={t('lab.s2Desc')} ready={ready}>
          <EnginePicker />
        </SetupSection>
      </Card>

      <p className="text-xs text-muted-foreground">{t('lab.setupHint')}</p>
    </div>
  );
}
