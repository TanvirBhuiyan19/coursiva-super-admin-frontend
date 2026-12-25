import { useState } from 'react';
import { z } from 'zod';
import { Field, FormError, Input, Modal, Spinner, Textarea, UnsavedChangesGuard } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { formatDate } from '@/lib/format';
import { applyServerErrors, useZodForm } from '@/lib/useForm';
import { toast } from '@/store/ui';
import { useCreateProofItem, useUpdateProofItem } from '../api';
import { t as tStatic, useT } from '../i18n';
import {
  CONSENT_KINDS,
  PROOF_LOCALES,
  RESULT_PERIODS,
  type ProofItem,
  type ProofItemFields,
  type ProofKind,
  type ProofLocale,
} from '../types';
import { titleOf } from './title';

const len = (v: string, min: number, max: number) => v.length >= min && v.length <= max;
const isHttps = (v: string) => {
  if (v.length > 500) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !!u.hostname;
  } catch {
    return false;
  }
};

const schemaFor = (kind: ProofKind) =>
  z
    .object({
      quote: z.string().trim(),
      name: z.string().trim(),
      role: z.string().trim(),
      rating: z.string(),
      platform: z.string().trim(),
      label: z.string().trim(),
      url: z.string().trim(),
      who: z.string().trim(),
      amount: z.string().trim(),
      period: z.enum(RESULT_PERIODS),
      summary: z.string().trim(),
      locale: z.string(),
      published: z.boolean(),
      consent: z.boolean(),
    })
    .superRefine((v, ctx) => {
      const fail = (path: keyof EditorIn, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
      if (kind === 'testimonial') {
        if (!len(v.quote, 20, 600)) fail('quote', tStatic('editor.errors.quote'));
        if (!len(v.name, 2, 80)) fail('name', tStatic('editor.errors.name'));
        if (!len(v.role, 2, 120)) fail('role', tStatic('editor.errors.role'));
      } else if (kind === 'badge') {
        if (!len(v.platform, 2, 40)) fail('platform', tStatic('editor.errors.platform'));
        if (!len(v.label, 2, 60)) fail('label', tStatic('editor.errors.label'));
        if (!isHttps(v.url)) fail('url', tStatic('editor.errors.url'));
      } else {
        if (!len(v.who, 2, 80)) fail('who', tStatic('editor.errors.who'));
        if (!/^\d+$/.test(v.amount) || Number(v.amount) < 1 || Number(v.amount) > 1_000_000_000)
          fail('amount', tStatic('editor.errors.amount'));
        if (!len(v.summary, 2, 160)) fail('summary', tStatic('editor.errors.summary'));
      }
    });
type EditorIn = z.input<ReturnType<typeof schemaFor>>;
type EditorOut = z.output<ReturnType<typeof schemaFor>>;

const valuesOf = (item: ProofItem | null): EditorIn => ({
  quote: item?.quote ?? '',
  name: item?.name ?? '',
  role: item?.role ?? '',
  rating: item?.rating ? String(item.rating) : '',
  platform: item?.platform ?? '',
  label: item?.label ?? '',
  url: item?.url ?? '',
  who: item?.who ?? '',
  amount: item?.amount ? String(item.amount) : '',
  period: item?.period ?? 'year',
  summary: item?.summary ?? '',
  locale: item?.locale ?? '',
  published: item?.published ?? false,
  consent: false,
});

/** The body fields for `kind` from the form values. */
function bodyOf(kind: ProofKind, v: EditorOut): ProofItemFields {
  const locale = v.locale === '' ? null : (v.locale as ProofLocale);
  if (kind === 'testimonial') return { quote: v.quote, name: v.name, role: v.role, rating: v.rating ? Number(v.rating) : null, locale };
  if (kind === 'badge') return { platform: v.platform, label: v.label, url: v.url, locale };
  return { who: v.who, amount: Number(v.amount), period: v.period, summary: v.summary, locale };
}

interface ItemEditorProps {
  kind: ProofKind;
  /** The entry to edit; null adds a new one. */
  item: ProofItem | null;
  onClose: () => void;
}

/** Add / edit dialog for one entry. */
export function ItemEditor({ kind, item, onClose }: ItemEditorProps) {
  const t = useT();
  const create = useCreateProofItem();
  const update = useUpdateProofItem();
  const pending = create.isPending || update.isPending;
  const form = useZodForm(schemaFor(kind), { defaultValues: valuesOf(item), mode: 'onSubmit' });
  const [formError, setFormError] = useState<string | null>(null);
  const errs = form.formState.errors;
  const needsConsentKind = CONSENT_KINDS.includes(kind);
  const title = item ? t(`editor.editTitle.${kind}`) : t(`editor.addTitle.${kind}`);

  const onSubmit = form.handleSubmit((v) => {
    setFormError(null);
    const dirty = form.formState.dirtyFields;
    const onError = (err: unknown) => {
      if (!applyServerErrors(form, err)) setFormError(errorMessage(err));
    };
    const full = bodyOf(kind, v);
    if (!item) {
      create.mutate(
        { kind, ...full, published: v.published, ...(needsConsentKind && v.consent ? { consent: true } : {}) },
        {
          onSuccess: (row) => {
            toast(
              t('editor.added', {
                kind: t(`kinds.${kind}.label`),
                state: row.published ? t('editor.addedPublished') : t('editor.addedDraft'),
              }),
            );
            onClose();
          },
          onError,
        },
      );
      return;
    }
    // Only the changed fields; the permission tick is optional and recorded the first time it is given.
    const patch = Object.fromEntries(Object.entries(full).filter(([k]) => dirty[k as keyof EditorIn])) as ProofItemFields;
    if (needsConsentKind && v.consent) patch.consent = true;
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    update.mutate(
      { id: item.id, kind, ...patch },
      {
        onSuccess: (row) => {
          toast(t('editor.updated', { title: titleOf(row) }));
          onClose();
        },
        onError,
      },
    );
  });

  const text = (name: keyof EditorIn, label: string, opts: { hint?: string; placeholder?: string; inputMode?: 'numeric' | 'url' } = {}) => (
    <Field label={label} error={errs[name]?.message} hint={opts.hint}>
      {(p) => (
        <Input
          {...p}
          {...form.register(name)}
          placeholder={opts.placeholder}
          inputMode={opts.inputMode}
          type={opts.inputMode === 'url' ? 'url' : 'text'}
          autoComplete="off"
        />
      )}
    </Field>
  );

  return (
    <Modal onClose={onClose} label={title} width={560} dirty={form.formState.isDirty}>
      <UnsavedChangesGuard when={form.formState.isDirty} />
      <h2 className="modal-title">{title}</h2>
      <form onSubmit={(e) => void onSubmit(e)} noValidate aria-label={title} style={{ display: 'grid', gap: 12, marginTop: 12 }}>
        {kind === 'testimonial' && (
          <>
            <Field label={t('editor.quote')} error={errs.quote?.message} hint={t('editor.quoteHint')}>
              {(p) => <Textarea {...p} {...form.register('quote')} rows={4} />}
            </Field>
            <div className="grid-2">
              {text('name', t('editor.name'))}
              {text('role', t('editor.role'), { placeholder: t('editor.rolePlaceholder') })}
            </div>
            <Field label={t('editor.rating')} error={errs.rating?.message}>
              {(p) => (
                <select {...p} {...form.register('rating')} className="select">
                  <option value="">{t('editor.noRating')}</option>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={String(n)}>
                      {t('list.stars', { count: n })}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </>
        )}
        {kind === 'badge' && (
          <>
            <div className="grid-2">
              {text('platform', t('editor.platform'), { placeholder: t('editor.platformPlaceholder') })}
              {text('label', t('editor.label'), { placeholder: t('editor.labelPlaceholder') })}
            </div>
            {text('url', t('editor.url'), { hint: t('editor.urlHint'), placeholder: t('editor.urlPlaceholder'), inputMode: 'url' })}
          </>
        )}
        {kind === 'result' && (
          <>
            {text('who', t('editor.who'), { hint: t('editor.whoHint'), placeholder: t('editor.whoPlaceholder') })}
            <div className="grid-2">
              {text('amount', t('editor.amount'), { inputMode: 'numeric' })}
              <Field label={t('editor.period')} error={errs.period?.message}>
                {(p) => (
                  <select {...p} {...form.register('period')} className="select">
                    {RESULT_PERIODS.map((r) => (
                      <option key={r} value={r}>
                        {t(`periodOptions.${r}`)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
            {text('summary', t('editor.summary'), { placeholder: t('editor.summaryPlaceholder') })}
          </>
        )}

        <Field label={t('editor.locale')} error={errs.locale?.message} hint={t('editor.localeHint')}>
          {(p) => (
            <select {...p} {...form.register('locale')} className="select">
              <option value="">{t('list.allLanguages')}</option>
              {PROOF_LOCALES.map((l) => (
                <option key={l} value={l}>
                  {t(`locales.${l}`)}
                </option>
              ))}
            </select>
          )}
        </Field>

        {!item && (
          <label className="hstack t-sm" style={{ gap: 8 }}>
            <input type="checkbox" className="checkbox" {...form.register('published')} />
            {t('editor.publishNow')}
          </label>
        )}

        {needsConsentKind && (
          <div>
            <label className="hstack t-sm" style={{ gap: 8, alignItems: 'flex-start' }}>
              <input
                type="checkbox"
                className="checkbox"
                {...form.register('consent')}
                aria-invalid={errs.consent ? true : undefined}
                aria-describedby={errs.consent ? 'proof-consent-error' : 'proof-consent-hint'}
              />
              <span style={{ fontWeight: 600 }}>{t('editor.consent')}</span>
            </label>
            {errs.consent?.message ? (
              <div id="proof-consent-error" className="field-error" role="alert">
                {errs.consent.message}
              </div>
            ) : (
              <div id="proof-consent-hint" className="field-hint">
                {item?.consentAt ? t('editor.consentRecorded', { date: formatDate(item.consentAt) }) : null} {t('editor.consentEditHint')}
              </div>
            )}
          </div>
        )}

        <FormError>{formError}</FormError>
        <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
          <button type="button" className="btn" onClick={onClose}>
            {t('editor.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={pending}>
            {pending && <Spinner />} {item ? t('editor.save') : t('editor.add')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
