import type { ReactNode } from 'react';
import { Badge, Card, Dot, Kpi, LoadingRegion, SkKpis } from '@/components/ui';
import { formatValue } from '../format';
import { useT } from '../i18n';
import type { MonitoringPanel } from '../types';
import { grafanaHref, useMonitoringView } from '../view';
import { ChartCard, Grid, PanelBody, SourceNotice } from './Panel';
import { labelOf, useSectionPanels, valueOf } from '../lib';
import { DataTable } from './Table';
import { K, U } from '../keys';

// ---- Data stores (the app's own clients: database, Redis, outbound providers) ----

const DS = [
  'db.calls',
  'db.p95',
  'db.errors',
  'db.platform_pool',
  'db.platform_waits',
  'db.tenant_pools',
  'db.tenant_waits',
  'db.redis_commands',
  'db.redis_p95',
  'db.redis_pool',
  'db.outbound',
  'db.outbound_failures',
  'db.outbound_p95',
];

export function DataStores() {
  const t = useT();
  const q = useSectionPanels(DS);
  const slow = useSectionPanels(['db.slowest']);
  return (
    <div className="stack" style={{ gap: 16 }}>
      <h2 className="t-sm muted" style={{ margin: 0 }}>
        {t('datastores.database')}
      </h2>
      <Grid>
        <ChartCard q={q} id="db.calls" title={t('datastores.calls')} />
        <ChartCard q={q} id="db.p95" title={t('datastores.p95')} />
        <ChartCard q={q} id="db.errors" title={t('datastores.errors')} />
        <ChartCard q={q} id="db.platform_pool" title={t('datastores.platformPool')} />
        <ChartCard q={q} id="db.platform_waits" title={t('datastores.platformWaits')} />
        <ChartCard q={q} id="db.tenant_pools" title={t('datastores.tenantPools')} />
        <ChartCard q={q} id="db.tenant_waits" title={t('datastores.tenantWaits')} />
      </Grid>
      <Card title={t('datastores.slowest')}>
        <PanelBody q={slow} id="db.slowest" h={80}>
          {(p) => (
            <DataTable
              label={t('datastores.slowest')}
              min={420}
              columns={[
                { label: t('datastores.operation'), width: 'minmax(160px, 2fr)' },
                { label: t('datastores.role'), width: 'minmax(80px, 1fr)' },
                { label: t('overview.job'), width: 'minmax(100px, 1fr)' },
                { label: t('api.p95Col'), width: '80px', align: 'right' },
              ]}
              rows={[...p.series]
                .sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0))
                .map((s) => ({
                  key: s.labels.map((l) => l.value).join('|'),
                  cells: [
                    <span className="mono t-xs">{labelOf(s.labels, K.db_operation_name) || '—'}</span>,
                    labelOf(s.labels, K.coursiva_db_role),
                    <span className="t-xs">{labelOf(s.labels, K.job)}</span>,
                    formatValue(s.values[0], U.s),
                  ],
                }))}
            />
          )}
        </PanelBody>
      </Card>
      <h2 className="t-sm muted" style={{ margin: 0 }}>
        {t('datastores.redis')}
      </h2>
      <Grid>
        <ChartCard q={q} id="db.redis_commands" title={t('datastores.redisCommands')} />
        <ChartCard q={q} id="db.redis_p95" title={t('datastores.redisP95')} />
        <ChartCard q={q} id="db.redis_pool" title={t('datastores.redisPool')} />
      </Grid>
      <h2 className="t-sm muted" style={{ margin: 0 }}>
        {t('datastores.providers')}
      </h2>
      <Grid>
        <ChartCard q={q} id="db.outbound" title={t('datastores.outbound')} />
        <ChartCard q={q} id="db.outbound_failures" title={t('datastores.outboundFailures')} />
        <ChartCard q={q} id="db.outbound_p95" title={t('datastores.outboundP95')} />
      </Grid>
    </div>
  );
}

// ---- Infrastructure (exporters: node, MySQL, Redis; the scrape targets) ----

const INFRA_NOW = ['infra.host_now', 'infra.mysql_now', 'infra.redis_now', 'infra.targets'];
const INFRA_CHARTS = [
  'infra.host_cpu',
  'infra.host_memory',
  'infra.host_disk',
  'infra.host_network',
  'infra.mysql_connections',
  'infra.mysql_qps',
  'infra.mysql_slow',
  'infra.mysql_buffer',
  'infra.redis_memory',
  'infra.redis_ops',
  'infra.redis_hit_ratio',
  'infra.redis_evictions',
];

/** An exporter's block: its tiles, or an empty state when the exporter isn't scraped. */
function ExporterBlock({
  title,
  panel,
  pending,
  empty,
  dashboard,
  tiles,
  children,
}: {
  title: string;
  panel: MonitoringPanel | undefined;
  pending: boolean;
  empty: string;
  dashboard: string;
  tiles: (p: MonitoringPanel) => ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  const { grafanaUrl, range } = useMonitoringView();
  return (
    <section aria-label={title} className="stack" style={{ gap: 12 }}>
      <div className="hstack" style={{ justifyContent: 'space-between', gap: 8 }}>
        <h2 className="t-sm muted" style={{ margin: 0 }}>
          {title}
        </h2>
        {grafanaUrl && (
          <a href={grafanaHref(grafanaUrl, dashboard, range)} target="_blank" rel="noreferrer noopener" className="t-xs">
            {t('toolbar.openGrafana')}
          </a>
        )}
      </div>
      {pending ? (
        <LoadingRegion>
          <SkKpis count={4} />
        </LoadingRegion>
      ) : !panel || panel.status !== 'ok' ? (
        panel?.status === 'empty' ? (
          <Card>
            <p className="muted" style={{ margin: 0 }}>
              {empty}
            </p>
          </Card>
        ) : (
          <SourceNotice status={panel?.status ?? 'error'} source="Prometheus" message={panel?.message ?? null} />
        )
      ) : (
        <>
          {tiles(panel)}
          {children}
        </>
      )}
    </section>
  );
}

export function Infra() {
  const t = useT();
  const now = useSectionPanels(INFRA_NOW);
  const charts = useSectionPanels(INFRA_CHARTS);
  const panel = (id: string) => now.data?.panels.find((p) => p.id === id);
  const upTone = (v: number | null) => (v === 1 ? 'good' : 'bad');
  return (
    <div className="stack" style={{ gap: 20 }}>
      <ExporterBlock
        title={t('infra.host')}
        panel={panel('infra.host_now')}
        pending={now.isPending}
        empty={t('infra.hostEmpty')}
        dashboard="coursiva-host"
        tiles={(p) => (
          <div className="grid-kpi">
            <Kpi label={t('infra.cpu')} value={formatValue(valueOf(p, K.cpu), U.percentunit)} />
            <Kpi label={t('infra.memory')} value={formatValue(valueOf(p, K.memory), U.percentunit)} />
            <Kpi label={t('infra.disk')} value={formatValue(valueOf(p, K.disk), U.percentunit)} />
            <Kpi label={t('infra.load')} value={formatValue(valueOf(p, K.load), U.short)} />
          </div>
        )}
      >
        <Grid>
          <ChartCard q={charts} id="infra.host_cpu" title={t('infra.cpuChart')} />
          <ChartCard q={charts} id="infra.host_memory" title={t('infra.memoryChart')} />
          <ChartCard q={charts} id="infra.host_disk" title={t('infra.diskChart')} />
          <ChartCard q={charts} id="infra.host_network" title={t('infra.network')} />
        </Grid>
      </ExporterBlock>
      <ExporterBlock
        title={t('infra.mysql')}
        panel={panel('infra.mysql_now')}
        pending={now.isPending}
        empty={t('infra.mysqlEmpty')}
        dashboard="coursiva-mysql"
        tiles={(p) => {
          const up = valueOf(p, K.up);
          return (
            <div className="grid-kpi">
              <Kpi
                label={t('infra.mysql')}
                value={
                  <span className="hstack" style={{ gap: 6 }}>
                    <Dot tone={upTone(up)} size={9} /> {up === 1 ? t('infra.up') : t('infra.down')}
                  </span>
                }
              />
              <Kpi
                label={t('infra.connections')}
                value={t('infra.connectionsOf', {
                  used: formatValue(valueOf(p, K.connections), U.short),
                  max: formatValue(valueOf(p, K.max_connections), U.short),
                })}
              />
              <Kpi label={t('infra.qps')} value={formatValue(valueOf(p, K.qps), U.short)} />
              <Kpi label={t('infra.slow')} value={formatValue(valueOf(p, K.slow), U.short)} />
              <Kpi label={t('infra.bufferHit')} value={formatValue(valueOf(p, K.buffer_hit), U.percentunit)} />
              <Kpi
                label={t('infra.bufferUsed')}
                value={t('infra.memoryOf', {
                  used: formatValue(valueOf(p, K.buffer_used), U.bytes),
                  max: formatValue(valueOf(p, K.buffer_size), U.bytes),
                })}
              />
            </div>
          );
        }}
      >
        <Grid>
          <ChartCard q={charts} id="infra.mysql_connections" title={t('infra.mysqlConnections')} />
          <ChartCard q={charts} id="infra.mysql_qps" title={t('infra.mysqlQps')} />
          <ChartCard q={charts} id="infra.mysql_slow" title={t('infra.mysqlSlow')} />
          <ChartCard q={charts} id="infra.mysql_buffer" title={t('infra.mysqlBuffer')} />
        </Grid>
      </ExporterBlock>
      <ExporterBlock
        title={t('infra.redis')}
        panel={panel('infra.redis_now')}
        pending={now.isPending}
        empty={t('infra.redisEmpty')}
        dashboard="coursiva-redis"
        tiles={(p) => {
          const up = valueOf(p, K.up);
          const max = valueOf(p, K.max_memory);
          const used = formatValue(valueOf(p, K.memory), U.bytes);
          return (
            <div className="grid-kpi">
              <Kpi
                label={t('infra.redis')}
                value={
                  <span className="hstack" style={{ gap: 6 }}>
                    <Dot tone={upTone(up)} size={9} /> {up === 1 ? t('infra.up') : t('infra.down')}
                  </span>
                }
              />
              <Kpi
                label={t('infra.redisMemory')}
                value={max ? t('infra.memoryOf', { used, max: formatValue(max, U.bytes) }) : t('infra.noMax', { used })}
              />
              <Kpi label={t('infra.clients')} value={formatValue(valueOf(p, K.clients), U.short)} />
              <Kpi label={t('infra.ops')} value={formatValue(valueOf(p, K.ops), U.short)} />
              <Kpi label={t('infra.hitRatio')} value={formatValue(valueOf(p, K.hit_ratio), U.percentunit)} />
              <Kpi label={t('infra.evicted')} value={formatValue(valueOf(p, K.evicted), U.short)} />
            </div>
          );
        }}
      >
        <Grid>
          <ChartCard q={charts} id="infra.redis_memory" title={t('infra.redisMemoryChart')} />
          <ChartCard q={charts} id="infra.redis_ops" title={t('infra.redisOps')} />
          <ChartCard q={charts} id="infra.redis_hit_ratio" title={t('infra.redisHit')} />
          <ChartCard q={charts} id="infra.redis_evictions" title={t('infra.redisEvictions')} />
        </Grid>
      </ExporterBlock>
      <Card title={t('infra.targets')} id="mon-targets">
        <PanelBody q={now} id="infra.targets" h={60}>
          {(p) => (
            <ul className="plain-list hstack wrap" style={{ gap: 8 }}>
              {p.series.map((s) => {
                const job = labelOf(s.labels, K.job);
                const up = (s.values[0] ?? 0) >= 1;
                return (
                  <li key={job}>
                    <Badge tone={up ? 'good' : 'bad'}>
                      <Dot tone={up ? 'good' : 'bad'} size={6} /> {job} · {up ? t('infra.up') : t('infra.down')}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </PanelBody>
      </Card>
    </div>
  );
}

// ---- Uptime and certificates (blackbox probes) ----

export function Uptime() {
  const t = useT();
  const now = useSectionPanels(['uptime.probes']);
  const charts = useSectionPanels(['uptime.history', 'uptime.duration', 'uptime.tls']);
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Card title={t('uptime.probes')} id="mon-probes">
        {now.data?.panels[0]?.status === 'empty' ? (
          <p className="muted">{t('uptime.noProbes')}</p>
        ) : (
          <PanelBody q={now} id="uptime.probes" h={100}>
            {(p) => {
              const probes = [...new Set(p.series.map((s) => labelOf(s.labels, K.probe)))].sort();
              const v = (ref: string, probe: string) => valueOf(p, ref, [K.probe, probe]);
              return (
                <DataTable
                  label={t('uptime.probes')}
                  min={620}
                  columns={[
                    { label: t('uptime.probe'), width: 'minmax(160px, 2fr)' },
                    { label: t('uptime.status'), width: '80px' },
                    { label: t('uptime.availability'), width: '110px', align: 'right' },
                    { label: t('uptime.duration'), width: '90px', align: 'right' },
                    { label: t('uptime.httpStatus'), width: '60px', align: 'right' },
                    { label: t('uptime.tls'), width: '120px', align: 'right' },
                  ]}
                  rows={probes.map((probe) => {
                    const up = v('up', probe) === 1;
                    const days = v(K.tls_days, probe);
                    return {
                      key: probe,
                      cells: [
                        <span className="mono t-xs">{probe}</span>,
                        <span className="hstack" style={{ gap: 6 }}>
                          <Dot tone={up ? 'good' : 'bad'} /> {up ? t('uptime.up') : t('uptime.down')}
                        </span>,
                        formatValue(v(K.availability, probe), U.percentunit),
                        formatValue(v(K.duration, probe), U.s),
                        formatValue(v(K.http_status, probe) || null, U.short),
                        days == null ? (
                          <span className="faint">{t('uptime.noTls')}</span>
                        ) : (
                          <span className={days < 7 ? 'fg-bad' : days < 14 ? 'fg-warn' : undefined}>
                            {t('uptime.tlsDays', { days: Math.floor(days) })}
                          </span>
                        ),
                      ],
                    };
                  })}
                />
              );
            }}
          </PanelBody>
        )}
      </Card>
      <Grid>
        <ChartCard q={charts} id="uptime.history" title={t('uptime.history')} yMax={1} />
        <ChartCard q={charts} id="uptime.duration" title={t('uptime.durationChart')} />
        <ChartCard q={charts} id="uptime.tls" title={t('uptime.tlsChart')} />
      </Grid>
    </div>
  );
}
