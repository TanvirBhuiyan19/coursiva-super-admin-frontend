import { useEffect, useId, useState } from 'react';
import {
  Drawer,
  ErrorState,
  Field,
  FormError,
  Input,
  LoadingRegion,
  Seg,
  Select,
  Skeleton,
  Spinner,
  Textarea,
  ToggleRow,
} from '@/components/ui';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { useT as useCommonT } from '@/lib/i18n/common';
import { PLANS, type Plan } from '@/lib/domain';
import { toast } from '@/store/ui';
import { useCreatePromoBatch, usePromo, useSavePromo } from '../../api';
import { useT } from '../../i18n';
import {
  PROMO_DURATIONS,
  type PromoBatchInput,
  type PromoCode,
  type PromoCycle,
  type PromoDiscountType,
  type PromoDuration,
  type PromoInput,
  type PromoPatch,
} from '../../types';
import { fromLocalInput, promoSummary, toLocalInput } from './promoText';

export type PromoFormMode = 'new' | 'edit' | 'duplicate' | 'batch';

interface Draft {
  code: string;
  type: PromoDiscountType;
  percent: string;
  amount: string;
  duration: PromoDuration;
  plans: Plan[];
  cycle: PromoCycle | '';
  newSchools: boolean;
  startsAt: string;
  expiresAt: string;
  max: string;
  note: string;
  prefix: string;
  count: string;
}

type FieldKey =
  'code' | 'value' | 'duration' | 'plans' | 'cycle' | 'newSchools' | 'startsAt' | 'expiresAt' | 'max' | 'note' | 'prefix' | 'count';
type Errors = Partial<Record<FieldKey, string>>;

/** Server field (camelCase) → form field. */
const SERVER_FIELDS: Record<string, FieldKey> = {
  code: 'code',
  percentOff: 'value',
  amountOff: 'value',
  duration: 'duration',
  plans: 'plans',
  cycle: 'cycle',
  newSchoolsOnly: 'newSchools',
  startsAt: 'startsAt',
  expiresAt: 'expiresAt',
  maxRedemptions: 'max',
  note: 'note',
  prefix: 'prefix',
  count: 'count',
};

const BLANK: Draft = {
  code: '',
  type: 'percent',
  percent: '',
  amount: '',
  duration: '3 months',
  plans: [],
  cycle: '',
  newSchools: false,
  startsAt: '',
  expiresAt: '',
  max: '',
  note: '',
  prefix: '',
  count: '50',
};

function draftOf(p: PromoCode, mode: PromoFormMode): Draft {
  const future = p.startsAt && new Date(p.startsAt).getTime() > Date.now();
  return {
    ...BLANK,
    code: mode === 'edit' ? p.code : '',
    type: p.discountType,
    percent: p.percentOff != null ? String(p.percentOff) : '',
    amount: p.amountOff != null ? String(p.amountOff) : '',
    duration: p.duration,
    plans: [...p.plans],
    cycle: p.cycle ?? '',
    newSchools: p.newSchoolsOnly,
    startsAt: mode === 'edit' || future ? toLocalInput(p.startsAt) : '',
    expiresAt: toLocalInput(p.expiresAt),
    max: p.maxRedemptions != null ? String(p.maxRedemptions) : '',
    note: p.note ?? '',
  };
}

const WHOLE = /^\d+$/;
const AMOUNT = /^\d+(\.\d{1,2})?$/;

/**
 * Create, edit or duplicate a promo code, or generate a batch of single-use codes. The discount fields come first; the
 * restrictions and the schedule/limit are disclosed on demand (open when they hold a value). A live summary says what
 * the code will do. A redeemed code's terms are read-only ("Duplicate to change terms").
 */
export function PromoDrawer({
  mode,
  id,
  onClose,
  onDuplicate,
  onBatchCreated,
}: {
  mode: PromoFormMode;
  id: string | null;
  onClose: () => void;
  onDuplicate: (id: string) => void;
  onBatchCreated: (id: string) => void;
}) {
  const t = useT();
  const needsSource = mode === 'edit' || mode === 'duplicate';
  const q = usePromo(needsSource ? id : null);
  const [dirty, setDirty] = useState(false);
  const source = needsSource ? q.data : undefined;
  const title =
    mode === 'batch'
      ? t('promos.form.batchTitle')
      : mode === 'new'
        ? t('promos.form.newTitle')
        : t(mode === 'edit' ? 'promos.form.editTitle' : 'promos.form.duplicateTitle', { code: source?.code ?? '' });

  return (
    <Drawer onClose={onClose} width={480} label={title} dirty={dirty}>
      {needsSource && q.isPending ? (
        <LoadingRegion>
          <Skeleton h={18} w="50%" />
          <div className="stack" style={{ gap: 14, marginTop: 20 }}>
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="stack" style={{ gap: 6 }}>
                <Skeleton h={11} w={90} />
                <Skeleton h={36} r={8} />
              </div>
            ))}
          </div>
        </LoadingRegion>
      ) : needsSource && q.error ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <PromoForm
          mode={mode}
          source={source}
          title={title}
          onClose={onClose}
          onDirty={setDirty}
          onDuplicate={onDuplicate}
          onBatchCreated={onBatchCreated}
        />
      )}
    </Drawer>
  );
}

function PromoForm({
  mode,
  source,
  title,
  onClose,
  onDirty,
  onDuplicate,
  onBatchCreated,
}: {
  mode: PromoFormMode;
  source: PromoCode | undefined;
  title: string;
  onClose: () => void;
  onDirty: (dirty: boolean) => void;
  onDuplicate: (id: string) => void;
  onBatchCreated: (id: string) => void;
}) {
  const t = useT();
  const tc = useCommonT();
  const uid = useId();
  const save = useSavePromo();
  const createBatch = useCreatePromoBatch();
  const pending = save.isPending || createBatch.isPending;
  const [initial] = useState<Draft>(() => (source ? draftOf(source, mode) : BLANK));
  const [d, setD] = useState<Draft>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((prev) => ({ ...prev, [k]: v }));

  const locked = mode === 'edit' && !!source?.termsLocked;
  const startLocked = mode === 'edit' && source?.status !== 'scheduled' && !!source?.startsAt;
  const isBatch = mode === 'batch';
  const takesCode = mode === 'new' || mode === 'duplicate';
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  const percent = WHOLE.test(d.percent.trim()) ? Number(d.percent) : null;
  const amount = AMOUNT.test(d.amount.trim()) ? Number(d.amount) : null;
  const summary = promoSummary({
    percentOff: d.type === 'percent' && percent != null && percent >= 1 && percent <= 100 ? percent : null,
    amountOff: d.type === 'amount' && amount != null && amount >= 1 ? amount : null,
    duration: d.duration,
    plans: d.plans,
    cycle: d.cycle || null,
    newSchoolsOnly: d.newSchools,
  });
  const count = WHOLE.test(d.count.trim()) ? Number(d.count) : null;

  const validate = (): Errors => {
    const e: Errors = {};
    if (takesCode) {
      if (!d.code.trim()) e.code = t('promos.validation.codeRequired');
      else if (!/^[A-Za-z0-9]{3,20}$/.test(d.code.trim())) e.code = t('promos.validation.code');
    }
    if (!locked) {
      if (d.type === 'percent' && (percent == null || percent < 1 || percent > 100)) e.value = t('promos.validation.percent');
      if (d.type === 'amount' && (amount == null || amount < 1 || amount > 1_000_000)) e.value = t('promos.validation.amount');
    }
    const starts = fromLocalInput(d.startsAt);
    const expires = fromLocalInput(d.expiresAt);
    if (starts === undefined) e.startsAt = t('promos.validation.date');
    if (expires === undefined) e.expiresAt = t('promos.validation.date');
    else if (starts && expires && new Date(expires) <= new Date(starts)) e.expiresAt = t('promos.validation.expiry');
    if (!isBatch && d.max.trim()) {
      const n = WHOLE.test(d.max.trim()) ? Number(d.max) : 0;
      if (n < 1 || n > 1_000_000) e.max = t('promos.validation.max');
    }
    if (d.note.trim().length > 500) e.note = t('promos.validation.note');
    if (isBatch) {
      if (!/^[A-Za-z0-9]{0,12}$/.test(d.prefix.trim())) e.prefix = t('promos.validation.prefix');
      if (count == null || count < 1 || count > 500) e.count = t('promos.validation.count');
    }
    return e;
  };

  /** The discount terms as the API takes them. */
  const terms = () => ({
    ...(d.type === 'percent' ? { percentOff: percent } : { amountOff: amount }),
    duration: d.duration,
    plans: d.plans.length ? PLANS.filter((p) => d.plans.includes(p)) : null,
    cycle: d.cycle || null,
    newSchoolsOnly: d.newSchools,
  });
  const dates = () => ({
    startsAt: fromLocalInput(d.startsAt) ?? null,
    expiresAt: fromLocalInput(d.expiresAt) ?? null,
    note: d.note.trim() || null,
  });

  /** Only what changed (PATCH changes only the keys sent; terms never once redeemed). */
  const patch = (): PromoPatch => {
    const out: PromoPatch = {};
    if (!locked) {
      const changedTerms =
        d.type !== initial.type ||
        d.percent !== initial.percent ||
        d.amount !== initial.amount ||
        d.duration !== initial.duration ||
        d.plans.join() !== initial.plans.join() ||
        d.cycle !== initial.cycle ||
        d.newSchools !== initial.newSchools;
      if (changedTerms) Object.assign(out, terms());
    }
    const w = dates();
    if (d.startsAt !== initial.startsAt) out.startsAt = w.startsAt;
    if (d.expiresAt !== initial.expiresAt) out.expiresAt = w.expiresAt;
    if (d.max !== initial.max) out.maxRedemptions = d.max.trim() ? Number(d.max) : null;
    if (d.note !== initial.note) out.note = w.note;
    return out;
  };

  const onServerError = (err: unknown) => {
    if (err instanceof ApiError && err.isValidation) {
      const next: Errors = {};
      for (const [k, msgs] of Object.entries(err.fieldErrors)) {
        const f = SERVER_FIELDS[k];
        if (f && msgs[0] && !next[f]) next[f] = msgs[0];
      }
      if (Object.keys(next).length) {
        setErrors(next);
        return;
      }
    }
    setFormError(errorMessage(err));
  };

  const submit = () => {
    const found = validate();
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return;
    if (isBatch) {
      const { startsAt, expiresAt, note } = dates();
      const input: PromoBatchInput = { ...terms(), startsAt, expiresAt, note, prefix: d.prefix.trim() || null, count: count ?? 0 };
      createBatch.mutate(input, {
        onSuccess: (b) => {
          toast(t('promos.toasts.batchCreated', { count: b.count, summary: b.summary }));
          onBatchCreated(b.id);
        },
        onError: onServerError,
      });
      return;
    }
    if (mode === 'edit' && source) {
      save.mutate(
        { id: source.id, input: patch() },
        {
          onSuccess: (p) => {
            toast(t('promos.toasts.saved', { code: p.code }));
            onClose();
          },
          onError: onServerError,
        },
      );
      return;
    }
    const input: PromoInput = {
      code: d.code.trim(),
      ...terms(),
      ...dates(),
      maxRedemptions: d.max.trim() ? Number(d.max) : null,
    };
    save.mutate(
      { id: null, input },
      {
        onSuccess: (p) => {
          toast(t('promos.toasts.created', { code: p.code, summary: p.summary }));
          onClose();
        },
        onError: onServerError,
      },
    );
  };

  const hasRestrictions = d.plans.length > 0 || !!d.cycle || d.newSchools;
  const hasWindow = !!(d.startsAt || d.expiresAt || d.max);
  const submitLabel = isBatch
    ? count != null && count >= 1 && count <= 500
      ? t('promos.form.generate', { count })
      : t('promos.form.generatePlain')
    : mode === 'edit'
      ? t('promos.form.save')
      : t('promos.form.create');

  return (
    <form
      noValidate
      aria-label={title}
      className="promo-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="hstack" style={{ gap: 12, alignItems: 'flex-start' }}>
        <h2 className="display min0" style={{ flex: 1, fontWeight: 700, fontSize: 17, margin: 0 }}>
          {title}
        </h2>
        <button type="button" className="close-x" onClick={onClose} aria-label={tc('actions.close')}>
          ×
        </button>
      </div>

      {locked && (
        <div className="callout callout--warn" style={{ marginTop: 14 }}>
          <p className="t-sm" style={{ margin: 0 }}>
            {t('promos.form.locked')}
          </p>
          <button type="button" className="btn btn--sm" style={{ marginTop: 8 }} onClick={() => onDuplicate(source.id)}>
            {t('promos.form.duplicateToChange')}
          </button>
        </div>
      )}

      {takesCode && (
        <Field label={t('promos.form.code')} error={errors.code} hint={t('promos.form.codeHint')}>
          {(p) => (
            <Input
              {...p}
              className="mono promo-code-input"
              autoComplete="off"
              spellCheck={false}
              maxLength={20}
              value={d.code}
              onChange={(e) => set('code', e.target.value)}
            />
          )}
        </Field>
      )}
      {isBatch && (
        <div className="grid-2 promo-pair">
          <Field label={t('promos.form.prefix')} error={errors.prefix} hint={t('promos.form.prefixHint')}>
            {(p) => (
              <Input
                {...p}
                className="mono promo-code-input"
                autoComplete="off"
                spellCheck={false}
                maxLength={12}
                value={d.prefix}
                onChange={(e) => set('prefix', e.target.value)}
              />
            )}
          </Field>
          <Field label={t('promos.form.count')} error={errors.count} hint={t('promos.form.countHint')}>
            {(p) => <Input {...p} inputMode="numeric" value={d.count} onChange={(e) => set('count', e.target.value)} />}
          </Field>
        </div>
      )}

      <div className="field-label" aria-hidden="true">
        {t('promos.form.discountType')}
      </div>
      <Seg<PromoDiscountType>
        label={t('promos.form.discountType')}
        options={[
          ['percent', t('promos.form.types.percent')],
          ['amount', t('promos.form.types.amount')],
        ]}
        value={d.type}
        disabled={locked}
        onChange={(v) => {
          set('type', v);
          setErrors((e) => ({ ...e, value: undefined }));
        }}
      />
      <div className="grid-2 promo-pair">
        {d.type === 'percent' ? (
          <Field label={t('promos.form.percent')} error={errors.value}>
            {(p) => (
              <Input {...p} inputMode="numeric" disabled={locked} value={d.percent} onChange={(e) => set('percent', e.target.value)} />
            )}
          </Field>
        ) : (
          <Field label={t('promos.form.amount')} error={errors.value} hint={t('promos.form.amountHint')}>
            {(p) => <Input {...p} inputMode="decimal" disabled={locked} value={d.amount} onChange={(e) => set('amount', e.target.value)} />}
          </Field>
        )}
        <Field label={t('promos.form.duration')} error={errors.duration}>
          {(p) => (
            <Select<PromoDuration>
              id={p.id}
              label={t('promos.form.duration')}
              disabled={locked}
              value={d.duration}
              onChange={(v) => set('duration', v)}
              options={PROMO_DURATIONS.map((x) => [x, t(`promos.durations.${x}`)] as const)}
            />
          )}
        </Field>
      </div>

      <details className="promo-disclosure" open={hasRestrictions || undefined}>
        <summary>{t('promos.form.restrictions')}</summary>
        <p className="field-hint" style={{ marginTop: 4 }}>
          {t('promos.form.restrictionsHint')}
        </p>
        <fieldset className="promo-fieldset" disabled={locked} aria-describedby={errors.plans ? `${uid}-plans-err` : undefined}>
          <legend className="field-label">{t('promos.form.plans')}</legend>
          <div className="hstack wrap" style={{ gap: 6 }}>
            {PLANS.map((plan) => (
              <label key={plan} className="promo-check">
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={d.plans.includes(plan)}
                  onChange={(e) => set('plans', e.target.checked ? [...d.plans, plan] : d.plans.filter((x) => x !== plan))}
                />
                <span>{tc(`enums.plan.${plan}`)}</span>
              </label>
            ))}
          </div>
          {errors.plans ? (
            <div id={`${uid}-plans-err`} className="field-error" role="alert">
              {errors.plans}
            </div>
          ) : (
            <div className="field-hint">{t('promos.form.plansHint')}</div>
          )}
        </fieldset>
        <div className="field-label">{t('promos.form.cycle')}</div>
        <Seg<PromoCycle | ''>
          label={t('promos.form.cycle')}
          disabled={locked}
          value={d.cycle}
          onChange={(v) => set('cycle', v)}
          options={[
            ['', t('promos.form.cycleAny')],
            ['monthly', t('promos.cycles.monthly')],
            ['annual', t('promos.cycles.annual')],
          ]}
        />
        {errors.cycle && (
          <div className="field-error" role="alert">
            {errors.cycle}
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          <ToggleRow
            label={t('promos.form.newSchools')}
            sub={t('promos.form.newSchoolsHint')}
            on={d.newSchools}
            disabled={locked}
            onChange={(v) => set('newSchools', v)}
          />
        </div>
      </details>

      <details className="promo-disclosure" open={hasWindow || mode === 'edit' || undefined}>
        <summary>{t('promos.form.window')}</summary>
        <div className="grid-2 promo-pair">
          <Field label={t('promos.form.startsAt')} error={errors.startsAt} hint={t('promos.form.startsHint')}>
            {(p) => (
              <Input
                {...p}
                type="datetime-local"
                disabled={startLocked}
                value={d.startsAt}
                onChange={(e) => set('startsAt', e.target.value)}
              />
            )}
          </Field>
          <Field label={t('promos.form.expiresAt')} error={errors.expiresAt} hint={t('promos.form.expiresHint')}>
            {(p) => <Input {...p} type="datetime-local" value={d.expiresAt} onChange={(e) => set('expiresAt', e.target.value)} />}
          </Field>
        </div>
        {!isBatch && (
          <Field label={t('promos.form.maxRedemptions')} error={errors.max} hint={t('promos.form.maxHint')}>
            {(p) => <Input {...p} inputMode="numeric" value={d.max} onChange={(e) => set('max', e.target.value)} />}
          </Field>
        )}
      </details>

      <Field label={t('promos.form.note')} error={errors.note} hint={t('promos.form.noteHint')}>
        {(p) => <Textarea {...p} rows={2} maxLength={500} value={d.note} onChange={(e) => set('note', e.target.value)} />}
      </Field>

      <div className="promo-summary">
        <div className="field-label" style={{ marginTop: 0 }}>
          {t('promos.form.summaryLabel')}
        </div>
        <p role="status" aria-atomic="true" className="t-sm" style={{ margin: 0, fontWeight: 600 }}>
          {summary || <span className="muted">{t('promos.summary.empty')}</span>}
        </p>
      </div>

      <FormError>{formError}</FormError>

      <div className="promo-form-foot">
        <button type="button" className="btn" onClick={onClose}>
          {t('promos.form.cancel')}
        </button>
        <button type="submit" className="btn btn--primary" disabled={pending || (mode === 'edit' && !dirty)}>
          {pending && <Spinner />} {submitLabel}
        </button>
      </div>
    </form>
  );
}
