import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { RotateCcw, Plus, Trash2, Sparkles, RefreshCw, ExternalLink, Search } from 'lucide-react';
import { DEFAULT_WEIGHTS, LITELLM_PRICES_URL, resolvePrice, type Price } from '@asa/core';
import { useStore } from '@/lib/store';
import { useFormat } from '@/i18n';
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

      <PricingCard />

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

      <Card className="mt-4 border-critical/30 bg-critical-bg/20">
        <CardHeader title={t('sessions.clearAll')} description={t('sessions.clearConfirm')} />
        <CardBody>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              if (confirm(t('sessions.clearConfirm'))) void useStore.getState().clearAll();
            }}
          >
            <Trash2 /> {t('sessions.clearAll')}
          </Button>
        </CardBody>
      </Card>
    </div>
  );
}

function PricingCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const settings = useStore((s) => s.settings);
  const info = useStore((s) => s.priceInfo);
  const catalog = useStore((s) => s.priceCatalog);
  const sessions = useStore((s) => s.sessions);
  const [rows, setRows] = React.useState<Price[]>(settings.priceOverrides);
  const [refreshing, setRefreshing] = React.useState(false);
  const [q, setQ] = React.useState('');
  const models = React.useMemo(() => {
    const set = new Set<string>();
    for (const s of Object.values(sessions)) for (const m of s.meta.models) if (m) set.add(m);
    return [...set].sort();
  }, [sessions]);
  const query = q.trim();
  const shown = query ? [query, ...models.filter((m) => m.toLowerCase().includes(query.toLowerCase()) && m !== query)] : models;
  const usd = (n?: number) => (n == null ? '—' : `$${n < 0.01 ? n.toPrecision(2) : +n.toFixed(4)}`);
  const tone = info.status === 'live' ? 'good' : info.status === 'fallback' ? 'warning' : 'outline';
  return (
    <Card className="mt-4">
      <CardHeader
        title={t('settings.pricing')}
        description={t('settings.pricingDesc')}
        action={
          <Button
            size="xs"
            variant="outline"
            loading={refreshing}
            onClick={async () => {
              setRefreshing(true);
              await useStore.getState().refreshPrices();
              setRefreshing(false);
            }}
          >
            {!refreshing && <RefreshCw />} {t('settings.refresh')}
          </Button>
        }
      />
      <CardBody className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid="price-status">
          <Badge variant={tone}>{t(`settings.priceStatus.${info.status}`)}</Badge>
          {info.count > 0 && <span>{t('settings.priceCount', { count: info.count, when: f.relative(info.fetchedAt) })}</span>}
          <a href={LITELLM_PRICES_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline">
            {t('settings.priceSourceLink')} <ExternalLink className="size-3" />
          </a>
          {info.error && <span className="w-full text-warning">{t('settings.fetchFailed', { error: info.error })}</span>}
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{t('settings.usedModels')}</span>
            <Input icon={<Search />} wrapperClassName="ms-auto w-full sm:w-64" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('settings.lookup')} className="ltr h-8 font-mono text-xs" />
          </div>
          {shown.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th className="pb-2 text-start font-medium">{t('settings.model')}</th>
                    <th className="pb-2 text-end font-medium">{t('settings.input')}</th>
                    <th className="pb-2 text-end font-medium">{t('settings.output')}</th>
                    <th className="pb-2 text-end font-medium">{t('settings.cacheRead')}</th>
                    <th className="pb-2 text-end font-medium">{t('settings.cacheWrite')}</th>
                    <th className="pb-2 ps-3 text-start font-medium">{t('settings.source')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shown.slice(0, 60).map((m) => {
                    const r = resolvePrice(m, settings.priceOverrides, catalog);
                    return (
                      <tr key={m}>
                        <td className="ltr py-1.5 pe-3 font-mono text-xs">{m}</td>
                        {r ? (
                          <>
                            <td className="py-1.5 text-end tabular-nums">{usd(r.price.input)}</td>
                            <td className="py-1.5 text-end tabular-nums">{usd(r.price.output)}</td>
                            <td className="py-1.5 text-end tabular-nums">{usd(r.price.cacheRead)}</td>
                            <td className="py-1.5 text-end tabular-nums">{usd(r.price.cacheWrite)}</td>
                            <td className="py-1.5 ps-3">
                              <Badge variant={r.source === 'litellm' ? 'outline' : 'warning'}>{t(`settings.priceSrc.${r.source}`)}</Badge>
                            </td>
                          </>
                        ) : (
                          <td colSpan={5} className="py-1.5 text-end text-xs text-muted-foreground">
                            {t('settings.unknownPrice')}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">{t('settings.noModels')}</p>
          )}
        </div>

        <div className="border-t border-border pt-4">
          <div className="mb-1 flex items-center gap-2">
            <span className="text-sm font-medium">{t('settings.overrides')}</span>
            <Button
              size="xs"
              className="ms-auto"
              onClick={() => {
                useStore.getState().setSettings({ priceOverrides: rows });
                toast.success(t('settings.pricesSaved'));
              }}
            >
              {t('common.save')}
            </Button>
          </div>
          <p className="mb-2 text-xs text-muted-foreground">{t('settings.overridesDesc')}</p>
          {rows.length > 0 && (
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
                  {rows.map((p, i) => (
                    <tr key={i}>
                      <td className="py-1 pe-2">
                        <Input value={p.match} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, match: e.target.value } : x)))} className="ltr h-8 font-mono text-xs" aria-label={t('settings.pattern')} />
                      </td>
                      {(['input', 'output', 'cacheRead', 'cacheWrite'] as const).map((k) => (
                        <td key={k} className="py-1 pe-2">
                          <Input type="number" step="0.01" value={p[k] ?? ''} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value === '' ? undefined : Number(e.target.value) } : x)))} className="h-8 w-24 text-xs" aria-label={t(`settings.${k}`)} />
                        </td>
                      ))}
                      <td>
                        <Button size="icon-sm" variant="ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t('settings.removeRow')}>
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Button size="xs" variant="outline" className="mt-2" onClick={() => setRows([...rows, { match: 'my-model', input: 1, output: 4 }])}>
            <Plus /> {t('settings.addRow')}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
