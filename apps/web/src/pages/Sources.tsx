import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { toast } from 'sonner';
import { FolderOpen, RefreshCw, Trash2, FolderInput, Upload, CheckCircle2, AlertTriangle, Info, Lock, Plug, ArrowRight, FileArchive, Check, ChevronDown } from 'lucide-react';
import { AGENT_LOCATIONS, cursorTooBig, detectOS, revealHiddenHint, copyCommand, memoryFile, type OS } from '@asa/core';
import { useStore, type ParsableAgent, type LoadResult } from '@/lib/store';
import { Button, Card, Badge, PageHeader, SectionTitle, Callout } from '@/components/ui/primitives';
import { Segmented, Tip } from '@/components/ui/overlay';
import { AgentIcon, AGENT_META } from '@/components/bits';
import { CopyButton } from '@/components/content';
import { filesFromInput, filesFromZip, filesFromDrop, fileToSource } from '@/lib/fs';
import { cn, supportsDirectoryPicker } from '@/lib/utils';
import { lsGet, lsSet } from '@/lib/db';
import { bridge } from '@/lib/bridge';
import { useConnection } from '@/lib/connection';
import { useFormat } from '@/i18n';

const OS_LABEL: Record<OS, string> = { macos: 'macOS', windows: 'Windows', linux: 'Linux' };

/** Say what a load changed, so loading the same sessions again reads as "nothing new". */
function loadedMessage(t: TFunction, agent: string, r: LoadResult): string {
  if (!r.added && !r.updated) return t('sources.upToDate', { agent, count: r.count });
  return t('sources.loadedDelta', { agent, added: r.added, updated: r.updated, unchanged: r.unchanged });
}

export default function SourcesPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const nav = useNavigate();
  const sources = useStore((s) => s.sources);
  const busy = useStore((s) => s.busy);
  const total = useStore((s) => Object.keys(s.sessions).length);
  const [os, setOs] = React.useState<OS>(() => detectOS(navigator as any));
  const [selected, setSelected] = React.useState<ParsableAgent[]>(() => lsGet('asa-selected-agents', ['claude-code', 'codex'] as ParsableAgent[]));
  const fsApi = supportsDirectoryPicker();
  React.useEffect(() => lsSet('asa-selected-agents', selected), [selected]);

  const toggle = (a: ParsableAgent) => setSelected((s) => (s.includes(a) ? s.filter((x) => x !== a) : [...s, a]));

  const grant = async (agent: ParsableAgent) => {
    try {
      const src = await useStore.getState().addDirectorySource(agent);
      if (!src) return;
      const description = src.warnings?.length ? src.warnings.join('\n') : undefined;
      if (!src.sessionCount && description) toast.error(t('sources.openFailed'), { description });
      else toast.success(t('sources.loaded', { agent: AGENT_META[agent].name, count: src.sessionCount }), { description });
    } catch (e: any) {
      toast.error(t('sources.openFailed'), { description: e?.message });
    }
  };

  return (
    <div>
      <PageHeader
        title={t('sources.title')}
        description={t('sources.subtitle')}
        actions={
          <>
            {total > 0 && (
              <Button onClick={() => nav('/sessions')}>
                {t('sources.viewSessions', { count: total })} <ArrowRight className="rtl:rotate-180" />
              </Button>
            )}
          </>
        }
      />

      {!fsApi && (
        <Callout tone="warning" icon={<AlertTriangle />} title={t('sources.noFsApi')} className="mb-6">
          {t('sources.noFsApiBody')}
        </Callout>
      )}

      <SectionTitle hint={t('sources.selectHint')} action={<Segmented label={t('sources.pathsFor')} value={os} onChange={setOs} options={(['macos', 'windows', 'linux'] as OS[]).map((o) => ({ value: o, label: OS_LABEL[o] }))} />}>
        {t('sources.selectAgents')}
      </SectionTitle>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {AGENT_LOCATIONS.map((loc) => {
          const on = selected.includes(loc.agent);
          const mine = sources.filter((s) => s.agent === loc.agent);
          const sessions = mine.reduce((n, s) => n + s.sessionCount, 0);
          const needsPerm = mine.some((s) => s.needsPermission);
          const last = Math.max(0, ...mine.map((s) => s.lastScan ?? 0));
          return (
            <Card key={loc.agent} selected={on} className="overflow-hidden transition-shadow" data-testid="agent-source-card">
              <button type="button" onClick={() => toggle(loc.agent)} aria-pressed={on} className="flex w-full cursor-pointer items-start gap-3 p-4 text-start transition-colors hover:bg-muted/40">
                <AgentIcon agent={loc.agent} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold tracking-tight">{AGENT_META[loc.agent].name}</div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs">
                    {needsPerm ? (
                      <span className="inline-flex items-center gap-1 text-warning">
                        <Lock className="size-3" /> {t('sources.statusPermission')}
                      </span>
                    ) : mine.length ? (
                      <span className="inline-flex items-center gap-1 text-good">
                        <CheckCircle2 className="size-3" /> {t('sources.statusConnected', { count: sessions, when: f.relative(last) })}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{t('sources.statusNone')}</span>
                    )}
                  </div>
                </div>
                <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong')} aria-hidden>
                  {on && <Check className="size-3" strokeWidth={3} />}
                </span>
              </button>
              <div className={cn('grid transition-[grid-template-rows] duration-200 ease-out', on ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
                <div className="overflow-hidden">{on && <AgentSetup loc={loc} os={os} fsApi={fsApi} onGrant={() => grant(loc.agent)} />}</div>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="mt-10 grid gap-4 lg:grid-cols-2">
        <DropZone />
        <Card className="p-4">
          <SectionTitle>{t('sources.connected')}</SectionTitle>
          {sources.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t('sources.noSources')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {sources.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2.5">
                  {s.agent === 'mixed' ? (
                    <span className="flex size-8 items-center justify-center rounded-ui-sm border border-border bg-card text-muted-foreground"><Upload className="size-4" /></span>
                  ) : (
                    <AgentIcon agent={s.agent} />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <span className="truncate">{s.name}</span>
                      <Badge variant="outline">{t(`sources.kinds.${s.kind}`)}</Badge>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {t('common.sessionsCount', { count: s.sessionCount })} · {f.relative(s.lastScan)}
                      {s.warnings?.length ? (
                        <Tip content={s.warnings.join('\n')}>
                          <span className="ms-1 text-warning">· {t('sources.warnings', { count: s.warnings.length })}</span>
                        </Tip>
                      ) : null}
                    </div>
                  </div>
                  {s.handle && (
                    <Tip content={s.needsPermission ? t('sources.reallow') : t('sources.rescan')}>
                      <Button variant={s.needsPermission ? 'default' : 'ghost'} size={s.needsPermission ? 'sm' : 'icon-sm'} onClick={() => useStore.getState().rescan(s.id, true)} disabled={!!busy} aria-label={t('sources.rescan')}>
                        {s.needsPermission ? (
                          <>
                            <Lock /> {t('sources.allow')}
                          </>
                        ) : (
                          <RefreshCw className={cn(busy?.sourceId === s.id && 'animate-spin')} />
                        )}
                      </Button>
                    </Tip>
                  )}
                  <Tip content={t('sources.removeSource')}>
                    <Button variant="ghost" size="icon-sm" onClick={() => useStore.getState().removeSource(s.id)} aria-label={t('sources.removeSource')}>
                      <Trash2 />
                    </Button>
                  </Tip>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function AgentSetup({ loc, os, fsApi, onGrant }: { loc: (typeof AGENT_LOCATIONS)[number]; os: OS; fsApi: boolean; onGrant: () => void }) {
  const { t } = useTranslation();
  const busy = useStore((s) => s.busy);
  const bridgeOn = useConnection((s) => s.status === 'connected');
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [warningOpen, setWarningOpen] = React.useState(false);
  const path = loc.folder[os];
  const blocked = loc.pickerBlocked?.[os];
  const copy = copyCommand(loc, os);
  const onFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    const files = filesFromInput(e.target.files, loc.agent);
    if (!files.length) {
      toast.error(t('sources.noFiles'), { description: loc.layout });
      return;
    }
    const tooBig = loc.agent === 'cursor' ? cursorTooBig(files) : null;
    if (tooBig) {
      toast.error(t('sources.openFailed'), { description: tooBig });
      e.target.value = '';
      return;
    }
    const r = await useStore.getState().addFiles(loc.agent, files, (e.target.files[0] as any).webkitRelativePath?.split('/')[0] ?? 'folder');
    toast.success(loadedMessage(t, AGENT_META[loc.agent].name, r));
    e.target.value = '';
  };
  return (
    <div className="space-y-3 border-t border-border bg-muted/30 p-4">
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground">
          {t('sources.folder')} · {OS_LABEL[os]}
        </div>
        <div className="flex items-center gap-1 rounded-ui-sm border border-border bg-card px-2.5 py-1.5 shadow-ui-sm">
          <code className="min-w-0 flex-1 truncate font-mono text-xs" title={path}>
            {path}
          </code>
          <CopyButton text={path} label={t('sources.copyPath')} />
        </div>
        <p className="ltr mt-1 truncate font-mono text-[11px] text-muted-foreground" title={loc.layout}>
          {loc.layout}
        </p>
        {loc.alternatives?.[os]?.length ? (
          <div className="mt-1 truncate text-[11px] text-muted-foreground" title={loc.alternatives[os]!.join('\n')}>
            {t('sources.also')}: <span className="ltr">{loc.alternatives[os]!.join(' · ')}</span>
          </div>
        ) : null}
      </div>
      {blocked && (
        <div className="overflow-hidden rounded-ui-sm border border-warning/30 bg-warning-bg">
          <button
            type="button"
            className="flex w-full min-w-0 cursor-pointer items-center gap-2 px-2.5 py-2 text-start text-xs font-medium text-warning transition-colors hover:bg-warning/5"
            aria-expanded={warningOpen}
            aria-controls={`picker-warning-${loc.agent}`}
            data-testid="picker-warning-toggle"
            onClick={() => setWarningOpen((open) => !open)}
          >
            <AlertTriangle className="size-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate" title={blocked}>{blocked}</span>
            <ChevronDown className={cn('size-3.5 shrink-0 transition-transform', warningOpen && 'rotate-180')} />
          </button>
          {warningOpen && (
            <div id={`picker-warning-${loc.agent}`} className="border-t border-warning/20 px-2.5 py-2 text-xs leading-relaxed text-foreground/80" data-testid="picker-warning-details">
              <div>{blocked}</div>
              {copy && (
                <div className="mt-2 flex items-center gap-1 rounded-ui-sm border border-border bg-card px-2 py-1">
                  <code className="min-w-0 flex-1 truncate font-mono text-[11px]" title={copy}>
                    {copy}
                  </code>
                  <CopyButton text={copy} label={t('sources.copyCommand')} />
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <p className="flex gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
        <Info className="mt-px size-3 shrink-0" />
        <span>
          {revealHiddenHint(os)} {loc.envOverride ? t('sources.envHint', { env: loc.envOverride.split(' ')[0] }) : ''}
        </span>
      </p>
      {loc.notes && <p className="text-[11px] text-muted-foreground">{loc.notes}</p>}
      <div className="flex flex-wrap gap-2">
        {fsApi && (
          <Button size="sm" onClick={onGrant} loading={!!busy}>
            {!busy && <FolderOpen />} {t('sources.grant')}
          </Button>
        )}
        <Button size="sm" variant={fsApi ? 'outline' : 'default'} onClick={() => inputRef.current?.click()} disabled={!!busy}>
          <FolderInput /> {fsApi ? t('sources.upload') : t('sources.choose')}
        </Button>
        {bridgeOn && (
          <Button
            size="sm"
            variant="outline"
            disabled={!!busy}
            onClick={async () => {
              try {
                const files = await bridge.readSessions(loc.agent);
                const src = files.map((x) => memoryFile(x.path, Uint8Array.from(atob(x.b64), (c) => c.charCodeAt(0))));
                const r = await useStore.getState().addBridgeFiles(loc.agent, src);
                toast.success(loadedMessage(t, AGENT_META[loc.agent].name, r));
              } catch (e: any) {
                toast.error(t('sources.openFailed'), { description: e.message });
              }
            }}
          >
            <Plug /> {t('sources.viaBridge')}
          </Button>
        )}
        <input ref={inputRef} type="file" className="hidden" onChange={onFallback} {...({ webkitdirectory: '', directory: '' } as any)} multiple />
      </div>
    </div>
  );
}

export function DropZone({ compact }: { compact?: boolean }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [over, setOver] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const handle = async (files: File[]) => {
    if (!files.length) return;
    const sources = [];
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) sources.push(...(await filesFromZip(f)).filter((x) => /\.(jsonl?|html?|db|db-wal|vscdb|vscdb-wal)$/i.test(x.path)));
      else sources.push(fileToSource(f));
    }
    const r = await useStore.getState().importFiles(sources.filter((s) => /\.(jsonl?|html?|db|db-wal|vscdb|vscdb-wal)$/i.test(s.path)));
    if (r.count) {
      const msg = !r.added && !r.updated ? t('drop.upToDate', { count: r.count }) : t('drop.importedDelta', { added: r.added, updated: r.updated, unchanged: r.unchanged });
      toast.success(msg, { description: r.errors.length ? t('drop.skipped', { count: r.errors.length }) : undefined });
      nav(r.count === 1 ? `/sessions/${encodeURIComponent(r.ids[0])}` : '/sessions');
    } else toast.error(t('drop.nothing'), { description: r.errors.slice(0, 4).join('\n') });
  };
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setOver(false);
        await handle(await filesFromDrop(e.dataTransfer));
      }}
      className={cn('flex flex-col items-center justify-center rounded-ui-lg border border-dashed border-border-strong bg-card/60 p-6 text-center transition-all', over && 'scale-[1.01] border-foreground/60 bg-muted', compact ? 'py-8' : 'min-h-56')}
    >
      <div className="mb-3 flex size-10 items-center justify-center rounded-ui border border-border bg-card text-muted-foreground shadow-ui-sm">
        <FileArchive className="size-5" />
      </div>
      <div className="text-sm font-semibold">{t('drop.title')}</div>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">{t('drop.body')}</p>
      <div className="mt-4 flex gap-2">
        <Button size="sm" variant="outline" onClick={() => inputRef.current?.click()}>
          <Upload /> {t('drop.choose')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => nav('/lab')}>
          <Plug /> {t('drop.bridge')}
        </Button>
      </div>
      <input ref={inputRef} type="file" multiple className="hidden" accept=".json,.jsonl,.html,.htm,.zip,.db,.db-wal" onChange={(e) => handle(Array.from(e.target.files ?? []))} />
    </div>
  );
}
