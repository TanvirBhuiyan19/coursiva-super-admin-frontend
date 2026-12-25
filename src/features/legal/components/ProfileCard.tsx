// The legal profile (`GET/PUT /legal/profile`): the details coursiva.com's documents fill in ({{company.country}},
// {{privacy.dpo}}…), grouped like the variable picker, plus the details that come from console settings (read-only
// here, linked to the field in Settings).
import { useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ErrorState, Field, FormError, Input, LoadingRegion, Skeleton, Spinner, UnsavedChangesGuard } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { toCamel } from '@/lib/api/case';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { toast } from '@/store/ui';
import { useLegalProfile, useLegalVariables, useUpdateLegalProfile } from '../api';
import { groupLabel, useT } from '../i18n';
import type { LegalProfile, LegalVariable } from '../types';
import { settingHref } from './links';

const groupsOf = (fields: readonly LegalVariable[]) => [...new Set(fields.map((f) => f.group))];
const inputType = (kind: LegalVariable['kind']) =>
  kind === 'email' ? 'email' : kind === 'number' ? 'number' : kind === 'url' ? 'url' : 'text';

function hintOf(f: LegalVariable, t: ReturnType<typeof useT>) {
  const parts = [f.description];
  if (f.default) parts.push(t('profile.defaultHint', { value: f.default }));
  else if (f.missing && f.fallback) parts.push(t('profile.fallbackHint', { value: f.fallback }));
  return parts.join(' ');
}

function ProfileForm({ profile }: { profile: LegalProfile }) {
  const t = useT();
  const manage = useCan()('governance.manage');
  const update = useUpdateLegalProfile();
  const initial = () => Object.fromEntries(profile.fields.map((f) => [f.key, profile.values[f.key] ?? '']));
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [saved, setSaved] = useState(profile);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // A new profile from the server (after a save) becomes the baseline.
  if (saved !== profile) {
    setSaved(profile);
    setValues(initial());
  }
  const changes = profile.fields.filter((f) => (values[f.key] ?? '') !== (profile.values[f.key] ?? ''));
  const dirty = changes.length > 0;

  const submit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrors({});
    setFormError(null);
    update.mutate(
      { values: Object.fromEntries(changes.map((f) => [f.key, (values[f.key] ?? '').trim() || null])) },
      {
        onSuccess: () => toast(t('profile.saved', { count: changes.length })),
        onError: (err) => {
          if (err instanceof ApiError && err.isValidation) {
            const next: Record<string, string> = {};
            for (const f of profile.fields) {
              const msg = err.field(`values.${toCamel(f.key)}`);
              if (msg) next[f.key] = msg;
            }
            setErrors(next);
            if (Object.keys(next).length === 0) setFormError(err.message);
          } else setFormError(errorMessage(err));
        },
      },
    );
  };

  return (
    <form onSubmit={submit} noValidate aria-label={t('profile.formLabel')}>
      <UnsavedChangesGuard when={manage && dirty} />
      <fieldset disabled={!manage} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'grid', gap: 18 }}>
        {groupsOf(profile.fields).map((g) => (
          <fieldset key={g} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <legend className="eyebrow" style={{ marginBottom: 8 }}>
              {groupLabel(g)}
            </legend>
            <div className="grid-2">
              {profile.fields
                .filter((f) => f.group === g)
                .map((f) => (
                  <Field
                    key={f.key}
                    label={f.label}
                    error={errors[f.key]}
                    hint={hintOf(f, t)}
                    anchor={`legal-profile-${f.key.replace(/[._]/g, '-')}`}
                  >
                    {(p) => (
                      <Input
                        {...p}
                        type={inputType(f.kind)}
                        value={values[f.key] ?? ''}
                        placeholder={f.default ?? undefined}
                        maxLength={500}
                        onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                      />
                    )}
                  </Field>
                ))}
            </div>
          </fieldset>
        ))}
      </fieldset>
      <FormError>{formError}</FormError>
      {manage && (
        <div className="hstack wrap" style={{ gap: 8, marginTop: 16 }}>
          <span className="t-xs muted" aria-live="polite">
            {dirty ? t('profile.unsaved', { count: changes.length }) : ''}
          </span>
          <div className="spacer" />
          <button type="button" className="btn btn--sm" disabled={!dirty || update.isPending} onClick={() => setValues(initial())}>
            {t('profile.discard')}
          </button>
          <button type="submit" className="btn btn--sm btn--primary" disabled={!dirty || update.isPending}>
            {update.isPending && <Spinner />} {t('profile.save')}
          </button>
        </div>
      )}
    </form>
  );
}

/** Details that come from console settings: shown with their value, edited in Settings. */
function LinkedSettings() {
  const t = useT();
  const q = useLegalVariables('platform');
  const linked = q.data?.filter((v) => v.setting) ?? [];
  if (q.isPending || linked.length === 0) return null;
  return (
    <div style={{ marginTop: 22 }}>
      <h3 className="eyebrow" style={{ margin: '0 0 8px' }}>
        {t('profile.linkedTitle')}
      </h3>
      <ul className="plain-list" aria-label={t('profile.linkedTitle')}>
        {linked.map((v) => (
          <li key={v.key} className="row wrap t-sm" style={{ gap: 10, padding: '8px 0' }}>
            <div className="min0" style={{ flex: 1 }}>
              <div className="t-strong">{v.label}</div>
              <div className="t-xs muted ellipsis">
                {v.value ?? (v.fallback ? t('profile.notSetFallback', { value: v.fallback }) : t('profile.notSet'))}
              </div>
            </div>
            {v.missing && <Badge tone="warn">{t('profile.missing')}</Badge>}
            {v.setting && (
              <Link to={settingHref(v.setting)} className="link t-xs" aria-label={t('profile.editInSettingsLabel', { label: v.label })}>
                {t('profile.editInSettings')}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProfileCard() {
  const t = useT();
  const q = useLegalProfile();
  return (
    <Card id="legal-profile" title={t('profile.title')} sub={t('profile.sub')} style={{ padding: '18px 20px' }}>
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
      ) : q.isPending ? (
        <LoadingRegion>
          <div className="stack" style={{ gap: 16 }}>
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="stack" style={{ gap: 6 }}>
                <Skeleton h={12} w={90} />
                <Skeleton h={36} r={8} />
              </div>
            ))}
          </div>
        </LoadingRegion>
      ) : (
        <ProfileForm profile={q.data} />
      )}
      <LinkedSettings />
    </Card>
  );
}
