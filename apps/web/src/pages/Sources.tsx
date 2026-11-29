import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { FolderOpen, RefreshCw, Trash2, FolderInput, Sparkles, Upload, CheckCircle2, AlertTriangle, Info, Lock, Plug, ArrowRight, FileArchive } from 'lucide-react';
import { AGENT_LOCATIONS, detectOS, revealHiddenHint, copyCommand, fmtRelative, type OS } from '@asa/core';
import { useStore, type ParsableAgent } from '@/lib/store';
import { Button, Card, Badge, PageHeader, SectionTitle } from '@/components/ui/primitives';
import { Checkbox, Segmented, Tip } from '@/components/ui/overlay';
import { AgentIcon, AGENT_META } from '@/components/bits';
import { CopyButton } from '@/components/content';
import { filesFromInput, filesFromZip, filesFromDrop, fileToSource } from '@/lib/fs';
import { cn, supportsDirectoryPicker } from '@/lib/utils';
import { lsGet, lsSet } from '@/lib/db';
import { bridge } from '@/lib/bridge';
import { memoryFile } from '@asa/core';

const OS_LABEL: Record<OS, string> = { macos: 'macOS', windows: 'Windows', linux: 'Linux' };

export default function SourcesPage() {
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
      if (src) toast.success(`${AGENT_META[agent].name}: ${src.sessionCount} session${src.sessionCount === 1 ? '' : 's'} loaded`, { description: src.warnings?.length ? src.warnings.join('\n') : undefined });
    } catch (e: any) {
      toast.error('Could not open folder', { description: e?.message });
    }
  };

  const samples = async () => {
    const n = await useStore.getState().loadSamples();
    toast.success(`Loaded ${n} sample sessions`);
    nav('/sessions');
  };

  return (
    <div>
      <PageHeader
        title="Connect your coding agents"
        description="Pick the agents you use. For each one, grant read access to its session folder. Sessions are parsed locally into a single trace format (OpenTelemetry GenAI conventions and ACP tool kinds)."
        actions={
          <>
            <Button variant="outline" onClick={samples} disabled={!!busy}>
              <Sparkles /> Load sample sessions
            </Button>
            {total > 0 && (
              <Button onClick={() => nav('/sessions')}>
                View {total} sessions <ArrowRight />
              </Button>
            )}
          </>
        }
      />

      {!fsApi && (
        <Card className="mb-5 flex gap-3 border-warning/40 bg-warning-bg p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <div>
            <b>This browser cannot keep folder access.</b> Chrome, Edge, Arc and Brave support the File System Access API, which lets the app re-read your folders with one click. Here you can still pick a folder (upload-style), drop files or a .zip, and everything is still processed locally.
          </div>
        </Card>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <SectionTitle className="mb-0">1 · Select agents to track</SectionTitle>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          Paths for
          <Segmented value={os} onChange={setOs} options={(['macos', 'windows', 'linux'] as OS[]).map((o) => ({ value: o, label: OS_LABEL[o] }))} />
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {AGENT_LOCATIONS.map((loc) => {
          const on = selected.includes(loc.agent);
          const mySources = sources.filter((s) => s.agent === loc.agent);
          const sessions = mySources.reduce((n, s) => n + s.sessionCount, 0);
          return (
            <Card key={loc.agent} className={cn('flex flex-col p-4 transition-shadow', on && 'ring-2 ring-primary/50')}>
              <label className="flex cursor-pointer items-start gap-3">
                <Checkbox checked={on} onCheckedChange={() => toggle(loc.agent)} className="mt-2" aria-label={`Track ${AGENT_META[loc.agent].name}`} />
                <AgentIcon agent={loc.agent} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{AGENT_META[loc.agent].name}</span>
                    {sessions > 0 && (
                      <Badge variant="good">
                        <CheckCircle2 /> {sessions}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{loc.layout}</p>
                </div>
              </label>
              {on && <AgentSetup loc={loc} os={os} fsApi={fsApi} onGrant={() => grant(loc.agent)} />}
            </Card>
          );
        })}
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <DropZone />
        <Card className="p-4">
          <SectionTitle>Connected sources</SectionTitle>
          {sources.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No sources yet. Grant a folder above, drop files, or load the samples.</p>
          ) : (
            <ul className="divide-y divide-border">
              {sources.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2.5">
                  {s.agent === 'mixed' ? (
                    <span className="flex size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      {s.kind === 'sample' ? <Sparkles className="size-4" /> : <Upload className="size-4" />}
                    </span>
                  ) : (
                    <AgentIcon agent={s.agent} />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <span className="truncate">{s.name}</span>
                      <Badge variant="outline">{s.kind}</Badge>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {s.sessionCount} sessions · scanned {fmtRelative(s.lastScan)}
                      {s.warnings?.length ? (
                        <Tip content={s.warnings.join('\n')}>
                          <span className="ml-1 text-warning">· {s.warnings.length} warning(s)</span>
                        </Tip>
                      ) : null}
                    </div>
                  </div>
                  {s.handle && (
                    <Tip content={s.needsPermission ? 'Re-grant access and rescan' : 'Rescan folder'}>
                      <Button variant={s.needsPermission ? 'default' : 'ghost'} size={s.needsPermission ? 'sm' : 'icon-sm'} onClick={() => useStore.getState().rescan(s.id, true)} disabled={!!busy} aria-label="Rescan">
                        {s.needsPermission ? (
                          <>
                            <Lock /> Allow
                          </>
                        ) : (
                          <RefreshCw className={cn(busy?.sourceId === s.id && 'animate-spin')} />
                        )}
                      </Button>
                    </Tip>
                  )}
                  <Tip content="Remove source and its sessions">
                    <Button variant="ghost" size="icon-sm" onClick={() => useStore.getState().removeSource(s.id)} aria-label="Remove source">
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
  const busy = useStore((s) => s.busy);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const path = loc.folder[os];
  const blocked = loc.pickerBlocked?.[os];
  const copy = copyCommand(loc, os);
  const onFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    const files = filesFromInput(e.target.files, loc.agent);
    if (!files.length) {
      toast.error('No session files found in that folder', { description: `Expected ${loc.layout}` });
      return;
    }
    const n = await useStore.getState().addFiles(loc.agent, files, (e.target.files[0] as any).webkitRelativePath?.split('/')[0] ?? 'folder');
    toast.success(`${n} sessions loaded`);
    e.target.value = '';
  };
  return (
    <div className="mt-3 space-y-2.5 border-t border-border pt-3">
      <div>
        <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Session folder · {OS_LABEL[os]}</div>
        <div className="flex items-center gap-1 rounded-lg border border-border bg-code px-2.5 py-1.5">
          <code className="min-w-0 flex-1 truncate font-mono text-xs" title={path}>
            {path}
          </code>
          <CopyButton text={path} label="Copy path" />
        </div>
        {loc.alternatives?.[os]?.length ? <div className="mt-1 truncate text-[11px] text-muted-foreground" title={loc.alternatives[os]!.join('\n')}>Also: {loc.alternatives[os]!.join(' · ')}</div> : null}
      </div>
      {blocked && (
        <div className="rounded-lg bg-warning-bg p-2.5 text-xs">
          <div className="flex gap-1.5">
            <AlertTriangle className="mt-px size-3.5 shrink-0 text-warning" /> <span>{blocked}</span>
          </div>
          {copy && (
            <div className="mt-1.5 flex items-center gap-1 rounded-md bg-card px-2 py-1">
              <code className="min-w-0 flex-1 truncate font-mono text-[11px]" title={copy}>
                {copy}
              </code>
              <CopyButton text={copy} label="Copy command" />
            </div>
          )}
        </div>
      )}
      <p className="flex gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
        <Info className="mt-px size-3 shrink-0" /> {revealHiddenHint(os)}
        {loc.envOverride ? ` Custom location? Check $${loc.envOverride.split(' ')[0]}.` : ''}
      </p>
      {loc.notes && <p className="text-[11px] text-muted-foreground">{loc.notes}</p>}
      <div className="flex flex-wrap gap-2">
        {fsApi && (
          <Button size="sm" onClick={onGrant} disabled={!!busy}>
            <FolderOpen /> Grant folder access
          </Button>
        )}
        <Button size="sm" variant={fsApi ? 'outline' : 'default'} onClick={() => inputRef.current?.click()} disabled={!!busy}>
          <FolderInput /> {fsApi ? 'Upload folder' : 'Choose folder'}
        </Button>
        {bridge.connected && (
          <Button
            size="sm"
            variant="outline"
            disabled={!!busy}
            onClick={async () => {
              try {
                const files = await bridge.readSessions(loc.agent);
                const src = files.map((f) => memoryFile(f.path, Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))));
                const n = await useStore.getState().addFiles(loc.agent, src, `${loc.agent} (via bridge)`);
                toast.success(`${n} sessions loaded via bridge`);
              } catch (e: any) {
                toast.error('Bridge read failed', { description: e.message });
              }
            }}
          >
            <Plug /> Load via bridge
          </Button>
        )}
        <input ref={inputRef} type="file" className="hidden" onChange={onFallback} {...({ webkitdirectory: '', directory: '' } as any)} multiple />
      </div>
    </div>
  );
}

export function DropZone({ compact }: { compact?: boolean }) {
  const nav = useNavigate();
  const [over, setOver] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const handle = async (files: File[]) => {
    if (!files.length) return;
    const sources = [];
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) sources.push(...(await filesFromZip(f)).filter((x) => /\.(jsonl?|html?|db|db-wal)$/i.test(x.path)));
      else sources.push(fileToSource(f));
    }
    const r = await useStore.getState().importFiles(sources.filter((s) => /\.(jsonl?|html?|db|db-wal)$/i.test(s.path)));
    if (r.count) {
      toast.success(`Imported ${r.count} session${r.count === 1 ? '' : 's'}`, { description: r.errors.length ? `${r.errors.length} file(s) skipped` : undefined });
      nav(r.count === 1 ? `/sessions/${encodeURIComponent(r.ids[0])}` : '/sessions');
    } else toast.error('Nothing imported', { description: r.errors.slice(0, 4).join('\n') });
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
      className={cn('flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-card p-6 text-center transition-colors', over && 'border-primary bg-accent', compact ? 'py-8' : 'min-h-56')}
    >
      <div className="mb-2 flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <FileArchive className="size-5" />
      </div>
      <div className="text-sm font-semibold">Drop session files, folders, a .zip or an exported report</div>
      <p className="mt-1 max-w-md text-xs text-muted-foreground">
        Auto-detects Claude Code, Codex, OpenCode (.db + -wal), Pi, Copilot CLI, VS Code chat and ACP recordings. Also accepts <b>.html</b> / <b>.asa.json</b> / OTLP exports from this app.
      </p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="outline" onClick={() => inputRef.current?.click()}>
          <Upload /> Choose files
        </Button>
        <Button size="sm" variant="ghost" onClick={() => nav('/lab')}>
          <Plug /> Use local bridge
        </Button>
      </div>
      <input ref={inputRef} type="file" multiple className="hidden" accept=".json,.jsonl,.html,.htm,.zip,.db,.db-wal" onChange={(e) => handle(Array.from(e.target.files ?? []))} />
    </div>
  );
}
