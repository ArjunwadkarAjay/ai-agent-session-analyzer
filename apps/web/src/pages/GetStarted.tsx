import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FolderOpen, Sparkles, Upload, ShieldCheck, ListTree, FlaskConical, ArrowRight } from 'lucide-react';
import { useStore } from '@/lib/store';
import { Button, Card } from '@/components/ui/primitives';
import { AgentIcon } from '@/components/bits';

export default function GetStartedPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const busy = useStore((s) => s.busy);
  const samples = async () => {
    const n = await useStore.getState().loadSamples();
    toast.success(t('sources.samplesLoaded', { count: n }));
    nav('/sessions');
  };
  const steps = [
    { icon: FolderOpen, title: t('start.step1'), desc: t('start.step1Desc'), to: '/sources' },
    { icon: ListTree, title: t('start.step2'), desc: t('start.step2Desc'), to: '/sessions' },
    { icon: FlaskConical, title: t('start.step3'), desc: t('start.step3Desc'), to: '/lab' },
  ];
  return (
    <div className="mx-auto max-w-4xl py-6 sm:py-12">
      <div className="mb-6 flex items-center gap-1.5">
        {(['claude-code', 'codex', 'opencode', 'pi', 'copilot-cli', 'vscode-copilot'] as const).map((a) => (
          <AgentIcon key={a} agent={a} size="sm" />
        ))}
      </div>
      <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{t('start.title')}</h1>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">{t('start.subtitle')}</p>
      <div className="mt-8 flex flex-wrap gap-2.5">
        <Button size="lg" onClick={() => nav('/sources')}>
          <FolderOpen /> {t('start.connect')}
        </Button>
        <Button size="lg" variant="outline" onClick={samples} loading={!!busy}>
          {!busy && <Sparkles />} {t('start.samples')}
        </Button>
        <Button size="lg" variant="ghost" onClick={() => nav('/import')}>
          <Upload /> {t('start.import')}
        </Button>
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5 text-good" /> {t('start.privacy')}
      </p>

      <ol className="mt-14 grid gap-3 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={i}>
            <Card interactive className="group h-full p-5" onClick={() => nav(s.to)} role="link" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && nav(s.to)}>
              <div className="mb-4 flex items-center justify-between">
                <span className="flex size-9 items-center justify-center rounded-ui-sm border border-border bg-muted/60 [&_svg]:size-4">
                  <s.icon />
                </span>
                <span className="text-xs font-medium tabular-nums text-muted-foreground">0{i + 1}</span>
              </div>
              <div className="flex items-center gap-1 text-sm font-semibold">
                {s.title}
                <ArrowRight className="size-3.5 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100 rtl:rotate-180" />
              </div>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{s.desc}</p>
            </Card>
          </li>
        ))}
      </ol>
    </div>
  );
}
