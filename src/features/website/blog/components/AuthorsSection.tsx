import { ResponsiveImage } from '@/components/ui/ResponsiveImage';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Avatar,
  Card,
  ConfirmButton,
  Empty,
  ErrorState,
  Field,
  FormError,
  Input,
  Modal,
  SkTableRows,
  Spinner,
  Textarea,
} from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { staffQueries } from '@/features/staff/api';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { avatarColor, initials } from '@/lib/format';
import { toast } from '@/store/ui';
import { useAuthorAvatar, useAuthors, useDeleteAuthor, useSaveAuthor } from '../api';
import { ImageDrop } from '../editor/ImageDrop';
import { t as translate, useT } from '../i18n';
import {
  AUTHOR_BIO_MAX,
  AUTHOR_LINKS_MAX,
  AUTHOR_NAME_MAX,
  AUTHOR_SLUG_MAX,
  AUTHOR_TITLE_MAX,
  LINK_LABEL_MAX,
  SLUG_RE,
  isHttps,
  slugify,
} from '../rules';
import type { BlogAuthor, BlogAuthorInput, BlogAuthorLink } from '../../types';

type Errors = Record<string, string | undefined>;

function AuthorDialog({ author, onClose }: { author: BlogAuthor | null; onClose: () => void }) {
  const t = useT();
  const can = useCan();
  const save = useSaveAuthor();
  const authors = useAuthors();
  const current = author ? (authors.data?.find((a) => a.id === author.id) ?? author) : null;
  const avatar = useAuthorAvatar(author?.id ?? '');
  // The staff list needs staff.view; without it the link is shown but can't be changed.
  const staffList = useQuery({ ...staffQueries.list({ perPage: 100 }), enabled: can('staff.view') });
  const [v, setV] = useState({
    name: author?.name ?? '',
    slug: author?.slug ?? '',
    title: author?.title ?? '',
    bio: author?.bio ?? '',
    links: author?.links.map((l) => ({ ...l })) ?? ([] as BlogAuthorLink[]),
    platformUserId: author?.platformUserId ?? '',
  });
  const [initialValues] = useState(() => JSON.stringify(v));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const linkedName = staffList.data?.data.find((s) => s.id === v.platformUserId)?.name;

  const submit = () => {
    const local: Errors = {};
    if (!v.name.trim() || v.name.trim().length > AUTHOR_NAME_MAX) local.name = translate('authors.errors.name');
    if (v.slug && !SLUG_RE.test(v.slug)) local.slug = translate('authors.errors.slug');
    if (v.links.some((l) => !l.label.trim() || !isHttps(l.url.trim()))) local.links = translate('authors.errors.link');
    setErrors(local);
    if (Object.keys(local).length) return;
    setFormError(null);
    const input: BlogAuthorInput = {
      name: v.name.trim(),
      title: v.title.trim(),
      bio: v.bio.trim(),
      links: v.links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })),
      ...(v.slug ? { slug: v.slug } : {}),
      ...(can('staff.view') ? { platformUserId: v.platformUserId || null } : {}),
    };
    save.mutate(
      { ...input, ...(author ? { id: author.id } : {}) },
      {
        onSuccess: (a) => {
          toast(translate(author ? 'authors.saved' : 'authors.created', { name: a.name }));
          onClose();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.isValidation) {
            const f: Errors = {};
            for (const [k, msgs] of Object.entries(err.fieldErrors)) f[k.startsWith('links') ? 'links' : k] = msgs[0];
            setErrors(f);
          } else setFormError(errorMessage(err));
        },
      },
    );
  };

  const setLink = (i: number, patch: Partial<BlogAuthorLink>) =>
    setV((x) => ({ ...x, links: x.links.map((l, n) => (n === i ? { ...l, ...patch } : l)) }));
  const label = author ? t('authors.dialogEdit', { name: author.name }) : t('authors.dialogNew');

  return (
    <Modal onClose={onClose} label={label} width={620} dirty={JSON.stringify(v) !== initialValues}>
      <h2 className="modal-title">{label}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        noValidate
        className="stack"
        style={{ gap: 12, marginTop: 12 }}
        aria-label={label}
      >
        <div className="grid-2">
          <Field label={t('authors.name')} error={errors.name}>
            {(p) => (
              <Input
                {...p}
                maxLength={AUTHOR_NAME_MAX}
                value={v.name}
                onChange={(e) => setV({ ...v, name: e.target.value })}
                autoComplete="off"
              />
            )}
          </Field>
          <Field
            label={t('authors.slug')}
            error={errors.slug}
            hint={t('authors.slugHint', { slug: v.slug || slugify(v.name, AUTHOR_SLUG_MAX) })}
          >
            {(p) => (
              <Input
                {...p}
                className="mono"
                spellCheck={false}
                maxLength={AUTHOR_SLUG_MAX}
                value={v.slug}
                placeholder={slugify(v.name, AUTHOR_SLUG_MAX)}
                onChange={(e) => setV({ ...v, slug: e.target.value.toLowerCase() })}
              />
            )}
          </Field>
        </div>
        <Field label={t('authors.titleField')} error={errors.title}>
          {(p) => (
            <Input
              {...p}
              maxLength={AUTHOR_TITLE_MAX}
              placeholder={t('authors.titlePh')}
              value={v.title}
              onChange={(e) => setV({ ...v, title: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('authors.bio')} error={errors.bio}>
          {(p) => (
            <Textarea {...p} rows={4} maxLength={AUTHOR_BIO_MAX} value={v.bio} onChange={(e) => setV({ ...v, bio: e.target.value })} />
          )}
        </Field>
        <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <legend className="field-label">{t('authors.links')}</legend>
          <div className="stack" style={{ gap: 8 }}>
            {v.links.map((l, i) => (
              <div key={i} className="hstack wrap" style={{ gap: 8 }}>
                <input
                  className="input"
                  style={{ flex: '1 1 120px' }}
                  maxLength={LINK_LABEL_MAX}
                  aria-label={t('authors.linkLabel', { n: i + 1 })}
                  value={l.label}
                  onChange={(e) => setLink(i, { label: e.target.value })}
                />
                <input
                  className="input"
                  style={{ flex: '3 1 220px' }}
                  type="url"
                  inputMode="url"
                  placeholder={t('authors.urlPh')}
                  aria-label={t('authors.linkUrl', { n: i + 1 })}
                  value={l.url}
                  onChange={(e) => setLink(i, { url: e.target.value })}
                />
                <button
                  type="button"
                  className="btn btn--sm btn--ghost"
                  aria-label={t('authors.removeLink', { n: i + 1 })}
                  onClick={() => setV((x) => ({ ...x, links: x.links.filter((_, n) => n !== i) }))}
                >
                  ×
                </button>
              </div>
            ))}
            {v.links.length < AUTHOR_LINKS_MAX && (
              <button
                type="button"
                className="btn btn--sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => setV((x) => ({ ...x, links: [...x.links, { label: '', url: '' }] }))}
              >
                {t('authors.addLink')}
              </button>
            )}
          </div>
          <div className={errors.links ? 'field-error' : 'field-hint'} role={errors.links ? 'alert' : undefined}>
            {errors.links ?? t('authors.linksHint', { max: AUTHOR_LINKS_MAX })}
          </div>
        </fieldset>
        {can('staff.view') ? (
          <Field label={t('authors.staff')} error={errors.platformUserId} hint={t('authors.staffHint')}>
            {(p) => (
              <select {...p} className="select" value={v.platformUserId} onChange={(e) => setV({ ...v, platformUserId: e.target.value })}>
                <option value="">{t('authors.staffNone')}</option>
                {(staffList.data?.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          <p className="field-hint" style={{ margin: 0 }}>
            {v.platformUserId ? `${t('authors.linked', { name: linkedName ?? v.platformUserId })}. ` : ''}
            {t('authors.staffNoAccess')}
          </p>
        )}
        <div>
          <span className="field-label">{t('authors.photo')}</span>
          {current ? (
            <ImageDrop
              round
              url={current.avatarUrl}
              image={current.avatarImage}
              fileLabel={t('authors.photoFile')}
              drop={t('authors.upload')}
              alt={current.name}
              onUpload={(file) => avatar.mutateAsync(file).then(() => toast(translate('authors.photoUploaded')))}
              onRemove={() => avatar.mutateAsync(null).then(() => toast(translate('authors.photoRemoved')))}
            />
          ) : (
            <p className="t-xs muted" style={{ margin: 0 }}>
              {t('authors.photoAfterCreate')}
            </p>
          )}
          <div className="field-hint">{t('authors.photoHint')}</div>
        </div>
        <FormError>{formError}</FormError>
        <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            {t('authors.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={save.isPending}>
            {save.isPending && <Spinner />} {author ? t('authors.save') : t('authors.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AuthorRow({
  a,
  manage,
  staffName,
  onEdit,
}: {
  a: BlogAuthor;
  manage: boolean;
  staffName: string | undefined;
  onEdit: () => void;
}) {
  const t = useT();
  const remove = useDeleteAuthor();
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="wb-tax-row" style={{ gridTemplateColumns: 'auto minmax(0,1fr) auto' }} aria-label={a.name}>
      {a.avatarUrl ? (
        <ResponsiveImage
          className="wb-img wb-img--round"
          style={{ width: 40, height: 40 }}
          image={a.avatarImage}
          url={a.avatarUrl}
          alt=""
          sizes="40px"
          width={40}
          height={40}
        />
      ) : (
        <Avatar text={initials(a.name)} color={avatarColor(a.id)} size={40} round />
      )}
      <div className="min0">
        <div style={{ fontWeight: 600 }}>{a.name}</div>
        <div className="t-xs muted ellipsis">{[a.title, t('authors.posts', { count: a.postCount })].filter(Boolean).join(' · ')}</div>
        <div className="t-xs faint ellipsis">
          {a.platformUserId ? t('authors.linked', { name: staffName ?? a.platformUserId }) : t('authors.guest')}
          {' · '}
          <span className="mono">{t('authors.path', { slug: a.slug })}</span>
        </div>
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
      </div>
      {manage ? (
        <div className="hstack" style={{ gap: 8 }}>
          <button type="button" className="btn btn--sm" aria-label={t('authors.editLabel', { name: a.name })} onClick={onEdit}>
            {t('authors.edit')}
          </button>
          <ConfirmButton
            className="btn btn--sm btn--danger"
            confirmLabel={t('authors.confirmDelete')}
            pending={remove.isPending}
            onConfirm={() => {
              setError(null);
              remove.mutate(a.id, {
                onSuccess: () => toast(translate('authors.deleted', { name: a.name })),
                // 409 "Reassign this author's posts first." while posts credit them.
                onError: (err) => setError(errorMessage(err)),
              });
            }}
          >
            {t('authors.delete')}
          </ConfirmButton>
        </div>
      ) : (
        <span />
      )}
    </li>
  );
}

/** Author profiles: avatar, name, slug, title, bio, links, linked staff member, post count; delete blocked while they have posts. */
export default function AuthorsSection() {
  const t = useT();
  const can = useCan();
  const manage = can('website.manage');
  const list = useAuthors();
  const staffList = useQuery({ ...staffQueries.list({ perPage: 100 }), enabled: can('staff.view') });
  const [dialog, setDialog] = useState<{ author: BlogAuthor | null } | null>(null);
  const staffName = (id: string | null) => (id ? staffList.data?.data.find((s) => s.id === id)?.name : undefined);
  return (
    <Card
      title={t('authors.title')}
      sub={t('authors.sub')}
      id="blog-authors"
      right={
        manage && (
          <button type="button" className="btn btn--sm btn--primary" onClick={() => setDialog({ author: null })}>
            {t('authors.add')}
          </button>
        )
      }
    >
      {list.isPending ? (
        <SkTableRows
          template="28px minmax(0,1fr) 80px"
          rows={4}
          rowStyle={{ padding: '10px 0' }}
          cells={[{ w: 28, h: 28, r: 14 }, 'two', 60]}
        />
      ) : list.error ? (
        <ErrorState compact error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <Empty>{t('authors.empty')}</Empty>
      ) : (
        <ul className="plain-list" aria-label={t('authors.label')}>
          {list.data.map((a) => (
            <AuthorRow key={a.id} a={a} manage={manage} staffName={staffName(a.platformUserId)} onEdit={() => setDialog({ author: a })} />
          ))}
        </ul>
      )}
      {dialog && <AuthorDialog author={dialog.author} onClose={() => setDialog(null)} />}
    </Card>
  );
}
