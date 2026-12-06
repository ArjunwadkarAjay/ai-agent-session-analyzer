import * as React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, ChevronDown, FolderInput, Shuffle, Gauge, Gavel, ArrowDownWideNarrow, SearchCheck, Wand2, Plus, Minus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CRITERIA, FAILURE_MODES } from '@asa/core';
import { Card, CardBody, PageHeader, Badge, Progress } from '@/components/ui/primitives';
import { useLabels, scoreTone } from '@/components/bits';
import { useStore } from '@/lib/store';
import { cn } from '@/lib/utils';

// Reference material (paper titles, metric definitions) is kept in English as technical source text.
const PAPERS = [
  { id: '2505.08638', title: 'TRAIL: Trace Reasoning and Agentic Issue Localization', use: 'Error taxonomy for agent traces; informs failure-mode labels and evidence-cited judging.' },
  { id: '2603.24631', title: 'TRAJEVAL: decomposing coding-agent trajectories into search / read / edit stages', use: 'Stage mix and read-before-edit metrics; recall (not precision) predicts success.' },
  { id: '2511.05459', title: 'SWE-Compass: Towards Unified Evaluation of Agentic Coding Abilities', use: 'LLM-as-judge root-cause analysis of failed trajectories.' },
  { id: '2512.18470', title: 'SWE-EVO: Benchmarking Coding Agents in Long-Horizon Software Evolution', use: 'Failure labels such as "stuck in loop" and "gave up prematurely"; the loop detector.' },
  { id: '2405.15793', title: 'SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering', use: 'Automated analysis of unresolved trajectories; tool / interface misuse as a failure class.' },
  { id: '2509.16941', title: 'SWE-Bench Pro: Can AI Agents Solve Long-Horizon Software Engineering Tasks?', use: 'LLM-judge failure bucketing with reported agreement with human labels.' },
];

const STANDARDS = [
  { name: 'OpenTelemetry GenAI semantic conventions', url: 'https://opentelemetry.io/docs/specs/semconv/gen-ai/', use: 'Span tree (invoke_agent → chat → execute_tool) and gen_ai.usage.* attributes; OTLP export opens in Phoenix, MLflow and Langfuse.' },
  { name: 'Agent Client Protocol (ACP)', url: 'https://agentclientprotocol.com/protocol/tool-calls', use: 'Content vocabulary and the ToolKind enum (read, edit, execute, search, fetch, think…). The local bridge speaks ACP.' },
  { name: 'OpenInference span kinds', url: 'https://github.com/Arize-ai/openinference', use: 'AGENT / LLM / TOOL / CHAIN kinds on exported spans for Arize Phoenix.' },
  { name: 'Agent Skills (SKILL.md)', url: 'https://agentskills.io', use: 'Format of the bundled and recommended skills.' },
  { name: 'LiteLLM model prices', url: 'https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json', use: 'Per-model token prices used for cost estimates, fetched on every app load.' },
];

const METRICS: [string, string][] = [
  ['Duration / active time', 'Wall-clock from first to last event; active time removes idle gaps over 5 minutes.'],
  ['Tokens & cache hit ratio', 'Uncached input + cache read + cache write + output per model call. Cache hit = cache read ÷ all input-side tokens.'],
  ['Cost', "Reported by the agent when available (Pi, OpenCode, Copilot); otherwise tokens × LiteLLM's list price for the model."],
  ['Tool error / denial rate', 'Failed tool results (incl. non-zero exit codes) and permission denials ÷ tool calls.'],
  ['Loops', 'The same tool with the same arguments ≥ 3 times.'],
  ['Retry chains', 'A failed call immediately followed by another call of the same tool.'],
  ['Read-before-edit', 'Share of edits whose file was read, searched or edited earlier.'],
  ['Edit churn', 'Edits per file — many edits to one file indicate trial-and-error.'],
  ['Verified after last edit', 'Whether a test or build command ran after the final edit.'],
  ['Corrections', 'Follow-ups starting with "no", "stop", "undo", "actually", "that\'s wrong"…'],
  ['Interruptions', 'Explicit user interrupts or aborted turns.'],
];

type ScoreKey = 'reliability' | 'efficiency' | 'process' | 'autonomy';
/** Mirrors the formula in packages/core/src/metrics.ts. `+` rules add points, the rest subtract. */
const RULES: Record<ScoreKey, { base: number; rules: { id: string; plus?: boolean }[] }> = {
  reliability: { base: 100, rules: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }, { id: 'r4' }] },
  efficiency: { base: 85, rules: [{ id: 'e1', plus: true }, { id: 'e2' }, { id: 'e3' }, { id: 'e4' }, { id: 'e5' }] },
  process: { base: 30, rules: [{ id: 'p1', plus: true }, { id: 'p2', plus: true }, { id: 'p3', plus: true }, { id: 'p4' }] },
  autonomy: { base: 100, rules: [{ id: 'a1' }, { id: 'a2' }, { id: 'a3' }] },
};

/** A minimal disclosure row; closed by default to keep the page short. */
function Section({ title, hint, children, defaultOpen = false, id }: { title: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; id?: string }) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <div className="border-b border-border last:border-b-0" id={id}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-start transition-colors hover:bg-muted/40">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{title}</span>
          {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
        </span>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200', open && 'rotate-180')} />
      </button>
      <div className={cn('grid transition-[grid-template-rows] duration-200 ease-out', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
        <div className="overflow-hidden">{open && <div className="px-4 pb-4">{children}</div>}</div>
      </div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 mt-10 text-xs font-semibold uppercase tracking-wide text-muted-foreground first:mt-0">{children}</h2>;
}

export default function MethodologyPage() {
  const { t } = useTranslation();
  const L = useLabels();
  const weights = useStore((s) => s.settings.weights);
  const wsum = weights.reliability + weights.efficiency + weights.process + weights.autonomy || 1;
  const pipeline = [
    { icon: FolderInput, title: t('methodology.p1'), d: t('methodology.p1d') },
    { icon: Shuffle, title: t('methodology.p2'), d: t('methodology.p2d') },
    { icon: Gauge, title: t('methodology.p3'), d: t('methodology.p3d') },
    { icon: Gavel, title: t('methodology.p4'), d: t('methodology.p4d') },
  ];
  const guide = [
    { icon: ArrowDownWideNarrow, title: t('methodology.g1'), d: t('methodology.g1d'), to: '/sessions' },
    { icon: Gauge, title: t('methodology.g2'), d: t('methodology.g2d') },
    { icon: SearchCheck, title: t('methodology.g3'), d: t('methodology.g3d'), to: '/lab' },
    { icon: Wand2, title: t('methodology.g4'), d: t('methodology.g4d'), to: '/lab?job=recommend-skills' },
  ];
  const bands = [
    { range: '75–100', label: t('methodology.bandGood'), v: 90 },
    { range: '50–74', label: t('methodology.bandOk'), v: 60 },
    { range: '0–49', label: t('methodology.bandBad'), v: 30 },
  ];

  return (
    <div className="max-w-4xl">
      <PageHeader title={t('methodology.title')} description={t('methodology.desc')} />

      <SectionLabel>{t('methodology.howTitle')}</SectionLabel>
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {pipeline.map((s, i) => (
          <li key={i} className="relative rounded-ui border border-border bg-card p-3.5">
            <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
              <span className="flex size-6 items-center justify-center rounded-full bg-foreground text-[11px] text-background">{i + 1}</span>
              {s.title}
              <s.icon className="ms-auto size-4 text-muted-foreground" />
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{s.d}</p>
          </li>
        ))}
      </ol>

      <SectionLabel>{t('methodology.scoreTitle')}</SectionLabel>
      <Card>
        <CardBody className="space-y-4 pt-4">
          <p className="text-sm leading-relaxed">{t('methodology.scoreIntro')}</p>
          {/* weighted average, drawn as one stacked bar */}
          <div>
            <div className="flex h-8 overflow-hidden rounded-ui-sm border border-border text-[11px] font-medium" aria-label={t('methodology.weightsLabel')}>
              {(Object.keys(RULES) as ScoreKey[]).map((k, i) => (
                <div key={k} className={cn('flex min-w-0 items-center justify-center truncate px-1', ['bg-foreground text-background', 'bg-foreground/70 text-background', 'bg-foreground/40 text-foreground', 'bg-foreground/15 text-foreground'][i])} style={{ width: `${(weights[k] / wsum) * 100}%` }}>
                  {L.score(k)} {Math.round((weights[k] / wsum) * 100)}%
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {t('methodology.weightsLabel')} ·{' '}
              <Link to="/settings" className="font-medium text-foreground underline underline-offset-2">
                {t('methodology.changeWeights')}
              </Link>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {bands.map((b) => (
              <span key={b.range} className="inline-flex items-center gap-2 rounded-full border border-border px-2.5 py-1 text-xs">
                <span className={cn('size-2 rounded-full', { good: 'bg-good', warning: 'bg-warning', critical: 'bg-critical' }[scoreTone(b.v)])} />
                <span className="font-semibold tabular-nums">{b.range}</span> {b.label}
              </span>
            ))}
          </div>
        </CardBody>
        <div className="border-t border-border">
          {(Object.keys(RULES) as ScoreKey[]).map((k) => (
            <Section key={k} title={L.score(k)} hint={t(`metrics.scoreHelp.${k}`)}>
              <div className="mb-2 flex items-center gap-2 text-xs">
                <Badge variant="outline">{t('methodology.startsAt', { n: RULES[k].base })}</Badge>
                <Progress value={RULES[k].base} className="max-w-40" tone="primary" />
              </div>
              <ul className="space-y-1.5">
                {RULES[k].rules.map((r) => (
                  <li key={r.id} className="flex items-start gap-2 text-sm">
                    <span className={cn('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full', r.plus ? 'bg-good/15 text-good' : 'bg-critical/15 text-critical')}>{r.plus ? <Plus className="size-3" /> : <Minus className="size-3" />}</span>
                    {t(`methodology.rules.${k}.${r.id}`)}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">{t('methodology.clamp')}</p>
            </Section>
          ))}
        </div>
      </Card>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t('methodology.scoreNote')}</p>

      <SectionLabel>{t('methodology.guideTitle')}</SectionLabel>
      <ol className="space-y-2">
        {guide.map((g, i) => {
          const body = (
            <>
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <g.icon className="size-4 text-muted-foreground" /> {g.title}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{g.d}</span>
              </span>
            </>
          );
          return (
            <li key={i}>
              {g.to ? (
                <Link to={g.to} className="flex items-start gap-3 rounded-ui border border-border bg-card p-3.5 transition-colors hover:border-border-strong hover:bg-muted/40">
                  {body}
                </Link>
              ) : (
                <div className="flex items-start gap-3 rounded-ui border border-border bg-card p-3.5">{body}</div>
              )}
            </li>
          );
        })}
      </ol>

      <SectionLabel>{t('methodology.detailsTitle')}</SectionLabel>
      <Card className="overflow-hidden">
        <Section title={t('methodology.metrics')} hint={t('methodology.metricsHint')}>
          <dl className="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2" dir="ltr">
            {METRICS.map(([k, v]) => (
              <div key={k} className="text-start">
                <dt className="font-medium">{k}</dt>
                <dd className="text-xs text-muted-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        </Section>
        <Section title={t('methodology.rubric')} hint={t('methodology.rubricDesc')}>
          <ul className="space-y-2.5 text-sm">
            {CRITERIA.map((c) => (
              <li key={c.id}>
                <span className="font-medium">{L.criterion(c.id)}</span> <span className="ltr font-mono text-[11px] text-muted-foreground">({c.id}, 1–5)</span>
                <p className="text-xs text-muted-foreground" dir="ltr">
                  {c.desc}
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-4 mb-2 text-sm font-medium">{t('methodology.taxonomy')}</div>
          <div className="flex flex-wrap gap-1.5">
            {FAILURE_MODES.map((f) => (
              <Badge key={f} variant="outline" className="ltr font-mono">
                {f}
              </Badge>
            ))}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{t('methodology.taxonomyNote')}</p>
        </Section>
        <Section title={t('methodology.research')} hint={t('methodology.researchHint')}>
          <ul className="space-y-3" dir="ltr">
            {PAPERS.map((p) => (
              <li key={p.id} className="text-start text-sm">
                <a href={`https://arxiv.org/abs/${p.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium underline decoration-border-strong underline-offset-4 hover:decoration-current">
                  {p.title} <ExternalLink className="size-3" />
                </a>
                <span className="ms-2 font-mono text-[11px] text-muted-foreground">arXiv:{p.id}</span>
                <p className="text-xs text-muted-foreground">{p.use}</p>
              </li>
            ))}
          </ul>
        </Section>
        <Section title={t('methodology.standards')} hint={t('methodology.standardsHint')}>
          <ul className="space-y-3" dir="ltr">
            {STANDARDS.map((p) => (
              <li key={p.name} className="text-start text-sm">
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium underline decoration-border-strong underline-offset-4 hover:decoration-current">
                  {p.name} <ExternalLink className="size-3" />
                </a>
                <p className="text-xs text-muted-foreground">{p.use}</p>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">{t('methodology.priorArt')}</p>
        </Section>
      </Card>
    </div>
  );
}
