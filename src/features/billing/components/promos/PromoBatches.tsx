import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ChipGroup,
  ConfirmButton,
  Drawer,
  Empty,
  ErrorState,
  LoadingRegion,
  Pagination,
  Skeleton,
  SkTableRows,
  TRow,
} from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { formatDate, moneyExact, num } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { warm } from '@/lib/queryClient';
import { toast } from '@/store/ui';
import {
  downloadPromoBatch,
  promoQueries,
  usePromoBatch,
  usePromoBatches,
  usePromos,
  useSetPromoBatchState,
  type PromoAction,
} from '../../api';
import { useT } from '../../i18n';
import { PROMO_STATUSES, type PromoBatch, type PromoStatus } from '../../types';
import { BatchStatusBadge, CopyCodeButton, DrawerSection, PromoStatusBadge } from './shared';

const COLS = 'minmax(0,1.1fr) minmax(0,1.6fr) minmax(0,0.9fr) minmax(0,0.8fr) minmax(0,0.8fr) minmax(0,0.7fr)';
const MIN = 760;
const CODE_COLS = 'minmax(0,1.6fr) minmax(0,0.8fr) auto';

const batchName = (b: Pick<PromoBatch, 'prefix'>, unnamed: string) => b.prefix ?? unnamed;

/** Batches of single-use codes, newest first; a row opens the batch. */
export function BatchList({ page, onPage, onOpen }: { page: number; onPage: (p: number) => void; onOpen: (id: string) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const q = usePromoBatches(page);
  const rows = q.data?.data ?? [];
  const unnamed = t('promos.batches.unnamed');
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <div className="card table-scroll promo-table" aria-busy={q.isFetching}>
      {q.isPending && <SkTableRows template={COLS} min={MIN} head rows={3} cells={[80, '80%', 60, 64, { w: 56, h: 20 }, 60]} />}
      <div role="table" hidden={q.isPending} aria-label={t('promos.batches.tableLabel')} aria-rowcount={q.data?.meta.total}>
        <TRow cols={COLS} min={MIN} head>
          <div role="columnheader">{t('promos.batches.prefix')}</div>
          <div role="columnheader">{t('promos.batches.terms')}</div>
          <div role="columnheader">{t('promos.batches.used')}</div>
          <div role="columnheader">{t('promos.columns.given')}</div>
          <div role="columnheader">{t('promos.batches.statusCol')}</div>
          <div role="columnheader">{t('promos.batches.created')}</div>
        </TRow>
        {rows.map((b) => (
          <TRow key={b.id} cols={COLS} min={MIN} onClick={() => onOpen(b.id)}>
            <div role="cell" className="min0">
              <button
                type="button"
                className="row-link mono ellipsis"
                aria-label={t('promos.batches.open', { name: batchName(b, unnamed) })}
                onMouseEnter={() => warm(qc.query(promoQueries.batch(b.id)))}
                onFocus={() => warm(qc.query(promoQueries.batch(b.id)))}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(b.id);
                }}
              >
                {b.prefix ?? <span className="muted">{t('promos.batches.noPrefix')}</span>}
              </button>
              {b.note && <div className="t-xs muted ellipsis">{b.note}</div>}
            </div>
            <div role="cell" className="min0 ellipsis">
              {b.summary}
            </div>
            <div role="cell">{t('promos.batches.usedOf', { used: num(b.used), count: num(b.count) })}</div>
            <div role="cell">{moneyExact(b.discountGiven)}</div>
            <div role="cell">
              <BatchStatusBadge status={b.status} />
            </div>
            <div role="cell" className="muted">
              {formatDate(b.createdAt)}
            </div>
          </TRow>
        ))}
        {q.isSuccess && rows.length === 0 && <Empty>{t('promos.batches.empty')}</Empty>}
      </div>
      {q.data && <Pagination meta={q.data.meta} noun={t('promos.batches.noun')} onPage={onPage} />}
    </div>
  );
}

/** One batch: how many of its codes are used, the CSV export, pause/resume/archive and its codes by status. */
export function BatchDrawer({ id, canManage, onClose }: { id: string; canManage: boolean; onClose: () => void }) {
  const t = useT();
  const tc = useCommonT();
  const q = usePromoBatch(id);
  const unnamed = t('promos.batches.unnamed');
  return (
    <Drawer
      onClose={onClose}
      width={520}
      label={q.data ? t('promos.batches.label', { name: batchName(q.data, unnamed) }) : t('promos.batches.fallback')}
    >
      {q.isPending ? (
        <LoadingRegion>
          <Skeleton h={20} w="45%" />
          <Skeleton h={13} w="65%" style={{ marginTop: 8 }} />
          <div className="stack" style={{ gap: 10, marginTop: 20 }}>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} h={28} />
            ))}
          </div>
        </LoadingRegion>
      ) : q.error ? (
        <>
          <div className="hstack" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="close-x" onClick={onClose} aria-label={tc('actions.close')}>
              ×
            </button>
          </div>
          <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
        </>
      ) : (
        <BatchBody b={q.data} canManage={canManage} onClose={onClose} />
      )}
    </Drawer>
  );
}

function BatchBody({ b, canManage, onClose }: { b: PromoBatch; canManage: boolean; onClose: () => void }) {
  const t = useT();
  const tc = useCommonT();
  const setState = useSetPromoBatchState();
  const [downloading, setDownloading] = useState(false);
  const name = batchName(b, t('promos.batches.unnamed'));
  const run = (action: PromoAction) =>
    setState.mutate(
      { id: b.id, action },
      {
        onSuccess: () => {
          toast(
            t(
              action === 'pause'
                ? 'promos.toasts.batchPaused'
                : action === 'resume'
                  ? 'promos.toasts.batchResumed'
                  : 'promos.toasts.batchArchived',
            ),
          );
          if (action === 'archive') onClose();
        },
      },
    );
  const download = () => {
    setDownloading(true);
    downloadPromoBatch(b)
      .catch((err: unknown) => toast(t('promos.batches.downloadFailed', { message: errorMessage(err) }), 'error'))
      .finally(() => setDownloading(false));
  };
  return (
    <>
      <div className="hstack" style={{ gap: 10, alignItems: 'flex-start' }}>
        <div className="min0" style={{ flex: 1 }}>
          <h2 className="display mono ellipsis" style={{ fontWeight: 700, fontSize: 18, margin: 0 }}>
            {t('promos.batches.label', { name })}
          </h2>
          <div className="hstack wrap" style={{ gap: 8, marginTop: 6 }}>
            <BatchStatusBadge status={b.status} />
            <span className="t-sm muted">{b.summary}</span>
          </div>
        </div>
        <button type="button" className="close-x" onClick={onClose} aria-label={tc('actions.close')}>
          ×
        </button>
      </div>
      <p className="t-sm" style={{ margin: '12px 0 0', fontWeight: 600 }}>
        {t('promos.batches.usedOf', { used: num(b.used), count: num(b.count) })}
      </p>
      {b.note && (
        <p className="t-sm muted" style={{ margin: '4px 0 0' }}>
          {b.note}
        </p>
      )}
      <div className="hstack wrap" style={{ gap: 8, marginTop: 14 }}>
        <button type="button" className="btn btn--sm" onClick={download} disabled={downloading}>
          {downloading ? t('promos.batches.downloading') : t('promos.batches.download')}
        </button>
        {canManage && b.status !== 'archived' && (
          <>
            {b.status === 'paused' ? (
              <button type="button" className="btn btn--sm" disabled={setState.isPending} onClick={() => run('resume')}>
                {t('promos.batches.resume')}
              </button>
            ) : (
              <button type="button" className="btn btn--sm" disabled={setState.isPending} onClick={() => run('pause')}>
                {t('promos.batches.pause')}
              </button>
            )}
            <ConfirmButton
              className="btn btn--danger btn--sm"
              confirmLabel={t('promos.batches.confirmArchive')}
              pending={setState.isPending && setState.variables.action === 'archive'}
              onConfirm={() => run('archive')}
            >
              {t('promos.batches.archive')}
            </ConfirmButton>
          </>
        )}
      </div>
      <BatchCodes batch={b} name={name} />
    </>
  );
}

function BatchCodes({ batch, name }: { batch: PromoBatch; name: string }) {
  const t = useT();
  const tc = useCommonT();
  const [status, setStatus] = useState<PromoStatus>('active');
  const [page, setPage] = useState(1);
  const q = usePromos({ batch: batch.id, status, page, perPage: 25 });
  const rows = q.data?.data ?? [];
  const counts = q.data?.meta.counts;
  return (
    <DrawerSection title={t('promos.batches.codes')}>
      <ChipGroup<PromoStatus>
        label={t('promos.statusLabel')}
        caption={tc('filters.status')}
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        options={PROMO_STATUSES.map((s) => {
          const label = t(`promos.status.${s}`);
          const count = counts?.find((c) => c.status === s)?.count;
          return [s, count != null ? t('promos.withCount', { label, count }) : label] as const;
        })}
      />
      {q.error ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <LoadingRegion>
          <div className="stack" style={{ gap: 8, marginTop: 10 }}>
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} h={24} />
            ))}
          </div>
        </LoadingRegion>
      ) : rows.length === 0 ? (
        <p className="t-sm muted" style={{ margin: '10px 0 0' }}>
          {t(`promos.empty.${status}`)}
        </p>
      ) : (
        <>
          <div role="table" aria-label={t('promos.batches.codesLabel', { name })} style={{ marginTop: 8 }} aria-busy={q.isFetching}>
            {rows.map((p) => (
              <TRow key={p.id} cols={CODE_COLS}>
                <div role="cell" className="mono ellipsis" style={{ fontWeight: 700 }}>
                  {p.code}
                </div>
                <div role="cell">
                  <PromoStatusBadge status={p.status} />
                </div>
                <div role="cell">
                  <CopyCodeButton code={p.code} />
                </div>
              </TRow>
            ))}
          </div>
          <Pagination meta={q.data.meta} noun={t('promos.noun')} onPage={setPage} />
        </>
      )}
    </DrawerSection>
  );
}
