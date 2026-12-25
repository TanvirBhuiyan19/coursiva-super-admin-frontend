// Monitoring → Settings (docs/api/monitoring.md → Settings): the master switch and Advanced, monitoring health, general
// facts, SLO targets and alert thresholds, alert channels and routing, alert history, uptime checks, maintenance windows
// and export/import. Every write needs platform.manage and a
// recent password (the client asks for it on 423) and is audited server-side.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ErrorState, Select, Spinner, UnsavedChangesGuard } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { toCamel } from '@/lib/api/case';
import { ApiError } from '@/lib/api/errors';
import { num } from '@/lib/format';
import { toast } from '@/store/ui';
import { useMonitoringGeneral, useSaveTargets, useTargets } from '../api';
import { useT } from '../i18n';
import { CONNECTIONS_HREF } from '../lib';
import type { MonitoringTarget, TargetKey } from '../types';
import { SkFields } from './Sk';
import { Advanced } from './Advanced';
import { Health } from './Health';
import { AlertHistory, Channels, NotificationRules } from './Notifications';
import { MonitoringSwitch } from './Switch';
import { DataTable } from './Table';
import { Transfer } from './Transfer';
import { Maintenance, UptimeChecks } from './UptimeSettings';

export function ReadOnlyNote() {
  const t = useT();
  return (
    <div className="callout" role="note">
      {t('settings.readOnly')}
    </div>
  );
}

function General() {
  const t = useT();
  const q = useMonitoringGeneral();
  const d = q.data;
  const link = (url: string | null) =>
    url ? (
      <a href={url} target="_blank" rel="noreferrer noopener">
        {url}
      </a>
    ) : (
      <span className="muted">{t('settings.general.notSet')}</span>
    );
  return (
    <Card
      id="mon-settings-general"
      title={t('settings.general.title')}
      sub={t('settings.general.sub')}
      right={<Link to={CONNECTIONS_HREF}>{t('settings.general.editInConnections')}</Link>}
    >
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !d ? (
        <SkFields fields={4} />
      ) : (
        <div className="grid-2" style={{ gap: 16 }}>
          <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, auto) minmax(0, 1fr)', gap: '8px 16px', margin: 0 }}>
            <dt>{t('settings.general.environment')}</dt>
            <dd>{d.environment ?? <span className="muted">{t('settings.general.notSet')}</span>}</dd>
            <dt>{t('settings.general.via')}</dt>
            <dd>{t(`settings.general.viaValues.${d.via ?? 'none'}`)}</dd>
            <dt>{t('settings.general.grafana')}</dt>
            <dd style={{ overflowWrap: 'anywhere' }}>{link(d.grafanaUrl)}</dd>
            <dt>{t('settings.general.runbooks')}</dt>
            <dd style={{ overflowWrap: 'anywhere' }}>{link(d.runbookBaseUrl)}</dd>
          </dl>
          <div className="stack" style={{ gap: 12 }}>
            <div>
              <h3 className="field-label">{t('settings.general.opsTitle')}</h3>
              <ul className="plain-list stack" style={{ gap: 6 }}>
                {OPS_ENDPOINTS.map((k) => [k, d[k]] as const).map(([k, ep]) => (
                  <li key={k} className="hstack wrap" style={{ gap: 8 }}>
                    <span>{t(`settings.general.${k}`)}</span>
                    <code className="t-xs">{ep.path}</code>
                    <Badge tone={ep.configured ? 'good' : 'flat'}>
                      {ep.configured ? t('settings.general.tokenSet') : t('settings.general.tokenMissing')}
                    </Badge>
                  </li>
                ))}
              </ul>
              <p className="muted t-xs" style={{ marginTop: 6 }}>
                {t('settings.general.opsHint')}
              </p>
            </div>
            <div>
              <h3 className="field-label">{t('settings.general.retention')}</h3>
              <DataTable
                label={t('settings.general.retention')}
                min={280}
                columns={[
                  { label: t('settings.general.store'), width: 'minmax(0, 1.4fr)' },
                  { label: t('settings.general.kept'), width: 'minmax(0, 1fr)' },
                ]}
                rows={d.retention.map((r) => ({ key: r.store, cells: [r.store, r.retention] }))}
              />
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

const OPS_ENDPOINTS = ['alertsWebhook', 'targetsSd'] as const;
const SLO_KEYS: readonly TargetKey[] = ['slo_availability', 'slo_latency', 'slo_latency_threshold', 'slo_jobs'];
const fmt = (v: number) => num(v);

function TargetRow({
  target,
  value,
  error,
  disabled,
  onChange,
}: {
  target: MonitoringTarget;
  value: string;
  error: string | undefined;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  const t = useT();
  const unit = t(`settings.targets.units.${target.unit}`);
  const id = `mon-target-${target.key}`;
  const hintId = `${id}-hint`;
  const changed = Number(value) !== target.default;
  const hint =
    target.choices.length > 0
      ? t('settings.targets.choicesHint', { value: `${fmt(target.default)} ${unit}`.trim() })
      : t('settings.targets.hint', { value: `${fmt(target.default)} ${unit}`.trim(), min: fmt(target.min), max: fmt(target.max) });
  return (
    <li
      className="row"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8, alignItems: 'center', padding: '8px 0' }}
    >
      <div style={{ minWidth: 0 }}>
        <label htmlFor={id} style={{ fontWeight: 500 }}>
          {t(`settings.targets.labels.${target.key}`)}
        </label>{' '}
        {changed && <Badge tone="info">{t('settings.targets.changed')}</Badge>}
        <div id={hintId} className="muted t-xs">
          {hint}
        </div>
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
      </div>
      <span className="hstack" style={{ gap: 6 }}>
        {target.choices.length > 0 ? (
          <Select
            id={id}
            className="select"
            label={t(`settings.targets.labels.${target.key}`)}
            value={value}
            onChange={onChange}
            disabled={disabled}
            options={target.choices.map((c) => [String(c), fmt(c)] as const)}
          />
        ) : (
          <input
            id={id}
            className="input"
            type="number"
            inputMode="decimal"
            step="any"
            min={target.min}
            max={target.max}
            value={value}
            disabled={disabled}
            aria-describedby={hintId}
            aria-invalid={error ? true : undefined}
            onChange={(e) => onChange(e.target.value)}
            style={{ width: 120, textAlign: 'right' }}
          />
        )}
        <span className="muted t-sm" style={{ minWidth: 40 }}>
          {unit}
        </span>
      </span>
    </li>
  );
}

function TargetsForm({ targets, canManage }: { targets: MonitoringTarget[]; canManage: boolean }) {
  const t = useT();
  const save = useSaveTargets();
  const initial = Object.fromEntries(targets.map((x) => [x.key, String(x.value)])) as Record<TargetKey, string>;
  const [draft, setDraft] = useState(initial);
  const changes = targets.filter((x) => draft[x.key] !== initial[x.key]);
  const dirty = changes.length > 0;
  const fieldErrors = save.error instanceof ApiError ? save.error.fieldErrors : {};
  const general = save.error instanceof ApiError && !save.error.isValidation ? save.error.message : undefined;
  const submit = () =>
    save.mutate(
      { values: changes.map((x) => ({ key: x.key, value: Number(draft[x.key]) })) },
      { onSuccess: () => toast(t('settings.targets.saved')) },
    );
  const group = (title: string, list: MonitoringTarget[]) => (
    <div>
      <h3 className="field-label">{title}</h3>
      <ul className="plain-list">
        {list.map((x) => (
          <TargetRow
            key={x.key}
            target={x}
            value={draft[x.key]}
            error={fieldErrors[`values.${toCamel(x.key)}`]?.[0]}
            disabled={!canManage || save.isPending}
            onChange={(v) => setDraft((d) => ({ ...d, [x.key]: v }))}
          />
        ))}
      </ul>
    </div>
  );
  return (
    <form
      // The server's messages show inline (bounds per setting), not the browser's tooltip.
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <UnsavedChangesGuard when={dirty} />
      <div className="grid-2" style={{ gap: 24 }}>
        {group(
          t('settings.targets.slos'),
          targets.filter((x) => SLO_KEYS.includes(x.key)),
        )}
        {group(
          t('settings.targets.thresholds'),
          targets.filter((x) => !SLO_KEYS.includes(x.key)),
        )}
      </div>
      {general && (
        <div className="callout callout--bad" role="alert" style={{ marginTop: 12 }}>
          {general}
        </div>
      )}
      {canManage && (
        <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn" disabled={!dirty || save.isPending} onClick={() => setDraft(initial)}>
            {t('settings.targets.discard')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!dirty || save.isPending}>
            {save.isPending && <Spinner />} {t('settings.targets.save')}
          </button>
        </div>
      )}
    </form>
  );
}

function Targets({ canManage }: { canManage: boolean }) {
  const t = useT();
  const q = useTargets();
  return (
    <Card id="mon-settings-targets" title={t('settings.targets.title')} sub={t('settings.targets.sub')}>
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <SkFields fields={6} />
      ) : (
        // Re-mounted when the saved values change, so the draft starts from them.
        <TargetsForm key={q.data.map((x) => `${x.key}=${String(x.value)}`).join('&')} targets={q.data} canManage={canManage} />
      )}
    </Card>
  );
}

export interface HistoryFilter {
  status: string;
  severity: string;
  page: number;
}

export function Settings({ history, onHistory }: { history: HistoryFilter; onHistory: (patch: Partial<HistoryFilter>) => void }) {
  const can = useCan();
  const canManage = can('platform.manage');
  return (
    <div className="stack" style={{ gap: 16 }}>
      {!canManage && <ReadOnlyNote />}
      <MonitoringSwitch canManage={canManage} />
      <Advanced canManage={canManage} />
      <Health />
      <General />
      <Targets canManage={canManage} />
      <Channels canManage={canManage} />
      <NotificationRules canManage={canManage} />
      <AlertHistory filter={history} onFilter={onHistory} canManage={canManage} />
      <UptimeChecks canManage={canManage} />
      <Maintenance canManage={canManage} />
      <Transfer canManage={canManage} />
    </div>
  );
}
