// Settings → Advanced (docs/api/monitoring.md → Settings → Advanced): per-component toggles under the master switch,
// sampling, console limits and notification safety. A partial PUT of what changed; needs a recent password (423) and is
// audited server-side.
import { useState, type ReactNode } from 'react';
import { Badge, Card, Chip, ErrorState, Spinner, Toggle, UnsavedChangesGuard } from '@/components/ui';
import { ApiError } from '@/lib/api/errors';
import { num } from '@/lib/format';
import { toast } from '@/store/ui';
import { useChannels, useRuntime, useSaveRuntime } from '../api';
import { SkFields } from './Sk';
import { useT } from '../i18n';
import {
  RUNTIME_COMPONENTS,
  type MonitoringChannel,
  type MonitoringRuntime,
  type MonitoringRuntimeInput,
  type RuntimeComponent,
} from '../types';

type NumKey =
  | 'sampleRatio'
  | 'collectorSeconds'
  | 'logMaxRangeHours'
  | 'logMaxLines'
  | 'panelCacheSeconds'
  | 'channelMaxPerHour'
  | 'groupWaitSeconds'
  | 'escalationMinutes';
type Unit = 'seconds' | 'hours' | 'lines' | 'minutes' | 'perHour' | null;

/** [key, min, max, step, unit] as the backends' bounds. */
const NUMBERS: Record<NumKey, [number, number, number, Unit]> = {
  sampleRatio: [0, 1, 0.01, null],
  collectorSeconds: [10, 600, 1, 'seconds'],
  logMaxRangeHours: [1, 720, 1, 'hours'],
  logMaxLines: [10, 1000, 1, 'lines'],
  panelCacheSeconds: [5, 300, 1, 'seconds'],
  channelMaxPerHour: [1, 1000, 1, 'perHour'],
  groupWaitSeconds: [0, 600, 1, 'seconds'],
  escalationMinutes: [0, 1440, 1, 'minutes'],
};
const NUM_KEYS = Object.keys(NUMBERS) as NumKey[];

interface Draft {
  toggles: Record<RuntimeComponent, boolean>;
  numbers: Record<NumKey, string>;
  escalationChannelIds: string[];
}

const draftOf = (r: MonitoringRuntime): Draft => ({
  toggles: Object.fromEntries(RUNTIME_COMPONENTS.map((k) => [k, r[k]])) as Record<RuntimeComponent, boolean>,
  numbers: Object.fromEntries(NUM_KEYS.map((k) => [k, String(r[k])])) as Record<NumKey, string>,
  escalationChannelIds: r.escalationChannelIds,
});
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
/** An empty box is sent as null so the server says what it needs (never a silent 0). */
const toNumber = (v: string) => (v.trim() === '' ? Number.NaN : Number(v));

function NumberRow({
  k,
  value,
  error,
  disabled,
  onChange,
  hint,
  badge,
}: {
  k: NumKey;
  value: string;
  error: string | undefined;
  disabled: boolean;
  onChange: (v: string) => void;
  hint?: string;
  badge?: ReactNode;
}) {
  const t = useT();
  const [min, max, step, unit] = NUMBERS[k];
  const id = `mon-adv-${k}`;
  const hintId = `${id}-hint`;
  return (
    <li
      className="row"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8, alignItems: 'center', padding: '8px 0' }}
    >
      <div style={{ minWidth: 0 }}>
        <label htmlFor={id} style={{ fontWeight: 500 }}>
          {t(`advanced.${k}`)}
        </label>{' '}
        {badge}
        <div id={hintId} className="muted t-xs">
          {[hint, t('advanced.bounds', { min: num(min), max: num(max) })].filter(Boolean).join(' · ')}
        </div>
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
      </div>
      <span className="hstack" style={{ gap: 6 }}>
        <input
          id={id}
          className="input"
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-describedby={hintId}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
          style={{ width: 110, textAlign: 'right' }}
        />
        <span className="muted t-sm" style={{ minWidth: 48 }}>
          {unit ? t(`advanced.units.${unit}`) : ''}
        </span>
      </span>
    </li>
  );
}

function AdvancedForm({ runtime, channels, canManage }: { runtime: MonitoringRuntime; channels: MonitoringChannel[]; canManage: boolean }) {
  const t = useT();
  const save = useSaveRuntime();
  const initial = draftOf(runtime);
  const [draft, setDraft] = useState(initial);
  const changedToggles = RUNTIME_COMPONENTS.filter((k) => draft.toggles[k] !== initial.toggles[k]);
  const changedNumbers = NUM_KEYS.filter((k) => draft.numbers[k] !== initial.numbers[k]);
  const escalationChanged = !sameIds(draft.escalationChannelIds, initial.escalationChannelIds);
  const dirty = changedToggles.length > 0 || changedNumbers.length > 0 || escalationChanged;
  const err = save.error instanceof ApiError ? save.error.fieldErrors : {};
  const general = save.error instanceof ApiError && !save.error.isValidation ? save.error.message : undefined;
  const disabled = !canManage || save.isPending;
  const ratio = Number(draft.numbers.sampleRatio);
  const recommended = draft.numbers.sampleRatio.trim() !== '' && ratio >= 0.05 && ratio <= 0.1;

  const submit = () => {
    const input: MonitoringRuntimeInput = {};
    for (const k of changedToggles) input[k] = draft.toggles[k];
    for (const k of changedNumbers) input[k] = toNumber(draft.numbers[k]);
    if (escalationChanged) input.escalationChannelIds = draft.escalationChannelIds;
    save.mutate(input, { onSuccess: () => toast(t('advanced.saved')) });
  };
  const setNum = (k: NumKey) => (v: string) => setDraft((d) => ({ ...d, numbers: { ...d.numbers, [k]: v } }));
  const row = (k: NumKey, extra: { hint?: string; badge?: ReactNode } = {}) => (
    <NumberRow key={k} k={k} value={draft.numbers[k]} error={err[k]?.[0]} disabled={disabled} onChange={setNum(k)} {...extra} />
  );

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <UnsavedChangesGuard when={dirty} />
      <div className="grid-2" style={{ gap: 24 }}>
        <div>
          <h3 className="field-label">{t('advanced.components')}</h3>
          <p className="muted t-xs" style={{ margin: '0 0 4px' }}>
            {t('advanced.componentsHint')}
          </p>
          <ul className="plain-list">
            {RUNTIME_COMPONENTS.map((k) => {
              const live = runtime.effective[k];
              return (
                <li
                  key={k}
                  className="row"
                  style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8, alignItems: 'center', padding: '8px 0' }}
                >
                  <div style={{ minWidth: 0 }}>
                    <span className="hstack wrap" style={{ gap: 8 }}>
                      <span style={{ fontWeight: 500 }}>{t(`advanced.names.${k}`)}</span>
                      <Badge tone={live ? 'good' : 'flat'}>{live ? t('advanced.inEffect') : t('advanced.notInEffect')}</Badge>
                    </span>
                    <div className="muted t-xs">{t(`advanced.descs.${k}`)}</div>
                  </div>
                  <Toggle
                    on={draft.toggles[k]}
                    disabled={disabled}
                    label={t(`advanced.names.${k}`)}
                    onChange={(on) => setDraft((d) => ({ ...d, toggles: { ...d.toggles, [k]: on } }))}
                  />
                </li>
              );
            })}
          </ul>
          <h3 className="field-label" style={{ marginTop: 16 }}>
            {t('advanced.sampling')}
          </h3>
          <ul className="plain-list">
            {row('sampleRatio', {
              hint: t('advanced.sampleRatioHint'),
              badge: recommended ? <Badge tone="good">{t('advanced.recommended')}</Badge> : undefined,
            })}
            {row('collectorSeconds')}
          </ul>
        </div>
        <div>
          <h3 className="field-label">{t('advanced.limits')}</h3>
          <ul className="plain-list">
            {row('logMaxRangeHours')}
            {row('logMaxLines')}
            {row('panelCacheSeconds')}
          </ul>
          <h3 className="field-label" style={{ marginTop: 16 }}>
            {t('advanced.safety')}
          </h3>
          <ul className="plain-list">
            {row('channelMaxPerHour', { hint: t('advanced.channelMaxPerHourHint') })}
            {row('groupWaitSeconds', { hint: t('advanced.groupWaitHint') })}
            {row('escalationMinutes', { hint: t('advanced.escalationHint') })}
          </ul>
          <fieldset style={{ border: 0, padding: 0, margin: '8px 0 0' }} disabled={disabled}>
            <legend className="field-label">{t('advanced.escalationChannels')}</legend>
            {channels.length === 0 ? (
              <p className="muted t-sm" style={{ margin: 0 }}>
                {t('advanced.noChannels')}
              </p>
            ) : (
              <div className="hstack wrap" style={{ gap: 6 }}>
                {channels.map((c) => (
                  <Chip
                    key={c.id}
                    size="sm"
                    disabled={disabled}
                    on={draft.escalationChannelIds.includes(c.id)}
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        escalationChannelIds: d.escalationChannelIds.includes(c.id)
                          ? d.escalationChannelIds.filter((x) => x !== c.id)
                          : [...d.escalationChannelIds, c.id],
                      }))
                    }
                  >
                    {c.name}
                  </Chip>
                ))}
              </div>
            )}
            {err.escalationChannelIds?.[0] && (
              <div className="field-error" role="alert">
                {err.escalationChannelIds[0]}
              </div>
            )}
          </fieldset>
        </div>
      </div>
      {general && (
        <div className="callout callout--bad" role="alert" style={{ marginTop: 12 }}>
          {general}
        </div>
      )}
      {canManage && (
        <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn" disabled={!dirty || save.isPending} onClick={() => setDraft(initial)}>
            {t('advanced.discard')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!dirty || save.isPending}>
            {save.isPending && <Spinner />} {t('advanced.save')}
          </button>
        </div>
      )}
    </form>
  );
}

export function Advanced({ canManage }: { canManage: boolean }) {
  const t = useT();
  const q = useRuntime();
  const ch = useChannels();
  const d = q.data;
  // Re-mounted when the saved values change (not on the master switch or a heartbeat), so the draft starts from them.
  const key = d ? JSON.stringify([RUNTIME_COMPONENTS.map((k) => d[k]), NUM_KEYS.map((k) => d[k]), d.escalationChannelIds]) : '';
  return (
    <Card id="mon-settings-advanced" title={t('advanced.title')} sub={t('advanced.sub')}>
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !d ? (
        <SkFields fields={6} />
      ) : (
        <AdvancedForm key={key} runtime={d} channels={ch.data ?? []} canManage={canManage} />
      )}
    </Card>
  );
}
