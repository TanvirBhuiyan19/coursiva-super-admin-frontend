import { Card, Empty, Kpi } from '@/components/ui';
import { formatValue } from '../format';
import { useT } from '../i18n';
import type { MonitoringPanel } from '../types';
import { ChartCard, Grid, PanelBody } from './Panel';
import { labelOf, useSectionPanels, valueOf } from '../lib';
import { DataTable } from './Table';
import { K, U } from '../keys';

const STATS = ['jobs.stat_rate', 'jobs.stat_failed', 'jobs.stat_retries', 'jobs.queue_now', 'jobs.failures', 'jobs.slowest'];
const CHARTS = ['jobs.outcomes', 'jobs.by_queue', 'jobs.by_type', 'jobs.p95', 'jobs.queue_depth', 'jobs.provisioning', 'jobs.mail'];

const sumStatus = (p: MonitoringPanel | undefined, status: string) =>
  p?.series.filter((s) => labelOf(s.labels, K.status) === status).reduce((a, s) => a + (s.values[0] ?? 0), 0) ?? null;

export function Jobs() {
  const t = useT();
  const stats = useSectionPanels(STATS);
  const charts = useSectionPanels(CHARTS);
  const panel = (id: string) => stats.data?.panels.find((p) => p.id === id);
  const shown = (id: string, v: number | null, unit: string) =>
    stats.isPending ? '…' : panel(id)?.status === 'ok' ? formatValue(v, unit) : '—';
  const queueNow = panel('jobs.queue_now');
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="grid-kpi">
        <Kpi label={t('jobs.rate')} value={shown('jobs.stat_rate', valueOf(panel('jobs.stat_rate')), 'ops')} />
        <Kpi label={t('jobs.failed')} value={shown('jobs.stat_failed', valueOf(panel('jobs.stat_failed')), 'short')} />
        <Kpi label={t('jobs.retries')} value={shown('jobs.stat_retries', valueOf(panel('jobs.stat_retries')), 'short')} />
        <Kpi label={t('jobs.queued')} value={shown('jobs.queue_now', sumStatus(queueNow, 'queued'), 'short')} />
        <Kpi label={t('jobs.failedRetained')} value={shown('jobs.queue_now', sumStatus(queueNow, 'failed'), 'short')} />
      </div>
      <Grid>
        <ChartCard q={charts} id="jobs.outcomes" title={t('jobs.outcomes')} />
        <ChartCard q={charts} id="jobs.by_queue" title={t('jobs.byQueue')} />
        <ChartCard q={charts} id="jobs.queue_depth" title={t('jobs.depth')} />
        <ChartCard q={charts} id="jobs.p95" title={t('jobs.p95')} />
      </Grid>
      <Grid min={360}>
        <Card title={t('jobs.queueNow')}>
          <PanelBody q={stats} id="jobs.queue_now" h={80}>
            {(p) => {
              const queues = [...new Set(p.series.map((s) => labelOf(s.labels, K.queue)))].sort();
              const v = (queue: string, status: string) =>
                formatValue(
                  p.series.find((s) => labelOf(s.labels, K.queue) === queue && labelOf(s.labels, K.status) === status)?.values[0] ?? 0,
                  U.short,
                );
              return (
                <DataTable
                  label={t('jobs.queueNow')}
                  min={320}
                  columns={[
                    { label: t('jobs.queue'), width: 'minmax(100px, 2fr)' },
                    { label: t('jobs.queuedCol'), width: '70px', align: 'right' },
                    { label: t('jobs.runningCol'), width: '70px', align: 'right' },
                    { label: t('jobs.failedCol'), width: '70px', align: 'right' },
                  ]}
                  rows={queues.map((queue) => ({
                    key: queue,
                    cells: [<span className="mono t-xs">{queue}</span>, v(queue, 'queued'), v(queue, 'running'), v(queue, 'failed')],
                  }))}
                />
              );
            }}
          </PanelBody>
        </Card>
        <Card title={t('jobs.failures')} id="mon-job-failures">
          {stats.data && panel('jobs.failures')?.status === 'empty' ? (
            <Empty>{t('jobs.noFailures')}</Empty>
          ) : (
            <PanelBody q={stats} id="jobs.failures" h={80}>
              {(p) => (
                <DataTable
                  label={t('jobs.failures')}
                  min={360}
                  columns={[
                    { label: t('jobs.type'), width: 'minmax(140px, 2fr)' },
                    { label: t('jobs.queue'), width: 'minmax(70px, 1fr)' },
                    { label: t('jobs.outcome'), width: '70px' },
                    { label: t('jobs.count'), width: '60px', align: 'right' },
                  ]}
                  rows={p.series.map((s) => ({
                    key: s.labels.map((l) => l.value).join('|'),
                    cells: [
                      <span className="mono t-xs">{labelOf(s.labels, K.type)}</span>,
                      <span className="t-xs">{labelOf(s.labels, K.queue)}</span>,
                      <span className={labelOf(s.labels, K.outcome) === 'failed' ? 'fg-bad t-xs' : 'fg-warn t-xs'}>
                        {labelOf(s.labels, K.outcome)}
                      </span>,
                      formatValue(Math.round(s.values[0] ?? 0), U.short),
                    ],
                  }))}
                />
              )}
            </PanelBody>
          )}
        </Card>
      </Grid>
      <Card title={t('jobs.slowest')}>
        <PanelBody q={stats} id="jobs.slowest" h={80}>
          {(p) => (
            <DataTable
              label={t('jobs.slowest')}
              min={360}
              columns={[
                { label: t('jobs.type'), width: 'minmax(160px, 2fr)' },
                { label: t('jobs.queue'), width: 'minmax(80px, 1fr)' },
                { label: t('api.p95Col'), width: '80px', align: 'right' },
              ]}
              rows={[...p.series]
                .sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0))
                .map((s) => ({
                  key: s.labels.map((l) => l.value).join('|'),
                  cells: [
                    <span className="mono t-xs">{labelOf(s.labels, K.type)}</span>,
                    labelOf(s.labels, K.queue),
                    formatValue(s.values[0], U.s),
                  ],
                }))}
            />
          )}
        </PanelBody>
      </Card>
      <Grid>
        <ChartCard q={charts} id="jobs.by_type" title={t('jobs.byType')} />
        <ChartCard q={charts} id="jobs.provisioning" title={t('jobs.provisioning')} />
        <ChartCard q={charts} id="jobs.mail" title={t('jobs.mail')} />
      </Grid>
    </div>
  );
}
