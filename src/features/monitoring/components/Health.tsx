// Settings → "Monitoring health" (docs/api/monitoring.md → Settings → Health): is monitoring itself working? Each stack
// component, the ops endpoint tokens, the uptime targets served now, the last alert received, each channel's last
// delivery, the master switch and each app process's heartbeat. Read-only (platform.view).
import { Badge, Card, Dot, Empty, ErrorState, Spinner } from '@/components/ui';
import type { Tone } from '@/lib/domain';
import { formatDateTime, timeAgo } from '@/lib/format';
import { useMonitoringHealth } from '../api';
import { SkDataTable } from './Sk';
import { useT } from '../i18n';
import type { MonitoringHealthComponent, MonitoringTokenState } from '../types';
import { DataTable } from './Table';

function ComponentStatus({ c }: { c: MonitoringHealthComponent }) {
  const t = useT();
  const [tone, label]: [Tone, string] = !c.configured
    ? ['flat', t('health.notConnected')]
    : c.up === null
      ? ['info', t('health.linked')]
      : c.up
        ? ['good', t('health.up')]
        : ['bad', t('health.down')];
  return (
    <span className="stack" style={{ gap: 2 }}>
      <span className="hstack" style={{ gap: 6 }}>
        <Dot tone={tone} size={7} />
        {label}
      </span>
      {c.message && <span className="muted t-xs">{c.message}</span>}
    </span>
  );
}

function TokenBadge({ s }: { s: MonitoringTokenState }) {
  const t = useT();
  const [tone, label]: [Tone, string] = !s.configured
    ? ['flat', t('health.token.missing')]
    : s.validFormat
      ? ['good', t('health.token.ok')]
      : ['bad', t('health.token.invalid')];
  return <Badge tone={tone}>{label}</Badge>;
}

export function Health() {
  const t = useT();
  const q = useMonitoringHealth();
  const d = q.data;
  return (
    <Card
      id="mon-settings-health"
      title={t('health.title')}
      sub={t('health.sub')}
      right={
        <button type="button" className="btn btn--sm" disabled={q.isFetching} onClick={() => void q.refetch()}>
          {q.isFetching && <Spinner />} {t('health.refresh')}
        </button>
      }
    >
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !d ? (
        <SkDataTable widths={['minmax(0, 1fr)', 'minmax(0, 1.6fr)', 'minmax(0, 0.8fr)', '90px']} min={560} rows={5} />
      ) : (
        <div className="stack" style={{ gap: 16 }}>
          <div className="hstack wrap" style={{ gap: 12 }}>
            <span className="hstack" style={{ gap: 6, fontWeight: 600 }}>
              <Dot tone={d.switch.effective ? 'good' : 'warn'} size={8} />
              {t('health.switchTitle')}:{' '}
              {d.switch.effective
                ? t('health.switchOn', { version: d.switch.version })
                : t('health.switchOff', { version: d.switch.version })}
            </span>
            {d.switch.forced && <Badge tone="warn">{t('health.switchForced')}</Badge>}
            <span className="muted t-sm">{t('health.sdTargets', { count: d.sdTargets })}</span>
            <span className="muted t-sm" title={d.lastAlertReceivedAt ? formatDateTime(d.lastAlertReceivedAt) : undefined}>
              {d.lastAlertReceivedAt ? t('health.lastAlert', { time: timeAgo(d.lastAlertReceivedAt) }) : t('health.noAlert')}
            </span>
          </div>
          <div>
            <h3 className="field-label">{t('health.components')}</h3>
            <DataTable
              label={t('health.components')}
              min={560}
              columns={[
                { label: t('health.component'), width: 'minmax(0, 1fr)' },
                { label: t('health.status'), width: 'minmax(0, 1.6fr)' },
                { label: t('health.version'), width: 'minmax(0, 0.8fr)' },
                { label: t('health.latency'), width: '90px' },
              ]}
              rows={d.components.map((c) => ({
                key: c.key,
                cells: [
                  c.name,
                  <ComponentStatus key="s" c={c} />,
                  c.version ?? '—',
                  c.latencyMs != null ? t('health.ms', { ms: c.latencyMs }) : '—',
                ],
              }))}
            />
          </div>
          <div className="grid-2" style={{ gap: 16 }}>
            <div>
              <h3 className="field-label">{t('health.endpoints')}</h3>
              <ul className="plain-list stack" style={{ gap: 6 }}>
                <li className="hstack wrap" style={{ gap: 8 }}>
                  <span>{t('health.webhookToken')}</span>
                  <TokenBadge s={d.webhookToken} />
                </li>
                <li className="hstack wrap" style={{ gap: 8 }}>
                  <span>{t('health.targetsToken')}</span>
                  <TokenBadge s={d.targetsToken} />
                </li>
              </ul>
            </div>
            <div>
              <h3 className="field-label">{t('health.channels')}</h3>
              {d.channels.length === 0 ? (
                <p className="muted t-sm" style={{ margin: 0 }}>
                  {t('health.noChannels')}
                </p>
              ) : (
                <ul className="plain-list stack" style={{ gap: 6 }} aria-label={t('health.channels')}>
                  {d.channels.map((c) => {
                    const ok = c.lastStatus === 'sent';
                    return (
                      <li key={c.id} className="hstack wrap t-sm" style={{ gap: 8 }}>
                        <span style={{ fontWeight: 500 }}>{c.name}</span>
                        {!c.enabled && <Badge tone="warn">{t('settings.off')}</Badge>}
                        <span className="hstack muted t-xs" style={{ gap: 6, overflowWrap: 'anywhere' }}>
                          {c.lastStatus && c.lastDeliveredAt ? (
                            <>
                              <Dot tone={ok ? 'good' : 'bad'} size={6} />
                              {ok
                                ? t('settings.channels.lastSent', { time: timeAgo(c.lastDeliveredAt) })
                                : t('settings.channels.lastFailed', { time: timeAgo(c.lastDeliveredAt), error: c.lastError ?? '' })}
                            </>
                          ) : (
                            t('settings.channels.never')
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
          <div>
            <h3 className="field-label">{t('health.instances')}</h3>
            {d.instances.length === 0 ? (
              <Empty>{t('health.noInstances')}</Empty>
            ) : (
              <DataTable
                label={t('health.instances')}
                min={520}
                columns={[
                  { label: t('health.instance'), width: 'minmax(0, 1.4fr)' },
                  { label: t('health.applied'), width: '80px' },
                  { label: t('health.seen'), width: 'minmax(0, 1fr)' },
                  { label: t('health.flags'), width: 'minmax(0, 1fr)' },
                ]}
                rows={d.instances.map((i) => ({
                  key: i.id,
                  cells: [
                    <span key="n" className="stack" style={{ gap: 2 }}>
                      <code className="t-xs">{i.id}</code>
                      <span className="muted t-xs">{i.kind}</span>
                    </span>,
                    String(i.version),
                    <span key="s" title={formatDateTime(i.seenAt)}>
                      {timeAgo(i.seenAt)}
                    </span>,
                    <span key="f" className="hstack wrap" style={{ gap: 4 }}>
                      {i.lagging && <Badge tone="warn">{t('health.lagging')}</Badge>}
                      {i.stale && <Badge tone="bad">{t('health.stale')}</Badge>}
                      {!i.lagging && !i.stale && <Badge tone="good">{t('health.current')}</Badge>}
                    </span>,
                  ],
                }))}
              />
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
