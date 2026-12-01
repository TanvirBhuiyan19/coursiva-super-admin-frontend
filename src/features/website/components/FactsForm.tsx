import { useEffect, useState } from 'react';
import { Controller, type UseFormReturn } from 'react-hook-form';
import { z } from 'zod';
import { Card, Field, FormError, Input, Spinner, ToggleRow, UnsavedChangesGuard } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { useZodForm } from '@/lib/useForm';
import { toast } from '@/store/ui';
import { useSaveFacts } from '../api';
import { t as tStatic, useT } from '../i18n';
import type { ProofFacts } from '../types';

const WHOLE = /^\d+$/;
const thisYear = () => new Date().getFullYear();

/** An optional whole number in a range: '' → null. */
const optionalInt = (min: number, max: () => number, message: () => string) =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || (WHOLE.test(v) && Number(v) >= min && Number(v) <= max()), { error: message })
    .transform((v) => (v === '' ? null : Number(v)));

const sourcesOf = (v: string) =>
  v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const schema = z
  .object({
    foundedYear: optionalInt(1990, thisYear, () => tStatic('facts.errors.year', { year: thisYear() })),
    teamSize: optionalInt(
      1,
      () => 100000,
      () => tStatic('facts.errors.teamSize'),
    ),
    countries: optionalInt(
      1,
      () => 250,
      () => tStatic('facts.errors.countries'),
    ),
    uptimePct: z
      .string()
      .trim()
      .refine((v) => v === '' || (/^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) >= 90 && Number(v) <= 100), {
        error: () => tStatic('facts.errors.uptime'),
      })
      .transform((v) => (v === '' ? null : Number(v))),
    earnedTotal: optionalInt(
      0,
      () => Number.MAX_SAFE_INTEGER,
      () => tStatic('facts.errors.earned'),
    ),
    showSchoolCount: z.boolean(),
    ratingOn: z.boolean(),
    ratingValue: z.string().trim(),
    ratingCount: z.string().trim(),
    ratingSources: z.string(),
  })
  .superRefine((v, ctx) => {
    if (!v.ratingOn) return;
    const value = Number(v.ratingValue);
    if (!/^\d(\.\d)?$/.test(v.ratingValue) || value < 1 || value > 5)
      ctx.addIssue({ code: 'custom', path: ['ratingValue'], message: tStatic('facts.errors.ratingValue') });
    if (!WHOLE.test(v.ratingCount) || Number(v.ratingCount) < 1)
      ctx.addIssue({ code: 'custom', path: ['ratingCount'], message: tStatic('facts.errors.ratingCount') });
    const sources = sourcesOf(v.ratingSources);
    if (sources.length < 1 || sources.length > 4 || sources.some((s) => s.length > 40))
      ctx.addIssue({ code: 'custom', path: ['ratingSources'], message: tStatic('facts.errors.ratingSources') });
  });
type FactsIn = z.input<typeof schema>;
type FactsOut = z.output<typeof schema>;

const str = (n: number | null) => (n === null ? '' : String(n));
const valuesOf = (f: ProofFacts): FactsIn => ({
  foundedYear: str(f.foundedYear),
  teamSize: str(f.teamSize),
  countries: str(f.countries),
  uptimePct: str(f.uptimePct),
  earnedTotal: str(f.earnedTotal),
  showSchoolCount: f.showSchoolCount,
  ratingOn: f.rating !== null,
  ratingValue: f.rating ? f.rating.value.toFixed(1) : '',
  ratingCount: f.rating ? String(f.rating.count) : '',
  ratingSources: f.rating ? f.rating.sources.join(', ') : '',
});
const factsOf = (v: FactsOut): ProofFacts => ({
  foundedYear: v.foundedYear,
  teamSize: v.teamSize,
  countries: v.countries,
  uptimePct: v.uptimePct,
  earnedTotal: v.earnedTotal,
  showSchoolCount: v.showSchoolCount,
  rating: v.ratingOn ? { value: Number(v.ratingValue), count: Number(v.ratingCount), sources: sourcesOf(v.ratingSources) } : null,
});

/** API field (`rating.sources.0`) → form field. */
const FIELD_OF: Record<string, keyof FactsIn> = {
  foundedYear: 'foundedYear',
  teamSize: 'teamSize',
  countries: 'countries',
  uptimePct: 'uptimePct',
  earnedTotal: 'earnedTotal',
  showSchoolCount: 'showSchoolCount',
  rating: 'ratingValue',
  'rating.value': 'ratingValue',
  'rating.count': 'ratingCount',
  'rating.sources': 'ratingSources',
};

/** Maps a 422 onto the form's flat fields; false when it isn't a validation error. */
function applyFactErrors(form: UseFormReturn<FactsIn, unknown, FactsOut>, err: unknown) {
  if (!(err instanceof ApiError) || !err.isValidation) return false;
  const entries = Object.entries(err.fieldErrors)
    .map(([k, msgs]) => [FIELD_OF[k] ?? (k.startsWith('rating.sources') ? 'ratingSources' : undefined), msgs[0]] as const)
    .filter((e): e is readonly [keyof FactsIn, string] => !!e[0] && !!e[1]);
  entries.forEach(([name, message], i) => form.setError(name, { type: 'server', message }, { shouldFocus: i === 0 }));
  return entries.length > 0;
}

export function FactsForm({ facts, liveSchools }: { facts: ProofFacts; liveSchools: number }) {
  const t = useT();
  const manage = useCan()('website.manage');
  const save = useSaveFacts();
  const form = useZodForm(schema, { defaultValues: valuesOf(facts) });
  const [formError, setFormError] = useState<string | null>(null);
  const errs = form.formState.errors;
  const { isDirty } = form.formState;
  const ratingOn = form.watch('ratingOn');

  // Follow the server copy (a save elsewhere) unless the user is mid-edit.
  useEffect(() => {
    if (!isDirty) form.reset(valuesOf(facts));
  }, [facts, isDirty, form]);

  const onSubmit = form.handleSubmit((v) => {
    setFormError(null);
    save.mutate(factsOf(v), {
      onSuccess: (next) => {
        form.reset(valuesOf(next.facts));
        toast(t('facts.saved'));
      },
      onError: (err) => {
        if (!applyFactErrors(form, err)) setFormError(errorMessage(err));
      },
    });
  });

  const number = (name: 'foundedYear' | 'teamSize' | 'countries' | 'uptimePct' | 'earnedTotal', label: string, hint?: string) => (
    <Field label={label} error={errs[name]?.message} hint={hint}>
      {(p) => (
        <Input
          {...p}
          {...form.register(name)}
          inputMode={name === 'uptimePct' ? 'decimal' : 'numeric'}
          disabled={!manage}
          autoComplete="off"
        />
      )}
    </Field>
  );

  return (
    <Card title={t('facts.title')} sub={t('facts.sub')}>
      <UnsavedChangesGuard when={manage && isDirty} />
      <form onSubmit={(e) => void onSubmit(e)} noValidate aria-label={t('facts.formLabel')}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 14 }}>
          {number('foundedYear', t('facts.foundedYear'))}
          {number('teamSize', t('facts.teamSize'))}
          {number('countries', t('facts.countries'))}
          {number('uptimePct', t('facts.uptimePct'), t('facts.uptimeHint'))}
          {number('earnedTotal', t('facts.earnedTotal'), t('facts.earnedHint'))}
        </div>

        <div style={{ marginTop: 12 }}>
          <Controller
            control={form.control}
            name="showSchoolCount"
            render={({ field }) => (
              <ToggleRow
                label={t('facts.showSchoolCount')}
                sub={t('facts.showSchoolCountSub', { count: liveSchools })}
                on={field.value}
                onChange={field.onChange}
                disabled={!manage}
              />
            )}
          />
          <Controller
            control={form.control}
            name="ratingOn"
            render={({ field }) => (
              <ToggleRow
                label={t('facts.showRating')}
                sub={t('facts.showRatingSub')}
                on={field.value}
                onChange={field.onChange}
                disabled={!manage}
              />
            )}
          />
        </div>

        {ratingOn && (
          <fieldset style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
            <legend className="eyebrow" style={{ marginBottom: 8 }}>
              {t('facts.rating')}
            </legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 14 }}>
              <Field label={t('facts.ratingValue')} error={errs.ratingValue?.message}>
                {(p) => <Input {...p} {...form.register('ratingValue')} inputMode="decimal" disabled={!manage} autoComplete="off" />}
              </Field>
              <Field label={t('facts.ratingCount')} error={errs.ratingCount?.message}>
                {(p) => <Input {...p} {...form.register('ratingCount')} inputMode="numeric" disabled={!manage} autoComplete="off" />}
              </Field>
              <Field label={t('facts.ratingSources')} error={errs.ratingSources?.message} hint={t('facts.ratingSourcesHint')}>
                {(p) => <Input {...p} {...form.register('ratingSources')} disabled={!manage} autoComplete="off" />}
              </Field>
            </div>
          </fieldset>
        )}

        <FormError>{formError}</FormError>
        {manage && (
          <div className="hstack" style={{ gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn--sm" disabled={!isDirty || save.isPending} onClick={() => form.reset(valuesOf(facts))}>
              {t('facts.discard')}
            </button>
            <button type="submit" className="btn btn--sm btn--primary" disabled={!isDirty || save.isPending}>
              {save.isPending && <Spinner />} {t('facts.save')}
            </button>
          </div>
        )}
      </form>
    </Card>
  );
}
