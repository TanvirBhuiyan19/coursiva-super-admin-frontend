// Settings → "Monitoring on/off": the one-click master switch (docs/api/monitoring.md → Settings → Master switch). Off
// means the app does no monitoring work beyond its in-process counters. Toggling confirms, needs a recent password
// (the client asks on 423) and is audited server-side.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, Dot, ErrorState, Modal, Spinner } from '@/components/ui';
import { ApiError } from '@/lib/api/errors';
import { formatDateTime, timeAgo } from '@/lib/format';
import { toast } from '@/store/ui';
import { useRuntime, useSaveRuntime } from '../api';
import { SkSwitch } from './Sk';
import { useT } from '../i18n';

/** A small persistent indicator for the page header while monitoring is off. */
export function MonitoringOffBadge() {
  const t = useT();
  const q = useRuntime();
  if (!q.data || q.data.effective.enabled) return null;
  return (
    <Badge tone="warn" title={q.data.forced ? t('switch.forcedTitle') : t('switch.offTitle')}>
      <Dot tone="warn" size={6} /> {q.data.forced ? t('switch.forcedBadge') : t('switch.offBadge')}
    </Badge>
  );
}

/** At the top of every section but Settings while monitoring is off: its figures may be stale or empty. */
export function MonitoringOffCallout({ settingsHref }: { settingsHref: string | null }) {
  const t = useT();
  const q = useRuntime();
  if (!q.data || q.data.effective.enabled) return null;
  return (
    <div className="callout callout--warn" role="status">
      <div>
        <strong>{q.data.forced ? t('switch.forcedBadge') : t('switch.stateOff')}</strong>{' '}
        {q.data.forced ? t('switch.calloutForced') : t('switch.calloutBody')}{' '}
        {settingsHref && !q.data.forced && <Link to={settingsHref}>{t('switch.calloutLink')}</Link>}
      </div>
    </div>
  );
}

export function MonitoringSwitch({ canManage }: { canManage: boolean }) {
  const t = useT();
  const q = useRuntime();
  const save = useSaveRuntime();
  const [confirm, setConfirm] = useState(false);
  const d = q.data;
  const on = d?.enabled ?? true;
  const general = save.error instanceof ApiError ? save.error.message : undefined;
  const submit = () =>
    save.mutate(
      { enabled: !on },
      {
        onSuccess: (r) => {
          toast(r.enabled ? t('switch.turnedOn') : t('switch.turnedOff'));
          setConfirm(false);
        },
      },
    );
  return (
    <Card id="mon-settings-switch" title={t('switch.title')} sub={t('switch.sub')}>
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !d ? (
        <SkSwitch />
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          <div className="hstack wrap" style={{ gap: 12 }}>
            <span className="hstack" style={{ gap: 8, fontSize: 18, fontWeight: 600 }}>
              <Dot tone={d.effective.enabled ? 'good' : 'warn'} size={10} />
              {d.effective.enabled ? t('switch.stateOn') : t('switch.stateOff')}
            </span>
            {d.forced && <Badge tone="warn">{t('switch.forced')}</Badge>}
            {canManage && !d.forced && (
              <button
                type="button"
                className={on ? 'btn btn--danger' : 'btn btn--primary'}
                style={{ marginLeft: 'auto' }}
                onClick={() => setConfirm(true)}
              >
                {on ? t('switch.turnOff') : t('switch.turnOn')}
              </button>
            )}
          </div>
          <p className="muted t-sm" style={{ margin: 0 }} title={d.switchedAt ? formatDateTime(d.switchedAt) : undefined}>
            {d.switchedAt
              ? t('switch.changed', { who: d.switchedBy ?? t('switch.someone'), when: timeAgo(d.switchedAt) })
              : t('switch.neverChanged')}
          </p>
          {d.forced && (
            <div className="callout callout--warn" role="status">
              {t('switch.forcedBody')}
            </div>
          )}
          <p className="muted t-xs" style={{ margin: 0 }}>
            {d.effective.enabled ? t('switch.onExplain') : t('switch.offExplain')}
          </p>
          {d.instances.length > 0 && (
            <p className="muted t-xs" style={{ margin: 0 }}>
              {t('switch.instances', {
                count: d.instances.length,
                applied: d.instances.filter((i) => i.version >= d.version && i.enabled === d.effective.enabled).length,
              })}
            </p>
          )}
        </div>
      )}
      {confirm && d && (
        <Modal onClose={() => setConfirm(false)} label={on ? t('switch.confirmOffTitle') : t('switch.confirmOnTitle')} width={520}>
          <h2 className="card-title">{on ? t('switch.confirmOffTitle') : t('switch.confirmOnTitle')}</h2>
          <p>{on ? t('switch.confirmOffBody') : t('switch.confirmOnBody')}</p>
          {on && (
            <ul className="t-sm" style={{ margin: '0 0 8px', paddingLeft: 18 }}>
              <li>{t('switch.offEffects.tracing')}</li>
              <li>{t('switch.offEffects.collectors')}</li>
              <li>{t('switch.offEffects.notifications')}</li>
              <li>{t('switch.offEffects.uptime')}</li>
              <li>{t('switch.offEffects.stack')}</li>
            </ul>
          )}
          {general && (
            <div className="callout callout--bad" role="alert">
              {general}
            </div>
          )}
          <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="button" className="btn" onClick={() => setConfirm(false)}>
              {t('settings.cancel')}
            </button>
            <button type="button" className={on ? 'btn btn--danger' : 'btn btn--primary'} disabled={save.isPending} onClick={submit}>
              {save.isPending && <Spinner />} {on ? t('switch.confirmOff') : t('switch.confirmOn')}
            </button>
          </div>
        </Modal>
      )}
    </Card>
  );
}
