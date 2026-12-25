// Panel plumbing shared by every section: one request per section for its catalogue panels, and one card per panel
// with its loading, "not connected", error and "no data" states.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card, Empty, ErrorState } from '@/components/ui';
import { SkPlot } from './Sk';
import { useT } from '../i18n';
import { CONNECTIONS_HREF, panelOf, type PanelsQuery } from '../lib';
import type { MonitoringPanel, SourceState } from '../types';
import { TimeSeriesChart } from './TimeSeriesChart';

/** The "not connected" and failure messages of a source. */
export function SourceNotice({ status, source, message }: { status: SourceState; source: string; message: string | null }) {
  const t = useT();
  if (status === 'unavailable')
    return <Empty action={<Link to={CONNECTIONS_HREF}>{t('states.connect')}</Link>}>{t('states.notConnected', { source })}</Empty>;
  if (status === 'error')
    return (
      <div className="callout callout--bad" role="status" style={{ margin: 0 }}>
        <div>{message ?? t('states.failed')}</div>
      </div>
    );
  return <Empty>{t('states.noData')}</Empty>;
}

/** The body of a panel: skeleton, error, source notice, or the content. */
export function PanelBody({
  q,
  id,
  h = 200,
  children,
}: {
  q: PanelsQuery;
  id: string;
  h?: number;
  children: (p: MonitoringPanel) => ReactNode;
}) {
  const t = useT();
  if (q.isPending) return <SkPlot h={h} />;
  if (q.error) return <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />;
  const p = panelOf(q, id);
  if (!p || p.status !== 'ok') return <SourceNotice status={p?.status ?? 'empty'} source="Prometheus" message={p?.message ?? null} />;
  return (
    <>
      {children(p)}
      {p.truncated && (
        <div className="t-xs faint" style={{ marginTop: 6 }}>
          {t('states.truncated')}
        </div>
      )}
    </>
  );
}

/** A card holding one time-series panel. */
export function ChartCard({
  q,
  id,
  title,
  h = 200,
  yMax,
  cardId,
}: {
  q: PanelsQuery;
  id: string;
  title: string;
  h?: number;
  yMax?: number;
  cardId?: string;
}) {
  return (
    <Card title={title} id={cardId} style={{ minWidth: 0 }}>
      <PanelBody q={q} id={id} h={h}>
        {(p) => <TimeSeriesChart title={title} timestamps={p.timestamps} series={p.series} unit={p.unit} height={h} yMax={yMax} />}
      </PanelBody>
    </Card>
  );
}

/** A responsive grid of cards (one column on phones). */
export function Grid({ children, min = 340 }: { children: ReactNode; min?: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${min}px), 1fr))`, gap: 16 }}>{children}</div>
  );
}
