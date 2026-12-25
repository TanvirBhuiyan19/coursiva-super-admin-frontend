import { ResponsiveImage } from '@/components/ui/ResponsiveImage';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge, Card, ChipGroup, ConfirmButton, Empty, ErrorState, Pagination, SkTableRows, Spinner, TRow } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { formatDate, num, timeAgo } from '@/lib/format';
import { useDebounced } from '@/lib/useDebounced';
import { useUrlState } from '@/lib/useUrlState';
import { toast } from '@/store/ui';
import { useBulkPosts, useCategories, useDuplicatePost, usePosts, useSiteLocales, useTags } from '../api';
import { languageName } from '../rules';
import { intlLocale } from '@/lib/i18n';
import { t as translate, useT } from '../i18n';
import { BLOG_POST_STATUSES, type BlogBulkAction, type BlogBulkResult, type BlogPostStatus, type BlogPostSummary } from '../../types';
import { StatsDrawer } from './StatsDrawer';

const COLS = '32px minmax(0,2.6fr) 110px 80px 90px 110px minmax(0,1.4fr)';
const MIN = 920;
const TONE: Record<BlogPostStatus, 'good' | 'info' | 'flat'> = { Published: 'good', Scheduled: 'info', Draft: 'flat' };
const postPath = (id: string) => `/website/blog/posts/${encodeURIComponent(id)}`;

/** Toast for a bulk result: what changed, and why the rest was skipped. */
function bulkToast(action: BlogBulkAction, r: BlogBulkResult) {
  const reasons = [...new Set(r.skipped.map((s) => s.reason))].join(' ');
  if (!r.done) {
    toast(translate('posts.bulk.nothing', { reasons }), 'error');
    return;
  }
  const head = action === 'delete' ? translate('posts.bulk.deleted', { count: r.done }) : translate('posts.bulk.done', { count: r.done });
  toast(r.skipped.length ? `${head}. ${translate('posts.bulk.skipped', { count: r.skipped.length, reasons })}` : head);
}

function PostRow({
  p,
  selected,
  onToggle,
  onStats,
  manage,
  multilingual,
}: {
  p: BlogPostSummary;
  multilingual: boolean;
  selected: boolean;
  onToggle: () => void;
  onStats: () => void;
  manage: boolean;
}) {
  const t = useT();
  const navigate = useNavigate();
  const duplicate = useDuplicatePost();
  const when =
    p.status === 'Published' && p.publishedAt
      ? t('posts.publishedOn', { date: formatDate(p.publishedAt) })
      : p.status === 'Scheduled' && p.scheduledFor
        ? t('posts.scheduledFor', { date: formatDate(p.scheduledFor) })
        : t('posts.edited', { time: timeAgo(p.updatedAt) });
  return (
    <TRow cols={COLS} min={MIN} style={{ gap: 12, padding: '10px 0', fontSize: 12.5 }} selected={selected}>
      <div role="cell" className="hstack">
        {manage && (
          <input
            type="checkbox"
            className="checkbox"
            checked={selected}
            onChange={onToggle}
            aria-label={t('posts.selectRow', { title: p.title })}
          />
        )}
      </div>
      <div role="cell" className="hstack min0" style={{ gap: 10 }}>
        {p.coverUrl ? (
          <ResponsiveImage
            className="wb-thumb"
            image={p.coverImage}
            url={p.coverUrl}
            alt={t('posts.coverOf', { title: p.title })}
            sizes="64px"
            width={64}
            height={36}
          />
        ) : (
          <span className="wb-thumb wb-thumb--blank">{t('posts.noCover')}</span>
        )}
        <div className="min0">
          <div className="hstack" style={{ gap: 6 }}>
            <Link to={postPath(p.id)} className="row-link ellipsis" style={{ fontWeight: 600 }}>
              {p.title}
            </Link>
            {p.featured && (
              <Badge tone="accent" xs>
                {t('posts.featured')}
              </Badge>
            )}
          </div>
          <div className="t-xs muted ellipsis">
            {[
              p.author ? t('posts.by', { name: p.author.name }) : t('posts.noAuthor'),
              ...(multilingual ? [languageName(p.locale, intlLocale())] : []),
              ...p.categories,
            ].join(' · ')}
          </div>
        </div>
      </div>
      <div role="cell" className="min0">
        <Badge tone={TONE[p.status]}>{t(`status.${p.status}`)}</Badge>
      </div>
      <div role="cell">{p.status === 'Published' ? num(p.views) : t('dash')}</div>
      <div role="cell">{num(p.signups)}</div>
      <div role="cell" className="muted t-xs">
        {when}
      </div>
      <div role="cell" className="wb-row-actions">
        {p.liveUrl && (
          <a
            className="link t-xs"
            href={p.liveUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('posts.viewLiveLabel', { title: p.title })}
          >
            {t('posts.viewLive')}
          </a>
        )}
        <Link className="link t-xs" to={postPath(p.id)} aria-label={t('posts.editLabel', { title: p.title })}>
          {t('posts.edit')}
        </Link>
        {manage && (
          <button
            type="button"
            className="link t-xs"
            aria-label={t('posts.duplicateLabel', { title: p.title })}
            disabled={duplicate.isPending}
            onClick={() =>
              duplicate.mutate(p.id, {
                onSuccess: (copy) => {
                  toast(translate('posts.duplicated', { title: copy.title }));
                  void navigate(postPath(copy.id));
                },
              })
            }
          >
            {duplicate.isPending && <Spinner size={10} />} {t('posts.duplicate')}
          </button>
        )}
        <button type="button" className="link t-xs" aria-label={t('posts.statsLabel', { title: p.title })} onClick={onStats}>
          {t('posts.stats')}
        </button>
      </div>
    </TRow>
  );
}

/** The posts list: filters and search in the URL, row checkboxes with a bulk bar, per-row actions and the stats drawer. */
export function PostsSection() {
  const t = useT();
  const manage = useCan()('website.manage');
  const locales = useSiteLocales();
  const multilingual = locales.length > 1;
  const [f, setF] = useUrlState({
    status: 'all',
    category: '',
    tag: '',
    featured: '',
    locale: '',
    q: '',
    page: '1',
    stats: '',
    days: '30',
  });
  const [search, setSearch] = useState(f.q);
  const debounced = useDebounced(search, 300);
  useEffect(() => {
    if (debounced !== f.q) setF({ q: debounced });
  }, [debounced, f.q, setF]);
  const status = (BLOG_POST_STATUSES as readonly string[]).includes(f.status) ? f.status : 'all';
  const list = usePosts({
    status,
    search: f.q,
    page: Number(f.page) || 1,
    category: f.category,
    tag: f.tag,
    featured: f.featured === '1',
    locale: f.locale,
  });
  const categories = useCategories();
  const tags = useTags();
  const bulk = useBulkPosts();
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState('');
  const rows = list.data?.data ?? [];
  const allSel = rows.length > 0 && rows.every((r) => selected.includes(r.id));
  const filtered = !!(f.q || status !== 'all' || f.category || f.tag || f.featured || f.locale);

  const run = (action: BlogBulkAction) =>
    bulk.mutate(
      { ids: selected, action, ...(action === 'add_category' || action === 'remove_category' ? { category: bulkCategory } : {}) },
      {
        onSuccess: (r) => {
          bulkToast(action, r);
          setSelected(r.skipped.map((s) => s.id).filter((id) => action !== 'delete' && selected.includes(id)));
        },
      },
    );

  return (
    <>
      <div className="toolbar">
        <div className="toolbar-group">
          <ChipGroup
            label={t('posts.statusLabel')}
            caption={t('posts.statusCaption')}
            options={[['all', t('posts.all')] as const, ...BLOG_POST_STATUSES.map((s) => [s, t(`status.${s}`)] as const)]}
            value={status}
            onChange={(v) => setF({ status: v })}
          />
          <div className="filter-field">
            <label className="filter-caption" htmlFor="wb-f-category">
              {t('posts.categoryCaption')}
            </label>
            <select
              id="wb-f-category"
              className="select select--sm"
              aria-label={t('posts.categoryLabel')}
              value={f.category}
              onChange={(e) => setF({ category: e.target.value })}
            >
              <option value="">{t('posts.anyCategory')}</option>
              {(categories.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="filter-field">
            <label className="filter-caption" htmlFor="wb-f-tag">
              {t('posts.tagCaption')}
            </label>
            <select
              id="wb-f-tag"
              className="select select--sm"
              aria-label={t('posts.tagLabel')}
              value={f.tag}
              onChange={(e) => setF({ tag: e.target.value })}
            >
              <option value="">{t('posts.anyTag')}</option>
              {(tags.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {multilingual && (
            <div className="filter-field">
              <label className="filter-caption" htmlFor="wb-f-locale">
                {t('posts.localeCaption')}
              </label>
              <select
                id="wb-f-locale"
                className="select select--sm"
                aria-label={t('posts.localeLabel')}
                value={f.locale}
                onChange={(e) => setF({ locale: e.target.value })}
              >
                <option value="">{t('posts.anyLocale')}</option>
                {locales.map((l) => (
                  <option key={l} value={l}>
                    {languageName(l, intlLocale())}
                  </option>
                ))}
              </select>
            </div>
          )}
          <label className="hstack t-sm" style={{ gap: 6 }}>
            <input
              type="checkbox"
              className="checkbox"
              checked={f.featured === '1'}
              onChange={(e) => setF({ featured: e.target.checked ? '1' : '' })}
            />
            {t('posts.featuredOnly')}
          </label>
        </div>
        <div className="toolbar-group">
          <input
            className="input"
            type="search"
            style={{ width: 260, maxWidth: '100%', fontSize: 12.5, padding: '8px 11px' }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('posts.searchPlaceholder')}
            aria-label={t('posts.searchLabel')}
          />
          {manage && (
            <Link className="btn btn--sm btn--primary" to="/website/blog/posts/new">
              {t('posts.new')}
            </Link>
          )}
        </div>
      </div>

      {manage && selected.length > 0 && (
        <div className="bulk-bar" role="region" aria-label={t('posts.bulk.label')}>
          <span className="fg-accent" style={{ fontSize: 12.5, fontWeight: 700 }}>
            {t('posts.bulk.selected', { count: selected.length })}
          </span>
          <div className="spacer" />
          <button type="button" className="btn btn--sm" disabled={bulk.isPending} onClick={() => run('publish')}>
            {t('posts.bulk.publish')}
          </button>
          <button type="button" className="btn btn--sm" disabled={bulk.isPending} onClick={() => run('unpublish')}>
            {t('posts.bulk.unpublish')}
          </button>
          <button type="button" className="btn btn--sm" disabled={bulk.isPending} onClick={() => run('feature')}>
            {t('posts.bulk.feature')}
          </button>
          <button type="button" className="btn btn--sm" disabled={bulk.isPending} onClick={() => run('unfeature')}>
            {t('posts.bulk.unfeature')}
          </button>
          <select
            className="select select--sm"
            aria-label={t('posts.bulk.category')}
            value={bulkCategory}
            onChange={(e) => setBulkCategory(e.target.value)}
            style={{ width: 'auto' }}
          >
            <option value="">{t('posts.bulk.pickCategory')}</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn--sm" disabled={bulk.isPending || !bulkCategory} onClick={() => run('add_category')}>
            {t('posts.bulk.addCategory')}
          </button>
          <button type="button" className="btn btn--sm" disabled={bulk.isPending || !bulkCategory} onClick={() => run('remove_category')}>
            {t('posts.bulk.removeCategory')}
          </button>
          <ConfirmButton
            className="btn btn--sm btn--danger"
            confirmLabel={t('posts.bulk.confirmDelete', { count: selected.length })}
            pending={bulk.isPending && bulk.variables.action === 'delete'}
            disabled={bulk.isPending}
            onConfirm={() => run('delete')}
          >
            {t('posts.bulk.delete')}
          </ConfirmButton>
          <button type="button" className="link link--muted" style={{ marginLeft: 4, fontSize: 12 }} onClick={() => setSelected([])}>
            {t('posts.bulk.clear')}
          </button>
        </div>
      )}

      <Card className="table-scroll" id="blog-posts">
        {list.isPending ? (
          <SkTableRows
            template={COLS}
            min={MIN}
            head
            rows={6}
            rowStyle={{ gap: 12, padding: '10px 0' }}
            cells={['check', 'two', { w: 80, h: 22, r: 11 }, 50, 60, 70, '60%']}
          />
        ) : list.error ? (
          <ErrorState compact error={list.error} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          <Empty
            action={
              filtered ? (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => {
                    setSearch('');
                    setF({ status: 'all', category: '', tag: '', featured: '', locale: '', q: '' });
                  }}
                >
                  {t('posts.clear')}
                </button>
              ) : manage ? (
                <Link className="btn btn--sm btn--primary" to="/website/blog/posts/new">
                  {t('posts.new')}
                </Link>
              ) : undefined
            }
          >
            {filtered ? t('posts.emptyFiltered') : t('posts.empty')}
          </Empty>
        ) : (
          <>
            <div
              role="table"
              aria-label={t('posts.label')}
              aria-busy={list.isPlaceholderData}
              style={{ opacity: list.isPlaceholderData ? 0.6 : 1 }}
            >
              <TRow cols={COLS} min={MIN} head style={{ gap: 12 }}>
                <div role="columnheader">
                  {manage && (
                    <input
                      type="checkbox"
                      className="checkbox"
                      checked={allSel}
                      aria-label={t('posts.selectAll')}
                      onChange={() =>
                        setSelected(
                          allSel
                            ? selected.filter((id) => !rows.some((r) => r.id === id))
                            : [...new Set([...selected, ...rows.map((r) => r.id)])],
                        )
                      }
                    />
                  )}
                </div>
                <div role="columnheader">{t('posts.post')}</div>
                <div role="columnheader">{t('posts.statusCol')}</div>
                <div role="columnheader">{t('posts.views')}</div>
                <div role="columnheader">{t('posts.signups')}</div>
                <div role="columnheader">{t('posts.updated')}</div>
                <div role="columnheader" style={{ textAlign: 'right' }}>
                  {t('posts.actions')}
                </div>
              </TRow>
              {rows.map((p) => (
                <PostRow
                  key={p.id}
                  p={p}
                  manage={manage}
                  multilingual={multilingual}
                  selected={selected.includes(p.id)}
                  onToggle={() => setSelected((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]))}
                  onStats={() => setF({ stats: p.id, page: f.page })}
                />
              ))}
            </div>
            <Pagination meta={list.data.meta} onPage={(p) => setF({ page: String(p) })} noun={t('posts.noun')} />
          </>
        )}
      </Card>
      {f.stats && (
        <StatsDrawer
          postId={f.stats}
          days={f.days}
          onDays={(d) => setF({ days: d, page: f.page })}
          onClose={() => setF({ stats: '', days: '30', page: f.page })}
        />
      )}
    </>
  );
}
