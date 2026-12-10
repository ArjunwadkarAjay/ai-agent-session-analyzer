import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, BookOpen, FilePen, Terminal, Search, Globe, Brain, Wrench, Trash2, MoveRight, ToggleLeft, CircleCheck, CircleAlert, CircleX, Ban, Loader, Sparkles, Code2, GitPullRequest, Boxes, Radio, MessageSquare, MousePointer2 } from 'lucide-react';
import type { AgentId, ToolKind, ToolStatus } from '@asa/core';
import { cn } from '@/lib/utils';
import { Tip } from './ui/overlay';

export const AGENT_META: Record<AgentId, { name: string; short: string; icon: React.ComponentType<{ className?: string }>; dot: string }> = {
  'claude-code': { name: 'Claude Code', short: 'Claude', icon: Sparkles, dot: '#d97757' },
  codex: { name: 'Codex CLI', short: 'Codex', icon: Code2, dot: '#f59e0b' },
  opencode: { name: 'OpenCode', short: 'OpenCode', icon: Boxes, dot: '#14b8a6' },
  pi: { name: 'Pi', short: 'Pi', icon: Bot, dot: '#8b5cf6' },
  'copilot-cli': { name: 'Copilot CLI', short: 'Copilot', icon: GitPullRequest, dot: '#3b82f6' },
  'vscode-copilot': { name: 'VS Code Copilot Chat', short: 'VS Code', icon: MessageSquare, dot: '#0ea5e9' },
  cursor: { name: 'Cursor / Grok Build', short: 'Cursor/Grok', icon: MousePointer2, dot: '#71717a' },
  acp: { name: 'ACP recording', short: 'ACP', icon: Radio, dot: '#ec4899' },
  unknown: { name: 'Imported trace', short: 'Trace', icon: Bot, dot: '#a1a1aa' },
};

/** Monochrome agent tile; a small colored dot keeps agents distinguishable without competing tints. */
export function AgentIcon({ agent, className, size = 'md', dot = true }: { agent: AgentId; className?: string; size?: 'sm' | 'md' | 'lg'; dot?: boolean }) {
  const m = AGENT_META[agent] ?? AGENT_META.unknown;
  const I = m.icon;
  const s = { sm: 'size-6 [&_svg]:size-3.5 rounded-[calc(var(--radius)-4px)]', md: 'size-8 [&_svg]:size-4 rounded-ui-sm', lg: 'size-10 [&_svg]:size-5 rounded-ui' }[size];
  return (
    <span className={cn('relative inline-flex shrink-0 items-center justify-center border border-border bg-card text-foreground/80 shadow-ui-sm', s, className)} role="img" aria-label={m.name}>
      <I />
      {dot && <span className="absolute -end-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-card" style={{ background: m.dot }} aria-hidden />}
    </span>
  );
}

export const KIND_META: Record<ToolKind, { icon: React.ComponentType<{ className?: string }>; color: string }> = {
  read: { icon: BookOpen, color: 'var(--k-read)' },
  edit: { icon: FilePen, color: 'var(--k-edit)' },
  execute: { icon: Terminal, color: 'var(--k-execute)' },
  search: { icon: Search, color: 'var(--k-search)' },
  think: { icon: Brain, color: 'var(--k-think)' },
  fetch: { icon: Globe, color: 'var(--k-fetch)' },
  other: { icon: Wrench, color: 'var(--k-other)' },
  delete: { icon: Trash2, color: 'var(--k-delete)' },
  move: { icon: MoveRight, color: 'var(--k-other)' },
  switch_mode: { icon: ToggleLeft, color: 'var(--k-other)' },
};

/** Tool kinds are protocol identifiers (ACP ToolKind); shown as-is in monospace-free labels. */
export const kindLabel = (k: ToolKind) => (k === 'switch_mode' ? 'mode' : k);

export function KindIcon({ kind, className }: { kind: ToolKind; className?: string }) {
  const m = KIND_META[kind] ?? KIND_META.other;
  const I = m.icon;
  return (
    <span className={cn('inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] text-white [&_svg]:size-3', className)} style={{ background: m.color }} role="img" aria-label={kindLabel(kind)}>
      <I />
    </span>
  );
}

export function KindDot({ kind, className }: { kind: ToolKind; className?: string }) {
  return <span className={cn('inline-block size-2 shrink-0 rounded-[3px]', className)} style={{ background: (KIND_META[kind] ?? KIND_META.other).color }} aria-hidden />;
}

export function KindBadge({ kind, count }: { kind: ToolKind; count?: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
      <KindDot kind={kind} />
      {kindLabel(kind)}
      {count != null && <span className="text-foreground">{count}</span>}
    </span>
  );
}

export function StatusIcon({ status, className }: { status: ToolStatus | 'ok' | 'error' | 'pending'; className?: string }) {
  const { t } = useTranslation();
  const c = cn('size-3.5 shrink-0', className);
  switch (status) {
    case 'completed':
    case 'ok':
      return <CircleCheck className={cn(c, 'text-good')} aria-label={t('a11y.status.completed')} />;
    case 'failed':
    case 'error':
      return <CircleX className={cn(c, 'text-critical')} aria-label={t('a11y.status.failed')} />;
    case 'denied':
      return <Ban className={cn(c, 'text-warning')} aria-label={t('a11y.status.denied')} />;
    case 'in_progress':
      return <Loader className={cn(c, 'animate-spin text-muted-foreground')} aria-label={t('a11y.status.inProgress')} />;
    default:
      return <CircleAlert className={cn(c, 'text-muted-foreground')} aria-label={t('a11y.status.pending')} />;
  }
}

export function scoreTone(v: number): 'good' | 'warning' | 'critical' {
  return v >= 75 ? 'good' : v >= 50 ? 'warning' : 'critical';
}

export function ScoreRing({ value, size = 44, label, className }: { value: number; size?: number; label?: string; className?: string }) {
  const [shown, setShown] = React.useState(0);
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setShown(value));
    return () => cancelAnimationFrame(id);
  }, [value]);
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  const tone = scoreTone(value);
  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'score'} ${value} / 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={3} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`var(--${tone})`} strokeWidth={3} strokeLinecap="round" strokeDasharray={`${(shown / 100) * c} ${c}`} style={{ transition: 'stroke-dasharray 700ms cubic-bezier(.16,1,.3,1)' }} />
      </svg>
      <span className="absolute font-semibold tabular-nums" style={{ fontSize: size < 40 ? 10 : 12 }}>
        {value}
      </span>
    </div>
  );
}

export function ScorePill({ value, className }: { value: number; className?: string }) {
  const tone = scoreTone(value);
  const cls = { good: 'text-good', warning: 'text-warning', critical: 'text-critical' }[tone];
  const I = tone === 'good' ? CircleCheck : tone === 'warning' ? CircleAlert : CircleX;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-xs font-semibold tabular-nums', className)}>
      <I className={cn('size-3', cls)} />
      {value}
    </span>
  );
}

export function StatTile({ label, value, sub, icon, hint, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  const body = (
    <div className={cn('rounded-ui-lg border border-border bg-card p-4 shadow-ui-sm', className)}>
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground [&_svg]:size-3.5">
        {icon}
        {label}
      </div>
      <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
  return hint ? <Tip content={hint}>{body}</Tip> : body;
}

/** Horizontal stacked bar of tool kinds (2px surface gaps). */
export function KindBar({ counts, className, height = 6 }: { counts: Partial<Record<ToolKind, number>>; className?: string; height?: number }) {
  const entries = (Object.entries(counts) as [ToolKind, number][]).filter(([, v]) => v > 0);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (!total) return <div className={cn('rounded-full bg-muted', className)} style={{ height }} />;
  return (
    <div className={cn('flex w-full gap-[2px] overflow-hidden rounded-full', className)} style={{ height }} role="img" aria-label={entries.map(([k, v]) => `${k} ${v}`).join(', ')}>
      {entries.map(([k, v]) => (
        <div key={k} style={{ width: `${(v / total) * 100}%`, background: KIND_META[k]?.color ?? 'var(--k-other)' }} title={`${k}: ${v}`} />
      ))}
    </div>
  );
}

export function KeyValue({ k, v, mono }: { k: React.ReactNode; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
      <span className="shrink-0 text-muted-foreground">{k}</span>
      <span className={cn('min-w-0 truncate text-end', mono && 'ltr font-mono text-xs')}>{v}</span>
    </div>
  );
}

/** Translate a verdict / severity / criterion id with graceful fallback. */
export function useLabels() {
  const { t } = useTranslation();
  return {
    verdict: (v: string) => t(`evals.verdicts.${v}`, { defaultValue: v }),
    criterion: (id: string) => t(`evals.criteria.${id}`, { defaultValue: id }),
    severity: (s: string) => t(`evals.severity.${s}`, { defaultValue: s }),
    score: (k: string) => t(`metrics.scores.${k}`, { defaultValue: k }),
  };
}
