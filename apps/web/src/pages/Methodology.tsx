import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CRITERIA, FAILURE_MODES } from '@asa/core';
import { Card, CardBody, CardHeader, PageHeader, Badge, Callout } from '@/components/ui/primitives';
import { useLabels } from '@/components/bits';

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
];

const METRICS: [string, string][] = [
  ['Duration / active time', 'Wall-clock from first to last event; active time removes idle gaps over 5 minutes.'],
  ['Tokens & cache hit ratio', 'Uncached input + cache read + cache write + output per model call. Cache hit = cache read ÷ all input-side tokens.'],
  ['Cost', 'Reported by the agent when available (Pi, OpenCode, Copilot); otherwise tokens × the editable price table.'],
  ['Tool error / denial rate', 'Failed tool results (incl. non-zero exit codes) and permission denials ÷ tool calls.'],
  ['Loops', 'The same tool with the same arguments ≥ 3 times.'],
  ['Retry chains', 'A failed call immediately followed by another call of the same tool.'],
  ['Read-before-edit', 'Share of edits whose file was read, searched or edited earlier.'],
  ['Edit churn', 'Edits per file — many edits to one file indicate trial-and-error.'],
  ['Verified after last edit', 'Whether a test or build command ran after the final edit.'],
  ['Corrections', 'Follow-ups starting with "no", "stop", "undo", "actually", "that\'s wrong"…'],
  ['Interruptions', 'Explicit user interrupts or aborted turns.'],
];

export default function MethodologyPage() {
  const { t } = useTranslation();
  const L = useLabels();
  const steps: [string, string][] = [
    [t('methodology.p1'), t('methodology.p1d')],
    [t('methodology.p2'), t('methodology.p2d')],
    [t('methodology.p3'), t('methodology.p3d')],
    [t('methodology.p4'), t('methodology.p4d')],
  ];
  return (
    <div className="max-w-5xl">
      <PageHeader title={t('methodology.title')} description={t('methodology.desc')} />
      <Card>
        <CardHeader title={t('methodology.pipeline')} />
        <CardBody>
          <ol className="grid gap-3 text-sm md:grid-cols-4">
            {steps.map(([title, d], i) => (
              <li key={title} className="rounded-ui border border-border p-3.5">
                <div className="mb-1.5 flex items-center gap-2 font-semibold">
                  <span className="flex size-5 items-center justify-center rounded-full bg-foreground text-[11px] text-background">{i + 1}</span>
                  {title}
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">{d}</p>
              </li>
            ))}
          </ol>
        </CardBody>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('methodology.metrics')} />
          <CardBody>
            <dl className="space-y-2.5 text-sm" dir="ltr">
              {METRICS.map(([k, v]) => (
                <div key={k} className="text-start">
                  <dt className="font-medium">{k}</dt>
                  <dd className="text-xs text-muted-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t('methodology.score')} description={t('methodology.scoreDesc')} />
          <CardBody className="space-y-3 text-sm">
            {(['reliability', 'efficiency', 'process', 'autonomy'] as const).map((k) => (
              <div key={k}>
                <div className="font-medium">{L.score(k)}</div>
                <p className="text-xs text-muted-foreground">{t(`metrics.scoreHelp.${k}`)}</p>
              </div>
            ))}
            <Callout tone="neutral">
              <span className="text-xs">{t('methodology.scoreNote')}</span>
            </Callout>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title={t('methodology.rubric')} description={t('methodology.rubricDesc')} />
        <CardBody className="grid gap-6 md:grid-cols-2">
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
          <div>
            <div className="mb-2 text-sm font-medium">{t('methodology.taxonomy')}</div>
            <div className="flex flex-wrap gap-1.5">
              {FAILURE_MODES.map((f) => (
                <Badge key={f} variant="outline" className="ltr font-mono">
                  {f}
                </Badge>
              ))}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{t('methodology.taxonomyNote')}</p>
          </div>
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader title={t('methodology.research')} />
        <CardBody>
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
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader title={t('methodology.standards')} />
        <CardBody>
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
        </CardBody>
      </Card>
    </div>
  );
}
