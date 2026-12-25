import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ChipGroup, ConfirmButton, Empty, ErrorState, Pagination, SkTableRows, Spinner, TRow } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { errorMessage } from '@/lib/api/errors';
import { formatDate, formatDateTime } from '@/lib/format';
import { useDebounced } from '@/lib/useDebounced';
import { useUrlState } from '@/lib/useUrlState';
import { toast } from '@/store/ui';
import { exportSubscribers, useEraseSubscriber, useSubscribers } from '../api';
import { t as translate, useT } from '../i18n';
import { BLOG_SUBSCRIBER_STATUSES, type BlogSubscriber, type BlogSubscriberStatus } from '../../types';

const COLS = 'minmax(0,2fr) 110px minmax(0,1.6fr) 130px 90px';
const MIN = 760;
const TONE: Record<BlogSubscriberStatus, 'good' | 'warn' | 'flat'> = { active: 'good', pending: 'warn', unsubscribed: 'flat' };

function SubscriberRow({ s, manage }: { s: BlogSubscriber; manage: boolean }) {
  const t = useT();
  const erase = useEraseSubscriber();
  return (
    <TRow cols={COLS} min={MIN} style={{ gap: 12, padding: '10px 0', fontSize: 12.5 }}>
      <div role="cell" className="min0">
        <div className="ellipsis" style={{ fontWeight: 600 }}>
          {s.email}
        </div>
        {s.locale && <div className="t-xs faint">{s.locale}</div>}
      </div>
      <div role="cell">
        <Badge tone={TONE[s.status]}>{t(`subscribers.statuses.${s.status}`)}</Badge>
      </div>
      <div role="cell" className="min0 ellipsis">
        {s.sourcePost ? (
          <Link to={`/website/blog/posts/${encodeURIComponent(s.sourcePost.id)}`} className="link">
            {s.sourcePost.title}
          </Link>
        ) : (
          <span className="muted">{t('subscribers.noSource')}</span>
        )}
      </div>
      <div role="cell" className="t-xs muted" title={formatDateTime(s.createdAt)}>
        {formatDate(s.createdAt)}
        {s.confirmedAt && <div className="faint">{t('subscribers.confirmed', { date: formatDate(s.confirmedAt) })}</div>}
      </div>
      <div role="cell" style={{ textAlign: 'right' }}>
        {manage && (
          <ConfirmButton
            className="btn btn--sm btn--danger"
            confirmLabel={t('subscribers.confirmErase')}
            pending={erase.isPending}
            onConfirm={() => erase.mutate(s.id, { onSuccess: () => toast(translate('subscribers.erased')) })}
          >
            {t('subscribers.erase')}
          </ConfirmButton>
        )}
      </div>
    </TRow>
  );
}

/** Newsletter subscribers (double opt-in): status filter, search, CSV export of active addresses, erase. */
export default function SubscribersSection() {
  const t = useT();
  const manage = useCan()('website.manage');
  const [f, setF] = useUrlState({ subStatus: 'all', subQ: '', subPage: '1' });
  const [search, setSearch] = useState(f.subQ);
  const debounced = useDebounced(search, 300);
  useEffect(() => {
    if (debounced !== f.subQ) setF({ subQ: debounced, subPage: '1' });
  }, [debounced, f.subQ, setF]);
  const status = (BLOG_SUBSCRIBER_STATUSES as readonly string[]).includes(f.subStatus) ? (f.subStatus as BlogSubscriberStatus) : 'all';
  const list = useSubscribers({ status, q: f.subQ, page: Number(f.subPage) || 1 });
  const [exporting, setExporting] = useState(false);
  const filtered = status !== 'all' || !!f.subQ;

  const runExport = () => {
    setExporting(true);
    exportSubscribers()
      .then((name) => toast(translate('subscribers.exported', { name })))
      .catch((err: unknown) => toast(errorMessage(err), 'error'))
      .finally(() => setExporting(false));
  };

  return (
    <Card title={t('subscribers.title')} sub={t('subscribers.sub')} id="blog-subscribers" className="table-scroll">
      <div className="toolbar" style={{ marginBottom: 8 }}>
        <ChipGroup<BlogSubscriberStatus | 'all'>
          label={t('subscribers.statusLabel')}
          caption={t('subscribers.statusCaption')}
          options={[['all', t('subscribers.all')], ...BLOG_SUBSCRIBER_STATUSES.map((s) => [s, t(`subscribers.statuses.${s}`)] as const)]}
          value={status}
          onChange={(v) => setF({ subStatus: v, subPage: '1' })}
        />
        <div className="toolbar-group">
          <input
            className="input"
            type="search"
            style={{ width: 240, maxWidth: '100%', fontSize: 12.5, padding: '8px 11px' }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('subscribers.searchPlaceholder')}
            aria-label={t('subscribers.searchLabel')}
          />
          <button type="button" className="btn btn--sm" disabled={exporting} onClick={runExport} title={t('subscribers.exportHint')}>
            {exporting && <Spinner />} {exporting ? t('subscribers.exporting') : t('subscribers.export')}
          </button>
        </div>
      </div>
      {list.isPending ? (
        <SkTableRows
          template={COLS}
          min={MIN}
          head
          rows={6}
          rowStyle={{ gap: 12, padding: '10px 0' }}
          cells={['70%', { w: 80, h: 22, r: 11 }, '60%', 90, 60]}
        />
      ) : list.error ? (
        <ErrorState compact error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.data.length === 0 ? (
        <Empty>{filtered ? t('subscribers.emptyFiltered') : t('subscribers.empty')}</Empty>
      ) : (
        <>
          <div
            role="table"
            aria-label={t('subscribers.label')}
            aria-busy={list.isPlaceholderData}
            style={{ opacity: list.isPlaceholderData ? 0.6 : 1 }}
          >
            <TRow cols={COLS} min={MIN} head style={{ gap: 12 }}>
              <div role="columnheader">{t('subscribers.email')}</div>
              <div role="columnheader">{t('subscribers.status')}</div>
              <div role="columnheader">{t('subscribers.source')}</div>
              <div role="columnheader">{t('subscribers.joined')}</div>
              <div role="columnheader">
                <span className="sr-only">{t('subscribers.erase')}</span>
              </div>
            </TRow>
            {list.data.data.map((s) => (
              <SubscriberRow key={s.id} s={s} manage={manage} />
            ))}
          </div>
          <Pagination meta={list.data.meta} onPage={(p) => setF({ subPage: String(p) })} noun={t('subscribers.noun')} />
        </>
      )}
    </Card>
  );
}
