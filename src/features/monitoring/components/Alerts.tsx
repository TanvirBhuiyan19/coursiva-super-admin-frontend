import { useState } from 'react';
import { Badge, Card, ChipGroup, ConfirmButton, Dot, Empty, ErrorState } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import type { Tone } from '@/lib/domain';
import { useT as useCommonT } from '@/lib/i18n/common';
import { toast } from '@/store/ui';
import { useAlerts, useExpireSilence, useRules, useSilences } from '../api';
import { formatClock, formatValue, matcherText, since } from '../format';
import { SkDataTable, SkItems } from './Sk';
import { useT } from '../i18n';
import type { Matcher, MonitoringAlert } from '../types';
import { matchersFor } from '../lib';
import { useMonitoringView } from '../view';
import { AlertCounts } from './Overview';
import { SourceNotice } from './Panel';
import { SilenceModal } from './SilenceModal';
import { DataTable } from './Table';
import { U } from '../keys';

const SEVERITIES = ['critical', 'warning', 'info', 'other'] as const;
type SeverityGroup = (typeof SEVERITIES)[number];
const SEV_TONE: Record<SeverityGroup, Tone> = { critical: 'bad', warning: 'warn', info: 'info', other: 'flat' };
const groupOf = (s: string): SeverityGroup => (s === 'critical' || s === 'warning' || s === 'info' ? s : 'other');

function AlertItem({ a, canManage, onSilence }: { a: MonitoringAlert; canManage: boolean; onSilence: (a: MonitoringAlert) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const tone: Tone = a.state === 'firing' ? SEV_TONE[groupOf(a.severity)] : 'flat';
  return (
    <li className="row" style={{ display: 'block', padding: '12px 0' }}>
      <div className="hstack wrap" style={{ gap: 8 }}>
        <Dot tone={tone} size={8} />
        <span style={{ fontWeight: 600 }}>{a.name}</span>
        <Badge tone={a.state === 'firing' ? tone : 'flat'} style={{ fontSize: 11 }}>
          {t(`alerts.state.${a.state}`)}
        </Badge>
        {a.inhibited && <Badge style={{ fontSize: 11 }}>{t('alerts.inhibited')}</Badge>}
        <span className="muted t-xs" title={t('alerts.startedAt', { time: formatClock(a.startsAt) })}>
          {t('alerts.since', { duration: since(a.startsAt) })}
        </span>
        <span className="hstack" style={{ gap: 10, marginLeft: 'auto' }}>
          {a.runbookUrl && (
            <a href={a.runbookUrl} target="_blank" rel="noreferrer noopener">
              {t('alerts.runbook')}
            </a>
          )}
          {a.grafanaUrl && (
            <a href={a.grafanaUrl} target="_blank" rel="noreferrer noopener">
              {t('alerts.grafana')}
            </a>
          )}
          {canManage && a.state !== 'pending' && (
            <button
              type="button"
              className="btn btn--sm"
              aria-label={t('alerts.silenceLabel', { name: a.name })}
              onClick={() => onSilence(a)}
            >
              {t('alerts.silence')}
            </button>
          )}
        </span>
      </div>
      {a.summary && <div style={{ marginTop: 4 }}>{a.summary}</div>}
      {a.description && (
        <div className="muted t-xs" style={{ marginTop: 2, whiteSpace: 'pre-wrap' }}>
          {a.description}
        </div>
      )}
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ marginTop: 4, padding: '2px 0' }}
      >
        {t('alerts.labels')}
      </button>
      {open && (
        <ul className="plain-list hstack wrap" style={{ gap: 6, marginTop: 4 }}>
          {a.labels.map((l) => (
            <li key={l.name}>
              <code className="t-xs">
                {l.name}={l.value}
              </code>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function AlertList({ onSilence }: { onSilence: (a: MonitoringAlert) => void }) {
  const t = useT();
  const can = useCan();
  const { auto } = useMonitoringView();
  const q = useAlerts(auto);
  if (q.isPending) return <SkItems rows={4} />;
  if (q.error) return <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (d.status === 'unavailable' || d.status === 'error')
    return <SourceNotice status={d.status} source="Alertmanager" message={d.message} />;
  return (
    <>
      <AlertCounts data={d} />
      {d.pendingStatus === 'error' && <p className="t-xs fg-warn">{t('alerts.pendingUnavailable')}</p>}
      {d.alerts.length === 0 ? (
        <Empty>{t('alerts.noneFiring')}</Empty>
      ) : (
        SEVERITIES.map((sev) => {
          const list = d.alerts.filter((a) => groupOf(a.severity) === sev);
          if (!list.length) return null;
          return (
            <section key={sev} aria-label={t(`alerts.severity.${sev}`)} style={{ marginTop: 12 }}>
              <h3 className="t-sm hstack" style={{ gap: 6, margin: 0 }}>
                <Dot tone={SEV_TONE[sev]} /> {t(`alerts.severity.${sev}`)} <span className="muted">({list.length})</span>
              </h3>
              <ul className="plain-list">
                {list.map((a) => (
                  <AlertItem key={a.id} a={a} canManage={can('platform.manage')} onSilence={onSilence} />
                ))}
              </ul>
            </section>
          );
        })
      )}
    </>
  );
}

type RuleFilter = 'all' | 'active' | 'broken';

function Rules() {
  const t = useT();
  const { auto } = useMonitoringView();
  const q = useRules(auto);
  const [filter, setFilter] = useState<RuleFilter>('all');
  const rules = q.data?.rules ?? [];
  const shown = rules.filter((r) => (filter === 'all' ? true : filter === 'active' ? r.state !== 'inactive' : r.health !== 'ok'));
  return (
    <Card
      title={t('alerts.rulesTitle')}
      id="mon-rules"
      sub={q.data?.status === 'ok' ? t('alerts.rulesCount', { count: rules.length }) : undefined}
      right={
        <ChipGroup
          label={t('alerts.rulesFilter')}
          caption={t('alerts.rulesFilterCaption')}
          value={filter}
          onChange={setFilter}
          options={(['all', 'active', 'broken'] as const).map((v) => [v, t(`alerts.rulesFilterOptions.${v}`)] as const)}
        />
      }
    >
      {q.isPending ? (
        <SkDataTable
          widths={['minmax(180px, 2fr)', 'minmax(100px, 1fr)', '100px', '90px', '70px', '80px']}
          min={640}
          rows={5}
          cells={['two', '70%', { w: 70, h: 22, r: 11 }, { w: 60, h: 22, r: 11 }, 40, 50]}
        />
      ) : q.error ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.status !== 'ok' ? (
        q.data.status === 'empty' ? (
          <Empty>{t('alerts.noRules')}</Empty>
        ) : (
          <SourceNotice status={q.data.status} source="Prometheus" message={q.data.message} />
        )
      ) : (
        <DataTable
          label={t('alerts.rulesTitle')}
          min={640}
          columns={[
            { label: t('alerts.rule'), width: 'minmax(180px, 2fr)' },
            { label: t('alerts.group'), width: 'minmax(100px, 1fr)' },
            { label: t('overview.status'), width: '100px' },
            { label: t('alerts.health'), width: '90px' },
            { label: t('alerts.for'), width: '70px', align: 'right' },
            { label: t('alerts.runbook'), width: '80px' },
          ]}
          rows={shown.map((r) => ({
            key: `${r.group}/${r.name}`,
            cells: [
              <div>
                <div style={{ fontWeight: 600 }} className="ellipsis">
                  {r.name}
                </div>
                <div className="muted t-xs ellipsis">{r.summary}</div>
                {r.lastError && <div className="fg-bad t-xs">{t('alerts.lastError', { error: r.lastError })}</div>}
              </div>,
              <span className="muted t-xs">{r.group}</span>,
              <Badge tone={r.state === 'firing' ? 'bad' : r.state === 'pending' ? 'warn' : 'good'} style={{ fontSize: 11 }}>
                {t(`alerts.ruleState.${r.state}`)}
              </Badge>,
              <span className={r.health === 'err' ? 'fg-bad' : 'muted'}>{t(`alerts.ruleHealth.${r.health}`)}</span>,
              <span className="mono t-xs">{r.forSeconds ? formatValue(r.forSeconds, U.s) : '—'}</span>,
              r.runbookUrl ? (
                <a href={r.runbookUrl} target="_blank" rel="noreferrer noopener">
                  {t('alerts.runbook')}
                </a>
              ) : (
                '—'
              ),
            ],
          }))}
        />
      )}
    </Card>
  );
}

function Silences({ onNew }: { onNew: () => void }) {
  const t = useT();
  const can = useCan();
  const { auto } = useMonitoringView();
  const q = useSilences(auto);
  const expire = useExpireSilence();
  const canManage = can('platform.manage');
  return (
    <Card
      title={t('alerts.silencesTitle')}
      id="mon-silences"
      right={
        canManage ? (
          <button type="button" className="btn btn--sm btn--outline-accent" onClick={onNew}>
            {t('alerts.newSilence')}
          </button>
        ) : (
          <span className="t-xs muted">{t('alerts.readOnly')}</span>
        )
      }
    >
      {q.isPending ? (
        <SkItems rows={3} />
      ) : q.error ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.status !== 'ok' ? (
        q.data.status === 'empty' ? (
          <Empty>{t('alerts.noSilences')}</Empty>
        ) : (
          <SourceNotice status={q.data.status} source="Alertmanager" message={q.data.message} />
        )
      ) : (
        <ul className="plain-list" aria-label={t('alerts.silencesTitle')}>
          {q.data.silences.map((s) => {
            const text = matcherText(s.matchers);
            return (
              <li key={s.id} className="row wrap" style={{ gap: 10, padding: '10px 0', opacity: s.state === 'expired' ? 0.65 : 1 }}>
                <Badge tone={s.state === 'active' ? 'info' : 'flat'} style={{ fontSize: 11 }}>
                  {t(`alerts.silenceState.${s.state}`)}
                </Badge>
                <div className="min0" style={{ flex: '1 1 240px' }}>
                  <code className="t-xs" style={{ wordBreak: 'break-all' }}>
                    {text}
                  </code>
                  <div className="muted t-xs">
                    {s.comment} · {t('alerts.createdBy', { who: s.createdBy })}
                  </div>
                </div>
                <span className="muted t-xs nowrap">
                  {s.state === 'expired'
                    ? t('alerts.ended', { time: formatClock(s.endsAt, false) })
                    : s.state === 'pending'
                      ? t('alerts.starts', { time: formatClock(s.startsAt, false) })
                      : t('alerts.ends', { time: formatClock(s.endsAt, false) })}
                </span>
                {canManage && s.state !== 'expired' && (
                  <ConfirmButton
                    className="btn btn--sm btn--danger"
                    confirmLabel={t('alerts.expireConfirm')}
                    pending={expire.isPending && expire.variables === s.id}
                    onConfirm={() => expire.mutate(s.id, { onSuccess: () => toast(t('alerts.expired')) })}
                  >
                    {t('alerts.expire')}
                    <span className="sr-only"> {text}</span>
                  </ConfirmButton>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export function Alerts() {
  const t = useT();
  const tc = useCommonT();
  const [silencing, setSilencing] = useState<{ matchers: Matcher[] } | null>(null);
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Card title={t('alerts.title')} id="mon-alerts">
        <AlertList onSilence={(a) => setSilencing({ matchers: matchersFor(a) })} />
      </Card>
      <Silences onNew={() => setSilencing({ matchers: [{ name: 'alertname', value: '', isRegex: false, isEqual: true }] })} />
      <Rules />
      {silencing && <SilenceModal initial={silencing.matchers} onClose={() => setSilencing(null)} cancelLabel={tc('actions.cancel')} />}
    </div>
  );
}
