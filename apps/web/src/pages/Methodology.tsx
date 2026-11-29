import { ExternalLink } from 'lucide-react';
import { CRITERIA, FAILURE_MODES } from '@asa/core';
import { Card, CardBody, CardHeader, PageHeader, Badge } from '@/components/ui/primitives';
import { SCORE_HELP } from '@/components/session/MetricsView';

const PAPERS = [
  { id: '2505.08638', title: 'TRAIL: Trace Reasoning and Agentic Issue Localization', use: 'Error taxonomy for agent traces (reasoning, planning, execution errors). Informs the failure-mode labels and evidence-cited judging.' },
  { id: '2603.24631', title: 'TRAJEVAL: decomposing coding-agent trajectories into search / read / edit stages', use: 'Stage mix and read-before-edit metrics; the finding that recall predicts success motivates rewarding reading before editing.' },
  { id: '2511.05459', title: 'SWE-Compass: Towards Unified Evaluation of Agentic Coding Abilities', use: 'LLM-as-judge root-cause analysis of failed trajectories, which informs failure-mode buckets such as comprehension and implementation errors.' },
  { id: '2512.18470', title: 'SWE-EVO: Benchmarking Coding Agents in Long-Horizon Software Evolution', use: 'Primary failure labels such as "stuck in loop" and "gave up prematurely"; also the loop detector.' },
  { id: '2405.15793', title: 'SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering', use: 'Automated analysis of unresolved trajectories; tool / interface misuse as a failure class.' },
  { id: '2509.16941', title: 'SWE-Bench Pro: Can AI Agents Solve Long-Horizon Software Engineering Tasks?', use: 'LLM-judge failure bucketing with reported agreement with human labels, which supports using a judge for triage.' },
];

const STANDARDS = [
  { name: 'OpenTelemetry GenAI semantic conventions', url: 'https://opentelemetry.io/docs/specs/semconv/gen-ai/', use: 'Span tree (invoke_agent → chat → execute_tool) and gen_ai.usage.* attributes; the OTLP export opens in Phoenix, MLflow and Langfuse.' },
  { name: 'Agent Client Protocol (ACP)', url: 'https://agentclientprotocol.com/protocol/tool-calls', use: 'Content vocabulary (agent message / thought chunks, tool_call + tool_call_update, plan) and the ToolKind enum (read, edit, execute, search, fetch, think…). The local bridge speaks ACP.' },
  { name: 'OpenInference span kinds', url: 'https://github.com/Arize-ai/openinference', use: 'AGENT / LLM / TOOL / CHAIN kinds added to exported spans so Arize Phoenix renders them natively.' },
  { name: 'Agent Skills (SKILL.md)', url: 'https://agentskills.io', use: 'Format of the bundled analysis skills and of recommended skills.' },
];

const METRICS: [string, string][] = [
  ['Duration / active time', 'Wall-clock from first to last event. Active time removes idle gaps longer than 5 minutes.'],
  ['Tokens & cache hit ratio', 'Sum over model calls of uncached input, cache read, cache write and output. Cache hit = cache read ÷ all input-side tokens.'],
  ['Cost', 'Uses the cost the agent reported (Pi, OpenCode, Copilot) when available. Otherwise tokens × the editable list-price table.'],
  ['Tool error / denial rate', 'Failed tool results, including non-zero exit codes, and permission denials ÷ tool calls.'],
  ['Loops', 'The same tool with the same arguments, 3 or more times. A consecutive repeat also counts towards "max repeat".'],
  ['Retry chains', 'A failed call immediately followed by another call of the same tool.'],
  ['Read-before-edit', 'Share of file edits whose file was read, searched or edited earlier in the session.'],
  ['Edit churn', 'Edits per file. Many edits to one file usually mean trial-and-error.'],
  ['Verified after last edit', 'Whether a test or build command ran after the final edit.'],
  ['Corrections', 'User follow-ups that start with "no", "stop", "undo", "actually", "that\'s wrong", and similar.'],
  ['Interruptions', 'Explicit user interrupts or aborted turns recorded by the agent.'],
];

export default function MethodologyPage() {
  return (
    <div className="max-w-5xl">
      <PageHeader title="Methodology" description="How sessions are normalised, measured and judged, and the research behind it." />
      <Card>
        <CardHeader title="Pipeline" />
        <CardBody>
          <ol className="grid gap-3 text-sm md:grid-cols-4">
            {[
              ['Read', "Files are read from the folders you granted. OpenCode's SQLite + WAL is merged in-browser."],
              ['Normalise', 'Per-agent adapters map each format to one event model: ACP vocabulary, OTel GenAI span tree.'],
              ['Measure', 'Deterministic metrics and four heuristic sub-scores are computed locally, with no AI involved.'],
              ['Judge (optional)', 'Your local agent, or an API key, applies the rubric below and cites event ids as evidence.'],
            ].map(([t, d], i) => (
              <li key={t} className="rounded-xl border border-border p-3">
                <div className="mb-1 flex items-center gap-2 font-semibold">
                  <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">{i + 1}</span>
                  {t}
                </div>
                <p className="text-xs text-muted-foreground">{d}</p>
              </li>
            ))}
          </ol>
        </CardBody>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Deterministic metrics" />
          <CardBody>
            <dl className="space-y-2 text-sm">
              {METRICS.map(([k, v]) => (
                <div key={k}>
                  <dt className="font-medium">{k}</dt>
                  <dd className="text-xs text-muted-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Quality score (0–100)" description="Weighted mean of four sub-scores. Weights are adjustable in Settings." />
          <CardBody className="space-y-3 text-sm">
            {Object.entries(SCORE_HELP).map(([k, v]) => (
              <div key={k}>
                <div className="font-medium capitalize">{k}</div>
                <p className="text-xs text-muted-foreground">{v}</p>
              </div>
            ))}
            <p className="rounded-lg bg-muted p-2.5 text-xs text-muted-foreground">These heuristics flag sessions worth a closer look, but they are not ground truth. The LLM judge and your own review decide whether the task actually succeeded.</p>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="LLM-as-a-judge rubric" description="Used by the asa-session-judge skill, the local bridge and API-key runs" />
        <CardBody className="grid gap-4 md:grid-cols-2">
          <ul className="space-y-2 text-sm">
            {CRITERIA.map((c) => (
              <li key={c.id}>
                <span className="font-medium">{c.label}</span> <span className="font-mono text-[11px] text-muted-foreground">({c.id}, 1–5)</span>
                <p className="text-xs text-muted-foreground">{c.desc}</p>
              </li>
            ))}
          </ul>
          <div>
            <div className="mb-2 text-sm font-medium">Failure-mode taxonomy</div>
            <div className="flex flex-wrap gap-1.5">
              {FAILURE_MODES.map((f) => (
                <Badge key={f} variant="outline" className="font-mono">
                  {f}
                </Badge>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">The judge must cite event ids for every rationale and failure mode, and must answer "unknown" when the outcome cannot be determined from the transcript. This keeps verdicts auditable.</p>
          </div>
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader title="Research" />
        <CardBody>
          <ul className="space-y-3">
            {PAPERS.map((p) => (
              <li key={p.id} className="text-sm">
                <a href={`https://arxiv.org/abs/${p.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  {p.title} <ExternalLink className="size-3" />
                </a>
                <span className="ml-2 font-mono text-[11px] text-muted-foreground">arXiv:{p.id}</span>
                <p className="text-xs text-muted-foreground">{p.use}</p>
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader title="Standards & prior art" />
        <CardBody>
          <ul className="space-y-3">
            {STANDARDS.map((p) => (
              <li key={p.name} className="text-sm">
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  {p.name} <ExternalLink className="size-3" />
                </a>
                <p className="text-xs text-muted-foreground">{p.use}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            The format mappings draw on open-source parsers such as{' '}
            <a className="text-primary hover:underline" href="https://github.com/qoop-si/agentparse" target="_blank" rel="noopener noreferrer">agentparse</a>,{' '}
            <a className="text-primary hover:underline" href="https://github.com/naveengovind/atrace" target="_blank" rel="noopener noreferrer">atrace</a> and{' '}
            <a className="text-primary hover:underline" href="https://pypi.org/project/agent-session-otel/" target="_blank" rel="noopener noreferrer">agent-session-otel</a>. Vendor formats are undocumented and change between releases, so each adapter is version-tolerant.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
