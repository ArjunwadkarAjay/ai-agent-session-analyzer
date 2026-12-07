import { Document, Page, Text, View, StyleSheet, pdf } from '@react-pdf/renderer';
import { agentName, fmtCost, fmtDuration, fmtTokens, fmtPct, stringify, truncate, CRITERIA, HTML_LABELS, type HtmlLabels, type Session, type SessionEvent, type SessionMetrics } from '@asa/core';

const s = StyleSheet.create({
  page: { padding: 36, fontSize: 9.5, fontFamily: 'Helvetica', color: '#0f1729', lineHeight: 1.4 },
  h1: { fontSize: 17, fontFamily: 'Helvetica-Bold', marginBottom: 4 },
  h2: { fontSize: 11.5, fontFamily: 'Helvetica-Bold', marginTop: 14, marginBottom: 6 },
  muted: { color: '#5d6780' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: { width: '23%', borderWidth: 1, borderColor: '#e3e7ef', borderRadius: 6, padding: 7, marginBottom: 6 },
  tileL: { fontSize: 7, color: '#5d6780', textTransform: 'uppercase' },
  tileV: { fontSize: 13, fontFamily: 'Helvetica-Bold' },
  bubbleU: { backgroundColor: '#eef0fb', borderRadius: 6, padding: 7, marginBottom: 6 },
  bubbleA: { borderWidth: 1, borderColor: '#e3e7ef', borderRadius: 6, padding: 7, marginBottom: 6 },
  who: { fontSize: 7.5, color: '#5d6780', marginBottom: 2 },
  tool: { borderLeftWidth: 3, borderLeftColor: '#00b894', paddingLeft: 6, marginBottom: 5 },
  toolErr: { borderLeftColor: '#d42a2a' },
  code: { fontFamily: 'Courier', fontSize: 7.5, backgroundColor: '#f4f6fa', padding: 4, borderRadius: 3, marginTop: 2 },
  barBg: { height: 5, backgroundColor: '#f1f3f8', borderRadius: 3, flexGrow: 1 },
  bar: { height: 5, backgroundColor: '#4f46e5', borderRadius: 3 },
  footer: { position: 'absolute', bottom: 18, left: 36, right: 36, fontSize: 7, color: '#94a3b8', flexDirection: 'row', justifyContent: 'space-between' },
});

// Built-in PDF fonts are WinAnsi only: replace characters they cannot render.
const clean = (t: unknown, n = 4000) =>
  truncate(String(t ?? ''), n)
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[→]/g, '->')
    .replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, '?');

function Events({ events, depth = 0 }: { events: SessionEvent[]; depth?: number }) {
  return (
    <>
      {events.map((e) => {
        switch (e.type) {
          case 'user':
            if (e.meta) return null;
            return (
              <View key={e.id} style={s.bubbleU} wrap>
                <Text style={s.who}>{depth ? 'TASK' : 'USER'} {e.ts ? new Date(e.ts).toLocaleTimeString() : ''}</Text>
                <Text>{clean(e.text)}</Text>
              </View>
            );
          case 'llm':
            if (!e.text) return null;
            return (
              <View key={e.id} style={s.bubbleA} wrap>
                <Text style={s.who}>AGENT{e.model ? ` · ${e.model}` : ''}</Text>
                <Text>{clean(e.text)}</Text>
              </View>
            );
          case 'tool':
            return (
              <View key={e.id} style={[s.tool, e.status === 'failed' ? s.toolErr : {}]} wrap={false}>
                <Text style={{ fontFamily: 'Helvetica-Bold', fontSize: 8.5 }}>
                  [{e.kind}] {clean(e.title ?? e.name, 160)} {e.status !== 'completed' ? `(${e.status})` : ''}
                </Text>
                <Text style={s.code}>{clean(stringify(e.input), 500)}</Text>
                {e.output ? <Text style={s.code}>{clean(e.output, 700)}</Text> : null}
              </View>
            );
          case 'subagent':
            return (
              <View key={e.id} style={{ marginLeft: 10, borderLeftWidth: 1, borderLeftColor: '#6a4ce2', paddingLeft: 6, marginBottom: 6 }}>
                <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 3 }}>Sub-agent: {clean(e.title, 120)}</Text>
                <Events events={e.events} depth={depth + 1} />
              </View>
            );
          case 'compaction':
            return <Text key={e.id} style={[s.muted, { marginBottom: 5 }]}>--- context compacted ---</Text>;
          case 'system':
            return <Text key={e.id} style={[s.muted, { marginBottom: 4, color: e.level === 'error' ? '#d42a2a' : '#5d6780' }]}>{clean(e.text, 300)}</Text>;
          case 'plan':
            return (
              <View key={e.id} style={{ marginBottom: 5 }}>
                {e.entries.map((p, i) => (
                  <Text key={i} style={s.muted}>
                    [{p.status === 'completed' ? 'x' : ' '}] {clean(p.content, 200)}
                  </Text>
                ))}
              </View>
            );
        }
      })}
    </>
  );
}

function Report({ session, m, L }: { session: Session; m: SessionMetrics; L: HtmlLabels }) {
  const ev = session.evals?.[session.evals.length - 1];
  const tiles: [string, string][] = [
    [L.quality, `${m.scores.overall}/100`],
    [L.duration, fmtDuration(m.durationMs)],
    [L.tokens, fmtTokens(m.totalTokens)],
    [L.cost, fmtCost(m.cost)],
    [L.toolCalls, `${m.toolCalls} (${m.toolErrors} ${L.failed})`],
    [L.prompts, String(m.userPrompts)],
    [L.filesEdited, String(m.filesEdited.length)],
    [L.cacheHit, fmtPct(m.cacheHitRatio)],
  ];
  return (
    <Document title={session.title} author="AI Agent Session Analyzer" subject="Coding agent session report">
      <Page size="A4" style={s.page} wrap>
        <Text style={s.muted}>
          {agentName(session.agent)} session · {session.meta.startedAt ? new Date(session.meta.startedAt).toLocaleString() : ''}
        </Text>
        <Text style={s.h1}>{clean(session.title, 200)}</Text>
        <Text style={[s.muted, { marginBottom: 10 }]}>
          {[session.meta.project, session.meta.gitBranch, m.models.slice(0, 2).join(', ')].filter(Boolean).join('  ·  ')}
        </Text>
        <View style={s.row}>
          {tiles.map(([l, v]) => (
            <View key={l} style={s.tile}>
              <Text style={s.tileL}>{l}</Text>
              <Text style={s.tileV}>{v}</Text>
            </View>
          ))}
        </View>
        <Text style={s.h2}>{L.breakdown}</Text>
        {(['reliability', 'efficiency', 'process', 'autonomy'] as const).map((k) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <Text style={{ width: 70 }}>{L[k]}</Text>
            <View style={s.barBg}>
              <View style={[s.bar, { width: `${m.scores[k]}%` }]} />
            </View>
            <Text style={{ width: 22, textAlign: 'right' }}>{m.scores[k]}</Text>
          </View>
        ))}
        {ev && (
          <>
            <Text style={s.h2}>
              {L.judge} · {ev.judge} · {ev.verdict} {ev.overall}/100
            </Text>
            <Text style={{ marginBottom: 6 }}>{clean(ev.summary, 1500)}</Text>
            {ev.criteria.map((c) => (
              <Text key={c.id} style={{ marginBottom: 2 }}>
                <Text style={{ fontFamily: 'Helvetica-Bold' }}>{CRITERIA.find((x) => x.id === c.id)?.label ?? c.id} {c.score}/5: </Text>
                {clean(c.rationale, 400)}
              </Text>
            ))}
            {ev.failureModes.length > 0 && <Text style={{ marginTop: 4 }}>{L.failureModes}: {ev.failureModes.map((f) => `${f.label} (${f.severity})`).join(', ')}</Text>}
          </>
        )}
        {(session.insights ?? []).map((i) => (
          <View key={i.id}>
            <Text style={s.h2}>{i.kind}</Text>
            <Text>{clean(i.markdown.replace(/[#*`]/g, ''), 5000)}</Text>
          </View>
        ))}
        <Text style={s.h2}>{L.conversation}</Text>
        <Events events={session.events} />
        <View style={s.footer} fixed>
          <Text>AI Agent Session Analyzer</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

/** Built-in PDF fonts only cover Latin-1, so translated labels are used only when they fit; otherwise English. */
const renderable = (v: unknown) => typeof v === 'string' && /^[\x20-\x7e\xa0-\xff]*$/.test(v);

export async function renderSessionPdf(session: Session, m: SessionMetrics, labels?: Partial<HtmlLabels>): Promise<Blob> {
  const L = { ...HTML_LABELS } as HtmlLabels;
  if (labels && Object.values(labels).every(renderable)) Object.assign(L, labels);
  return pdf(<Report session={session} m={m} L={L} />).toBlob();
}
