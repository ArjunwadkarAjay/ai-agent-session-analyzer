import * as React from 'react';
import { toast } from 'sonner';
import { RotateCcw, Plus, Trash2 } from 'lucide-react';
import { DEFAULT_PRICES, DEFAULT_WEIGHTS, type Price } from '@asa/core';
import { useStore } from '@/lib/store';
import { Button, Card, CardBody, CardHeader, Input, PageHeader } from '@/components/ui/primitives';
import { Slider, Switch } from '@/components/ui/overlay';

export default function SettingsPage() {
  const settings = useStore((s) => s.settings);
  const set = useStore.getState().setSettings;
  const [prices, setPrices] = React.useState<Price[]>(settings.prices);
  const w = settings.weights;
  const sum = w.reliability + w.efficiency + w.process + w.autonomy;

  return (
    <div className="max-w-4xl">
      <PageHeader title="Settings" description="Stored in this browser only." />
      <Card>
        <CardHeader title="Quality score weights" description={`Relative weights; normalised automatically (current sum ${sum.toFixed(2)})`} action={<Button size="xs" variant="ghost" onClick={() => set({ weights: DEFAULT_WEIGHTS })}><RotateCcw /> Reset</Button>} />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          {(Object.keys(w) as (keyof typeof w)[]).map((k) => (
            <div key={k}>
              <div className="mb-1.5 flex justify-between text-sm">
                <span className="capitalize">{k}</span>
                <span className="tabular-nums text-muted-foreground">{Math.round((w[k] / (sum || 1)) * 100)}%</span>
              </div>
              <Slider value={[w[k]]} min={0} max={1} step={0.05} onValueChange={([v]) => set({ weights: { ...w, [k]: v } })} aria-label={`${k} weight`} />
            </div>
          ))}
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader
          title="Pricing (USD per 1M tokens)"
          description="Used when an agent does not report cost itself. Each row's pattern is a regex matched against the model id, and the first match wins."
          action={
            <div className="flex gap-1">
              <Button size="xs" variant="ghost" onClick={() => setPrices(DEFAULT_PRICES)}>
                <RotateCcw /> Defaults
              </Button>
              <Button size="xs" onClick={() => { set({ prices }); toast.success('Prices saved'); }}>
                Save
              </Button>
            </div>
          }
        />
        <CardBody>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="pb-2">Model pattern</th>
                  <th className="pb-2">Input</th>
                  <th className="pb-2">Output</th>
                  <th className="pb-2">Cache read</th>
                  <th className="pb-2">Cache write</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {prices.map((p, i) => (
                  <tr key={i}>
                    <td className="py-1 pr-2">
                      <Input value={p.match} onChange={(e) => setPrices(prices.map((x, j) => (j === i ? { ...x, match: e.target.value } : x)))} className="h-8 font-mono text-xs" />
                    </td>
                    {(['input', 'output', 'cacheRead', 'cacheWrite'] as const).map((k) => (
                      <td key={k} className="py-1 pr-2">
                        <Input type="number" step="0.01" value={p[k] ?? ''} onChange={(e) => setPrices(prices.map((x, j) => (j === i ? { ...x, [k]: e.target.value === '' ? undefined : Number(e.target.value) } : x)))} className="h-8 w-24 text-xs" />
                      </td>
                    ))}
                    <td>
                      <Button size="icon-sm" variant="ghost" onClick={() => setPrices(prices.filter((_, j) => j !== i))} aria-label="Remove row">
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button size="xs" variant="outline" className="mt-2" onClick={() => setPrices([...prices, { match: 'my-model', input: 1, output: 4 }])}>
            <Plus /> Add row
          </Button>
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader title="Sharing & connections" />
        <CardBody className="space-y-3">
          <label className="block text-sm">
            <span className="mb-1 block text-muted-foreground">App URL included in shared summaries</span>
            <Input value={settings.appUrl} onChange={(e) => set({ appUrl: e.target.value })} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-muted-foreground">Local bridge WebSocket URL</span>
            <Input value={settings.bridgeUrl} onChange={(e) => set({ bridgeUrl: e.target.value })} className="font-mono text-xs" />
          </label>
          <label className="flex items-center justify-between text-sm">
            Hide injected context (system reminders, environment blocks) in conversations
            <Switch checked={settings.hideInjected} onCheckedChange={(v) => set({ hideInjected: v })} />
          </label>
          <div>
            <div className="mb-1.5 text-sm text-muted-foreground">Default redaction for exports and analysis</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(settings.redact) as (keyof typeof settings.redact)[]).map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <Switch checked={settings.redact[k]} onCheckedChange={(v) => set({ redact: { ...settings.redact, [k]: v } })} />
                  {k}
                </label>
              ))}
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
