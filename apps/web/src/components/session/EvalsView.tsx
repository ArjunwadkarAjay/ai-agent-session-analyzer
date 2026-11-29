import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Gavel, Loader2, KeyRound, Terminal, Sparkles, FileText, Wand2 } from 'lucide-react';
import { CRITERIA, type Session, type EvalResult } from '@asa/core';
import { Button, Card, CardBody, CardHeader, Badge, EmptyState, Progress } from '@/components/ui/primitives';
import { ScoreRing, scoreTone } from '@/components/bits';
import { Markdown } from '@/components/content';
import { useStore } from '@/lib/store';
import { judgeSession, summarizeSession, optimizeSession } from '@/lib/llm';

function EvidenceLinks({ ids, onOpen }: { ids?: string[]; onOpen: (id: string) => void }) {
  if (!ids?.length) return null;
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1">
      {ids.slice(0, 4).map((id) => (
        <button key={id} onClick={() => onOpen(id.replace(/^#/, ''))} className="cursor-pointer rounded bg-muted px-1 font-mono text-[10px] text-primary hover:underline">
          #{id.replace(/^#/, '').slice(-8)}
        </button>
      ))}
    </span>
  );
}

export function EvalCard({ ev, onOpen }: { ev: EvalResult; onOpen: (id: string) => void }) {
  const label = (id: string) => CRITERIA.find((c) => c.id === id)?.label ?? id;
  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Gavel className="size-4 text-muted-foreground" /> {ev.judge}
          </span>
        }
        description={new Date(ev.createdAt).toLocaleString()}
        action={
          <div className="flex items-center gap-2">
            <Badge variant={ev.verdict === 'success' ? 'good' : ev.verdict === 'failure' ? 'critical' : 'warning'}>{ev.verdict}</Badge>
            <ScoreRing value={ev.overall} size={40} label="judge score" />
          </div>
        }
      />
      <CardBody className="space-y-4">
        <Markdown>{ev.summary}</Markdown>
        <div className="grid gap-3 sm:grid-cols-2">
          {ev.criteria.map((c) => (
            <div key={c.id} className="rounded-lg border border-border p-2.5">
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="font-medium">{label(c.id)}</span>
                <span className="font-semibold tabular-nums">{c.score}/5</span>
              </div>
              <Progress value={(c.score / 5) * 100} tone={scoreTone((c.score - 1) * 25)} />
              <p className="mt-1.5 text-xs text-muted-foreground">
                {c.rationale}
                <EvidenceLinks ids={c.evidence} onOpen={onOpen} />
              </p>
            </div>
          ))}
        </div>
        {ev.failureModes.length > 0 && (
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Failure modes</div>
            <div className="flex flex-wrap gap-2">
              {ev.failureModes.map((f, i) => (
                <div key={i} className="rounded-lg border border-border px-2.5 py-1.5 text-xs">
                  <Badge variant={f.severity === 'high' ? 'critical' : f.severity === 'medium' ? 'warning' : 'outline'}>{f.severity}</Badge> <span className="font-mono">{f.label}</span>
                  {f.note && <span className="text-muted-foreground"> · {f.note}</span>}
                  <EvidenceLinks ids={f.evidence} onOpen={onOpen} />
                </div>
              ))}
            </div>
          </div>
        )}
        {ev.suggestions?.length ? (
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Suggestions</div>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {ev.suggestions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

export function EvalsView({ session, onOpen }: { session: Session; onOpen: (id: string) => void }) {
  const nav = useNavigate();
  const apiKey = useStore((s) => s.apiKey);
  const [busy, setBusy] = React.useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const ev = await judgeSession(session);
      useStore.getState().addEval(session.id, ev);
      toast.success(`Judge verdict: ${ev.verdict} (${ev.overall}/100)`);
    } catch (e: any) {
      toast.error('Evaluation failed', { description: e.message });
    } finally {
      setBusy(false);
    }
  };
  const evals = [...(session.evals ?? [])].reverse();
  return (
    <div className="scroll-thin h-full overflow-y-auto p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">LLM-as-a-judge</h3>
          <p className="max-w-2xl text-xs text-muted-foreground">Scores 7 criteria from 1 to 5, gives a verdict, and labels failure modes using a taxonomy based on TRAIL, SWE-Compass and SWE-EVO. Every rationale cites event ids that you can click to jump to the evidence.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => nav(`/lab?job=judge&ids=${encodeURIComponent(session.id)}`)}>
            <Terminal /> Judge with my local agent
          </Button>
          <Button size="sm" onClick={run} disabled={busy || !apiKey} title={apiKey ? '' : 'Add an API key in Agent Lab'}>
            {busy ? <Loader2 className="animate-spin" /> : <KeyRound />} Judge with API key
          </Button>
        </div>
      </div>
      {evals.length ? (
        <div className="space-y-4">
          {evals.map((e) => (
            <EvalCard key={e.id} ev={e} onOpen={onOpen} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Gavel />}
          title="Not evaluated yet"
          description={apiKey ? 'Run the judge with your API key, or send the job to Claude Code, Codex or another CLI through the Agent Lab.' : 'Connect your local coding agent in the Agent Lab (no API key needed), or add an API key there to judge directly from the browser.'}
          action={
            <Button size="sm" onClick={() => nav(`/lab?job=judge&ids=${encodeURIComponent(session.id)}`)}>
              <Terminal /> Open Agent Lab
            </Button>
          }
        />
      )}
    </div>
  );
}

export function InsightsView({ session }: { session: Session }) {
  const nav = useNavigate();
  const apiKey = useStore((s) => s.apiKey);
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (kind: 'summary' | 'optimize') => {
    setBusy(kind);
    try {
      const r = kind === 'summary' ? await summarizeSession(session) : await optimizeSession(session);
      useStore.getState().addInsight(session.id, { id: `ins_${Date.now()}`, createdAt: Date.now(), source: `${useStore.getState().settings.provider}:${r.model}`, kind: kind === 'summary' ? 'Summary' : 'Optimization', markdown: r.markdown });
    } catch (e: any) {
      toast.error('Request failed', { description: e.message });
    } finally {
      setBusy(null);
    }
  };
  const items = [...(session.insights ?? [])].reverse();
  return (
    <div className="scroll-thin h-full overflow-y-auto p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">AI insights</h3>
          <p className="text-xs text-muted-foreground">Summaries and optimisation advice covering prompting, CLAUDE.md/AGENTS.md rules, tooling, and skills to create.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => nav(`/lab?job=optimize&ids=${encodeURIComponent(session.id)}`)}>
            <Terminal /> Via local agent
          </Button>
          <Button variant="outline" size="sm" onClick={() => run('summary')} disabled={!apiKey || !!busy}>
            {busy === 'summary' ? <Loader2 className="animate-spin" /> : <FileText />} Summarize
          </Button>
          <Button size="sm" onClick={() => run('optimize')} disabled={!apiKey || !!busy}>
            {busy === 'optimize' ? <Loader2 className="animate-spin" /> : <Wand2 />} Suggest optimizations
          </Button>
        </div>
      </div>
      {items.length ? (
        <div className="space-y-4">
          {items.map((i) => (
            <Card key={i.id}>
              <CardHeader title={i.kind} description={`${i.source} · ${new Date(i.createdAt).toLocaleString()}`} />
              <CardBody>
                <Markdown>{i.markdown}</Markdown>
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState icon={<Sparkles />} title="No insights yet" description="Generate a summary or optimisation report with your API key, or run it with your local agent from the Agent Lab." />
      )}
    </div>
  );
}
