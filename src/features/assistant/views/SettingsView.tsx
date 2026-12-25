import { useEffect, useState } from 'react';
import { Controller } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import {
  Badge,
  Card,
  ErrorState,
  Field,
  FormError,
  Input,
  LoadingRegion,
  SkForm,
  Spinner,
  ToggleRow,
  UnsavedChangesGuard,
} from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { errorMessage } from '@/lib/api/errors';
import { applyServerErrors, useZodForm } from '@/lib/useForm';
import { toast } from '@/store/ui';
import { useAssistantSettings, useSaveAssistantSettings } from '../api';
import { t as tPlain, useT } from '../i18n';
import { MODEL_TIERS, type AssistantSettings } from '../types';

const CONNECTIONS = '/platform/connections?section=ai#conn-anthropic';

const whole = (min: number, max: number, message: () => string) =>
  z
    .string()
    .trim()
    .refine((v) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max, { error: message })
    .transform(Number);

// Same rules as the server: tier fastest|balanced, budget 0–100,000, limits 1–1,000, retention 7–365.
const schema = z.object({
  enabled: z.boolean(),
  modelTier: z.enum(MODEL_TIERS),
  monthlyBudgetUsd: z
    .string()
    .trim()
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) <= 100_000, { error: () => tPlain('settings.errors.budget') })
    .transform(Number),
  memberHourlyLimit: whole(1, 1000, () => tPlain('settings.errors.limit')),
  workspaceDailyLimit: whole(1, 1000, () => tPlain('settings.errors.limit')),
  retentionDays: whole(7, 365, () => tPlain('settings.errors.retention')),
});
type FormIn = z.input<typeof schema>;

const valuesOf = (s: AssistantSettings): FormIn => ({
  enabled: s.enabled,
  modelTier: s.modelTier,
  monthlyBudgetUsd: String(s.monthlyBudgetUsd),
  memberHourlyLimit: String(s.memberHourlyLimit),
  workspaceDailyLimit: String(s.workspaceDailyLimit),
  retentionDays: String(s.retentionDays),
});

function ConnectionCard({ connected }: { connected: boolean }) {
  const t = useT();
  const can = useCan();
  return (
    <Card
      id="assistant-connection"
      title={t('settings.connection.title')}
      right={
        <Badge tone={connected ? 'good' : 'warn'}>
          {connected ? t('settings.connection.connected') : t('settings.connection.notConnected')}
        </Badge>
      }
    >
      <p className="t-sm muted" style={{ margin: '4px 0 0' }}>
        {connected ? t('settings.connection.connectedSub') : t('settings.connection.notConnectedSub')}
      </p>
      <div style={{ marginTop: 10 }}>
        {can('platform.view') ? (
          <Link className={connected ? 'link t-sm' : 'btn btn--sm btn--primary'} to={CONNECTIONS}>
            {connected ? t('settings.connection.manage') : t('settings.connection.connect')}
          </Link>
        ) : (
          !connected && <span className="t-sm muted">{t('settings.connection.askAdmin')}</span>
        )}
      </div>
    </Card>
  );
}

function SettingsForm({ settings }: { settings: AssistantSettings }) {
  const t = useT();
  const manage = useCan()('support.manage');
  const save = useSaveAssistantSettings();
  const form = useZodForm(schema, { defaultValues: valuesOf(settings) });
  const [formError, setFormError] = useState<string | null>(null);
  const errs = form.formState.errors;
  const { isDirty } = form.formState;

  // Follow the server copy (a save elsewhere) unless the user is mid-edit.
  useEffect(() => {
    if (!isDirty) form.reset(valuesOf(settings));
  }, [settings, isDirty, form]);

  const onSubmit = form.handleSubmit((v) => {
    setFormError(null);
    save.mutate(v, {
      onSuccess: (next) => {
        form.reset(valuesOf(next));
        toast(t('settings.saved'));
      },
      onError: (err) => {
        if (!applyServerErrors(form, err)) setFormError(errorMessage(err));
      },
    });
  });

  const number = (
    name: 'monthlyBudgetUsd' | 'memberHourlyLimit' | 'workspaceDailyLimit' | 'retentionDays',
    label: string,
    hint: string,
    decimal = false,
  ) => (
    <Field label={label} error={errs[name]?.message} hint={hint} anchor={name === 'monthlyBudgetUsd' ? 'assistant-budget' : undefined}>
      {(p) => <Input {...p} {...form.register(name)} inputMode={decimal ? 'decimal' : 'numeric'} autoComplete="off" />}
    </Field>
  );

  return (
    <Card title={t('settings.title')} sub={t('settings.sub')}>
      <UnsavedChangesGuard when={manage && isDirty} />
      {!manage && (
        <div className="callout" role="note" style={{ marginTop: 8 }}>
          {t('settings.readOnly')}
        </div>
      )}
      <form onSubmit={(e) => void onSubmit(e)} noValidate aria-label={t('settings.formLabel')}>
        <fieldset disabled={!manage} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'grid', gap: 16 }}>
          <Controller
            control={form.control}
            name="enabled"
            render={({ field }) => (
              // `#assistant-enabled` (deep link): ringed, its switch focused.
              <div id="assistant-enabled" data-deeplink-field="">
                <ToggleRow
                  label={t('settings.enabled')}
                  sub={t('settings.enabledSub')}
                  on={field.value}
                  onChange={field.onChange}
                  disabled={!manage}
                />
              </div>
            )}
          />
          <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <legend className="field-label">{t('settings.tier')}</legend>
            <div className="grid-2">
              {MODEL_TIERS.map((tier) => (
                <label key={tier} className="card card--tight hstack" style={{ gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input type="radio" value={tier} {...form.register('modelTier')} style={{ marginTop: 3 }} />
                  <span>
                    <span style={{ fontWeight: 700, display: 'block' }}>{t(`settings.tiers.${tier}`)}</span>
                    <span className="t-xs muted" style={{ display: 'block', marginTop: 2, lineHeight: 1.45 }}>
                      {t(`settings.tiers.${tier}Hint`)}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 14 }}>
            {number('monthlyBudgetUsd', t('settings.budget'), t('settings.budgetHint'), true)}
            {number('memberHourlyLimit', t('settings.memberLimit'), t('settings.limitHint'))}
            {number('workspaceDailyLimit', t('settings.workspaceLimit'), t('settings.limitHint'))}
            {number('retentionDays', t('settings.retention'), t('settings.retentionHint'))}
          </div>
        </fieldset>
        <FormError>{formError}</FormError>
        {manage && (
          <div className="hstack" style={{ gap: 8, marginTop: 16, justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn--sm"
              disabled={!isDirty || save.isPending}
              onClick={() => form.reset(valuesOf(settings))}
            >
              {t('settings.discard')}
            </button>
            <button type="submit" className="btn btn--sm btn--primary" disabled={!isDirty || save.isPending}>
              {save.isPending && <Spinner />} {t('settings.save')}
            </button>
          </div>
        )}
      </form>
    </Card>
  );
}

export default function SettingsView() {
  const q = useAssistantSettings();
  if (q.isPending)
    return (
      <LoadingRegion>
        <SkForm groups={2} fields={3} />
      </LoadingRegion>
    );
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
      <div style={{ flex: '2 1 520px', minWidth: 0 }}>
        <SettingsForm settings={q.data} />
      </div>
      <div style={{ flex: '1 1 280px', minWidth: 0 }}>
        <ConnectionCard connected={q.data.connected} />
      </div>
    </div>
  );
}
