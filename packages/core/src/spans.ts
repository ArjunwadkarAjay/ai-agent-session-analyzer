import { addUsage, emptyUsage, type Session, type SessionEvent, type Usage, type ToolKind } from './model';
import { firstLine } from './util';

export type SpanKind = 'session' | 'turn' | 'llm' | 'tool' | 'subagent' | 'compaction' | 'system' | 'plan';

export interface Span {
  id: string;
  kind: SpanKind;
  name: string;
  start?: number;
  end?: number;
  status: 'ok' | 'error' | 'pending' | 'denied';
  /** the event this span represents (absent for session / turn containers) */
  event?: SessionEvent;
  model?: string;
  usage?: Usage;
  toolKind?: ToolKind;
  children: Span[];
  depth: number;
}

function close(span: Span) {
  for (const c of span.children) {
    if (c.start != null && (span.start == null || c.start < span.start)) span.start = c.start;
    const e = c.end ?? c.start;
    if (e != null && (span.end == null || e > span.end)) span.end = e;
    if (c.usage) span.usage = addUsage(span.usage ?? emptyUsage(), c.usage);
  }
}

function buildLevel(events: SessionEvent[], depth: number): Span[] {
  const turns: Span[] = [];
  let turn: Span | null = null;
  const llmSpans = new Map<string, Span>();
  const openTurn = (name: string, ts?: number, ev?: SessionEvent) => {
    turn = { id: `turn_${turns.length}_${ev?.id ?? ''}`, kind: 'turn', name, start: ts, status: 'ok', children: [], depth, event: ev };
    turns.push(turn);
    return turn;
  };
  for (const ev of events) {
    if (ev.type === 'user' && !ev.meta) {
      openTurn(firstLine(ev.text || '(empty prompt)', 70), ev.ts, ev);
      continue;
    }
    const t: Span = turn ?? openTurn('(session start)', ev.ts);
    const d = depth + 1;
    switch (ev.type) {
      case 'user':
        t.children.push({ id: ev.id, kind: 'system', name: firstLine(ev.text, 60) || 'injected context', start: ev.ts, end: ev.ts, status: 'ok', event: ev, children: [], depth: d });
        break;
      case 'llm': {
        const s: Span = { id: ev.id, kind: 'llm', name: ev.model ?? 'model call', start: ev.ts, end: ev.end ?? ev.ts, status: 'ok', event: ev, model: ev.model, usage: ev.usage, children: [], depth: d };
        llmSpans.set(ev.id, s);
        t.children.push(s);
        break;
      }
      case 'tool': {
        const parent = (ev.llmId && llmSpans.get(ev.llmId)) || null;
        const s: Span = { id: ev.id, kind: 'tool', name: ev.title ?? ev.name, start: ev.ts, end: ev.end ?? ev.ts, status: ev.status === 'failed' ? 'error' : ev.status === 'denied' ? 'denied' : ev.status === 'completed' ? 'ok' : 'pending', event: ev, toolKind: ev.kind, children: [], depth: parent ? d + 1 : d };
        (parent ? parent.children : t.children).push(s);
        break;
      }
      case 'subagent': {
        const inner = buildLevel(ev.events, 0);
        const s: Span = { id: ev.id, kind: 'subagent', name: ev.title, start: ev.ts, end: ev.end, status: 'ok', event: ev, children: [], depth: d };
        // flatten sub-agent turns: they are usually one prompt
        for (const it of inner) s.children.push(...(inner.length === 1 ? it.children : [it]));
        const parentTool = ev.parentCallId ? findSpan(t, ev.parentCallId) : null;
        (parentTool ? parentTool.children : t.children).push(s);
        reDepth(s, parentTool ? parentTool.depth + 1 : d);
        close(s);
        break;
      }
      case 'compaction':
        t.children.push({ id: ev.id, kind: 'compaction', name: 'Context compaction', start: ev.ts, end: ev.ts, status: 'ok', event: ev, children: [], depth: d });
        break;
      case 'system':
        t.children.push({ id: ev.id, kind: 'system', name: firstLine(ev.text, 60), start: ev.ts, end: ev.ts, status: ev.level === 'error' ? 'error' : 'ok', event: ev, children: [], depth: d });
        break;
      case 'plan':
        t.children.push({ id: ev.id, kind: 'plan', name: `Plan (${ev.entries.filter((e) => e.status === 'completed').length}/${ev.entries.length})`, start: ev.ts, end: ev.ts, status: 'ok', event: ev, children: [], depth: d });
        break;
    }
  }
  for (const t of turns) {
    for (const c of t.children) if (c.kind === 'llm') {
      // LLM span end should cover the time until its tools were issued
      close(c);
      c.usage = (c.event as any)?.usage;
    }
    close(t);
  }
  return turns;
}

function reDepth(s: Span, depth: number) {
  s.depth = depth;
  for (const c of s.children) reDepth(c, depth + 1);
}

function findSpan(root: Span, id: string): Span | null {
  if (root.id === id) return root;
  for (const c of root.children) {
    const f = findSpan(c, id);
    if (f) return f;
  }
  return null;
}

export function buildSpanTree(session: Session): Span {
  const turns = buildLevel(session.events, 1);
  const root: Span = { id: 'root', kind: 'session', name: session.title, start: session.meta.startedAt, end: session.meta.endedAt, status: 'ok', children: turns, depth: 0 };
  close(root);
  // fix usage: sum only llm spans (avoid double count of nested)
  root.usage = sumUsage(session.events);
  return root;
}

export function sumUsage(events: SessionEvent[]): Usage {
  let u = emptyUsage();
  for (const e of events) {
    if (e.type === 'llm') u = addUsage(u, e.usage);
    else if (e.type === 'subagent') u = addUsage(u, sumUsage(e.events));
  }
  return u;
}

export function flattenSpans(root: Span, collapsed: Set<string> = new Set()): Span[] {
  const out: Span[] = [];
  const visit = (s: Span) => {
    out.push(s);
    if (!collapsed.has(s.id)) s.children.forEach(visit);
  };
  visit(root);
  return out;
}
