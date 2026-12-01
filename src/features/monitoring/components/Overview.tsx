import { Link } from 'react-router-dom';
import { Badge, Bar, Card, Dot, ErrorState, Kpi, Skeleton, SkeletonRows } from '@/components/ui';
import type { Tone } from '@/lib/domain';
import { useAlerts, useSlos } from '../api';
import { formatBurn, formatValue } from '../format';
import { useT } from '../i18n';
import type { MonitoringAlerts, Slo } from '../types';
import { useMonitoringView } from '../view';
import { DataTable } from './Table';
import { ChartCard, Grid, PanelBody, SourceNotice } from './Panel';
import { labelOf, useSectionPanels, valueOf } from '../lib';
import { K, U } from '../keys';

const SLO_TONE: Record<Slo['status'], Tone> = { good: 'good', warn: 'warn', bad: 'bad', unknown: 'flat' };

function SloCard({ slo }: { slo: Slo }) {
  const t = useT();
  const tone = SLO_TONE[slo.status];
  const budget = slo.budgetRemaining;
  return (
    <div className="card card--inset" style={{ minWidth: 0 }}>
      <div className="hstack" style={{ justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontWeight: 600 }}>{t(`overview.slo.${slo.key}`)}</span>
        <Badge tone={tone} style={{ fontSize: 11 }}>
          <Dot tone={tone} size={6} /> {t(`overview.sloStatus.${slo.status}`)}
        </Badge>
      </div>
      <div className="display" style={{ fontSize: 24, fontWeight: 700, marginTop: 6 }}>
        {formatValue(slo.sli, U.percentunit)}
      </div>
      <div className="t-xs muted">{t('overview.sloTarget', { target: formatValue(slo.objective, U.percentunit) })}</div>
      <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, margin: '10px 0 0' }}>
        <div>
          <dt className="t-xs muted">{t('overview.budget')}</dt>
          <dd className={budget != null && budget < 0.25 ? 'fg-bad' : undefined} style={{ margin: 0, fontWeight: 600 }}>
            {formatValue(budget, U.percentunit)}
          </dd>
        </div>
        <div>
          <dt className="t-xs muted">{t('overview.burnFast')}</dt>
          <dd className={slo.burnFast != null && slo.burnFast >= 6 ? 'fg-bad' : undefined} style={{ margin: 0, fontWeight: 600 }}>
            {formatBurn(slo.burnFast)}
          </dd>
        </div>
        <div>
          <dt className="t-xs muted">{t('overview.burnSlow')}</dt>
          <dd className={slo.burnSlow != null && slo.burnSlow >= 3 ? 'fg-warn' : undefined} style={{ margin: 0, fontWeight: 600 }}>
            {formatBurn(slo.burnSlow)}
          </dd>
        </div>
      </dl>
      {budget != null && (
        <Bar value={Math.max(0, Math.min(100, budget * 100))} tone={tone === 'flat' ? undefined : tone} style={{ marginTop: 10 }} />
      )}
    </div>
  );
}

function Slos() {
  const t = useT();
  const { auto } = useMonitoringView();
  const q = useSlos(auto);
  return (
    <Card title={t('overview.slos')} id="mon-slos" sub={<span className="t-xs muted">{t('overview.burnHelp')}</span>}>
      {q.isPending ? (
        <SkeletonRows rows={3} h={40} />
      ) : q.error ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.status === 'ok' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 12 }}>
          {q.data.slos.map((s) => (
            <SloCard key={s.key} slo={s} />
          ))}
        </div>
      ) : (
        <SourceNotice status={q.data.status} source="Prometheus" message={q.data.message} />
      )}
    </Card>
  );
}

export function AlertCounts({ data }: { data: MonitoringAlerts }) {
  const t = useT();
  const c = data.counts;
  const items: { key: keyof typeof c; tone: Tone }[] = [
    { key: 'critical', tone: 'bad' },
    { key: 'warning', tone: 'warn' },
    { key: 'info', tone: 'info' },
    { key: 'pending', tone: 'flat' },
    { key: 'suppressed', tone: 'flat' },
  ];
  return (
    <ul className="plain-list hstack wrap" style={{ gap: 8 }}>
      {items.map((i) => (
        <li key={i.key}>
          <Badge tone={c[i.key] > 0 ? i.tone : 'flat'}>{t(`overview.counts.${i.key}`, { count: c[i.key] })}</Badge>
        </li>
      ))}
    </ul>
  );
}

function AlertsSummary({ alertsHref }: { alertsHref: string }) {
  const t = useT();
  const { auto } = useMonitoringView();
  const q = useAlerts(auto);
  return (
    <Card title={t('overview.alertsTitle')} id="mon-alerts-summary" right={<Link to={alertsHref}>{t('overview.viewAlerts')}</Link>}>
      {q.isPending ? (
        <Skeleton h={60} />
      ) : q.error ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.status === 'ok' || q.data.status === 'empty' ? (
        <>
          <AlertCounts data={q.data} />
          {q.data.alerts.length === 0 ? (
            <p className="muted" style={{ margin: '10px 0 0' }}>
              {t('overview.allClear')}
            </p>
          ) : (
            <ul className="stack plain-list" style={{ marginTop: 10, gap: 6 }}>
              {q.data.alerts
                .filter((a) => a.state === 'firing')
                .slice(0, 5)
                .map((a) => (
                  <li key={a.id} className="hstack" style={{ gap: 8 }}>
                    <Dot tone={a.severity === 'critical' ? 'bad' : a.severity === 'warning' ? 'warn' : 'info'} label={a.severity} />
                    <span className="min0 ellipsis" style={{ fontWeight: 600 }}>
                      {a.name}
                    </span>
                    <span className="muted ellipsis min0 t-xs">{a.summary}</span>
                  </li>
                ))}
            </ul>
          )}
        </>
      ) : (
        <SourceNotice status={q.data.status} source="Alertmanager" message={q.data.message} />
      )}
    </Card>
  );
}

const STATS = ['overview.stat_rps', 'overview.stat_errors', 'overview.stat_p95', 'overview.stat_inflight'] as const;
const CHARTS = [
  'overview.traffic',
  'overview.errors',
  'overview.latency',
  'overview.inflight',
  'overview.readiness_latency',
  'overview.queue',
];
const TABLES = ['overview.instances', 'overview.versions', 'overview.readiness'];

export function Overview({ alertsHref }: { alertsHref: string }) {
  const t = useT();
  const stats = useSectionPanels([...STATS, ...TABLES]);
  const charts = useSectionPanels(CHARTS);
  const statLabel = {
    'overview.stat_rps': 'rps',
    'overview.stat_errors': 'errors',
    'overview.stat_p95': 'p95',
    'overview.stat_inflight': 'inflight',
  } as const;
  const panel = (id: string) => stats.data?.panels.find((p) => p.id === id);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <Slos />
      <section aria-label={t('overview.golden')}>
        <div className="grid-kpi">
          {STATS.map((id) => {
            const p = panel(id);
            return (
              <Kpi
                key={id}
                label={t(`overview.${statLabel[id]}`)}
                value={stats.isPending ? '…' : p?.status === 'ok' ? formatValue(valueOf(p), p.unit) : '—'}
                changeScope={stats.isPlaceholderData ? null : 'now'}
              />
            );
          })}
        </div>
      </section>
      <Grid>
        <ChartCard q={charts} id="overview.traffic" title={t('overview.traffic')} />
        <ChartCard q={charts} id="overview.errors" title={t('overview.errorRatio')} />
        <ChartCard q={charts} id="overview.latency" title={t('overview.latency')} />
        <ChartCard q={charts} id="overview.inflight" title={t('overview.inflightBySurface')} />
      </Grid>
      <Grid min={300}>
        <AlertsSummary alertsHref={alertsHref} />
        <Card title={t('overview.instances')} id="mon-instances">
          <PanelBody q={stats} id="overview.instances" h={60}>
            {(p) => {
              const jobs = [...new Set(p.series.map((s) => labelOf(s.labels, K.job)))].sort();
              return jobs.length === 0 ? (
                <p className="muted">{t('overview.noInstances')}</p>
              ) : (
                <ul className="stack plain-list" style={{ gap: 6 }}>
                  {jobs.map((job) => {
                    const up = valueOf(p, K.up, [K.job, job]) ?? 0;
                    const configured = valueOf(p, K.configured, [K.job, job]) ?? 0;
                    const tone: Tone = up >= configured ? 'good' : up === 0 ? 'bad' : 'warn';
                    return (
                      <li key={job} className="hstack" style={{ gap: 8 }}>
                        <Dot tone={tone} />
                        <span>{t('overview.instanceRow', { job, up: String(up), configured: String(configured) })}</span>
                      </li>
                    );
                  })}
                </ul>
              );
            }}
          </PanelBody>
          <h3 className="t-sm" style={{ margin: '14px 0 6px' }}>
            {t('overview.versions')}
          </h3>
          <PanelBody q={stats} id="overview.versions" h={60}>
            {(p) => (
              <DataTable
                label={t('overview.versions')}
                min={320}
                columns={[
                  { label: t('overview.job'), width: 'minmax(90px, 1fr)' },
                  { label: t('overview.instance'), width: 'minmax(110px, 1.4fr)' },
                  { label: t('overview.version'), width: 'minmax(80px, 1fr)' },
                ]}
                rows={p.series.map((s) => ({
                  key: s.labels.map((l) => l.value).join('|'),
                  cells: [
                    labelOf(s.labels, K.job),
                    <span className="mono t-xs">{labelOf(s.labels, K.instance)}</span>,
                    <span className="mono t-xs">{labelOf(s.labels, K.service_version) || '—'}</span>,
                  ],
                }))}
              />
            )}
          </PanelBody>
        </Card>
        <Card title={t('overview.readiness')} id="mon-readiness">
          <PanelBody q={stats} id="overview.readiness" h={80}>
            {(p) => (
              <DataTable
                label={t('overview.readiness')}
                min={280}
                columns={[
                  { label: t('overview.check'), width: 'minmax(90px, 1.2fr)' },
                  { label: t('overview.status'), width: 'minmax(80px, 1fr)' },
                  { label: t('overview.latencyCol'), width: '80px', align: 'right' },
                ]}
                rows={p.series
                  .filter((s) => s.ref === 'up')
                  .map((s) => {
                    const name = labelOf(s.labels, K.check);
                    const ok = (s.values[0] ?? 0) >= 1;
                    return {
                      key: name,
                      cells: [
                        <span className="mono t-xs">{name}</span>,
                        <span className="hstack" style={{ gap: 6 }}>
                          <Dot tone={ok ? 'good' : 'bad'} /> {ok ? t('overview.checkUp') : t('overview.checkDown')}
                        </span>,
                        <span className="mono t-xs">{formatValue(valueOf(p, K.latency, [K.check, name]), U.s)}</span>,
                      ],
                    };
                  })}
              />
            )}
          </PanelBody>
        </Card>
      </Grid>
      <Grid>
        <ChartCard q={charts} id="overview.readiness_latency" title={t('overview.readinessLatency')} />
        <ChartCard q={charts} id="overview.queue" title={t('overview.queue')} />
      </Grid>
    </div>
  );
}
