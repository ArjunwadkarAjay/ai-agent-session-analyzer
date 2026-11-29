import * as React from 'react';
import { Bot, BookOpen, FilePen, Terminal, Search, Globe, Brain, Wrench, Trash2, MoveRight, ToggleLeft, CircleCheck, CircleAlert, CircleX, Ban, Loader, Sparkles, Code2, GitPullRequest, Boxes, Radio, MessageSquare } from 'lucide-react';
import type { AgentId, ToolKind, ToolStatus } from '@asa/core';
import { cn } from '@/lib/utils';
import { Tip } from './ui/overlay';

export const AGENT_META: Record<AgentId, { name: string; short: string; icon: React.ComponentType<{ className?: string }>; tint: string }> = {
  'claude-code': { name: 'Claude Code', short: 'Claude', icon: Sparkles, tint: 'text-[#c96442] bg-[#c96442]/10' },
  codex: { name: 'Codex CLI', short: 'Codex', icon: Code2, tint: 'text-foreground bg-muted' },
  opencode: { name: 'OpenCode', short: 'OpenCode', icon: Boxes, tint: 'text-[#0d9488] bg-[#0d9488]/10' },
  pi: { name: 'Pi', short: 'Pi', icon: Bot, tint: 'text-[#7c3aed] bg-[#7c3aed]/10' },
  'copilot-cli': { name: 'Copilot CLI', short: 'Copilot', icon: GitPullRequest, tint: 'text-[#2563eb] bg-[#2563eb]/10' },
  'vscode-copilot': { name: 'VS Code Copilot Chat', short: 'VS Code', icon: MessageSquare, tint: 'text-[#0078d4] bg-[#0078d4]/10' },
  acp: { name: 'ACP recording', short: 'ACP', icon: Radio, tint: 'text-[#db2777] bg-[#db2777]/10' },
  unknown: { name: 'Imported trace', short: 'Trace', icon: Bot, tint: 'text-muted-foreground bg-muted' },
};

export function AgentIcon({ agent, className, size = 'md' }: { agent: AgentId; className?: string; size?: 'sm' | 'md' | 'lg' }) {
  const m = AGENT_META[agent] ?? AGENT_META.unknown;
  const I = m.icon;
  const s = { sm: 'size-6 [&_svg]:size-3.5 rounded-md', md: 'size-8 [&_svg]:size-4 rounded-lg', lg: 'size-10 [&_svg]:size-5 rounded-xl' }[size];
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center', s, m.tint, className)} aria-label={m.name}>
      <I />
    </span>
  );
}

export const KIND_META: Record<ToolKind, { label: string; icon: React.ComponentType<{ className?: string }>; color: string }> = {
  read: { label: 'read', icon: BookOpen, color: 'var(--k-read)' },
  edit: { label: 'edit', icon: FilePen, color: 'var(--k-edit)' },
  execute: { label: 'execute', icon: Terminal, color: 'var(--k-execute)' },
  search: { label: 'search', icon: Search, color: 'var(--k-search)' },
  think: { label: 'think', icon: Brain, color: 'var(--k-think)' },
  fetch: { label: 'fetch', icon: Globe, color: 'var(--k-fetch)' },
  other: { label: 'other', icon: Wrench, color: 'var(--k-other)' },
  delete: { label: 'delete', icon: Trash2, color: 'var(--k-delete)' },
  move: { label: 'move', icon: MoveRight, color: 'var(--k-other)' },
  switch_mode: { label: 'mode', icon: ToggleLeft, color: 'var(--k-other)' },
};

export function KindIcon({ kind, className }: { kind: ToolKind; className?: string }) {
  const m = KIND_META[kind] ?? KIND_META.other;
  const I = m.icon;
  return (
    <span className={cn('inline-flex size-5 shrink-0 items-center justify-center rounded-md text-white [&_svg]:size-3', className)} style={{ background: m.color }} aria-label={m.label}>
      <I />
    </span>
  );
}

export function KindBadge({ kind, count }: { kind: ToolKind; count?: number }) {
  const m = KIND_META[kind] ?? KIND_META.other;
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
      <span className="size-2 rounded-[3px]" style={{ background: m.color }} />
      {m.label}
      {count != null && <span className="text-foreground">{count}</span>}
    </span>
  );
}

export function StatusIcon({ status, className }: { status: ToolStatus | 'ok' | 'error' | 'pending'; className?: string }) {
  const c = cn('size-3.5 shrink-0', className);
  switch (status) {
    case 'completed':
    case 'ok':
      return <CircleCheck className={cn(c, 'text-good')} aria-label="completed" />;
    case 'failed':
    case 'error':
      return <CircleX className={cn(c, 'text-critical')} aria-label="failed" />;
    case 'denied':
      return <Ban className={cn(c, 'text-warning')} aria-label="denied" />;
    case 'in_progress':
      return <Loader className={cn(c, 'text-muted-foreground')} aria-label="in progress" />;
    default:
      return <CircleAlert className={cn(c, 'text-muted-foreground')} aria-label="pending" />;
  }
}

export function scoreTone(v: number): 'good' | 'warning' | 'critical' {
  return v >= 75 ? 'good' : v >= 50 ? 'warning' : 'critical';
}

export function ScoreRing({ value, size = 44, label, className }: { value: number; size?: number; label?: string; className?: string }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  const tone = scoreTone(value);
  const color = `var(--${tone === 'good' ? 'good' : tone === 'warning' ? 'warning' : 'critical'})`;
  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'score'} ${value} of 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={4} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" strokeDasharray={`${(value / 100) * c} ${c}`} />
      </svg>
      <span className="absolute text-[11px] font-semibold tabular-nums" style={{ fontSize: size < 40 ? 10 : 12 }}>
        {value}
      </span>
    </div>
  );
}

export function ScorePill({ value, className }: { value: number; className?: string }) {
  const tone = scoreTone(value);
  const cls = { good: 'bg-good-bg text-good', warning: 'bg-warning-bg text-warning', critical: 'bg-critical-bg text-critical' }[tone];
  const I = tone === 'good' ? CircleCheck : tone === 'warning' ? CircleAlert : CircleX;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums', cls, className)}>
      <I className="size-3" />
      {value}
    </span>
  );
}

export function StatTile({ label, value, sub, icon, hint, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  const body = (
    <div className={cn('rounded-xl border border-border bg-card p-3.5', className)}>
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground [&_svg]:size-3.5">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-xl font-semibold tabular-nums tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
  return hint ? <Tip content={hint}>{body}</Tip> : body;
}

/** Tiny horizontal stacked bar of tool kinds (with 2px surface gaps). */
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
    <div className="flex items-baseline justify-between gap-3 py-1 text-[13px]">
      <span className="shrink-0 text-muted-foreground">{k}</span>
      <span className={cn('min-w-0 truncate text-right', mono && 'font-mono text-xs')}>{v}</span>
    </div>
  );
}
