import { useId, useState } from 'react';
import { Modal, Spinner } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { useT as useCommonT } from '@/lib/i18n/common';
import { toast } from '@/store/ui';
import { useEndTrial } from '../api';
import { useT } from '../i18n';
import { canChangeTrialEnd, depositAmount } from '../status';
import type { TenantDetail } from '../types';

/**
 * "End trial": ends a running trial now with no charge — the subscription is cancelled and the school closed
 * (`POST /tenants/{id}/end-trial`, tenants.manage). "Refund trial deposit" is ticked by default; staff untick it for abuse.
 */
export function EndTrialAction({ t: tn }: { t: TenantDetail }) {
  const t = useT();
  const can = useCan();
  const [open, setOpen] = useState(false);
  if (!can('tenants.manage') || !canChangeTrialEnd(tn)) return null;
  return (
    <>
      <button type="button" className="btn btn--danger" style={{ flex: 1, minHeight: 44 }} onClick={() => setOpen(true)}>
        {t('drawer.endTrial.open')}
      </button>
      {open && <EndTrialDialog t={tn} onClose={() => setOpen(false)} />}
    </>
  );
}

/** A 409's message for staff: `not_trialing` / `billed_by_provider` (the provider's name from the server's sentence). */
function conflictMessage(err: unknown, t: ReturnType<typeof useT>) {
  if (!(err instanceof ApiError)) return errorMessage(err);
  if (err.code === 'not_trialing') return t('drawer.endTrial.notTrialing');
  if (err.code === 'billed_by_provider') {
    const provider = /billed by (.+?)\. /.exec(`${err.message} `)?.[1];
    return provider ? t('drawer.endTrial.billedByProvider', { provider }) : t('drawer.endTrial.billedByProviderUnknown');
  }
  return err.field('refundTrialDeposit') ?? err.message;
}

function EndTrialDialog({ t: tn, onClose }: { t: TenantDetail; onClose: () => void }) {
  const t = useT();
  const tc = useCommonT();
  const id = useId();
  const end = useEndTrial(tn.id);
  const [refund, setRefund] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // `undefined`: the API doesn't report the deposit (the refund still happens server-side when one was paid).
  const deposit = tn.trialDeposit;
  // What ending refunds: `refundable` (the unused remainder of a partly used deposit); no refund option at 0.
  const refundable = deposit?.status === 'held' ? (deposit.refundable ?? deposit.amount) : 0;
  const held = deposit && refundable > 0 ? { amount: refundable, currency: deposit.currency } : null;
  const showRefund = deposit === undefined || held !== null;
  const title = t('drawer.endTrial.title', { name: tn.name });

  const submit = () => {
    setError(null);
    const refunding = showRefund && refund;
    end.mutate(refunding, {
      onSuccess: () => {
        toast(
          !showRefund
            ? t('drawer.endTrial.endedNoDeposit', { name: tn.name })
            : !refund
              ? t('drawer.endTrial.endedKept', { name: tn.name })
              : held
                ? t('drawer.endTrial.ended', { name: tn.name, amount: depositAmount(held) })
                : t('drawer.endTrial.endedRefundUnknown', { name: tn.name }),
        );
        onClose();
      },
      onError: (err) => setError(conflictMessage(err, t)),
    });
  };

  return (
    <Modal onClose={onClose} label={title} width={460}>
      <h2 className="modal-title">{title}</h2>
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
          {t('drawer.endTrial.body')}
        </p>
        {showRefund ? (
          <div className="stack" style={{ gap: 2 }}>
            <label className="hstack t-sm" style={{ gap: 10, minHeight: 44, cursor: 'pointer', fontWeight: 600 }}>
              <input
                type="checkbox"
                className="checkbox"
                checked={refund}
                disabled={end.isPending}
                aria-describedby={`${id}-refund-hint`}
                onChange={(e) => {
                  setRefund(e.target.checked);
                  setError(null);
                }}
              />
              {held ? t('drawer.endTrial.refund', { amount: depositAmount(held) }) : t('drawer.endTrial.refundUnknown')}
            </label>
            <div id={`${id}-refund-hint`} className="field-hint" style={{ marginTop: 0 }}>
              {held ? t('drawer.endTrial.refundHint') : t('drawer.endTrial.refundUnknownHint')}
            </div>
          </div>
        ) : deposit?.status === 'refund_failed' ? (
          // Say what's true: a refund was already requested and failed (no checkbox: ending the trial won't retry it).
          <p className="callout callout--bad t-sm" style={{ margin: 0 }}>
            {t('drawer.endTrial.refundAlreadyFailed', { amount: depositAmount(deposit) })}
          </p>
        ) : deposit?.status === 'refund_pending' ? (
          <p className="t-sm muted" style={{ margin: 0 }}>
            {t('drawer.endTrial.refundAlreadyPending', { amount: depositAmount(deposit) })}
          </p>
        ) : (
          <p className="t-sm muted" style={{ margin: 0 }}>
            {t('drawer.endTrial.noDeposit')}
          </p>
        )}
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
        <div className="hstack wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn" style={{ minHeight: 44 }} disabled={end.isPending} onClick={onClose}>
            {tc('actions.cancel')}
          </button>
          <button type="submit" className="btn btn--danger-solid" style={{ minHeight: 44 }} disabled={end.isPending}>
            {end.isPending && <Spinner />} {t('drawer.endTrial.confirm')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
