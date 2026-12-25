import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Field, FormError, Input, Modal, Seg, Spinner } from '@/components/ui';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { PLANS } from '@/lib/domain';
import { applyServerErrors, useZodForm } from '@/lib/useForm';
import { toast, useUi } from '@/store/ui';
import { useEffect, useState } from 'react';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useCan } from '@/features/auth/useCan';
import { usePlatformSettings } from '@/features/settings/api';
import { isTimezone } from '@/features/settings/validation';
import { usePromos } from '@/features/billing/api';
import { useDebounced } from '@/lib/useDebounced';
import { useProvisionTenant } from '../api';
import { t as msg, useT } from '../i18n';
import type { ProvisionPromoOutcome, Tenant } from '../types';

/**
 * Reason codes the API sends for a promo that couldn't be applied (Laravel `PromoRules::reasonFor`, Go
 * `promos.ReasonFor`). `promo_failed` is the catch-all: it and any code not listed here use the server's own
 * `data.promo.message`.
 */
const PROMO_REASONS = [
  'promo_invalid',
  'promo_not_started',
  'promo_paused',
  'promo_expired',
  'promo_plan',
  'promo_cycle',
  'promo_new_schools_only',
  'promo_used',
  'promo_already_applied',
  'promo_batch_used',
] as const;

function promoReason(promo: ProvisionPromoOutcome, t: ReturnType<typeof useT>) {
  const known = PROMO_REASONS.find((r) => r === promo.reason);
  if (known) return t(`provision.promoReason.${known}`);
  const text = promo.message?.trim().replace(/\.$/, '');
  return text || t('provision.promoReasonUnknown');
}

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: () => msg('provision.errors.nameMin') })
    .max(80, { error: () => msg('provision.errors.nameMax') }),
  ownerEmail: z.email({ error: () => msg('provision.errors.email') }),
  plan: z.enum(PLANS),
  // IANA zone for the school's site.timezone; the console's default timezone until changed.
  timezone: z
    .string()
    .trim()
    .refine(isTimezone, { error: () => msg('provision.errors.timezone') }),
  // Optional; only sent (and shown) for staff with billing.manage. Codes are 3–20 letters or digits (PromoCodesController).
  promoCode: z
    .string()
    .trim()
    .max(20, { error: () => msg('provision.errors.promo') })
    .regex(/^[A-Za-z0-9]*$/, { error: () => msg('provision.errors.promo') }),
});

/** Live check of the typed code against the console's active promo codes (billing.view; hint only — the API decides). */
function PromoCheck({ code, id }: { code: string; id: string }) {
  const t = useT();
  const wanted = useDebounced(code.trim().toUpperCase(), 300);
  const enabled = /^[A-Z0-9]{3,20}$/.test(wanted);
  const list = usePromos({ search: wanted, status: 'active', perPage: 10 }, enabled);
  const match = list.data?.data.find((p) => p.code === wanted);
  let text: string | null = null;
  let tone = 'muted';
  if (!enabled || wanted !== code.trim().toUpperCase()) text = null;
  else if (list.isError) text = t('provision.promoCheckFailed');
  else if (list.isFetching || !list.data) text = t('provision.promoChecking', { code: wanted });
  else if (match) {
    text = t('provision.promoActive', { code: match.code, summary: match.summary });
    tone = 'fg-good';
  } else {
    text = t('provision.promoNone', { code: wanted });
    tone = 'fg-warn';
  }
  return (
    <div id={id} className={'t-sm ' + tone} role="status" aria-live="polite" style={{ marginTop: 4, minHeight: 18, fontWeight: 600 }}>
      {text}
    </div>
  );
}

export function ProvisionTenantModal() {
  const t = useT();
  const tc = useCommonT();
  const navigate = useNavigate();
  const close = () => useUi.getState().set({ provisionOpen: false });
  const provision = useProvisionTenant();
  const form = useZodForm(schema, { defaultValues: { name: '', ownerEmail: '', plan: 'Launch', timezone: 'UTC', promoCode: '' } });
  const [formError, setFormError] = useState<string | null>(null);
  // A school created whose promo code couldn't be applied: the modal stays open to say so.
  const [failed, setFailed] = useState<{ tenant: Tenant; code: string; promo: ProvisionPromoOutcome } | null>(null);
  const promoCode = form.watch('promoCode');
  const name = form.watch('name');
  const plan = form.watch('plan');
  // The address Laravel will derive (TenantRules::slugFrom) on the platform's configured root domain — never a
  // hard-coded host. Without access to platform settings the root shows as a placeholder.
  const can = useCan();
  const canPromo = can('billing.manage');
  const settings = usePlatformSettings({ enabled: can('platform.view') }).data;
  const root = settings?.primaryDomain;
  // The time zone starts at the console's default (Settings → default timezone) unless staff already changed it.
  const defaultTimezone = settings?.defaultTimezone;
  useEffect(() => {
    if (defaultTimezone && !form.getFieldState('timezone').isDirty) form.setValue('timezone', defaultTimezone);
  }, [defaultTimezone, form]);
  const derived = name
    .trim()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
  const slug = `${derived || t('provision.slugPlaceholder')}.${root ?? t('provision.rootPlaceholder')}`;

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    const code = canPromo ? values.promoCode.trim().toUpperCase() : '';
    provision.mutate(
      {
        name: values.name,
        ownerEmail: values.ownerEmail,
        plan: values.plan,
        timezone: values.timezone,
        ...(code ? { promoCode: code } : {}),
      },
      {
        onSuccess: ({ tenant, promo }) => {
          if (code && promo && !promo.applied) {
            setFailed({ tenant, code, promo });
            return;
          }
          close();
          toast(
            code && promo?.applied
              ? t('provision.provisionedPromo', { email: values.ownerEmail, code })
              : t('provision.provisioned', { email: values.ownerEmail }),
          );
          void navigate(`/tenants/${tenant.id}`);
        },
        onError: (err) => {
          // 403 on promo_code (no billing.manage) carries the field too: show it on the field.
          const promoError = err instanceof ApiError && !err.isValidation ? err.field('promoCode') : undefined;
          if (promoError) form.setError('promoCode', { type: 'server', message: promoError }, { shouldFocus: true });
          else if (!applyServerErrors(form, err)) setFormError(errorMessage(err));
        },
      },
    );
  });

  if (failed) {
    const open = () => {
      close();
      void navigate(`/tenants/${failed.tenant.id}`);
    };
    return (
      <Modal onClose={close} label={t('provision.title')}>
        <h2 className="modal-title">{t('provision.title')}</h2>
        <div className="callout callout--warn t-sm" role="alert" style={{ marginTop: 10 }}>
          <strong style={{ display: 'block', marginBottom: 4 }}>{t('provision.promoFailedTitle')}</strong>
          {t('provision.promoFailed', { name: failed.tenant.name, code: failed.code, reason: promoReason(failed.promo, t) })}{' '}
          {t('provision.promoFailedEmailed')}
        </div>
        <div className="hstack" style={{ gap: 10, marginTop: 18 }}>
          <button type="button" className="btn btn--lg" style={{ flex: 1 }} onClick={close}>
            {tc('actions.close')}
          </button>
          <button type="button" className="btn btn--primary btn--lg" style={{ flex: 1.4 }} onClick={open}>
            {t('provision.openTenant', { name: failed.tenant.name })}
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal onClose={close} label={t('provision.title')} dirty={name.trim() !== '' || form.watch('ownerEmail').trim() !== ''}>
      <form onSubmit={(e) => void onSubmit(e)} noValidate>
        <h2 className="modal-title">{t('provision.title')}</h2>
        <p className="t-sm muted" style={{ marginTop: 3, marginBottom: 0 }}>
          {t('provision.intro')}
        </p>
        <Field label={t('provision.schoolName')} error={form.formState.errors.name?.message}>
          {(p) => (
            <Input {...p} {...form.register('name')} size="lg" placeholder={t('provision.schoolPlaceholder')} autoComplete="organization" />
          )}
        </Field>
        <Field label={t('provision.ownerEmail')} error={form.formState.errors.ownerEmail?.message}>
          {(p) => (
            <Input
              {...p}
              {...form.register('ownerEmail')}
              size="lg"
              type="email"
              placeholder={t('provision.ownerPlaceholder')}
              autoComplete="email"
            />
          )}
        </Field>
        <div
          className="hstack t-sm"
          style={{ marginTop: 12, background: 'var(--pg)', border: '1px solid var(--bd2)', borderRadius: 9, padding: '9px 12px' }}
        >
          <span className="muted">{t('provision.subdomain')}</span>
          <span className="mono ellipsis" style={{ fontWeight: 700 }}>
            {slug}
          </span>
          <span className="fg-good" style={{ marginLeft: 'auto', fontWeight: 700, fontSize: 11, flexShrink: 0 }}>
            {t('provision.autoSsl')}
          </span>
        </div>
        <Field label={t('provision.timezone')} hint={t('provision.timezoneHint')} error={form.formState.errors.timezone?.message}>
          {(p) => (
            <Input
              {...p}
              {...form.register('timezone')}
              placeholder={t('provision.timezonePlaceholder')}
              autoComplete="off"
              spellCheck={false}
            />
          )}
        </Field>
        {canPromo && (
          <Field label={t('provision.promo')} hint={t('provision.promoHint')} error={form.formState.errors.promoCode?.message}>
            {(p) => (
              <>
                <Input
                  {...p}
                  {...form.register('promoCode')}
                  aria-describedby={[p['aria-describedby'], 'prov-promo-check'].filter(Boolean).join(' ')}
                  size="lg"
                  placeholder={t('provision.promoPlaceholder')}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  className="mono"
                  style={{ textTransform: 'uppercase' }}
                />
                <PromoCheck code={promoCode} id="prov-promo-check" />
              </>
            )}
          </Field>
        )}
        <div className="field-label" id="prov-plan">
          {t('provision.plan')}
        </div>
        <Seg
          label={t('provision.plan')}
          options={PLANS.map((p) => [p, tc(`enums.plan.${p}`)] as const)}
          value={plan}
          onChange={(v) => form.setValue('plan', v, { shouldDirty: true })}
        />
        <p className="muted" style={{ fontSize: 12, marginTop: 10, marginBottom: 0 }}>
          {t('provision.trialNote')}
        </p>
        <FormError>{formError}</FormError>
        <div className="hstack" style={{ gap: 10, marginTop: 18 }}>
          <button type="button" className="btn btn--lg" style={{ flex: 1 }} onClick={close}>
            {tc('actions.cancel')}
          </button>
          <button type="submit" className="btn btn--primary btn--lg" style={{ flex: 1.4 }} disabled={provision.isPending}>
            {provision.isPending && <Spinner />} {t('provision.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
