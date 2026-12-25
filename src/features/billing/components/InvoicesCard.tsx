import { useEffect, useRef, useState } from 'react';
import { Badge, Card, Empty, ErrorState, Pagination, enterRowRef, SkTableRows } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { cx } from '@/lib/cx';
import { formatDate, moneyExact } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { toast } from '@/store/ui';
import { useInvoices, useSettleInvoice } from '../api';
import { isCreditable } from '../creditAmount';
import { useT as useCreditT } from '../creditI18n';
import { useT } from '../i18n';
import type { Invoice, InvoiceListParams } from '../types';
import { CreditInvoiceDialog } from './CreditInvoiceDialog';
import { InvoiceDetailDrawer } from './InvoiceDetailDrawer';
import { INVOICE_STATUS_TONE } from './invoiceStatus';
import { ProviderTag } from './ProviderTag';

const COLS = 'minmax(0,1.8fr) minmax(0,0.8fr) minmax(0,0.7fr) minmax(0,0.8fr) minmax(0,1.1fr) minmax(0,1.3fr)';
const MIN = 620;
const PER_PAGE = 10;

interface Props {
  /** Invoice id from a deep link (`/revenue?invoice=…`): its page is loaded and the row highlighted. */
  focusId: string;
  page: number | null;
  onPage: (p: number) => void;
  /** Tenant id from the tenant drawer's "View all invoices" (`/revenue?tenant=…`): only that school's invoices. */
  tenantId?: string;
  onClearTenant?: () => void;
  style?: React.CSSProperties;
}

export function InvoicesCard({ focusId, page, onPage, tenantId, onClearTenant, style }: Props) {
  const t = useT();
  const tcr = useCreditT();
  const tc = useCommonT();
  const can = useCan();
  const canManage = can('billing.manage');
  const params: InvoiceListParams = {
    perPage: PER_PAGE,
    ...(tenantId ? { tenant: tenantId } : {}),
    ...(page ? { page } : focusId ? { focus: focusId } : {}),
  };
  const list = useInvoices(params);
  const settle = useSettleInvoice();
  const focusRef = useRef<HTMLDivElement>(null);
  // The invoice open in the detail drawer, and the one the "Issue credit or refund" dialog is open for.
  const [detailId, setDetailId] = useState<string | null>(null);
  const [creditId, setCreditId] = useState<string | null>(null);
  const rows = list.data?.data ?? [];
  const focusVisible = rows.some((v) => v.id === focusId);

  useEffect(() => {
    const el = focusRef.current;
    if (!focusVisible || !el) return;
    if ('scrollIntoView' in el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.focus({ preventScroll: true });
  }, [focusVisible, focusId]);

  const retry = (v: Invoice) =>
    settle.mutate(
      { id: v.id, action: 'retry' },
      {
        // A declined card answers 200 with the invoice still past due — only a Paid invoice means money came in.
        onSuccess: (inv) =>
          inv.status === 'Paid'
            ? toast(t('invoices.toasts.retried', { amount: moneyExact(v.amount), tenant: v.tenantName }))
            : toast(t('invoices.toasts.declined', { tenant: v.tenantName }), 'error'),
      },
    );

  return (
    <Card
      id="revenue-invoices"
      title={t('invoices.title')}
      className="table-scroll"
      style={style}
      right={
        tenantId ? (
          <span className="hstack wrap" style={{ gap: 8, marginLeft: 'auto' }}>
            <span className="t-sm muted">
              {rows[0] ? t('invoices.filteredTo', { tenant: rows[0].tenantName }) : t('invoices.filteredToSchool')}
            </span>
            {onClearTenant && (
              <button type="button" className="btn btn--sm" onClick={onClearTenant}>
                {t('invoices.showAll')}
              </button>
            )}
          </span>
        ) : undefined
      }
    >
      {list.error ? (
        <ErrorState compact error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          {list.isPending && (
            <SkTableRows
              template={COLS}
              min={MIN}
              head
              rows={6}
              cells={['two', 52, 48, 64, { w: 60, h: 22, r: 6 }, { w: 72, h: 33, r: 8 }]}
              rowStyle={{ gap: 10, padding: '11px 0' }}
            />
          )}
          <div role="table" hidden={list.isPending} aria-label={t('invoices.title')} aria-busy={list.isFetching}>
            <div role="row" className="trow trow--head" style={{ gridTemplateColumns: COLS, minWidth: MIN, gap: 10, padding: '9px 0' }}>
              <div role="columnheader">{t('columns.tenant')}</div>
              <div role="columnheader">{t('columns.plan')}</div>
              <div role="columnheader">{t('columns.amount')}</div>
              <div role="columnheader">{t('columns.date')}</div>
              <div role="columnheader">{t('columns.status')}</div>
              <div role="columnheader" className="sr-only">
                {tcr('row.actions')}
              </div>
            </div>
            {rows.map((v) => {
              const focused = v.id === focusId;
              const pending = settle.isPending && settle.variables.id === v.id;
              return (
                <div
                  key={v.id}
                  id={`invoice-${v.id}`}
                  ref={(el) => {
                    if (focused) focusRef.current = el;
                    enterRowRef(el);
                  }}
                  tabIndex={focused ? -1 : undefined}
                  role="row"
                  aria-current={focused ? 'true' : undefined}
                  className={cx('trow', focused && 'is-selected')}
                  style={{ gridTemplateColumns: COLS, minWidth: MIN, gap: 10, padding: '11px 0' }}
                >
                  <div role="cell" className="min0">
                    <div className="ellipsis" style={{ fontWeight: 600 }}>
                      {v.tenantName}
                    </div>
                    <div className="mono faint ellipsis" style={{ fontSize: 10.5 }}>
                      {v.number}
                    </div>
                    {v.provider && <ProviderTag provider={v.provider} />}
                  </div>
                  <div role="cell" className="muted">
                    {tc(`enums.plan.${v.plan}`)}
                  </div>
                  <div role="cell" style={{ fontWeight: 700 }}>
                    {moneyExact(v.amount)}
                  </div>
                  <div role="cell" className="muted nowrap">
                    {formatDate(v.issuedAt)}
                  </div>
                  <div role="cell">
                    {/* A merchant of record retries its own invoices: nothing to retry from here. */}
                    {v.status === 'Past due' && canManage && !v.provider ? (
                      <button
                        type="button"
                        className="btn btn--sm btn--danger-solid"
                        disabled={pending}
                        onClick={() => retry(v)}
                        aria-label={t('invoices.retryChargeFor', { tenant: v.tenantName })}
                      >
                        {pending ? t('invoices.retrying') : t('invoices.retryCharge')}
                      </button>
                    ) : (
                      <Badge tone={INVOICE_STATUS_TONE[v.status]}>{t(`invoiceStatus.${v.status}`)}</Badge>
                    )}
                  </div>
                  <div role="cell" className="hstack wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => setDetailId(v.id)}
                      aria-label={tcr('row.detailsFor', { number: v.number, tenant: v.tenantName })}
                    >
                      {tcr('row.details')}
                    </button>
                    {canManage && isCreditable(v) && (
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => setCreditId(v.id)}
                        aria-label={tcr('row.creditFor', { number: v.number, tenant: v.tenantName })}
                      >
                        {tcr('row.credit')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {list.isSuccess && rows.length === 0 && <Empty>{tenantId ? t('invoices.emptyTenant') : t('invoices.empty')}</Empty>}
          </div>
        </>
      )}
      {list.data && list.data.meta.lastPage > 1 && <Pagination meta={list.data.meta} noun={t('invoices.noun')} onPage={onPage} />}
      {detailId && (
        <InvoiceDetailDrawer invoiceId={detailId} canManage={canManage} onCredit={setCreditId} onClose={() => setDetailId(null)} />
      )}
      {creditId && <CreditInvoiceDialog invoiceId={creditId} onClose={() => setCreditId(null)} />}
    </Card>
  );
}
