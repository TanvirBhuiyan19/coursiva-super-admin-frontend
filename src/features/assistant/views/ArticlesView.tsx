import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ChipGroup, Empty, ErrorState, Pagination, SkTableRows, TRow } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { formatDateTime, timeAgo } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useDebounced } from '@/lib/useDebounced';
import { useUrlState } from '@/lib/useUrlState';
import { useAssistantArticles } from '../api';
import { useT } from '../i18n';
import { screenLabel } from '../labels';
import { ARTICLE_STATUSES, type ArticleStatus, type AssistantArticleRow } from '../types';

const COLS = 'minmax(0,2.4fr) minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr) 90px';
const STATUS_TONE = { draft: 'flat', published: 'good', archived: 'warn' } as const;
const articlePath = (id: string) => `/support/assistant/articles/${encodeURIComponent(id)}`;

function ArticleRow({ a }: { a: AssistantArticleRow }) {
  const t = useT();
  const shown = a.screens.slice(0, 2).map(screenLabel).join(', ');
  return (
    <TRow cols={COLS} min={760} style={{ gap: 12, padding: '11px 0', fontSize: 12.5, alignItems: 'start' }}>
      <div role="cell" className="min0">
        <Link to={articlePath(a.id)} style={{ color: 'inherit', fontWeight: 600 }}>
          {a.title}
        </Link>
        <div className="faint mono ellipsis" style={{ fontSize: 11 }}>
          {a.slug}
        </div>
        <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
          {a.summary}
        </div>
      </div>
      <div role="cell" className="muted min0">
        {shown}
        {a.screens.length > 2 && ` ${t('articles.moreScreens', { count: a.screens.length - 2 })}`}
      </div>
      <div role="cell" className="min0">
        <div className="mono ellipsis" style={{ fontSize: 11.5 }}>
          {a.permission ?? t('articles.anyone')}
        </div>
        {(a.plan || a.extension) && (
          <div className="faint ellipsis" style={{ fontSize: 11 }}>
            {[a.plan && t(`plans.${a.plan}`), a.extension].filter(Boolean).join(' · ')}
          </div>
        )}
      </div>
      <div role="cell" className="muted" title={formatDateTime(a.updatedAt)}>
        {a.updatedBy
          ? t('articles.byStaff', { time: timeAgo(a.updatedAt), name: a.updatedBy.name })
          : t('articles.fromFile', { time: timeAgo(a.updatedAt) })}
      </div>
      <div role="cell">
        <Badge tone={STATUS_TONE[a.status]}>{t(`status.${a.status}`)}</Badge>
      </div>
    </TRow>
  );
}

/** The guide the assistant answers from: status filter, search and page in the URL. */
export default function ArticlesView() {
  const t = useT();
  const tc = useCommonT();
  const can = useCan();
  const [f, setF] = useUrlState({ status: 'all', q: '', page: '1' });
  const [search, setSearch] = useState(f.q);
  const debounced = useDebounced(search, 300);
  useEffect(() => {
    if (debounced !== f.q) setF({ q: debounced });
  }, [debounced, f.q, setF]);
  const status = (ARTICLE_STATUSES as readonly string[]).includes(f.status) ? (f.status as ArticleStatus) : undefined;
  const q = useAssistantArticles({ page: Number(f.page) || 1, perPage: 25, ...(status ? { status } : {}), ...(f.q ? { q: f.q } : {}) });

  return (
    <>
      {/* One toolbar: the status filter on the start side, search and "New article" on the end side. */}
      <div className="toolbar">
        <ChipGroup<ArticleStatus | 'all'>
          label={t('articles.statusLabel')}
          caption={tc('filters.status')}
          options={[['all', t('articles.allStatuses')], ...ARTICLE_STATUSES.map((s) => [s, t(`status.${s}`)] as const)]}
          value={status ?? 'all'}
          onChange={(s) => setF({ status: s })}
        />
        <div className="toolbar-group">
          <input
            className="input"
            type="search"
            style={{ width: 280, maxWidth: '100%', fontSize: 12.5, padding: '8px 11px' }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('articles.searchPlaceholder')}
            aria-label={t('articles.searchLabel')}
          />
          {can('support.manage') && (
            <Link className="btn btn--sm btn--primary" to="/support/assistant/articles/new">
              {t('articles.new')}
            </Link>
          )}
        </div>
      </div>
      <Card className="table-scroll">
        {q.isPending ? (
          <SkTableRows
            template={COLS}
            min={760}
            head
            rows={8}
            rowStyle={{ gap: 12, padding: '11px 0' }}
            cells={['two', '70%', '60%', '60%', { w: 70, h: 22, r: 11 }]}
          />
        ) : q.error ? (
          <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.data.length === 0 ? (
          <Empty
            action={
              (f.q || status) && (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => {
                    setSearch('');
                    setF({ status: 'all', q: '' });
                  }}
                >
                  {t('articles.clear')}
                </button>
              )
            }
          >
            {t('articles.empty')}
          </Empty>
        ) : (
          <>
            <div
              role="table"
              aria-label={t('articles.label')}
              aria-busy={q.isPlaceholderData}
              style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}
            >
              <TRow cols={COLS} min={760} head style={{ gap: 12 }}>
                <div role="columnheader">{t('articles.article')}</div>
                <div role="columnheader">{t('articles.screens')}</div>
                <div role="columnheader">{t('articles.needs')}</div>
                <div role="columnheader">{t('articles.updated')}</div>
                <div role="columnheader">{t('articles.status')}</div>
              </TRow>
              {q.data.data.map((a) => (
                <ArticleRow key={a.id} a={a} />
              ))}
            </div>
            <Pagination meta={q.data.meta} onPage={(p) => setF({ page: String(p) })} noun={t('articles.noun')} />
          </>
        )}
      </Card>
    </>
  );
}
