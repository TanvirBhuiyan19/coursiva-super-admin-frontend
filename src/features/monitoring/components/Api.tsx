import { useState } from 'react';
import { Badge, Card, Empty, ErrorState, Input } from '@/components/ui';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useRoutes } from '../api';
import { formatValue } from '../format';
import { SkDataTable } from './Sk';
import { useT } from '../i18n';
import type { RouteRow } from '../types';
import { useMonitoringView } from '../view';
import { ChartCard, Grid, SourceNotice } from './Panel';
import { useSectionPanels } from '../lib';
import { DataTable } from './Table';
import { U } from '../keys';

type SortKey = 'rps' | 'errorRatio' | 'p95' | 'clientErrorRate' | 'rateLimitedRate' | 'route';
const CHARTS = ['api.traffic', 'api.status', 'api.errors', 'api.p95', 'api.latency', 'api.client_errors', 'api.rate_limited'];

function RouteDetail({ route, method, onClose }: { route: string; method: string; onClose: () => void }) {
  const t = useT();
  const q = useSectionPanels(['api.route_traffic', 'api.route_latency'], { route, method });
  return (
    <Card
      title={t('api.detail', { method, route })}
      id="mon-route"
      right={
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose} aria-label={t('api.closeDetail')}>
          ×
        </button>
      }
    >
      <Grid>
        <ChartCard q={q} id="api.route_traffic" title={t('api.detailTraffic')} h={180} />
        <ChartCard q={q} id="api.route_latency" title={t('api.detailLatency')} h={180} />
      </Grid>
    </Card>
  );
}

function sortValue(r: RouteRow, k: SortKey): number | string {
  if (k === 'route') return r.route;
  return r[k] ?? -1;
}

function RoutesTable({ onPick, selected }: { onPick: (r: RouteRow) => void; selected: string }) {
  const t = useT();
  const tc = useCommonT();
  const { range, auto } = useMonitoringView();
  const q = useRoutes(range, auto);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'rps', desc: true });
  const [filter, setFilter] = useState('');
  if (q.isPending)
    return (
      <SkDataTable
        widths={['minmax(220px, 3fr)', '90px', '80px', '80px', '80px', '80px', '80px']}
        min={760}
        cells={['70%', { w: 64, h: 22, r: 11 }, 50, 50, 50, 50, 50]}
      />
    );
  if (q.error) return <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />;
  if (q.data.status === 'empty') return <Empty>{t('api.noRoutes')}</Empty>;
  if (q.data.status !== 'ok') return <SourceNotice status={q.data.status} source="Prometheus" message={q.data.message} />;
  const needle = filter.trim().toLowerCase();
  const rows = q.data.routes
    .filter((r) => !needle || `${r.method} ${r.route} ${r.surface}`.toLowerCase().includes(needle))
    .sort((a, b) => {
      const x = sortValue(a, sort.key);
      const y = sortValue(b, sort.key);
      const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return sort.desc ? -cmp : cmp;
    });
  const head = (key: SortKey, label: string) => (
    <button
      type="button"
      className="btn btn--ghost btn--sm"
      style={{ padding: 0, fontWeight: 'inherit', fontSize: 'inherit' }}
      aria-label={t('api.sortBy', { column: label })}
      onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== 'route' }))}
    >
      {label}
      {sort.key === key ? (sort.desc ? ' ↓' : ' ↑') : ''}
    </button>
  );
  const aria = (key: SortKey) => (sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none');
  return (
    <>
      <div className="toolbar">
        <div className="toolbar-group" style={{ flex: '1 1 220px' }}>
          <Input
            type="search"
            aria-label={t('api.filterRoutes')}
            placeholder={tc('actions.search')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{ width: '100%', maxWidth: 320 }}
          />
        </div>
      </div>
      <DataTable
        label={t('api.routes')}
        min={760}
        columns={[
          { label: head('route', t('api.route')), width: 'minmax(220px, 3fr)', ariaSort: aria('route') },
          { label: t('api.surface'), width: '90px' },
          { label: head('rps', t('api.rps')), width: '80px', align: 'right', ariaSort: aria('rps') },
          { label: head('errorRatio', t('api.errorPct')), width: '80px', align: 'right', ariaSort: aria('errorRatio') },
          { label: head('p95', t('api.p95Col')), width: '80px', align: 'right', ariaSort: aria('p95') },
          { label: head('clientErrorRate', t('api.clientCol')), width: '80px', align: 'right', ariaSort: aria('clientErrorRate') },
          { label: head('rateLimitedRate', t('api.limitedCol')), width: '80px', align: 'right', ariaSort: aria('rateLimitedRate') },
        ]}
        rows={rows.map((r) => ({
          key: `${r.surface} ${r.method} ${r.route}`,
          selected: selected === `${r.method} ${r.route}`,
          onClick: () => onPick(r),
          cells: [
            <button
              type="button"
              className="btn btn--ghost btn--sm mono"
              style={{ padding: 0, fontSize: 12, textAlign: 'left', whiteSpace: 'normal', wordBreak: 'break-all' }}
              aria-label={t('api.drill', { method: r.method, route: r.route })}
              onClick={(e) => {
                e.stopPropagation();
                onPick(r);
              }}
            >
              <span className="faint">{r.method}</span> {r.route}
            </button>,
            <Badge style={{ fontSize: 11 }}>{r.surface}</Badge>,
            <span className="mono">{formatValue(r.rps, U.short)}</span>,
            <span className={(r.errorRatio ?? 0) > 0.01 ? 'mono fg-bad' : 'mono'}>{formatValue(r.errorRatio, U.percentunit)}</span>,
            <span className="mono">{formatValue(r.p95, U.s)}</span>,
            <span className="mono">{formatValue(r.clientErrorRate, U.short)}</span>,
            <span className={r.rateLimitedRate > 0 ? 'mono fg-warn' : 'mono'}>{formatValue(r.rateLimitedRate, U.short)}</span>,
          ],
        }))}
      />
      {q.data.truncated && <p className="t-xs faint">{t('api.routesTruncated')}</p>}
    </>
  );
}

function TopLists({ onPick }: { onPick: (r: RouteRow) => void }) {
  const t = useT();
  const { range, auto } = useMonitoringView();
  const q = useRoutes(range, auto);
  if (!q.data || q.data.status !== 'ok') return null;
  const slowest = [...q.data.routes]
    .filter((r) => r.p95 != null)
    .sort((a, b) => (b.p95 ?? 0) - (a.p95 ?? 0))
    .slice(0, 8);
  const limited = q.data.routes
    .filter((r) => r.rateLimitedRate > 0)
    .sort((a, b) => b.rateLimitedRate - a.rateLimitedRate)
    .slice(0, 8);
  const list = (rows: RouteRow[], value: (r: RouteRow) => string) => (
    <ul className="plain-list stack" style={{ gap: 4 }}>
      {rows.map((r) => (
        <li key={`${r.method} ${r.route}`} className="hstack" style={{ gap: 8, justifyContent: 'space-between' }}>
          <button
            type="button"
            className="btn btn--ghost btn--sm mono min0 ellipsis"
            style={{ padding: 0, fontSize: 12, textAlign: 'left' }}
            aria-label={t('api.drill', { method: r.method, route: r.route })}
            onClick={() => onPick(r)}
          >
            <span className="faint">{r.method}</span> {r.route}
          </button>
          <span className="mono t-xs nowrap">{value(r)}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <Grid>
      <Card title={t('api.slowest')}>{list(slowest, (r) => formatValue(r.p95, U.s))}</Card>
      <Card title={t('api.limited')}>
        {limited.length ? list(limited, (r) => formatValue(r.rateLimitedRate, U.ops)) : <Empty>{t('api.noLimited')}</Empty>}
      </Card>
    </Grid>
  );
}

export function Api({
  route,
  method,
  onRoute,
}: {
  route: string;
  method: string;
  onRoute: (r: { route: string; method: string } | null) => void;
}) {
  const t = useT();
  const q = useSectionPanels(CHARTS);
  const pick = (r: RouteRow) => onRoute({ route: r.route, method: r.method });
  return (
    <div className="stack" style={{ gap: 16 }}>
      {route && method && <RouteDetail route={route} method={method} onClose={() => onRoute(null)} />}
      <Grid>
        <ChartCard q={q} id="api.traffic" title={t('api.traffic')} />
        <ChartCard q={q} id="api.status" title={t('api.status')} />
        <ChartCard q={q} id="api.errors" title={t('api.errors')} />
        <ChartCard q={q} id="api.p95" title={t('api.p95')} />
      </Grid>
      <Card title={t('api.routes')} sub={t('api.routesSub')} id="mon-routes">
        <RoutesTable onPick={pick} selected={`${method} ${route}`} />
      </Card>
      <TopLists onPick={pick} />
      <Grid>
        <ChartCard q={q} id="api.latency" title={t('api.latency')} />
        <ChartCard q={q} id="api.client_errors" title={t('api.clientErrors')} />
        <ChartCard q={q} id="api.rate_limited" title={t('api.rateLimited')} />
      </Grid>
    </div>
  );
}
