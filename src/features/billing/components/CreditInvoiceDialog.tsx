import { useId, useState } from 'react';
import { ErrorState, Field, FormError, Input, LoadingRegion, Modal, Skeleton, Spinner, Textarea } from '@/components/ui';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { moneyExact } from '@/lib/format';
import { toast } from '@/store/ui';
import { useCreditInvoice, useInvoice } from '../api';
import { formatMinor, MAX_CREDIT_REASON, minorToInput, parseUsdMinor } from '../creditAmount';
import { useT } from '../creditI18n';
import type { CreditMethod, InvoiceDetail } from '../types';

type Errors = Partial<Record<'amount' | 'reason' | 'method' | 'lines', string>>;
const METHODS: readonly CreditMethod[] = ['credit', 'refund'];

/**
 * "Issue credit or refund" on a paid invoice. The amount is prefilled with what's left, read strictly as dollars and
 * sent as integer cents (`creditable_minor` is the exact maximum). The confirm button names the amount and method.
 * A 423 is answered by the shell's password prompt and retried by the API client; 422 field errors show inline, any
 * other refusal (409 not paid, 503, a cancelled password prompt) as a form error.
 */
export function CreditInvoiceDialog({ invoiceId, onClose }: { invoiceId: string; onClose: () => void }) {
  const t = useT();
  const q = useInvoice(invoiceId);
  return (
    <Modal onClose={onClose} label={q.data ? t('dialog.titleFor', { number: q.data.number }) : t('dialog.title')} width={500}>
      {q.isPending ? (
        <>
          <h2 className="modal-title">{t('dialog.title')}</h2>
          <LoadingRegion>
            <div className="stack" style={{ gap: 16 }}>
              <div className="stack" style={{ gap: 6 }}>
                <Skeleton h={12} w={90} />
                <Skeleton h={36} r={8} />
              </div>
              <div className="stack" style={{ gap: 10 }}>
                <Skeleton h={14} w="60%" />
                <Skeleton h={14} w="55%" />
              </div>
              <div className="stack" style={{ gap: 6 }}>
                <Skeleton h={12} w={70} />
                <Skeleton h={84} r={8} />
              </div>
              <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end' }}>
                <Skeleton h={34} w={80} r={8} />
                <Skeleton h={34} w={140} r={8} />
              </div>
            </div>
          </LoadingRegion>
        </>
      ) : q.error ? (
        <>
          <h2 className="modal-title">{t('dialog.title')}</h2>
          <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
        </>
      ) : (
        <CreditForm key={q.data.id} invoice={q.data} onClose={onClose} />
      )}
    </Modal>
  );
}

function CreditForm({ invoice, onClose }: { invoice: InvoiceDetail; onClose: () => void }) {
  const t = useT();
  const id = useId();
  const credit = useCreditInvoice();
  const options = invoice.creditOptions;
  const max = invoice.creditableMinor;
  const [amount, setAmount] = useState(() => minorToInput(max));
  const [method, setMethod] = useState<CreditMethod>(() =>
    options.credit.available ? 'credit' : options.refund.available ? 'refund' : 'credit',
  );
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const noMethod = !options.credit.available && !options.refund.available;

  const typed = amount.trim() ? parseUsdMinor(amount) : null;
  const amountOk = typed !== null && typed > 0 && typed <= max;
  const confirmLabel = amountOk
    ? t(method === 'refund' ? 'dialog.confirmRefund' : 'dialog.confirmCredit', { amount: formatMinor(typed) })
    : t(method === 'refund' ? 'dialog.confirmRefundPlain' : 'dialog.confirmCreditPlain');

  const validate = (): Errors => {
    const next: Errors = {};
    if (!amount.trim()) next.amount = t('dialog.validation.amountRequired');
    else if (typed === null) next.amount = t('dialog.validation.amountInvalid');
    else if (typed <= 0) next.amount = t('dialog.validation.amountZero');
    else if (typed > max) next.amount = t('dialog.validation.amountTooMuch', { left: formatMinor(max), number: invoice.number });
    if (!reason.trim()) next.reason = t('dialog.validation.reasonRequired');
    else if (reason.trim().length > MAX_CREDIT_REASON) next.reason = t('dialog.validation.reasonTooLong', { max: MAX_CREDIT_REASON });
    if (!options[method].available) next.method = options[method].reason || t('dialog.validation.methodUnavailable');
    return next;
  };

  const submit = () => {
    const found = validate();
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length || typed === null) return;
    credit.mutate(
      { id: invoice.id, input: { amount: typed, reason: reason.trim(), method } },
      {
        onSuccess: (res) => {
          if (res.message) toast(res.message);
          else
            toast(
              t(res.creditNote.method === 'refund' ? 'toasts.refunded' : 'toasts.credited', {
                note: res.creditNote.number ?? '',
                amount: moneyExact(res.creditNote.amount),
                tenant: invoice.tenantName,
              }),
            );
          onClose();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.isValidation) {
            const fields: Errors = {
              amount: err.field('amount'),
              reason: err.field('reason'),
              method: err.field('method'),
              lines: err.field('lines'),
            };
            const shown = Object.fromEntries(Object.entries(fields).filter(([, v]) => !!v)) as Errors;
            setErrors(shown);
            // `lines` has no field in this dialog: it's shown with the form error.
            const inline = shown.amount || shown.reason || shown.method;
            setFormError(shown.lines ?? (inline ? null : err.message));
          } else setFormError(errorMessage(err));
        },
      },
    );
  };

  const option = (m: CreditMethod) => {
    const o = options[m];
    const hintId = `${id}-${m}-hint`;
    return (
      <div key={m} className="hstack t-sm" style={{ gap: 8, alignItems: 'flex-start' }}>
        <input
          id={`${id}-${m}`}
          type="radio"
          name={`${id}-method`}
          value={m}
          checked={method === m}
          disabled={!o.available || credit.isPending}
          aria-describedby={hintId}
          onChange={() => {
            setMethod(m);
            setErrors(({ method: _drop, ...rest }) => rest);
          }}
          style={{ marginTop: 3 }}
        />
        <div className="stack" style={{ gap: 2, opacity: o.available ? 1 : 0.7 }}>
          <label htmlFor={`${id}-${m}`} style={{ fontWeight: 600, cursor: o.available ? 'pointer' : 'not-allowed' }}>
            {t(`methods.${m}`)}
          </label>
          <span id={hintId} className="t-xs muted">
            {o.available ? t(m === 'credit' ? 'dialog.creditHint' : 'dialog.refundHint') : o.reason}
          </span>
        </div>
      </div>
    );
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!credit.isPending) submit();
      }}
    >
      <h2 className="modal-title">{t('dialog.titleFor', { number: invoice.number })}</h2>
      <p className="t-sm muted" style={{ margin: '6px 0 14px', lineHeight: 1.5 }}>
        {t('dialog.intro', { tenant: invoice.tenantName, total: moneyExact(invoice.amount), left: formatMinor(max) })}
      </p>
      <div className="stack" style={{ gap: 14 }}>
        <Field label={t('dialog.amount')} error={errors.amount} hint={t('dialog.amountHint', { left: formatMinor(max) })}>
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setErrors(({ amount: _drop, ...rest }) => rest);
              }}
              style={{ maxWidth: 200 }}
            />
          )}
        </Field>
        <fieldset
          className="stack"
          style={{ gap: 10, border: 0, padding: 0, margin: 0 }}
          aria-describedby={errors.method ? `${id}-method-error` : undefined}
        >
          <legend className="field-label" style={{ marginBottom: 6 }}>
            {t('dialog.method')}
          </legend>
          {METHODS.map(option)}
          {errors.method && (
            <div id={`${id}-method-error`} className="field-error" role="alert">
              {errors.method}
            </div>
          )}
        </fieldset>
        <div>
          <Field label={t('dialog.reason')} error={errors.reason} hint={t('dialog.reasonHint')}>
            {(p) => (
              <Textarea
                {...p}
                rows={3}
                maxLength={MAX_CREDIT_REASON}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setErrors(({ reason: _drop, ...rest }) => rest);
                }}
              />
            )}
          </Field>
          <div className="t-xs faint" style={{ textAlign: 'right', marginTop: 4 }}>
            {t('dialog.counter', { count: reason.length, max: MAX_CREDIT_REASON })}
          </div>
        </div>
      </div>
      {noMethod && (
        <div className="callout callout--warn t-sm" role="note" style={{ marginTop: 12 }}>
          {t('dialog.noMethod')}
        </div>
      )}
      <FormError>{formError}</FormError>
      <div className="hstack" style={{ justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
        <button type="button" className="btn" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="submit" className="btn btn--primary" disabled={credit.isPending || noMethod}>
          {credit.isPending && <Spinner />} {confirmLabel}
        </button>
      </div>
    </form>
  );
}
