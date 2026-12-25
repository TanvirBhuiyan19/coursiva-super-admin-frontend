import { Link } from 'react-router-dom';
import { Badge, Card, Empty, ErrorState, Pagination, enterRowRef, SkTableRows } from '@/components/ui';
import { pathOf } from '@/app/screens';
import { useCan } from '@/features/auth/useCan';
import { money, moneyExact, moneyFine, monthName, num } from '@/lib/format';
import { toast } from '@/store/ui';
import { useBillOverage, useOverages } from '../api';
import { useT } from '../i18n';
import type { Overage } from '../types';

const COLS = 'minmax(0,1.6fr) minmax(0,1fr) minmax(0,1.3fr) minmax(0,0.9fr) minmax(0,0.6fr) minmax(0,1fr)';
const MIN = 720;

export function OveragesCard({ page, onPage }: { page: number; onPage: (page: number) => void }) {
  const t = useT();
  const can = useCan();
  const canManage = can('billing.manage');
  const list = useOverages(page);
  const bill = useBillOverage();
  const d = list.data?.data;

  const addToInvoice = (o: Overage) =>
    bill.mutate(o.id, { onSuccess: () => toast(t('overages.toasts.added', { amount: moneyExact(o.amount), tenant: o.tenantName })) });

  return (
    <Card
      id="revenue-overages"
      title={d ? t('overages.titlePeriod', { month: monthName(d.period, 'long') }) : t('overages.title')}
      className="table-scroll"
      right={
        d && (
          <span className="muted" style={{ fontSize: 12.5, marginLeft: 'auto' }}>
            {t('overages.unbilledTotal')} <b style={{ color: 'var(--tx)' }}>{money(d.unbilledTotal)}</b>
          </span>
        )
      }
    >
      {list.isPending ? (
        <SkTableRows
          template={COLS}
          min={MIN}
          head
          rows={4}
          cells={['70%', 70, 80, 50, 48, { w: 90, h: 33, r: 8 }]}
          rowStyle={{ gap: 10, padding: '11px 0' }}
        />
      ) : list.error ? (
        <ErrorState compact error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data.data.items.length ? (
        <Empty>{t('overages.empty')}</Empty>
      ) : (
        <div role="table" aria-label={t('overages.title')} aria-busy={list.isPlaceholderData}>
          <div role="row" className="trow trow--head" style={{ gridTemplateColumns: COLS, minWidth: MIN, gap: 10, padding: '9px 0' }}>
            <div role="columnheader">{t('columns.tenant')}</div>
            <div role="columnheader">{t('columns.meter')}</div>
            <div role="columnheader">{t('columns.usage')}</div>
            <div role="columnheader">{t('columns.rate')}</div>
            <div role="columnheader">{t('columns.amount')}</div>
            <div role="columnheader" className="sr-only">
              {t('columns.billing')}
            </div>
          </div>
          {list.data.data.items.map((o) => (
            <div
              ref={enterRowRef}
              key={o.id}
              role="row"
              className="trow"
              style={{ gridTemplateColumns: COLS, minWidth: MIN, gap: 10, padding: '11px 0', fontSize: 12.5 }}
            >
              <div role="cell" className="ellipsis" style={{ fontWeight: 600 }}>
                {o.tenantName}
              </div>
              <div role="cell">{t(`overages.meters.${o.meter}`)}</div>
              <div role="cell" className="muted">
                {t('overages.usageOf', { usage: num(o.usage), allowance: num(o.allowance) })}
              </div>
              <div role="cell" className="muted">
                {t('overages.rate', { price: moneyFine(o.rate), per: num(o.per) })}
              </div>
              <div role="cell" style={{ fontWeight: 700 }}>
                {moneyExact(o.amount)}
              </div>
              <div role="cell" style={{ textAlign: 'right' }}>
                {o.billedAt ? (
                  <Badge tone="good">{t('overages.queued')}</Badge>
                ) : canManage ? (
                  <button
                    type="button"
                    className="btn btn--sm btn--outline-accent"
                    disabled={bill.isPending && bill.variables === o.id}
                    onClick={() => addToInvoice(o)}
                    aria-label={t('overages.addToInvoiceFor', {
                      tenant: o.tenantName,
                      meter: t(`overages.meters.${o.meter}`).toLowerCase(),
                    })}
                  >
                    {t('overages.addToInvoice')}
                  </button>
                ) : (
                  <Badge tone="warn">{t('overages.unbilled')}</Badge>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {list.data && list.data.meta.lastPage > 1 && <Pagination meta={list.data.meta} onPage={onPage} noun={t('overages.noun')} />}
      <div className="faint" style={{ fontSize: 11.5, marginTop: 10 }}>
        {t('overages.footer')}{' '}
        <Link className="link" style={{ fontSize: 11.5 }} to={`${pathOf('plans')}#plans-addons`}>
          {t('overages.footerLink')}
        </Link>
        .
      </div>
    </Card>
  );
}
