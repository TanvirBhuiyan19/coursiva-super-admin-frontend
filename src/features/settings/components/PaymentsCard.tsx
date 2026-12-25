// Settings → Payments (docs/api/settings.md → Payments): the platform default of which payment modes schools may use.
// Two switches are edited as a draft; Save opens a reason dialog, then the API asks for the password if it wasn't
// entered recently (423 → the shell's prompt, retried once by the API client).
import { useState, type SyntheticEvent } from 'react';
import { Card, Field, FormError, LoadingRegion, Modal, QueryState, SkForm, Spinner, Textarea, ToggleRow } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { toast } from '@/store/ui';
import { usePaymentsSettings, useUpdatePaymentsSettings } from '../api';
import { useT } from '../i18n';
import type { PaymentsSettings } from '../types';

export const REASON_MIN = 10;
export const REASON_MAX = 500;

type Modes = PaymentsSettings['schoolModes'];

export function PaymentsCard() {
  const t = useT();
  const q = usePaymentsSettings();
  return (
    <Card title={t('payments.title')} sub={t('payments.intro')} id="setting-school-payment-modes">
      <QueryState
        query={q}
        compact
        skeleton={
          <LoadingRegion label={t('payments.loading')}>
            <SkForm groups={1} fields={2} />
          </LoadingRegion>
        }
      >
        {(data) => <ModesForm saved={data.schoolModes} />}
      </QueryState>
    </Card>
  );
}

function ModesForm({ saved }: { saved: Modes }) {
  const t = useT();
  const can = useCan();
  const manage = can('platform.manage');
  const [draft, setDraft] = useState<Modes>(saved);
  const [asking, setAsking] = useState(false);
  const dirty = draft.connect !== saved.connect || draft.ownKeys !== saved.ownKeys;

  return (
    <>
      <div role="group" aria-label={t('payments.modesLabel')}>
        <ToggleRow
          label={t('payments.connect')}
          sub={t('payments.connectSub')}
          on={draft.connect}
          disabled={!manage}
          onChange={(v) => setDraft((d) => ({ ...d, connect: v }))}
        />
        <ToggleRow
          label={t('payments.ownKeys')}
          sub={t('payments.ownKeysSub')}
          on={draft.ownKeys}
          disabled={!manage}
          onChange={(v) => setDraft((d) => ({ ...d, ownKeys: v }))}
        />
      </div>
      {!draft.connect && !draft.ownKeys && (
        <div className="callout callout--warn" role="status" style={{ marginTop: 12 }}>
          {t('payments.noneOn')}
        </div>
      )}
      <p className="t-xs muted" style={{ marginTop: 12 }}>
        {t('payments.keepsMoney')}
      </p>
      {manage ? (
        dirty && (
          <div className="hstack" style={{ gap: 8, marginTop: 12, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn--sm" onClick={() => setDraft(saved)}>
              {t('payments.discard')}
            </button>
            <button type="button" className="btn btn--sm btn--primary" onClick={() => setAsking(true)}>
              {t('payments.save')}
            </button>
          </div>
        )
      ) : (
        <p className="note" style={{ marginTop: 12 }}>
          {t('payments.readOnly')}
        </p>
      )}
      {asking && <ReasonDialog modes={draft} onClose={() => setAsking(false)} />}
    </>
  );
}

function ReasonDialog({ modes, onClose }: { modes: Modes; onClose: () => void }) {
  const t = useT();
  const update = useUpdatePaymentsSettings();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const submit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    const text = reason.trim();
    if (text.length < REASON_MIN || text.length > REASON_MAX) {
      setError(t('payments.reasonInvalid'));
      return;
    }
    update.mutate(
      { schoolModes: modes, reason: text },
      {
        onSuccess: () => {
          toast(t('payments.saved'));
          onClose();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.field('reason')) setError(err.field('reason') ?? null);
          else setFormError(errorMessage(err) || t('payments.saveFailed'));
        },
      },
    );
  };

  return (
    <Modal onClose={onClose} label={t('payments.reasonTitle')} width={460} dirty={reason !== ''}>
      <h2 className="modal-title">{t('payments.reasonTitle')}</h2>
      <p className="t-sm muted" style={{ margin: '4px 0 10px' }}>
        {t('payments.reasonIntro')}
      </p>
      <form onSubmit={submit} noValidate>
        <Field label={t('payments.reasonLabel')} hint={t('payments.reasonHint')} error={error ?? undefined}>
          {(p) => (
            <Textarea
              {...p}
              data-autofocus
              rows={3}
              maxLength={REASON_MAX}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
            />
          )}
        </Field>
        <FormError>{formError}</FormError>
        <div className="hstack" style={{ gap: 8, marginTop: 16, justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            {t('payments.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={update.isPending}>
            {update.isPending && <Spinner />} {t('payments.confirm')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
