import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChipGroup, Empty, ErrorState, Pagination, SkTableRows, TRow } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { formatDate, moneyExact, num } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { warm } from '@/lib/queryClient';
import { useDebounced } from '@/lib/useDebounced';
import { useUrlState } from '@/lib/useUrlState';
import { PROMO_PER_PAGE, promoQueries, usePromos } from '../../api';
import { useT } from '../../i18n';
import { PROMO_STATUSES, type PromoStatus } from '../../types';
import { BatchDrawer, BatchList } from './PromoBatches';
import { PromoActions, PromoDetail } from './PromoDetail';
import { PromoDrawer, type PromoFormMode } from './PromoDrawer';
import { CopyCodeButton, PromoStatusBadge } from './shared';
import './promos.css';

const COLS = 'minmax(150px,1.3fr) minmax(0,1.7fr) minmax(0,0.6fr) minmax(0,0.8fr) minmax(0,0.8fr) minmax(0,0.7fr) minmax(min-content,auto)';
const MIN = 1040;
const VIEWS = ['codes', 'batches'] as const;
type View = (typeof VIEWS)[number];
const LIST = { view: 'codes', status: 'active', q: '', page: '1' };
const DRAWER = { drawer: '', id: '' };
type DrawerKind = PromoFormMode | 'detail' | 'batch' | '';
const DRAWERS: readonly DrawerKind[] = ['new', 'edit', 'duplicate', 'batch', 'detail'];

/**
 * Plans → Promo codes: status tabs with counts, search, pages; a Batches view for single-use codes; create / edit /
 * duplicate / generate in a drawer and a detail drawer per code or batch. Filters, page and the open drawer live in the
 * URL. Staff without `billing.manage` see everything and change nothing.
 */
export function Promotions({ active }: { active: boolean }) {
  const t = useT();
  const can = useCan();
  const canManage = can('billing.manage');
  const canAudit = can('audit.view');
  const [f, setF] = useUrlState(LIST);
  const [o, setO] = useUrlState(DRAWER);
  const view: View = f.view === 'batches' ? 'batches' : 'codes';
  const drawer = (DRAWERS as readonly string[]).includes(o.drawer) ? (o.drawer as DrawerKind) : '';
  // `drawer=batch` with an id is a batch's detail; without one it is the "generate codes" form.
  const open = (kind: DrawerKind, id = '') => setO({ drawer: kind, id });
  const close = () => setO({ drawer: '', id: '' });

  return (
    <section className="promo-section" aria-labelledby="promo-title">
      <div className="promo-head">
        <div className="min0" style={{ flex: '1 1 260px' }}>
          <h2 id="promo-title" className="card-title">
            {t('promos.title')}
          </h2>
          <p className="t-sm muted" style={{ margin: '3px 0 0' }}>
            {t('promos.intro')}
          </p>
        </div>
        {canManage && (
          <div className="hstack wrap" style={{ gap: 8 }}>
            <button type="button" className="btn" onClick={() => open('batch')}>
              {t('promos.generate')}
            </button>
            <button type="button" className="btn btn--primary" onClick={() => open('new')}>
              {t('promos.newCode')}
            </button>
          </div>
        )}
      </div>

      {view === 'codes' ? (
        <CodeList f={f} setF={setF} canManage={canManage} onOpen={open} />
      ) : (
        <>
          <div className="toolbar" style={{ marginTop: 14 }}>
            <div className="toolbar-group">
              <ViewSwitch view={view} onChange={(v) => setF({ view: v })} />
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <BatchList page={Number(f.page) || 1} onPage={(p) => setF({ page: String(p) })} onOpen={(id) => open('batch', id)} />
          </div>
        </>
      )}

      {active && (drawer === 'new' || drawer === 'edit' || drawer === 'duplicate' || (drawer === 'batch' && !o.id)) && canManage && (
        <PromoDrawer
          key={`${drawer}-${o.id}`}
          mode={drawer}
          id={o.id || null}
          onClose={close}
          onDuplicate={(id) => open('duplicate', id)}
          onBatchCreated={(id) => {
            setF({ view: 'batches' });
            open('batch', id);
          }}
        />
      )}
      {active && drawer === 'detail' && o.id && (
        <PromoDetail
          key={o.id}
          id={o.id}
          canManage={canManage}
          canAudit={canAudit}
          onClose={close}
          onEdit={(id) => open('edit', id)}
          onDuplicate={(id) => open('duplicate', id)}
        />
      )}
      {active && drawer === 'batch' && o.id && <BatchDrawer key={o.id} id={o.id} canManage={canManage} onClose={close} />}
    </section>
  );
}

function ViewSwitch({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  const t = useT();
  const tc = useCommonT();
  return (
    <ChipGroup<View>
      label={t('promos.viewLabel')}
      caption={tc('filters.view')}
      value={view}
      onChange={onChange}
      options={VIEWS.map((v) => [v, t(`promos.views.${v}`)] as const)}
    />
  );
}

function CodeList({
  f,
  setF,
  canManage,
  onOpen,
}: {
  f: typeof LIST;
  setF: (patch: Partial<typeof LIST>) => void;
  canManage: boolean;
  onOpen: (kind: DrawerKind, id?: string) => void;
}) {
  const t = useT();
  const tc = useCommonT();
  const qc = useQueryClient();
  const [search, setSearch] = useState(f.q);
  const debounced = useDebounced(search, 300);
  useEffect(() => {
    if (debounced.trim() !== f.q) setF({ q: debounced.trim() });
  }, [debounced, f.q, setF]);

  const status: PromoStatus = (PROMO_STATUSES as readonly string[]).includes(f.status) ? (f.status as PromoStatus) : 'active';
  const list = usePromos({ status, page: Number(f.page) || 1, perPage: PROMO_PER_PAGE, ...(f.q ? { search: f.q } : {}) });
  const rows = list.data?.data ?? [];
  const counts = list.data?.meta.counts;
  const statusLabel = t(`promos.status.${status}`);
  const warmDetail = (id: string) => warm(qc.query(promoQueries.detail(id)));

  return (
    <>
      <div className="toolbar" style={{ marginTop: 14 }}>
        <div className="toolbar-group">
          <ViewSwitch view="codes" onChange={(v) => setF({ view: v })} />
          <ChipGroup<PromoStatus>
            label={t('promos.statusLabel')}
            caption={tc('filters.status')}
            value={status}
            onChange={(v) => setF({ status: v })}
            options={PROMO_STATUSES.map((s) => {
              const label = t(`promos.status.${s}`);
              const count = counts?.find((c) => c.status === s)?.count;
              return [s, count != null ? t('promos.withCount', { label, count }) : label] as const;
            })}
          />
        </div>
        <input
          className="input promo-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('promos.searchPlaceholder')}
          aria-label={t('promos.searchLabel')}
        />
      </div>
      {list.data && (
        <span className="sr-only" role="status" aria-atomic="true">
          {t('promos.resultCount', { count: list.data.meta.total, status: statusLabel })}
        </span>
      )}

      {list.error ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <div className="card table-scroll promo-table" style={{ marginTop: 12 }} aria-busy={list.isFetching}>
          {list.isPending && (
            <SkTableRows template={COLS} min={MIN} head rows={4} cells={['two', '80%', 40, 64, 56, { w: 56, h: 20 }, 160]} />
          )}
          <div role="table" hidden={list.isPending} aria-label={t('promos.tableLabel')} aria-rowcount={list.data?.meta.total}>
            <TRow cols={COLS} min={MIN} head>
              <div role="columnheader">{t('promos.columns.code')}</div>
              <div role="columnheader">{t('promos.columns.discount')}</div>
              <div role="columnheader">{t('promos.columns.used')}</div>
              <div role="columnheader">{t('promos.columns.expires')}</div>
              <div role="columnheader">{t('promos.columns.given')}</div>
              <div role="columnheader">{t('promos.columns.status')}</div>
              <div role="columnheader" className={canManage ? undefined : 'sr-only'}>
                {t('promos.columns.actions')}
              </div>
            </TRow>
            {rows.map((p) => (
              <div key={p.id} role="row" className="trow" style={{ gridTemplateColumns: COLS, minWidth: MIN }}>
                <div role="cell" className="min0">
                  <div className="hstack" style={{ gap: 2 }}>
                    <a
                      href={`?section=promos&drawer=detail&id=${p.id}`}
                      className="row-link mono ellipsis promo-code"
                      onMouseEnter={() => warmDetail(p.id)}
                      onFocus={() => warmDetail(p.id)}
                      onClick={(e) => {
                        e.preventDefault();
                        onOpen('detail', p.id);
                      }}
                    >
                      {p.code}
                    </a>
                    <CopyCodeButton code={p.code} />
                  </div>
                  {p.note && <div className="t-xs muted ellipsis">{p.note}</div>}
                </div>
                <div role="cell" className="min0">
                  <div className="ellipsis">{p.summary}</div>
                  {p.status === 'scheduled' && p.startsAt && (
                    <div className="t-xs muted">{t('promos.startsOn', { date: formatDate(p.startsAt) })}</div>
                  )}
                </div>
                <div role="cell">
                  {p.maxRedemptions != null
                    ? t('promos.usedOf', { used: num(p.redemptions), limit: num(p.maxRedemptions) })
                    : t('promos.usedNoLimit', { used: num(p.redemptions) })}
                </div>
                <div role="cell" className="muted">
                  {p.expiresAt ? formatDate(p.expiresAt) : t('promos.noExpiry')}
                </div>
                <div role="cell">{moneyExact(p.discountGiven)}</div>
                <div role="cell">
                  <PromoStatusBadge status={p.status} />
                </div>
                <div role="cell">
                  {canManage && (
                    <PromoActions compact p={p} onEdit={(id) => onOpen('edit', id)} onDuplicate={(id) => onOpen('duplicate', id)} />
                  )}
                </div>
              </div>
            ))}
            {list.isSuccess && rows.length === 0 && (
              <Empty
                action={
                  f.q ? (
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => {
                        setSearch('');
                        setF({ q: '' });
                      }}
                    >
                      {tc('actions.clearFilters')}
                    </button>
                  ) : undefined
                }
              >
                {f.q ? t('promos.empty.search', { q: f.q }) : t(`promos.empty.${status}`)}
              </Empty>
            )}
          </div>
          {list.data && <Pagination meta={list.data.meta} noun={t('promos.noun')} onPage={(p) => setF({ page: String(p) })} />}
        </div>
      )}
    </>
  );
}
