import { Link } from 'react-router-dom';
import { Card, Dot, Empty, ErrorState, Screen, LoadingRegion, SkTableRows, Skeleton, Spinner, enterRowRef } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { usePlatformStatus } from '@/features/shell/api';
import type { Tone } from '@/lib/domain';
import { timeAgo } from '@/lib/format';
import { toast } from '@/store/ui';
import { useHealth, useRetryQueue } from '../api';
import { useT } from '../i18n';
import type { Health, ServiceStatus } from '../types';

const STATUS_TONE: Record<ServiceStatus, Tone> = { Operational: 'good', Degraded: 'warn', Outage: 'bad' };
const COL = { width: 72, textAlign: 'right', flexShrink: 0 } as const;

function Services({ services }: { services: Health['services'] }) {
  const t = useT();
  return (
    <>
      <div className="hstack faint" style={{ gap: 10, fontSize: 11, justifyContent: 'flex-end', marginTop: 4 }} aria-hidden="true">
        <span style={COL}>{t('health.uptime90d')}</span>
        <span style={COL}>{t('health.p95')}</span>
      </div>
      <ul className="stack plain-list">
        {services.map((s) => {
          const tone = STATUS_TONE[s.status];
          return (
            <li ref={enterRowRef} key={s.id} className="row" style={{ display: 'block', padding: '12px 0' }}>
              <div className="hstack wrap" style={{ gap: 10 }}>
                <Dot tone={tone} size={8} />
                <span className="min0" style={{ flex: '1 1 160px', fontWeight: 600 }}>
                  {s.name}
                </span>
                <span className="hstack" style={{ gap: 10, marginLeft: 'auto' }}>
                  <span className={`fg-${tone}`} style={{ width: 90, fontSize: 12, fontWeight: 700 }}>
                    {t(`health.status.${s.status}`)}
                  </span>
                  <span className="mono t-sm" style={COL}>
                    <span className="sr-only">{t('health.srUptime')}</span>
                    {s.uptimePct}%
                  </span>
                  <span className="mono t-sm muted" style={COL}>
                    <span className="sr-only">{t('health.srP95')}</span>
                    {s.p95Ms != null ? t('health.ms', { value: s.p95Ms }) : '—'}
                  </span>
                </span>
              </div>
              {s.note && (
                <div className={`fg-${tone}`} style={{ fontSize: 12, margin: '6px 0 0 18px' }}>
                  {s.note}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Queues({ queues }: { queues: Health['queues'] }) {
  const t = useT();
  const can = useCan();
  const retry = useRetryQueue();
  if (!queues.length) return <Empty>{t('health.noQueues')}</Empty>;
  return (
    <ul className="stack plain-list">
      {queues.map((q) => {
        const busy = retry.isPending && retry.variables === q.name;
        return (
          <li ref={enterRowRef} key={q.name} className="row wrap" style={{ gap: 10, padding: '10px 0' }}>
            <span className="mono t-sm min0 ellipsis" style={{ flex: 1 }}>
              {q.name}
            </span>
            <span className="muted nowrap" style={{ fontSize: 12 }}>
              {t('health.queued', { count: q.depth })}
            </span>
            <span
              className={q.failed ? 'fg-bad nowrap' : 'fg-good nowrap'}
              style={{ width: 64, textAlign: 'right', fontWeight: 700, fontSize: 12 }}
            >
              {t('health.failed', { count: q.failed })}
            </span>
            {q.failed > 0 && can('platform.manage') && (
              <button
                type="button"
                className="btn btn--sm btn--danger"
                disabled={retry.isPending}
                aria-label={t('health.retryLabel', { count: q.failed, queue: q.name })}
                onClick={() =>
                  retry.mutate(q.name, {
                    onSuccess: (r) => toast(t('health.requeued', { count: r.requeued, queue: r.queue.name })),
                  })
                }
              >
                {busy && <Spinner />} {t('health.retry')}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Deliverability({ d }: { d: Health['deliverability'] }) {
  const t = useT();
  const tiles: { key: string; label: string; value: number; tone: Tone }[] = [
    { key: 'delivered', label: t('health.deliverability.delivered'), value: d.deliveredPct, tone: 'good' },
    { key: 'soft', label: t('health.deliverability.softBounces'), value: d.softBouncePct, tone: 'warn' },
    { key: 'hard', label: t('health.deliverability.hardBounces'), value: d.hardBouncePct, tone: 'bad' },
    { key: 'complaints', label: t('health.deliverability.complaints'), value: d.complaintPct, tone: 'bad' },
  ];
  return (
    <dl style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, margin: '6px 0 0' }}>
      {tiles.map((tile) => (
        <div key={tile.key} className="card card--inset" style={{ display: 'flex', flexDirection: 'column-reverse' }}>
          <dt className="muted" style={{ fontSize: 11.5, marginTop: 3 }}>
            {tile.label}
          </dt>
          <dd className={`display fg-${tile.tone}`} style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>
            {tile.value}%
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function HealthPage() {
  const t = useT();
  const q = useHealth();
  const status = usePlatformStatus();
  const h = q.data;
  const incident = status.data?.incident;
  const can = useCan();

  if (q.error)
    return (
      <Screen max={1150}>
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      </Screen>
    );

  return (
    <Screen max={1150} label={t('health.title')}>
      {can('platform.view') && (
        <p className="muted t-sm" style={{ margin: 0 }}>
          <Link to="/platform/monitoring">{t('health.monitoringLink')}</Link>
        </p>
      )}
      {incident && (
        <div className="callout callout--bad" role="status">
          <Dot tone="bad" size={8} style={{ marginTop: 6 }} />
          <div>
            <strong>{t('health.activeIncident')}</strong> {incident.title}{' '}
            <span className="muted">
              {t('health.posted')} <time dateTime={incident.postedAt}>{timeAgo(incident.postedAt)}</time>
            </span>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        <Card title={t('health.services')} style={{ flex: '1.4 1 420px', minWidth: 0 }}>
          {h ? (
            <Services services={h.services} />
          ) : (
            // The real list: a small column-header line, then one row per service (four today).
            <LoadingRegion>
              <div className="hstack" style={{ gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
                <Skeleton h={12} w={60} />
                <Skeleton h={12} w={40} />
              </div>
              <SkTableRows
                bare
                template="minmax(0,1fr) 90px 72px 72px"
                rows={4}
                rowStyle={{ gap: 10, padding: '13px 0' }}
                cells={['60%', 64, 48, 48]}
              />
            </LoadingRegion>
          )}
        </Card>

        <div className="stack" style={{ gap: 16, flex: '1 1 320px', minWidth: 0 }}>
          <Card title={t('health.queues')}>
            {h ? (
              <Queues queues={h.queues} />
            ) : (
              <SkTableRows template="minmax(0,1fr) 70px 64px" rows={4} rowStyle={{ gap: 10, padding: '10px 0' }} cells={['70%', 60, 52]} />
            )}
          </Card>
          <Card title={t('health.email')}>
            {h ? (
              <Deliverability d={h.deliverability} />
            ) : (
              <LoadingRegion>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 6 }}>
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} h={62} r={10} />
                  ))}
                </div>
              </LoadingRegion>
            )}
          </Card>
        </div>
      </div>
    </Screen>
  );
}
