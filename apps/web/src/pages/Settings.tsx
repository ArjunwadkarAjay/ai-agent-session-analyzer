import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { RotateCcw, Plus, Trash2, Sparkles } from 'lucide-react';
import { DEFAULT_PRICES, DEFAULT_WEIGHTS, type Price } from '@asa/core';
import { useStore } from '@/lib/store';
import { Button, Card, CardBody, CardHeader, Input, PageHeader, Badge } from '@/components/ui/primitives';
import { Slider, Switch, Segmented } from '@/components/ui/overlay';
import { AppearanceControls } from '@/components/ThemeMenu';
import { ScorePill, useLabels } from '@/components/bits';

function Preview() {
  const { t } = useTranslation();
  const [seg, setSeg] = React.useState<'a' | 'b'>('a');
  return (
    <div className="flex flex-col gap-3 rounded-ui border border-dashed border-border-strong p-4">
      <div className="text-xs font-medium text-muted-foreground">{t('appearance.preview')}</div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm">
          <Sparkles /> {t('common.save')}
        </Button>
        <Button size="sm" variant="outline">
          {t('common.cancel')}
        </Button>
        <Badge variant="primary">{t('export.recommended')}</Badge>
        <ScorePill value={86} />
      </div>
      <Input placeholder={t('common.search')} />
      <div className="flex items-center gap-3">
        <Segmented value={seg} onChange={setSeg} options={[{ value: 'a', label: t('appearance.light') }, { value: 'b', label: t('appearance.dark') }]} />
        <Switch defaultChecked aria-label="preview" />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { t } = useTranslation();
  const L = useLabels();
  const settings = useStore((s) => s.settings);
  const set = useStore.getState().setSettings;
  const [prices, setPrices] = React.useState<Price[]>(settings.prices);
  const w = settings.weights;
  const sum = w.reliability + w.efficiency + w.process + w.autonomy;

  return (
    <div className="max-w-4xl">
      <PageHeader title={t('settings.title')} description={t('settings.desc')} />
      <Card>
        <CardHeader title={t('appearance.title')} />
        <CardBody className="grid gap-6 md:grid-cols-2">
          <AppearanceControls />
          <Preview />
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader
          title={t('settings.weights')}
          description={t('settings.weightsDesc')}
          action={
            <Button size="xs" variant="ghost" onClick={() => set({ weights: DEFAULT_WEIGHTS })}>
              <RotateCcw /> {t('common.reset')}
            </Button>
          }
        />
        <CardBody className="grid gap-5 sm:grid-cols-2">
          {(Object.keys(w) as (keyof typeof w)[]).map((k) => (
            <div key={k}>
              <div className="mb-2 flex justify-between text-sm">
                <span>{L.score(k)}</span>
                <span className="tabular-nums text-muted-foreground">{Math.round((w[k] / (sum || 1)) * 100)}%</span>
              </div>
              <Slider value={[w[k]]} min={0} max={1} step={0.05} onValueChange={([v]) => set({ weights: { ...w, [k]: v } })} aria-label={L.score(k)} />
            </div>
          ))}
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader
          title={t('settings.pricing')}
          description={t('settings.pricingDesc')}
          action={
            <div className="flex gap-1">
              <Button size="xs" variant="ghost" onClick={() => setPrices(DEFAULT_PRICES)}>
                <RotateCcw /> {t('settings.defaults')}
              </Button>
              <Button
                size="xs"
                onClick={() => {
                  set({ prices });
                  toast.success(t('settings.pricesSaved'));
                }}
              >
                {t('common.save')}
              </Button>
            </div>
          }
        />
        <CardBody>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th className="pb-2 text-start font-medium">{t('settings.pattern')}</th>
                  <th className="pb-2 text-start font-medium">{t('settings.input')}</th>
                  <th className="pb-2 text-start font-medium">{t('settings.output')}</th>
                  <th className="pb-2 text-start font-medium">{t('settings.cacheRead')}</th>
                  <th className="pb-2 text-start font-medium">{t('settings.cacheWrite')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {prices.map((p, i) => (
                  <tr key={i}>
                    <td className="py-1 pe-2">
                      <Input value={p.match} onChange={(e) => setPrices(prices.map((x, j) => (j === i ? { ...x, match: e.target.value } : x)))} className="ltr h-8 font-mono text-xs" />
                    </td>
                    {(['input', 'output', 'cacheRead', 'cacheWrite'] as const).map((k) => (
                      <td key={k} className="py-1 pe-2">
                        <Input type="number" step="0.01" value={p[k] ?? ''} onChange={(e) => setPrices(prices.map((x, j) => (j === i ? { ...x, [k]: e.target.value === '' ? undefined : Number(e.target.value) } : x)))} className="h-8 w-24 text-xs" />
                      </td>
                    ))}
                    <td>
                      <Button size="icon-sm" variant="ghost" onClick={() => setPrices(prices.filter((_, j) => j !== i))} aria-label={t('settings.removeRow')}>
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button size="xs" variant="outline" className="mt-2" onClick={() => setPrices([...prices, { match: 'my-model', input: 1, output: 4 }])}>
            <Plus /> {t('settings.addRow')}
          </Button>
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader title={t('settings.sharing')} />
        <CardBody className="space-y-4">
          <label className="block text-sm">
            <span className="mb-1.5 block text-muted-foreground">{t('settings.appUrl')}</span>
            <Input value={settings.appUrl} onChange={(e) => set({ appUrl: e.target.value })} className="ltr" />
          </label>
          <label className="block text-sm">
            <span className="mb-1.5 block text-muted-foreground">{t('settings.bridgeUrl')}</span>
            <Input value={settings.bridgeUrl} onChange={(e) => set({ bridgeUrl: e.target.value })} className="ltr font-mono text-xs" />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-4 text-sm">
            {t('settings.hideInjected')}
            <Switch checked={settings.hideInjected} onCheckedChange={(v) => set({ hideInjected: v })} />
          </label>
          <div>
            <div className="mb-2 text-sm text-muted-foreground">{t('settings.redactDefault')}</div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {(Object.keys(settings.redact) as (keyof typeof settings.redact)[]).map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <Switch checked={settings.redact[k]} onCheckedChange={(v) => set({ redact: { ...settings.redact, [k]: v } })} />
                  {t(`export.redactOpts.${k}`)}
                </label>
              ))}
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
