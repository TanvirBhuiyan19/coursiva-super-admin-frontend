import { useState } from 'react';
import {
  Card,
  ConfirmButton,
  DragHandle,
  Empty,
  ErrorState,
  Field,
  FormError,
  Input,
  SkTableRows,
  Spinner,
  useDragReorder,
} from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { cx } from '@/lib/cx';
import { toast } from '@/store/ui';
import {
  useCategories,
  useCreateCategory,
  useDeleteCategory,
  useDeleteTag,
  useMoveCategory,
  useTags,
  useUpdateCategory,
  useUpdateTag,
} from '../api';
import { t as translate, useT } from '../i18n';
import { CATEGORY_DESC_MAX, CATEGORY_MAX, TAG_MAX } from '../rules';
import type { BlogCategory, BlogTag } from '../../types';

type Errors = Record<string, string | undefined>;
const fieldErrors = (err: unknown): Errors | null =>
  err instanceof ApiError && err.isValidation ? Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0]])) : null;

/** Inline editor for a category (name, slug, description) or a tag (name, slug). */
function EditRow({
  item,
  withDescription,
  pending,
  onSave,
  onCancel,
}: {
  item: { name: string; slug: string; description?: string };
  withDescription: boolean;
  pending: boolean;
  onSave: (v: { name: string; slug: string; description?: string }) => Promise<unknown>;
  onCancel: () => void;
}) {
  const t = useT();
  const [v, setV] = useState({ name: item.name, slug: item.slug, description: item.description ?? '' });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const submit = () => {
    setFormError(null);
    onSave({ name: v.name, slug: v.slug, ...(withDescription ? { description: v.description } : {}) }).catch((err: unknown) => {
      const f = fieldErrors(err);
      if (f) setErrors(f);
      else setFormError(errorMessage(err));
    });
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="stack"
      style={{ gap: 10 }}
      aria-label={t('taxonomy.edit', { name: item.name })}
      noValidate
    >
      <div className="wb-tax-form">
        <Field label={t('taxonomy.name')} error={errors.name}>
          {(p) => (
            <Input
              {...p}
              maxLength={withDescription ? CATEGORY_MAX : TAG_MAX}
              value={v.name}
              onChange={(e) => setV({ ...v, name: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('taxonomy.slug')} error={errors.slug}>
          {(p) => (
            <Input
              {...p}
              className="mono"
              spellCheck={false}
              value={v.slug}
              onChange={(e) => setV({ ...v, slug: e.target.value.toLowerCase() })}
            />
          )}
        </Field>
      </div>
      {withDescription && (
        <Field label={t('taxonomy.description')} error={errors.description}>
          {(p) => (
            <Input
              {...p}
              maxLength={CATEGORY_DESC_MAX}
              placeholder={t('taxonomy.descriptionPh')}
              value={v.description}
              onChange={(e) => setV({ ...v, description: e.target.value })}
            />
          )}
        </Field>
      )}
      <FormError>{formError}</FormError>
      <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn--sm" onClick={onCancel}>
          {t('taxonomy.cancel')}
        </button>
        <button type="submit" className="btn btn--sm btn--primary" disabled={pending}>
          {pending && <Spinner />} {t('taxonomy.save')}
        </button>
      </div>
    </form>
  );
}

function Categories({ manage }: { manage: boolean }) {
  const t = useT();
  const list = useCategories();
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const move = useMoveCategory();
  const remove = useDeleteCategory();
  const [name, setName] = useState('');
  const [addError, setAddError] = useState<string | undefined>();
  const [editing, setEditing] = useState<string | null>(null);
  const rows = list.data ?? [];
  const drag = useDragReorder({
    keys: rows.map((c) => c.id),
    name: (i) => rows[i]?.name ?? '',
    disabled: !manage || move.isPending,
    onMove: (from, to) => {
      const row = rows[from];
      if (!row) return;
      const order = [...rows];
      order.splice(from, 1);
      order.splice(to, 0, row);
      move.mutate({ id: row.id, position: to, order }, { onSuccess: () => toast(translate('taxonomy.moved', { name: row.name })) });
    },
  });

  const add = () => {
    setAddError(undefined);
    create.mutate(name, {
      onSuccess: (c) => {
        setName('');
        toast(translate('taxonomy.added', { name: c.name }));
      },
      onError: (err) => setAddError(fieldErrors(err)?.name ?? errorMessage(err)),
    });
  };

  return (
    <Card title={t('taxonomy.categories')} sub={t('taxonomy.categoriesSub')} id="blog-categories">
      {manage && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          className="hstack wrap"
          style={{ gap: 8, alignItems: 'flex-end', marginBottom: 8 }}
          noValidate
        >
          <div style={{ flex: '1 1 220px' }}>
            <Field label={t('taxonomy.addLabel')} error={addError}>
              {(p) => (
                <Input
                  {...p}
                  maxLength={CATEGORY_MAX}
                  placeholder={t('taxonomy.addPlaceholder')}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </Field>
          </div>
          <button
            type="submit"
            className="btn btn--sm"
            disabled={!name.trim() || create.isPending}
            style={{ marginBottom: addError ? 22 : 0 }}
          >
            {create.isPending && <Spinner />} {t('taxonomy.add')}
          </button>
        </form>
      )}
      {list.isPending ? (
        <SkTableRows template="minmax(0,1fr) 80px" rows={4} rowStyle={{ padding: '10px 0' }} cells={['60%', 60]} />
      ) : list.error ? (
        <ErrorState compact error={list.error} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <Empty>{t('taxonomy.emptyCategories')}</Empty>
      ) : (
        <>
          {drag.live}
          <ul className="plain-list" aria-label={t('taxonomy.categories')}>
            {rows.map((c: BlogCategory) => {
              const r = drag.row(c.id);
              return (
                <li key={c.id} {...r} className={cx('wb-tax-row', r.className)} aria-label={t('taxonomy.categoryLabel', { name: c.name })}>
                  {manage ? <DragHandle {...drag.handle(c.id)} /> : <span />}
                  {editing === c.id ? (
                    <EditRow
                      item={c}
                      withDescription
                      pending={update.isPending}
                      onCancel={() => setEditing(null)}
                      onSave={(v) =>
                        update.mutateAsync({ id: c.id, ...v }).then((saved) => {
                          setEditing(null);
                          toast(translate('taxonomy.saved', { name: saved.name }));
                        })
                      }
                    />
                  ) : (
                    <div className="min0">
                      <div style={{ fontWeight: 600 }}>{c.name}</div>
                      <div className="t-xs muted ellipsis">
                        <span className="mono">{t('taxonomy.categoryPath', { slug: c.slug })}</span> ·{' '}
                        {t('taxonomy.posts', { count: c.postCount })}
                      </div>
                      {c.description && <div className="t-xs faint">{c.description}</div>}
                    </div>
                  )}
                  {manage && editing !== c.id ? (
                    <div className="hstack" style={{ gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn--sm"
                        aria-label={t('taxonomy.edit', { name: c.name })}
                        onClick={() => setEditing(c.id)}
                      >
                        {t('taxonomy.editShort')}
                      </button>
                      <ConfirmButton
                        className="btn btn--sm btn--danger"
                        confirmLabel={t('taxonomy.confirmDelete')}
                        pending={remove.isPending && remove.variables === c.id}
                        onConfirm={() => remove.mutate(c.id, { onSuccess: () => toast(translate('taxonomy.deleted', { name: c.name })) })}
                      >
                        {t('taxonomy.delete')}
                      </ConfirmButton>
                    </div>
                  ) : (
                    <span />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}

function Tags({ manage }: { manage: boolean }) {
  const t = useT();
  const list = useTags();
  const update = useUpdateTag();
  const remove = useDeleteTag();
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <Card title={t('taxonomy.tags')} sub={t('taxonomy.tagsSub')} id="blog-tags">
      {list.isPending ? (
        <SkTableRows template="minmax(0,1fr) 80px" rows={4} rowStyle={{ padding: '10px 0' }} cells={['60%', 60]} />
      ) : list.error ? (
        <ErrorState compact error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <Empty>{t('taxonomy.emptyTags')}</Empty>
      ) : (
        <ul className="plain-list" aria-label={t('taxonomy.tags')}>
          {list.data.map((tag: BlogTag) => (
            <li key={tag.id} className="wb-tax-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
              {editing === tag.id ? (
                <EditRow
                  item={tag}
                  withDescription={false}
                  pending={update.isPending}
                  onCancel={() => setEditing(null)}
                  onSave={(v) =>
                    update.mutateAsync({ id: tag.id, name: v.name, slug: v.slug }).then((saved) => {
                      setEditing(null);
                      toast(translate('taxonomy.saved', { name: saved.name }));
                    })
                  }
                />
              ) : (
                <div className="min0">
                  <div style={{ fontWeight: 600 }}>{tag.name}</div>
                  <div className="t-xs muted ellipsis">
                    <span className="mono">{t('taxonomy.tagPath', { slug: tag.slug })}</span> ·{' '}
                    {t('taxonomy.posts', { count: tag.postCount })}
                  </div>
                </div>
              )}
              {manage && editing !== tag.id ? (
                <div className="hstack" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn--sm"
                    aria-label={t('taxonomy.edit', { name: tag.name })}
                    onClick={() => setEditing(tag.id)}
                  >
                    {t('taxonomy.editShort')}
                  </button>
                  <ConfirmButton
                    className="btn btn--sm btn--danger"
                    confirmLabel={t('taxonomy.confirmDelete')}
                    pending={remove.isPending && remove.variables === tag.id}
                    onConfirm={() =>
                      remove.mutate(tag.id, { onSuccess: () => toast(translate('taxonomy.tagDeleted', { name: tag.name })) })
                    }
                  >
                    {t('taxonomy.delete')}
                  </ConfirmButton>
                </div>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Categories (rename, slug, description, drag reorder, delete) and tags (rename, slug, delete). */
export default function TaxonomySection() {
  const manage = useCan()('website.manage');
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Categories manage={manage} />
      <Tags manage={manage} />
    </div>
  );
}
