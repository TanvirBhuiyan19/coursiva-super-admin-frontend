import { useEffect, useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import {
  Badge,
  Card,
  ConfirmButton,
  Empty,
  ErrorState,
  Field,
  FormError,
  Input,
  LoadingRegion,
  Seg,
  SkForm,
  Spinner,
  Textarea,
  UnsavedChangesGuard,
} from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { formatDateTime, timeAgo } from '@/lib/format';
import { useZodForm } from '@/lib/useForm';
import { toast } from '@/store/ui';
import { useArchiveAssistantArticle, useAssistantArticle, useCreateAssistantArticle, useUpdateAssistantArticle } from '../api';
import { MarkdownPreview } from '../components/MarkdownPreview';
import { t as tPlain, useT } from '../i18n';
import { extensionLabel, screenLabel } from '../labels';
import {
  ARTICLE_PLANS,
  DASHBOARD_EXTENSIONS,
  DASHBOARD_PERMISSIONS,
  DASHBOARD_SCREENS,
  EDITABLE_ARTICLE_STATUSES,
  type ArticlePlan,
  type AssistantArticle,
  type AssistantArticleInput,
} from '../types';

const LIST = '/support/assistant/articles';
const MAX_BODY = 20_000;
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STATUS_TONE = { draft: 'flat', published: 'good', archived: 'warn' } as const;
const splitKeywords = (v: string) => [
  ...new Set(
    v
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean),
  ),
];

// Same rules as the server (docs/api/assistant.md#articles); the server also checks slug uniqueness.
const schema = z.object({
  slug: z
    .string()
    .trim()
    .refine((v) => v.length <= 80 && KEBAB.test(v), { error: () => tPlain('editor.errors.slug') }),
  title: z
    .string()
    .trim()
    .refine((v) => v.length >= 3 && v.length <= 120, { error: () => tPlain('editor.errors.title') }),
  summary: z
    .string()
    .trim()
    .refine((v) => v.length >= 1 && v.length <= 160, { error: () => tPlain('editor.errors.summary') }),
  screens: z.array(z.string()).refine((v) => v.length > 0, { error: () => tPlain('editor.errors.screens') }),
  permission: z.string(),
  plan: z.string(),
  extension: z.string(),
  keywords: z
    .string()
    .transform(splitKeywords)
    .refine((v) => v.length <= 20 && v.every((k) => k.length <= 40), { error: () => tPlain('editor.errors.keywords') }),
  status: z.enum(EDITABLE_ARTICLE_STATUSES),
  body: z
    .string()
    .trim()
    .refine((v) => v.length > 0, { error: () => tPlain('editor.errors.body') })
    .refine((v) => v.length <= MAX_BODY, { error: () => tPlain('editor.errors.bodyLong') }),
});
type FormIn = z.input<typeof schema>;
type FormOut = z.output<typeof schema>;
type FormApi = UseFormReturn<FormIn, unknown, FormOut>;

const valuesOf = (a: AssistantArticle | null): FormIn => ({
  slug: a?.slug ?? '',
  title: a?.title ?? '',
  summary: a?.summary ?? '',
  screens: a ? [...a.screens] : [],
  permission: a?.permission ?? '',
  plan: a?.plan ?? '',
  extension: a?.extension ?? '',
  keywords: a ? a.keywords.join(', ') : '',
  status: a && a.status !== 'archived' ? a.status : 'draft',
  body: a?.body ?? '',
});

const inputOf = (v: FormOut): AssistantArticleInput => ({
  slug: v.slug,
  title: v.title,
  summary: v.summary,
  screens: v.screens,
  permission: v.permission || null,
  plan: (v.plan || null) as ArticlePlan | null,
  extension: v.extension || null,
  keywords: v.keywords,
  status: v.status,
  body: v.body,
});

/** Maps a 422 onto the fields (`screens.0` → `screens`); false when it isn't a validation error or names no field. */
function applyArticleErrors(form: FormApi, err: unknown) {
  if (!(err instanceof ApiError) || !err.isValidation) return false;
  const fields = Object.keys(valuesOf(null));
  const entries = Object.entries(err.fieldErrors)
    .map(([k, msgs]) => [k.split('.')[0] ?? k, msgs[0]] as const)
    .filter((e): e is readonly [keyof FormIn, string] => fields.includes(e[0]) && !!e[1]);
  entries.forEach(([name, message], i) => form.setError(name, { type: 'server', message }, { shouldFocus: i === 0 }));
  return entries.length > 0;
}

function EditorForm({ article }: { article: AssistantArticle | null }) {
  const t = useT();
  const navigate = useNavigate();
  const manage = useCan()('support.manage');
  const create = useCreateAssistantArticle();
  const update = useUpdateAssistantArticle(article?.id ?? '');
  const archive = useArchiveAssistantArticle(article?.id ?? '');
  const form = useZodForm(schema, { defaultValues: valuesOf(article), mode: 'onSubmit' });
  const [formError, setFormError] = useState<string | null>(null);
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  // Navigation after a save waits for the form to be clean, so the unsaved-changes guard doesn't stop it.
  const [goTo, setGoTo] = useState<string | null>(null);
  const errs = form.formState.errors;
  const { isDirty } = form.formState;
  const pending = create.isPending || update.isPending || archive.isPending;
  const summary = form.watch('summary');
  const body = form.watch('body');

  useEffect(() => {
    if (goTo && !isDirty) void navigate(goTo, { replace: true });
  }, [goTo, isDirty, navigate]);

  const onSubmit = form.handleSubmit((v) => {
    setFormError(null);
    const input = inputOf(v);
    const onError = (err: unknown) => {
      if (!applyArticleErrors(form, err)) setFormError(errorMessage(err));
    };
    if (!article) {
      create.mutate(input, {
        onSuccess: (saved) => {
          form.reset(valuesOf(saved));
          toast(
            t('editor.created', {
              title: saved.title,
              state: saved.status === 'published' ? t('editor.createdPublished') : t('editor.createdDraft'),
            }),
          );
          setGoTo(`${LIST}/${encodeURIComponent(saved.id)}`);
        },
        onError,
      });
      return;
    }
    update.mutate(input, {
      onSuccess: (saved) => {
        form.reset(valuesOf(saved));
        toast(t('editor.saved', { title: saved.title }));
      },
      onError,
    });
  });

  const onArchive = () => {
    if (!article) return;
    archive.mutate(undefined, {
      onSuccess: () => {
        form.reset(valuesOf(article));
        toast(t('editor.archived', { title: article.title }));
        setGoTo(LIST);
      },
    });
  };

  const heading = article ? t('editor.editTitle', { title: article.title }) : t('editor.newTitle');

  return (
    <Card>
      <UnsavedChangesGuard when={manage && isDirty && !goTo} />
      <div className="hstack wrap" style={{ gap: 10, alignItems: 'flex-start' }}>
        <div className="min0" style={{ flex: 1 }}>
          <Link to={LIST} className="link t-sm">
            {t('editor.back')}
          </Link>
          <h2 className="card-title" style={{ marginTop: 6, overflowWrap: 'anywhere' }}>
            {heading}
          </h2>
          {article && (
            <div className="t-xs faint" style={{ marginTop: 2 }} title={formatDateTime(article.updatedAt)}>
              {article.updatedBy
                ? t('editor.metaBy', { time: timeAgo(article.updatedAt), name: article.updatedBy.name })
                : t('editor.meta', { time: timeAgo(article.updatedAt) })}
            </div>
          )}
        </div>
        {article && <Badge tone={STATUS_TONE[article.status]}>{t(`status.${article.status}`)}</Badge>}
      </div>

      {!manage && (
        <div className="callout" role="note" style={{ marginTop: 12 }}>
          {t('editor.readOnly')}
        </div>
      )}
      {article?.status === 'archived' && (
        <div className="callout callout--warn" role="status" style={{ marginTop: 12 }}>
          {t('editor.archivedNote')}
        </div>
      )}

      <form onSubmit={(e) => void onSubmit(e)} noValidate aria-label={t('editor.formLabel')} style={{ marginTop: 14 }}>
        <fieldset disabled={!manage} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'grid', gap: 14 }}>
          <div className="grid-2">
            <Field label={t('editor.slug')} error={errs.slug?.message} hint={t('editor.slugHint')}>
              {(p) => <Input {...p} {...form.register('slug')} className="mono" autoComplete="off" spellCheck={false} />}
            </Field>
            <Field label={t('editor.title')} error={errs.title?.message}>
              {(p) => <Input {...p} {...form.register('title')} autoComplete="off" />}
            </Field>
          </div>
          <Field label={t('editor.summary')} error={errs.summary?.message} hint={t('editor.summaryHint', { count: summary.trim().length })}>
            {(p) => <Input {...p} {...form.register('summary')} autoComplete="off" />}
          </Field>

          <fieldset
            style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
            aria-describedby={errs.screens ? 'aa-screens-error' : 'aa-screens-hint'}
            aria-invalid={errs.screens ? true : undefined}
          >
            <legend className="field-label">{t('editor.screens')}</legend>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 190px), 1fr))',
                gap: '4px 12px',
                maxHeight: 220,
                overflowY: 'auto',
                padding: '8px 10px',
                border: '1px solid var(--bd)',
                borderRadius: 8,
              }}
            >
              {DASHBOARD_SCREENS.map((s) => (
                <label key={s} className="hstack t-sm" style={{ gap: 8 }}>
                  <input type="checkbox" className="checkbox" value={s} {...form.register('screens')} />
                  <span className="ellipsis">{screenLabel(s)}</span>
                </label>
              ))}
            </div>
            {errs.screens?.message ? (
              <div id="aa-screens-error" className="field-error" role="alert">
                {errs.screens.message}
              </div>
            ) : (
              <div id="aa-screens-hint" className="field-hint">
                {t('editor.screensHint')}
              </div>
            )}
          </fieldset>

          <div className="grid-3">
            <Field label={t('editor.permission')} error={errs.permission?.message}>
              {(p) => (
                <select {...p} {...form.register('permission')} className="select">
                  <option value="">{t('editor.permissionNone')}</option>
                  {DASHBOARD_PERMISSIONS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={t('editor.plan')} error={errs.plan?.message}>
              {(p) => (
                <select {...p} {...form.register('plan')} className="select">
                  <option value="">{t('editor.planNone')}</option>
                  {ARTICLE_PLANS.map((k) => (
                    <option key={k} value={k}>
                      {t(`plans.${k}`)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={t('editor.extension')} error={errs.extension?.message}>
              {(p) => (
                <select {...p} {...form.register('extension')} className="select">
                  <option value="">{t('editor.extensionNone')}</option>
                  {DASHBOARD_EXTENSIONS.map((k) => (
                    <option key={k} value={k}>
                      {extensionLabel(k)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>

          <div className="grid-2">
            <Field label={t('editor.keywords')} error={errs.keywords?.message} hint={t('editor.keywordsHint')}>
              {(p) => <Input {...p} {...form.register('keywords')} autoComplete="off" />}
            </Field>
            <Field label={t('editor.status')} error={errs.status?.message}>
              {(p) => (
                <select {...p} {...form.register('status')} className="select">
                  {EDITABLE_ARTICLE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {t(`status.${s}`)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>

          <div>
            <div className="hstack" style={{ justifyContent: 'flex-end', marginBottom: -22 }}>
              <Seg<'write' | 'preview'>
                label={t('editor.bodyMode')}
                options={[
                  ['write', t('editor.write')],
                  ['preview', t('editor.preview')],
                ]}
                value={mode}
                onChange={setMode}
              />
            </div>
            <Field label={t('editor.body')} error={errs.body?.message} hint={t('editor.bodyHint', { count: body.length })}>
              {(p) => (
                <>
                  <Textarea
                    {...p}
                    {...form.register('body')}
                    rows={18}
                    hidden={mode === 'preview'}
                    className="mono"
                    style={{ fontSize: 12.5, lineHeight: 1.55 }}
                    spellCheck
                  />
                  {mode === 'preview' && (
                    <section
                      aria-label={t('editor.previewLabel')}
                      className="card card--inset"
                      style={{ minHeight: 200, maxHeight: 520, overflowY: 'auto' }}
                    >
                      {body.trim() ? <MarkdownPreview source={body} /> : <span className="muted t-sm">{t('editor.previewEmpty')}</span>}
                    </section>
                  )}
                </>
              )}
            </Field>
          </div>
        </fieldset>

        <FormError>{formError}</FormError>
        {manage && (
          <div className="hstack wrap" style={{ gap: 8, marginTop: 16 }}>
            {article && article.status !== 'archived' && (
              <ConfirmButton
                className="btn btn--sm btn--danger"
                confirmLabel={t('editor.confirmArchive')}
                onConfirm={onArchive}
                pending={archive.isPending}
                disabled={pending}
              >
                {t('editor.archive')}
              </ConfirmButton>
            )}
            <div className="spacer" />
            <button type="button" className="btn btn--sm" disabled={!isDirty || pending} onClick={() => form.reset(valuesOf(article))}>
              {t('editor.discard')}
            </button>
            <button
              type="submit"
              className="btn btn--sm btn--primary"
              disabled={(!!article && article.status !== 'archived' && !isDirty) || pending}
            >
              {(create.isPending || update.isPending) && <Spinner />} {article ? t('editor.save') : t('editor.create')}
            </button>
          </div>
        )}
      </form>
    </Card>
  );
}

/** `/support/assistant/articles/new` and `/support/assistant/articles/{id}`. */
export default function ArticleEditor() {
  const t = useT();
  const { articleId } = useParams();
  const q = useAssistantArticle(articleId);
  if (!articleId) return <EditorForm key="new" article={null} />;
  if (q.isPending)
    return (
      <LoadingRegion>
        <SkForm groups={2} fields={3} />
      </LoadingRegion>
    );
  if (q.error)
    return q.error instanceof ApiError && q.error.isNotFound ? (
      <Empty
        action={
          <Link className="btn btn--sm" to={LIST}>
            {t('editor.back')}
          </Link>
        }
      >
        {t('editor.notFound')}
      </Empty>
    ) : (
      <ErrorState error={q.error} onRetry={() => void q.refetch()} />
    );
  return <EditorForm key={q.data.id} article={q.data} />;
}
