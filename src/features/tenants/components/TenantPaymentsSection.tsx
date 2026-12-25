// The tenant drawer's Payments section (docs/api/tenants.md → Payments policy): how this school may take learner
// payments. Shows what it may use now and why (platform default or an override), what it charges on, its own Stripe
// account (masked) and what blocks switching mode; with billing.manage, an inherit/allow/deny override per mode and a
// reason. State is never colour-only: every badge carries its word. A 423 on save is answered by the shell's password
// prompt and retried by the API client.
import { useState, type SyntheticEvent } from 'react';
import { Badge, Field, FormError, LoadingRegion, Seg, SkForm, Spinner, Textarea, UnsavedChangesGuard } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { timeAgo } from '@/lib/format';
import { toast } from '@/store/ui';
import { useTenantPaymentPolicy, useUpdateTenantPaymentPolicy } from '../api';
import { useT } from '../i18n';
import { PAYMENT_POLICIES, type PaymentPolicy, type TenantDetail, type TenantPaymentPolicy } from '../types';
import { Section } from './TenantDrawerSections';

const REASON_MIN = 10;
const REASON_MAX = 500;
type T = ReturnType<typeof useT>;
type ModeKey = 'connect' | 'ownKeys';
const MODES: readonly ModeKey[] = ['connect', 'ownKeys'];
const BLOCKERS = ['paymentPlans', 'memberships', 'disputes', 'pendingPayments'] as const;

export function TenantPaymentsSection({ t: tn }: { t: TenantDetail }) {
  const t = useT();
  const q = useTenantPaymentPolicy(tn.id);
  return (
    <Section title={t('payments.title')}>
      {q.isPending && q.errorUpdateCount === 0 ? (
        <LoadingRegion label={t('payments.loading')}>
          <SkForm groups={1} fields={2} />
        </LoadingRegion>
      ) : !q.data ? (
        <div>
          <FormError>{errorMessage(q.error) || t('payments.loadError')}</FormError>
          <button type="button" className="btn btn--sm" style={{ marginTop: 8 }} disabled={q.isFetching} onClick={() => void q.refetch()}>
            {t('payments.retry')}
          </button>
        </div>
      ) : (
        <PolicyBody tenant={tn} policy={q.data} t={t} />
      )}
    </Section>
  );
}

function PolicyBody({ tenant, policy, t }: { tenant: TenantDetail; policy: TenantPaymentPolicy; t: T }) {
  const blockers = BLOCKERS.filter((k) => policy.switchBlockers[k] > 0);
  const modeName = (m: ModeKey) => t(m === 'connect' ? 'payments.connect' : 'payments.ownKeys');
  const active = policy.activeMode;
  const activeAllowed = active === 'connect' ? policy.effective.connect : active === 'own_keys' ? policy.effective.ownKeys : true;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <ul className="stack" style={{ gap: 8, padding: 0, listStyle: 'none', margin: 0 }} aria-label={t('payments.modes')}>
        {MODES.map((m) => (
          <li key={m} className="hstack wrap" style={{ gap: 8, alignItems: 'baseline' }}>
            <span className="t-strong" style={{ flex: 1, minWidth: 0 }}>
              {modeName(m)}
            </span>
            <Badge pill xs tone={policy.effective[m] ? 'good' : 'flat'}>
              {t(policy.effective[m] ? 'payments.allowed' : 'payments.notAllowed')}
            </Badge>
            <Badge pill xs tone={policy.sources[m] === 'override' ? 'info' : 'flat'}>
              {t(policy.sources[m] === 'override' ? 'payments.sourceOverride' : 'payments.sourceDefault')}
            </Badge>
          </li>
        ))}
      </ul>

      <div className="t-sm">
        <span className="muted">{t('payments.active')}: </span>
        <b>{active ? t(`payments.activeMode.${active}`) : t('payments.activeNone')}</b>
        {!activeAllowed && (
          <p className="t-xs muted" style={{ marginTop: 4 }}>
            {t('payments.revokedNote')}
          </p>
        )}
      </div>

      <div className="t-sm">
        <div className="t-xs muted">{t('payments.account')}</div>
        {policy.ownKeysAccount ? (
          <div className="hstack wrap" style={{ gap: 8, alignItems: 'baseline' }}>
            <span className="mono t-sm" style={{ overflowWrap: 'anywhere' }}>
              {t('payments.accountLine', {
                account: policy.ownKeysAccount.accountIdMasked,
                last4: policy.ownKeysAccount.keyLast4,
                when: timeAgo(policy.ownKeysAccount.connectedAt),
              })}
            </span>
            <Badge
              pill
              xs
              tone={policy.ownKeysAccount.status === 'active' ? 'good' : policy.ownKeysAccount.status === 'retired' ? 'flat' : 'warn'}
            >
              {t(`payments.accountStatus.${policy.ownKeysAccount.status}`)}
            </Badge>
          </div>
        ) : (
          <span className="muted">{t('payments.noAccount')}</span>
        )}
      </div>

      <div className="t-sm">
        <div className="t-xs muted">{t('payments.blockers')}</div>
        {blockers.length === 0 ? (
          <span className="muted">{t('payments.blockersNone')}</span>
        ) : (
          <>
            <p style={{ margin: 0 }}>{t('payments.blockersIntro')}</p>
            <ul style={{ margin: '4px 0 0', paddingInlineStart: 18 }}>
              {blockers.map((k) => (
                <li key={k}>{t(`payments.blocker.${k}`, { count: policy.switchBlockers[k] })}</li>
              ))}
            </ul>
          </>
        )}
      </div>

      <OverrideForm key={`${policy.updatedAt ?? ''}|${policy.connect}|${policy.ownKeys}`} tenant={tenant} policy={policy} t={t} />
    </div>
  );
}

function OverrideForm({ tenant, policy, t }: { tenant: TenantDetail; policy: TenantPaymentPolicy; t: T }) {
  const can = useCan();
  const manage = can('billing.manage');
  const update = useUpdateTenantPaymentPolicy(tenant.id);
  const [draft, setDraft] = useState<Record<ModeKey, PaymentPolicy>>({ connect: policy.connect, ownKeys: policy.ownKeys });
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const dirty = draft.connect !== policy.connect || draft.ownKeys !== policy.ownKeys;

  const submit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    const text = reason.trim();
    if (text.length < REASON_MIN || text.length > REASON_MAX) {
      setError(t('payments.reasonInvalid'));
      return;
    }
    update.mutate(
      { connect: draft.connect, ownKeys: draft.ownKeys, reason: text },
      {
        onSuccess: () => toast(t('payments.saved', { name: tenant.name })),
        onError: (err) => {
          if (err instanceof ApiError && err.field('reason')) setError(err.field('reason') ?? null);
          else setFormError(errorMessage(err) || t('payments.saveFailed'));
        },
      },
    );
  };

  return (
    <form onSubmit={submit} noValidate aria-label={t('payments.override')} className="stack" style={{ gap: 10 }}>
      <UnsavedChangesGuard when={dirty} />
      <div className="t-xs muted">{t('payments.override')}</div>
      {MODES.map((m) => (
        <div key={m} className="hstack wrap" style={{ gap: 10, justifyContent: 'space-between' }}>
          <span className="t-sm">{t(m === 'connect' ? 'payments.connect' : 'payments.ownKeys')}</span>
          <Seg
            size="sm"
            label={t('payments.policyGroup', { mode: t(m === 'connect' ? 'payments.connect' : 'payments.ownKeys') })}
            options={PAYMENT_POLICIES.map((p) => [p, t(`payments.policy.${p}`)] as const)}
            value={draft[m]}
            disabled={!manage || update.isPending}
            onChange={(v) => {
              setDraft((d) => ({ ...d, [m]: v }));
              setError(null);
            }}
          />
        </div>
      ))}
      {policy.reason && policy.updatedAt && (
        <p className="t-xs muted" style={{ margin: 0 }}>
          {t('payments.lastChange', { when: timeAgo(policy.updatedAt), reason: policy.reason })}
        </p>
      )}
      {manage ? (
        <>
          <Field label={t('payments.reason')} hint={t('payments.reasonHint')} error={error ?? undefined}>
            {(p) => (
              <Textarea
                {...p}
                rows={2}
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
          <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn--sm"
              disabled={!dirty && reason === ''}
              onClick={() => {
                setDraft({ connect: policy.connect, ownKeys: policy.ownKeys });
                setReason('');
                setError(null);
              }}
            >
              {t('payments.discard')}
            </button>
            <button type="submit" className="btn btn--sm btn--primary" disabled={!dirty || update.isPending}>
              {update.isPending && <Spinner />} {t('payments.save')}
            </button>
          </div>
        </>
      ) : (
        <p className="note" style={{ margin: 0 }}>
          {t('payments.readOnly')}
        </p>
      )}
    </form>
  );
}
