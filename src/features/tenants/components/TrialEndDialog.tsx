import { useId, useState } from 'react';
import { Input, Modal, Spinner } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { formatDay, moneyExact } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { toast } from '@/store/ui';
import { useChangeTrialEnd } from '../api';
import { useT } from '../i18n';
import { canChangeTrialEnd, pickedEnd } from '../status';
import type { TenantDetail } from '../types';

const DAY = 86_400_000;

type Choice = 'now' | 'tomorrow' | 'date';

/** `YYYY-MM-DD` of a time in the viewer's time zone (the date input's value). */
const ymd = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** "Change trial end": end a running trial now or shorten it (tenants.manage; the API re-confirms the password). */
export function TrialEndAction({ t: tn }: { t: TenantDetail }) {
  const t = useT();
  const can = useCan();
  const [open, setOpen] = useState(false);
  if (!can('tenants.manage') || !canChangeTrialEnd(tn)) return null;
  return (
    <>
      <button type="button" className="btn btn--block" style={{ marginTop: 8, padding: 9 }} onClick={() => setOpen(true)}>
        {t('drawer.trialEnd.open')}
      </button>
      {open && <TrialEndDialog t={tn} onClose={() => setOpen(false)} />}
    </>
  );
}

function TrialEndDialog({ t: tn, onClose }: { t: TenantDetail; onClose: () => void }) {
  const t = useT();
  const tc = useCommonT();
  const id = useId();
  const change = useChangeTrialEnd(tn.id);
  const [openedAt] = useState(() => Date.now());
  const [choice, setChoice] = useState<Choice>('now');
  const [date, setDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const endsAt = tn.trialEndsAt ?? new Date(openedAt).toISOString();
  const minDate = ymd(openedAt + DAY);
  const maxDate = ymd(new Date(endsAt).getTime() - DAY);
  const noCard = tn.trial?.requiresCard ?? !tn.trial?.cardVerified;
  const trial = tn.trial;
  const charge =
    trial?.firstCharge !== undefined && trial.cycle
      ? t('drawer.trialEnd.charge', {
          name: tn.name,
          amount: moneyExact(trial.firstCharge),
          period: t(`drawer.trialEnd.period.${trial.cycle}`),
        })
      : t('drawer.trialEnd.chargeFirstInvoice', { name: tn.name });
  const dateValid = date !== '' && date >= minDate && date <= maxDate;
  // Tomorrow can't be offered when the trial already ends within a day.
  const tomorrowOk = openedAt + DAY < new Date(endsAt).getTime();
  const pickOk = minDate <= maxDate;

  const confirmLabel =
    choice === 'now'
      ? t('drawer.trialEnd.confirmNow')
      : choice === 'tomorrow'
        ? t('drawer.trialEnd.confirmTomorrow')
        : t('drawer.trialEnd.confirmDate', { date: dateValid ? formatDay(pickedEnd(date, endsAt)) : '…' });

  const submit = () => {
    let body: string;
    if (choice === 'now') body = 'now';
    else if (choice === 'tomorrow') body = new Date(Date.now() + DAY).toISOString();
    else if (!dateValid) {
      setError(t('drawer.trialEnd.dateRequired', { min: formatDay(`${minDate}T12:00:00`), max: formatDay(`${maxDate}T12:00:00`) }));
      return;
    } else body = pickedEnd(date, endsAt);
    setError(null);
    change.mutate(body, {
      onSuccess: (next) => {
        toast(
          choice === 'now'
            ? t('drawer.trialEnd.endedNow', { name: tn.name })
            : t('drawer.trialEnd.shortened', { name: tn.name, date: formatDay(next.trialEndsAt ?? body) }),
        );
        onClose();
      },
      onError: (err) => setError(err instanceof ApiError ? (err.field('endsAt') ?? err.field('trial') ?? err.message) : errorMessage(err)),
    });
  };

  const option = (value: Choice, label: string, disabled = false) => (
    <label className="hstack t-sm" style={{ gap: 8, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1 }}>
      <input
        type="radio"
        name={`${id}-when`}
        value={value}
        checked={choice === value}
        disabled={disabled || change.isPending}
        onChange={() => {
          setChoice(value);
          setError(null);
        }}
      />
      {label}
    </label>
  );

  return (
    <Modal onClose={onClose} label={t('drawer.trialEnd.title')} width={460}>
      <h2 className="modal-title">{t('drawer.trialEnd.title')}</h2>
      <form
        className="stack"
        style={{ gap: 12, marginTop: 6 }}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="t-sm muted" style={{ margin: 0 }}>
          {t('drawer.trialEnd.current', { date: formatDay(endsAt) })} {charge}
        </p>
        <fieldset className="stack" style={{ gap: 8, border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label" style={{ marginBottom: 6 }}>
            {t('drawer.trialEnd.choice')}
          </legend>
          {option('now', t('drawer.trialEnd.now'))}
          {option('tomorrow', t('drawer.trialEnd.tomorrow'), !tomorrowOk)}
          {option('date', t('drawer.trialEnd.pick'), !pickOk)}
        </fieldset>
        {choice === 'date' && (
          <div className="stack" style={{ gap: 4 }}>
            <label className="field-label" htmlFor={`${id}-date`} style={{ margin: 0 }}>
              {t('drawer.trialEnd.date')}
            </label>
            <Input
              id={`${id}-date`}
              type="date"
              min={minDate}
              max={maxDate}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={`${id}-date-hint`}
              style={{ width: 180 }}
            />
            <div id={`${id}-date-hint`} className="field-hint">
              {t('drawer.trialEnd.dateHint', { min: formatDay(`${minDate}T12:00:00`), max: formatDay(`${maxDate}T12:00:00`) })}
            </div>
          </div>
        )}
        <div className={'callout t-sm ' + (choice === 'now' ? 'callout--warn' : '')} role="note">
          {choice === 'now'
            ? noCard
              ? t('drawer.trialEnd.warnNowNoCard', { name: tn.name })
              : t('drawer.trialEnd.warnNow')
            : noCard
              ? t('drawer.trialEnd.warnLaterNoCard', { name: tn.name })
              : t('drawer.trialEnd.warnLater')}
        </div>
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
        <div className="hstack wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn" disabled={change.isPending} onClick={onClose}>
            {tc('actions.cancel')}
          </button>
          <button type="submit" className={'btn ' + (choice === 'now' ? 'btn--danger' : 'btn--primary')} disabled={change.isPending}>
            {change.isPending && <Spinner />} {confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
