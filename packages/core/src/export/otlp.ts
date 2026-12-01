import { SESSION_SCHEMA, type Session, type SessionEvent, type ToolEvent, type LlmEvent } from '../model';
import { buildSpanTree, type Span } from '../spans';
import { stringify, truncate } from '../util';

/**
 * OTLP/JSON export using OpenTelemetry GenAI semantic conventions
 * (gen_ai.operation.name = invoke_agent | chat | execute_tool) plus OpenInference
 * span kinds so Arize Phoenix renders AGENT / LLM / TOOL icons.
 */
const hex = (s: string, len: number) => {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0;
    h2 = Math.imul(h2 + s.charCodeAt(i), 2246822519) >>> 0;
  }
  let out = '';
  while (out.length < len) {
    out += (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
    h1 = Math.imul(h1 ^ out.length, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ h1, 2246822519) >>> 0;
  }
  return out.slice(0, len);
};

type Attr = { key: string; value: { stringValue?: string; intValue?: string; doubleValue?: number; boolValue?: boolean } };
const attr = (key: string, v: unknown): Attr | null => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isInteger(v) ? { key, value: { intValue: String(v) } } : { key, value: { doubleValue: v } };
  if (typeof v === 'boolean') return { key, value: { boolValue: v } };
  return { key, value: { stringValue: typeof v === 'string' ? v : stringify(v) } };
};
const ns = (ms?: number) => String(BigInt(Math.round(ms ?? 0)) * 1000000n);

export function toOtlp(sessions: Session[]): any {
  const resourceSpans = sessions.map((s) => {
    const traceId = hex(s.id, 32);
    const spans: any[] = [];
    const root = buildSpanTree(s);
    const visit = (sp: Span, parentId?: string) => {
      const spanId = hex(s.id + ':' + sp.id + ':' + sp.kind, 16);
      const ev = sp.event as SessionEvent | undefined;
      const attrs: (Attr | null)[] = [];
      let name = sp.name;
      switch (sp.kind) {
        case 'session':
          name = `invoke_agent ${s.agent}`;
          attrs.push(attr('gen_ai.operation.name', 'invoke_agent'), attr('gen_ai.agent.name', s.agent), attr('gen_ai.conversation.id', s.id), attr('openinference.span.kind', 'AGENT'), attr('session.id', s.id), attr('asa.title', s.title), attr('asa.cwd', s.meta.cwd), attr('asa.git.branch', s.meta.gitBranch));
          break;
        case 'turn':
          attrs.push(attr('openinference.span.kind', 'CHAIN'), attr('input.value', (ev as any)?.text));
          break;
        case 'subagent':
          name = `invoke_agent ${sp.name}`;
          attrs.push(attr('gen_ai.operation.name', 'invoke_agent'), attr('gen_ai.agent.name', (ev as any)?.agentType ?? sp.name), attr('openinference.span.kind', 'AGENT'));
          break;
        case 'llm': {
          const l = ev as LlmEvent;
          name = `chat ${l.model ?? ''}`.trim();
          attrs.push(
            attr('gen_ai.operation.name', 'chat'),
            attr('gen_ai.request.model', l.model),
            attr('gen_ai.response.model', l.model),
            attr('gen_ai.usage.input_tokens', (l.usage?.input ?? 0) + (l.usage?.cacheRead ?? 0) + (l.usage?.cacheWrite ?? 0)),
            attr('gen_ai.usage.output_tokens', l.usage?.output),
            attr('gen_ai.usage.cache_read_input_tokens', l.usage?.cacheRead),
            attr('gen_ai.usage.cache_creation_input_tokens', l.usage?.cacheWrite),
            attr('gen_ai.response.finish_reasons', l.stopReason),
            attr('openinference.span.kind', 'LLM'),
            attr('llm.model_name', l.model),
            attr('llm.token_count.prompt', (l.usage?.input ?? 0) + (l.usage?.cacheRead ?? 0) + (l.usage?.cacheWrite ?? 0)),
            attr('llm.token_count.completion', l.usage?.output),
            attr('output.value', l.text),
            attr('asa.thinking', l.thinking),
          );
          break;
        }
        case 'tool': {
          const t = ev as ToolEvent;
          name = `execute_tool ${t.name}`;
          attrs.push(
            attr('gen_ai.operation.name', 'execute_tool'),
            attr('gen_ai.tool.name', t.name),
            attr('gen_ai.tool.call.id', t.callId),
            attr('gen_ai.tool.type', 'function'),
            attr('asa.tool.kind', t.kind),
            attr('asa.tool.status', t.status),
            attr('asa.tool.exit_code', t.exitCode),
            attr('openinference.span.kind', 'TOOL'),
            attr('tool.name', t.name),
            attr('input.value', stringify(t.input)),
            attr('output.value', truncate(t.output ?? '', 20000)),
          );
          break;
        }
        default:
          attrs.push(attr('openinference.span.kind', 'CHAIN'), attr('asa.event.type', ev?.type), attr('output.value', (ev as any)?.text ?? (ev as any)?.summary));
      }
      attrs.push(attr('asa.span.kind', sp.kind), attr('asa.event.id', ev?.id));
      spans.push({
        traceId,
        spanId,
        parentSpanId: parentId,
        name,
        kind: sp.kind === 'llm' ? 3 : 1,
        startTimeUnixNano: ns(sp.start),
        endTimeUnixNano: ns(sp.end ?? sp.start),
        attributes: attrs.filter(Boolean),
        status: sp.status === 'error' ? { code: 2 } : { code: 1 },
      });
      sp.children.forEach((c) => visit(c, spanId));
    };
    visit(root);
    return {
      resource: { attributes: [attr('service.name', `agent-session-analyzer/${s.agent}`), attr('asa.session', JSON.stringify(s))].filter(Boolean) },
      scopeSpans: [{ scope: { name: 'ai-agent-session-analyzer', version: '0.1.0' }, spans }],
    };
  });
  return { resourceSpans };
}

/** Round-trip: our own OTLP exports carry the full session in a resource attribute. */
export function fromOtlp(doc: any): Session[] {
  const out: Session[] = [];
  for (const rs of doc?.resourceSpans ?? []) {
    const a = (rs.resource?.attributes ?? []).find((x: any) => x.key === 'asa.session');
    if (a?.value?.stringValue) {
      try {
        const s = JSON.parse(a.value.stringValue);
        if (s.schema === SESSION_SCHEMA) out.push(s);
        continue;
      } catch {
        /* ignore */
      }
    }
    // generic OTLP GenAI traces → minimal session
    const spans = (rs.scopeSpans ?? []).flatMap((x: any) => x.spans ?? []);
    if (!spans.length) continue;
    const get = (sp: any, k: string) => {
      const v = sp.attributes?.find((x: any) => x.key === k)?.value;
      return v?.stringValue ?? (v?.intValue != null ? Number(v.intValue) : v?.doubleValue ?? v?.boolValue);
    };
    const events: SessionEvent[] = [];
    const ms = (n: string) => Number(BigInt(n ?? '0') / 1000000n);
    spans.sort((x: any, y: any) => (BigInt(x.startTimeUnixNano ?? 0) < BigInt(y.startTimeUnixNano ?? 0) ? -1 : 1));
    for (const sp of spans) {
      const op = get(sp, 'gen_ai.operation.name') ?? get(sp, 'openinference.span.kind');
      const ts = ms(sp.startTimeUnixNano);
      const end = ms(sp.endTimeUnixNano);
      if (op === 'chat' || op === 'LLM') {
        events.push({ id: sp.spanId, ts, end, type: 'llm', model: get(sp, 'gen_ai.request.model') ?? get(sp, 'llm.model_name'), text: get(sp, 'output.value'), usage: { input: Number(get(sp, 'gen_ai.usage.input_tokens') ?? get(sp, 'llm.token_count.prompt') ?? 0), output: Number(get(sp, 'gen_ai.usage.output_tokens') ?? get(sp, 'llm.token_count.completion') ?? 0), cacheRead: 0, cacheWrite: 0 } });
      } else if (op === 'execute_tool' || op === 'TOOL') {
        const name = get(sp, 'gen_ai.tool.name') ?? get(sp, 'tool.name') ?? sp.name;
        events.push({ id: sp.spanId, ts, end, type: 'tool', callId: sp.spanId, name, kind: 'other', title: name, input: get(sp, 'input.value'), output: get(sp, 'output.value'), status: sp.status?.code === 2 ? 'failed' : 'completed' });
      }
    }
    const tid = spans[0].traceId;
    out.push({ schema: SESSION_SCHEMA, id: 'otlp:' + tid, agent: 'unknown', title: spans.find((s: any) => !s.parentSpanId)?.name ?? tid, meta: { models: [], startedAt: events[0]?.ts, endedAt: (events[events.length - 1] as any)?.end }, events });
  }
  return out;
}
