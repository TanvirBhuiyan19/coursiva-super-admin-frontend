import { useId, useState, type ReactNode } from 'react';
import { Chip, ConfirmButton, Field, Input, Seg, Spinner, Textarea, ToggleRow } from '@/components/ui';
import { useBrand } from '@/components/shell/useBrand';
import { ResponsiveImage } from '@/components/ui/ResponsiveImage';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { intlLocale } from '@/lib/i18n';
import { toast } from '@/store/ui';
import {
  useSiteLocales,
  useAuthors,
  useCategories,
  useDeletePost,
  usePreviewLink,
  usePublishPost,
  useRemovePostImage,
  useUnpublishPost,
  useUploadPostImage,
} from '../api';
import { t as translate, useT } from '../i18n';
import { CANONICAL_MAX, COVER_ALT_MAX, SEO_DESC_MAX, SEO_TITLE_MAX, firstLine, isCanonical, languageName, slugify } from '../rules';
import { BLOG_CTAS, type BlogCta, type BlogImageKind, type BlogPost } from '../../types';
import type { FieldErrors, Form, SaveMode, Setter } from './draft';
import { ImageDrop } from './ImageDrop';
import { TagInput } from './TagInput';

/** A collapsible sidebar panel (disclosure: a heading with a toggle button). `id` is the deep-link card id. */
export function Panel({
  id,
  title,
  defaultOpen = false,
  forceOpen = false,
  children,
}: {
  id: string;
  title: string;
  defaultOpen?: boolean;
  /** A field inside has an error: the panel stays open so the error is never hidden in a collapsed panel. */
  forceOpen?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  const [toggled, setOpen] = useState(defaultOpen);
  const open = toggled || forceOpen;
  return (
    <section className="card card--tight wb-panel" id={id} aria-labelledby={`${id}-h`}>
      <h3 className="wb-panel-h" id={`${id}-h`}>
        <button
          type="button"
          className="wb-panel-toggle"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          aria-label={t('editor.panels.toggle', { name: title })}
          onClick={() => setOpen(!open)}
        >
          <span aria-hidden="true">{title}</span>
          <svg className="wb-panel-chev" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </h3>
      <div id={`${id}-body`} className="wb-panel-body" hidden={!open}>
        {open && children}
      </div>
    </section>
  );
}

/** "Mon, Nov 24, 9:00 AM" in the viewer's time zone. */
const whenText = (iso: string) =>
  new Intl.DateTimeFormat(intlLocale(), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(
    new Date(iso),
  );

const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const pad = (n: number) => String(n).padStart(2, '0');
const localParts = (d: Date) => ({
  date: `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
  time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
});

/** Which form fields each panel holds, to open the panel when a save reports an error on one of them. */
const PANEL_FIELDS = {
  publish: ['scheduledFor'],
  cover: ['coverAlt', 'file'],
  organise: ['categories', 'tags', 'featured', 'authorId', 'locale'],
  cta: ['cta'],
  seo: ['slug', 'seoTitle', 'seoDescription', 'canonicalUrl', 'noindex'],
} as const;
const hasError = (errors: FieldErrors, fields: readonly string[]) => fields.some((f) => !!errors[f]);

const Counter = ({ n, max }: { n: number; max: number }) => (
  <span style={{ color: n > max - 5 ? 'var(--aFg)' : undefined }}>{translate('editor.count', { n, max })}</span>
);

const fieldErrorsOf = (err: unknown) =>
  err instanceof ApiError && err.isValidation ? Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0]])) : null;

// ---------- Publish ----------

export function PublishPanel({
  post,
  manage,
  dirty,
  persist,
  onDeleted,
  onError,
  errors,
  setErrors,
}: {
  post: BlogPost | undefined;
  manage: boolean;
  dirty: boolean;
  persist: (mode: SaveMode) => Promise<BlogPost | null>;
  onDeleted: () => void;
  onError: (message: string) => void;
  errors: FieldErrors;
  setErrors: (fn: (e: FieldErrors) => FieldErrors) => void;
}) {
  const t = useT();
  const publish = usePublishPost();
  const unpublish = useUnpublishPost();
  const remove = useDeletePost();
  const preview = usePreviewLink();
  const status = post?.status ?? 'Draft';
  const [mode, setMode] = useState<'now' | 'later'>(status === 'Scheduled' ? 'later' : 'now');
  const [when, setWhen] = useState(() => localParts(post?.scheduledFor ? new Date(post.scheduledFor) : new Date(Date.now() + 86_400_000)));
  const [busy, setBusy] = useState(false);
  const id = useId();

  const go = async (schedule: boolean) => {
    setErrors((e) => ({ ...e, scheduledFor: undefined }));
    let scheduledFor: string | undefined;
    if (schedule) {
      const at = new Date(`${when.date}T${when.time}`).getTime();
      if (!when.date || !when.time || Number.isNaN(at)) {
        setErrors((e) => ({ ...e, scheduledFor: translate('editor.whenInvalid') }));
        return;
      }
      if (at <= Date.now()) {
        setErrors((e) => ({ ...e, scheduledFor: translate('editor.whenPast') }));
        return;
      }
      scheduledFor = new Date(at).toISOString();
    }
    setBusy(true);
    // The content being published is saved first (a new post is created).
    const saved = await persist('save');
    if (!saved) {
      setBusy(false);
      return;
    }
    publish.mutate(
      { id: saved.id, ...(scheduledFor ? { scheduledFor } : {}) },
      {
        onSuccess: (r) =>
          toast(
            r.status === 'Scheduled' && r.scheduledFor
              ? translate('editor.scheduledToast', { date: whenText(r.scheduledFor) })
              : translate('editor.published'),
          ),
        onError: (err) => {
          const fields = fieldErrorsOf(err);
          if (fields) setErrors((e) => ({ ...e, ...fields }));
          else onError(errorMessage(err));
        },
        onSettled: () => setBusy(false),
      },
    );
  };

  /** The tab opens on the click (popup blockers), then goes to the signed link once the draft is saved. */
  const openPreview = () => {
    if (!post) return;
    const tab = window.open('', '_blank');
    void (async () => {
      const saved = post.status === 'Published' ? post : await persist('autosave');
      if (!saved) {
        tab?.close();
        return;
      }
      preview.mutate(saved.id, {
        onSuccess: (link) => {
          if (!tab) return;
          tab.opener = null;
          tab.location.href = link.url;
        },
        onError: (err) => {
          tab?.close();
          toast(errorMessage(err) || translate('editor.previewFailed'), 'error');
        },
      });
    })();
  };

  const pending = busy || publish.isPending || unpublish.isPending;
  return (
    <Panel id="blog-panel-publish" title={t('editor.panels.publish')} defaultOpen forceOpen={hasError(errors, PANEL_FIELDS.publish)}>
      <div className="stack" style={{ gap: 10 }}>
        <p className="t-sm" style={{ margin: 0 }}>
          {status === 'Published' && post?.publishedAt
            ? t('editor.statusPublished', { when: whenText(post.publishedAt) })
            : status === 'Scheduled' && post?.scheduledFor
              ? t('editor.statusScheduled', { when: whenText(post.scheduledFor) })
              : t('editor.statusDraft')}
          {post?.contentUpdatedAt && status === 'Published' && (
            <span className="t-xs muted" style={{ display: 'block' }}>
              {t('editor.statusUpdated', { when: whenText(post.contentUpdatedAt) })}
            </span>
          )}
        </p>
        {manage && status !== 'Published' && (
          <>
            <Seg
              label={t('editor.when')}
              options={[
                ['now', t('editor.whenOptions.now')],
                ['later', t('editor.whenOptions.later')],
              ]}
              value={mode}
              onChange={setMode}
              disabled={pending}
            />
            {mode === 'later' && (
              <div className="stack" style={{ gap: 6 }}>
                <div className="wb-when">
                  <Field label={t('editor.date')}>
                    {(p) => (
                      <Input
                        {...p}
                        type="date"
                        value={when.date}
                        aria-invalid={errors.scheduledFor ? true : undefined}
                        aria-describedby={`${id}-zone`}
                        onChange={(e) => setWhen((w) => ({ ...w, date: e.target.value }))}
                      />
                    )}
                  </Field>
                  <Field label={t('editor.time')}>
                    {(p) => (
                      <Input
                        {...p}
                        type="time"
                        value={when.time}
                        aria-invalid={errors.scheduledFor ? true : undefined}
                        aria-describedby={`${id}-zone`}
                        onChange={(e) => setWhen((w) => ({ ...w, time: e.target.value }))}
                      />
                    )}
                  </Field>
                </div>
                <div id={`${id}-zone`} className="field-hint">
                  {t('editor.zone', { zone: localZone() })}
                </div>
                {errors.scheduledFor && (
                  <div className="field-error" role="alert">
                    {errors.scheduledFor}
                  </div>
                )}
              </div>
            )}
            <button type="button" className="btn btn--primary" disabled={pending} onClick={() => void go(mode === 'later')}>
              {pending && <Spinner />}{' '}
              {mode === 'now' ? t('editor.publishNow') : status === 'Scheduled' ? t('editor.reschedule') : t('editor.schedule')}
            </button>
          </>
        )}
        <div className="hstack wrap" style={{ gap: 8 }}>
          {post && (
            <button
              type="button"
              className="btn btn--sm"
              aria-label={t('editor.previewLabel')}
              disabled={preview.isPending}
              onClick={openPreview}
            >
              {preview.isPending && <Spinner />} {t('editor.preview')}
            </button>
          )}
          {post?.liveUrl && (
            <a className="btn btn--sm" href={post.liveUrl} target="_blank" rel="noopener noreferrer">
              {t('editor.viewLive')}
            </a>
          )}
          {manage && post && status !== 'Draft' && (
            <button
              type="button"
              className="btn btn--sm"
              disabled={pending}
              onClick={() => unpublish.mutate(post.id, { onSuccess: () => toast(translate('editor.unpublished')) })}
            >
              {unpublish.isPending && <Spinner />} {t('editor.unpublish')}
            </button>
          )}
        </div>
        {manage && dirty && status === 'Published' && (
          <p className="t-xs fg-warn" style={{ margin: 0 }}>
            {t('editor.save.unsaved')}
          </p>
        )}
        {manage && post && (
          <ConfirmButton
            className="btn btn--sm btn--ghost wb-danger"
            confirmLabel={t('editor.confirmDelete')}
            pending={remove.isPending}
            onConfirm={() =>
              remove.mutate(post.id, {
                onSuccess: () => {
                  toast(translate('editor.deleted'));
                  onDeleted();
                },
              })
            }
          >
            {t('editor.delete')}
          </ConfirmButton>
        )}
      </div>
    </Panel>
  );
}

/** Cover or social image of a saved post. */
function PostImage({ post, kind, alt, manage }: { post: BlogPost; kind: BlogImageKind; alt: string; manage: boolean }) {
  const t = useT();
  const upload = useUploadPostImage(post.id, kind);
  const remove = useRemovePostImage(post.id, kind);
  const cover = kind === 'cover';
  return (
    <ImageDrop
      url={cover ? post.coverUrl : post.ogImageUrl}
      image={cover ? post.coverImage : post.ogImage}
      fileLabel={cover ? t('editor.cover.fileLabel') : t('editor.social.fileLabel')}
      drop={cover ? t('editor.cover.drop') : t('editor.social.drop')}
      alt={alt}
      disabled={!manage}
      onUpload={(file) => upload.mutateAsync(file).then(() => toast(translate(cover ? 'editor.cover.uploaded' : 'editor.social.uploaded')))}
      onRemove={() => remove.mutateAsync().then(() => toast(translate(cover ? 'editor.cover.removed' : 'editor.social.removed')))}
    />
  );
}

// ---------- Cover ----------

export function CoverPanel({
  post,
  form,
  set,
  errors,
  manage,
}: {
  post: BlogPost | undefined;
  form: Form;
  set: Setter;
  errors: FieldErrors;
  manage: boolean;
}) {
  const t = useT();
  return (
    <Panel id="blog-panel-cover" title={t('editor.panels.cover')} defaultOpen forceOpen={hasError(errors, PANEL_FIELDS.cover)}>
      <div className="stack" style={{ gap: 10 }}>
        <span className="field-label" style={{ marginBottom: -4 }}>
          {t('editor.cover.label')}
        </span>
        {post ? (
          <PostImage
            post={post}
            kind="cover"
            manage={manage}
            alt={form.coverAlt || t('editor.cover.preview', { title: form.title || t('editor.untitled') })}
          />
        ) : (
          <p className="t-xs muted" style={{ margin: 0 }}>
            {t('editor.cover.needsPost')}
          </p>
        )}
        {post?.status === 'Published' && manage && (
          <p className="field-hint" style={{ margin: 0 }}>
            {t('editor.cover.liveHint')}
          </p>
        )}
        <Field label={t('editor.cover.alt')} error={errors.coverAlt} hint={t('editor.cover.altHint')}>
          {(p) => (
            <Input
              {...p}
              maxLength={COVER_ALT_MAX}
              value={form.coverAlt}
              readOnly={!manage}
              onChange={(e) => set('coverAlt', e.target.value)}
            />
          )}
        </Field>
      </div>
    </Panel>
  );
}

// ---------- Organise ----------

export function OrganisePanel({ form, set, errors, manage }: { form: Form; set: Setter; errors: FieldErrors; manage: boolean }) {
  const t = useT();
  const categories = useCategories();
  const authors = useAuthors();
  const locales = useSiteLocales();
  const toggle = (name: string) =>
    set('categories', form.categories.includes(name) ? form.categories.filter((x) => x !== name) : [...form.categories, name]);
  return (
    <Panel id="blog-panel-organise" title={t('editor.panels.organise')} defaultOpen forceOpen={hasError(errors, PANEL_FIELDS.organise)}>
      <div className="stack" style={{ gap: 12 }}>
        <div>
          <span className="field-label" id="wb-cats-label">
            {t('editor.categories')}
          </span>
          {categories.data?.length === 0 ? (
            <p className="t-xs muted" style={{ margin: 0 }}>
              {t('editor.noCategories')}
            </p>
          ) : (
            <div className="hstack wrap" role="group" aria-labelledby="wb-cats-label" style={{ gap: 6 }}>
              {(categories.data ?? []).map((c) => (
                <Chip key={c.id} size="sm" accent on={form.categories.includes(c.name)} disabled={!manage} onClick={() => toggle(c.name)}>
                  {c.name}
                </Chip>
              ))}
            </div>
          )}
          {errors.categories && (
            <div className="field-error" role="alert">
              {errors.categories}
            </div>
          )}
        </div>
        <TagInput value={form.tags} onChange={(v) => set('tags', v)} disabled={!manage} error={errors.tags} />
        <ToggleRow
          label={t('editor.featured')}
          sub={t('editor.featuredSub')}
          on={form.featured}
          disabled={!manage}
          onChange={(v) => set('featured', v)}
        />
        <Field label={t('editor.author')} error={errors.authorId}>
          {(p) => (
            <select {...p} className="select" value={form.authorId} disabled={!manage} onChange={(e) => set('authorId', e.target.value)}>
              <option value="">{t('editor.noAuthor')}</option>
              {(authors.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        {/* Only the languages the marketing site serves: with one (and the post already in it) there is nothing to choose. */}
        {locales.length > 1 || !locales.includes(form.locale) ? (
          <Field label={t('editor.language')} error={errors.locale} hint={t('editor.languageHint')}>
            {(p) => (
              <select {...p} className="select" value={form.locale} disabled={!manage} onChange={(e) => set('locale', e.target.value)}>
                {[...new Set([...locales, form.locale])].map((l) => (
                  <option key={l} value={l}>
                    {languageName(l, intlLocale())}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          errors.locale && (
            <div className="field-error" role="alert">
              {errors.locale}
            </div>
          )
        )}
      </div>
    </Panel>
  );
}

// ---------- Call to action ----------

export function CtaPanel({ form, set, errors, manage }: { form: Form; set: Setter; errors: FieldErrors; manage: boolean }) {
  const t = useT();
  return (
    <Panel id="blog-panel-cta" title={t('editor.panels.cta')} forceOpen={hasError(errors, PANEL_FIELDS.cta)}>
      <Field label={t('editor.cta')} error={errors.cta} hint={t(`editor.ctaHint.${form.cta}`)}>
        {(p) => (
          <select {...p} className="select" value={form.cta} disabled={!manage} onChange={(e) => set('cta', e.target.value as BlogCta)}>
            {BLOG_CTAS.map((c) => (
              <option key={c} value={c}>
                {t(`ctas.${c}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
    </Panel>
  );
}

// ---------- SEO & social ----------

export function SeoPanel({
  post,
  form,
  set,
  errors,
  manage,
}: {
  post: BlogPost | undefined;
  form: Form;
  set: Setter;
  errors: FieldErrors;
  manage: boolean;
}) {
  const t = useT();
  const site = useBrand('Coursiva').name;
  // The host comes from the post's live address (the deployment's marketing domain), never from the console.
  const host = post?.liveUrl ? new URL(post.liveUrl).host : '';
  const slug = form.slug || slugify(form.title) || slugify(t('editor.untitled'));
  const path = `${form.locale === 'en' ? '' : `/${form.locale}`}/blog/${slug}`;
  const metaTitle = form.seoTitle || form.title || t('editor.untitled');
  const metaDesc = form.seoDescription || form.excerpt || firstLine(form.body) || t('editor.previewDesc');
  const social = post?.ogImageUrl ?? post?.coverUrl ?? null;
  const socialImage = (post?.ogImageUrl ? post.ogImage : post?.coverImage) ?? null;
  const canonicalBad = form.canonicalUrl.trim() !== '' && !isCanonical(form.canonicalUrl.trim());
  return (
    <Panel id="blog-panel-seo" title={t('editor.panels.seo')} forceOpen={hasError(errors, PANEL_FIELDS.seo)}>
      <div className="stack" style={{ gap: 12 }}>
        <Field label={t('editor.slug')} error={errors.slug}>
          {(p) => (
            <div className="wb-slug">
              <span aria-hidden="true">{t('editor.slugPrefix')}</span>
              <Input
                {...p}
                value={form.slug}
                readOnly={!manage}
                spellCheck={false}
                onChange={(e) => set('slug', e.target.value.toLowerCase().replace(/\s+/g, '-'))}
              />
            </div>
          )}
        </Field>
        <Field label={t('editor.seoTitle')} error={errors.seoTitle} hint={<Counter n={form.seoTitle.length} max={SEO_TITLE_MAX} />}>
          {(p) => (
            <Input
              {...p}
              maxLength={SEO_TITLE_MAX}
              value={form.seoTitle}
              readOnly={!manage}
              onChange={(e) => set('seoTitle', e.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('editor.seoDesc')}
          error={errors.seoDescription}
          hint={<Counter n={form.seoDescription.length} max={SEO_DESC_MAX} />}
        >
          {(p) => (
            <Textarea
              {...p}
              rows={3}
              maxLength={SEO_DESC_MAX}
              value={form.seoDescription}
              readOnly={!manage}
              onChange={(e) => set('seoDescription', e.target.value)}
            />
          )}
        </Field>
        <figure className="wb-serp" aria-label={t('editor.googlePreview')}>
          <figcaption className="field-label">{t('editor.googlePreview')}</figcaption>
          <div className="wb-serp-url">{`${host}${path}`}</div>
          <div className="wb-serp-title">{t('editor.previewTitle', { title: metaTitle, site })}</div>
          <div className="t-xs muted" style={{ lineHeight: 1.5, marginTop: 3 }}>
            {metaDesc}
          </div>
        </figure>
        <div className="stack" style={{ gap: 6 }}>
          <span className="field-label" style={{ marginBottom: 0 }}>
            {t('editor.social.label')}
          </span>
          {post ? (
            <PostImage post={post} kind="og" manage={manage} alt={t('editor.social.imageAlt', { title: metaTitle })} />
          ) : (
            <p className="t-xs muted" style={{ margin: 0 }}>
              {t('editor.cover.needsPost')}
            </p>
          )}
          <span className="field-hint">{t('editor.social.hint')}</span>
          <figure className="wb-social" aria-label={t('editor.social.preview')}>
            {social ? (
              <ResponsiveImage image={socialImage} url={social} alt="" sizes="360px" style={{ height: 'auto' }} />
            ) : (
              <div className="wb-social-blank" aria-hidden="true" />
            )}
            <figcaption>
              <span className="wb-social-host">{host || site}</span>
              <b>{metaTitle}</b>
              <span className="t-xs muted">{metaDesc}</span>
            </figcaption>
          </figure>
        </div>
        <Field
          label={t('editor.canonical')}
          error={errors.canonicalUrl ?? (canonicalBad ? t('editor.canonicalInvalid') : undefined)}
          hint={t('editor.canonicalHint')}
        >
          {(p) => (
            <Input
              {...p}
              type="url"
              inputMode="url"
              placeholder={t('editor.canonicalPh')}
              maxLength={CANONICAL_MAX}
              value={form.canonicalUrl}
              readOnly={!manage}
              onChange={(e) => set('canonicalUrl', e.target.value)}
            />
          )}
        </Field>
        <ToggleRow
          label={t('editor.noindex')}
          sub={t('editor.noindexSub')}
          on={form.noindex}
          disabled={!manage}
          onChange={(v) => set('noindex', v)}
        />
      </div>
    </Panel>
  );
}
