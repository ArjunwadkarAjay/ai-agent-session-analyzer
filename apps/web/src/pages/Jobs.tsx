import * as React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Circle, ListChecks, XCircle } from 'lucide-react';
import { loadJobs, cancelBridgeJob, retryJob, type JobRecord } from '@/lib/jobs';
import { Badge, Button, Card, CardBody, EmptyState, PageHeader } from '@/components/ui/primitives';
import { Tip } from '@/components/ui/overlay';
import { useStore } from '@/lib/store';
import { useConnection } from '@/lib/connection';
import { useFormat } from '@/i18n';

function StatusIcon({ state }: { state: JobRecord['state'] }) {
  if (state === 'done') return <CheckCircle2 className="size-4 text-good" />;
  if (state === 'error') return <AlertTriangle className="size-4 text-critical" />;
  if (state === 'cancelled') return <XCircle className="size-4 text-muted-foreground" />;
  return <Circle className="size-4 text-muted-foreground" />;
}

function IncompleteJobAction({ job, onRetry }: { job: JobRecord; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1">
      <Tip content={job.message || t(`lab.states.${job.state}`, { defaultValue: job.state })}>
          <span tabIndex={0} className="inline-flex rounded-ui-sm p-1 text-critical" aria-label={t('lab.jobFailed')}>
          <AlertTriangle className="size-4" />
        </span>
      </Tip>
      <Button size="xs" variant="ghost" onClick={onRetry}>{t('common.retry')}</Button>
    </span>
  );
}

export default function JobsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const [jobs, setJobs] = React.useState<JobRecord[]>([]);
  const sessions = useStore((s) => s.sessions);
  const redact = useStore((s) => s.settings.redact);
  const bridgeAgent = useConnection((s) => s.agent);

  const refresh = React.useCallback(() => {
    void loadJobs().then(setJobs);
  }, []);

  React.useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 1000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  return (
    <div className="max-w-4xl">
      <PageHeader title={t('nav.jobs')} description={t('lab.historyDesc')} actions={<Link to="/lab"><Button size="sm">{t('nav.lab')}</Button></Link>} />
      <Card>
        <CardBody className="p-0">
          {jobs.length ? (
            <ul className="divide-y divide-border">
              {jobs.map((job) => {
                const active = job.state === 'waiting' || job.state === 'running';
                return (
                  <li key={job.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                    <StatusIcon state={job.state} />
                    <span className="font-medium">{t(`lab.jobs.${job.type}`)}</span>
                    <Badge variant="outline">{job.runner}</Badge>
                    <span className="min-w-32 flex-1 text-xs text-muted-foreground">
                      {t(`lab.states.${job.state}`, { defaultValue: job.state })}
                      {' · '}
                      {t('common.sessionsCount', { count: job.sessionIds.length })}
                      {job.agent ? ` · ${job.agent}` : ''}
                      {job.message ? ` · ${job.message}` : ''}
                    </span>
                    <span className="text-xs text-muted-foreground">{f.relative(job.createdAt)}</span>
                    {active && job.runner === 'bridge' && <Button size="xs" variant="ghost" onClick={() => void cancelBridgeJob(job.id).then(refresh)}>{t('common.cancel')}</Button>}
                    {job.state === 'done' ? (
                      <Link to={`/lab?open=${encodeURIComponent(job.id)}`}><Button size="xs" variant="ghost">{t('common.open')}</Button></Link>
                    ) : (
                      <IncompleteJobAction
                        job={job}
                        onRetry={() => {
                          const selected = job.sessionIds.map((id) => sessions[id]).filter(Boolean);
                          void retryJob(job, selected, job.agent || bridgeAgent, redact).then(refresh).catch((e: any) => toast.error(t('lab.failed'), { description: e.message }));
                        }}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon={<ListChecks />} title={t('lab.noJobs')} description={t('lab.historyDesc')} action={<Link to="/lab"><Button size="sm">{t('nav.lab')}</Button></Link>} />
          )}
        </CardBody>
      </Card>
    </div>
  );
}
