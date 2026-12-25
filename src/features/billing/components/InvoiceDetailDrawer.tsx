import { useState, type ReactNode } from 'react';
import { Badge, Drawer, ErrorState, LoadingRegion, Skeleton } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { formatDate, moneyExact } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { toast } from '@/store/ui';
import { downloadCreditNotePdf, downloadInvoicePdf, useInvoice } from '../api';
import { formatMinor, isCreditable, methodLabel } from '../creditAmount';
import { useT } from '../creditI18n';
import { useT as useBillingT } from '../i18n';
import type { CreditNote, InvoiceDetail } from '../types';
import { INVOICE_STATUS_TONE } from './invoiceStatus';
import { ProviderTag } from './ProviderTag';

const NOTE_TONE = { issued: 'good', pending: 'warn', failed: 'bad' } as const;

/**
 * Invoice detail: its lines, credit notes (number, amount, method, date, status, PDF) and what is left to credit.
 * Staff with `billing.manage` issue a credit or refund from here (`onCredit`).
 */
export function InvoiceDetailDrawer({
  invoiceId,
  canManage,
  onCredit,
  onClose,
}: {
  invoiceId: string;
  canManage: boolean;
  onCredit: (id: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const tc = useCommonT();
  const q = useInvoice(invoiceId);
  return (
    <Drawer onClose={onClose} width={480} label={q.data ? t('drawer.label', { number: q.data.number }) : t('drawer.fallbackLabel')}>
      {q.isPending ? (
        <LoadingRegion>
          <Skeleton h={17} w="45%" />
          <Skeleton h={13} w="30%" style={{ marginTop: 8 }} />
          <div className="hstack" style={{ gap: 6, marginTop: 10 }}>
            <Skeleton h={22} w={64} r={11} />
            <Skeleton h={22} w={56} r={11} />
          </div>
          <div className="stack" style={{ gap: 12, marginTop: 20 }}>
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="hstack" style={{ justifyContent: 'space-between' }}>
                <Skeleton h={13} w={90} />
                <Skeleton h={13} w={110} />
              </div>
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
          <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
        </>
      ) : (
        <Body inv={q.data} canManage={canManage} onCredit={onCredit} onClose={onClose} />
      )}
    </Drawer>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="drawer-section">{title}</h3>
      {children}
    </section>
  );
}

function Body({
  inv,
  canManage,
  onCredit,
  onClose,
}: {
  inv: InvoiceDetail;
  canManage: boolean;
  onCredit: (id: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const tb = useBillingT();
  const tc = useCommonT();
  const [downloading, setDownloading] = useState<string | null>(null);
  const none = t('drawer.none');
  const facts: [string, ReactNode][] = [
    [t('drawer.school'), inv.tenantName],
    [t('drawer.plan'), tc(`enums.plan.${inv.plan}`)],
    [t('drawer.issued'), formatDate(inv.issuedAt)],
    [
      t('drawer.period'),
      inv.periodStart && inv.periodEnd
        ? t('drawer.periodValue', { start: formatDate(inv.periodStart), end: formatDate(inv.periodEnd) })
        : none,
    ],
    [t('drawer.paid'), inv.paidAt ? formatDate(inv.paidAt) : none],
    [t('drawer.total'), moneyExact(inv.amount)],
    [t('drawer.tax'), moneyExact(inv.tax)],
    [t('drawer.credited'), moneyExact(inv.credited)],
    [t('drawer.left'), formatMinor(inv.creditableMinor)],
  ];

  const downloadInvoice = () => {
    setDownloading(inv.id);
    downloadInvoicePdf(inv.id, inv.number)
      .catch((err: unknown) => toast(t('toasts.downloadFailed', { message: errorMessage(err) }), 'error'))
      .finally(() => setDownloading(null));
  };

  const download = (n: CreditNote) => {
    setDownloading(n.id);
    downloadCreditNotePdf(inv.id, n.id, n.number)
      .catch((err: unknown) => toast(t('toasts.downloadFailed', { message: errorMessage(err) }), 'error'))
      .finally(() => setDownloading(null));
  };

  return (
    <>
      <div className="hstack" style={{ gap: 12, alignItems: 'flex-start' }}>
        <div className="min0" style={{ flex: 1 }}>
          <h2 className="display ellipsis mono" style={{ fontWeight: 700, fontSize: 17 }}>
            {inv.number}
          </h2>
          <div className="t-sm muted ellipsis">{inv.tenantName}</div>
        </div>
        <button type="button" className="close-x" onClick={onClose} aria-label={t('drawer.close')}>
          ×
        </button>
      </div>
      <div className="hstack wrap" style={{ gap: 6, marginTop: 10 }}>
        <Badge tone={INVOICE_STATUS_TONE[inv.status]}>{tb(`invoiceStatus.${inv.status}`)}</Badge>
        {inv.provider && <ProviderTag provider={inv.provider} />}
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          style={{ marginLeft: 'auto' }}
          onClick={downloadInvoice}
          disabled={downloading === inv.id}
          aria-label={t('drawer.pdfFor', { number: inv.number })}
        >
          {downloading === inv.id ? t('drawer.downloading') : t('drawer.invoicePdf')}
        </button>
      </div>

      {canManage &&
        (isCreditable(inv) ? (
          <button type="button" className="btn btn--sm" style={{ marginTop: 12 }} onClick={() => onCredit(inv.id)}>
            {t('drawer.issue')}
          </button>
        ) : (
          inv.credited > 0 && (
            <p className="t-sm muted" style={{ margin: '12px 0 0' }}>
              {t('drawer.nothingLeft')}
            </p>
          )
        ))}

      <Section title={t('drawer.facts')}>
        <dl className="plain-list" style={{ margin: 0 }}>
          {facts.map(([label, value]) => (
            <div key={label} className="row t-sm" style={{ padding: '6px 0', justifyContent: 'space-between', gap: 12 }}>
              <dt className="muted">{label}</dt>
              <dd style={{ margin: 0, fontWeight: 600, textAlign: 'right' }}>{value}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title={t('drawer.lines')}>
        <ul className="plain-list" style={{ margin: 0 }}>
          {inv.lines.map((l, i) => (
            <li key={`${l.kind}-${String(i)}`} className="row t-sm" style={{ padding: '6px 0', justifyContent: 'space-between', gap: 12 }}>
              <span className="min0">{l.label}</span>
              <span style={{ fontWeight: 600 }}>{moneyExact(l.amount)}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t('drawer.creditNotes')}>
        {inv.creditNotes.length === 0 ? (
          <p className="t-sm muted" style={{ margin: 0 }}>
            {t('drawer.noNotes')}
          </p>
        ) : (
          <ul className="plain-list stack" style={{ margin: 0, gap: 10 }}>
            {inv.creditNotes.map((n) => (
              <li key={n.id} className="card card--tight" style={{ padding: 10 }}>
                <div className="hstack" style={{ gap: 8, justifyContent: 'space-between' }}>
                  <span className="mono" style={{ fontWeight: 700 }}>
                    {n.number ?? <span className="muted">{t('drawer.pendingNumber')}</span>}
                  </span>
                  <span style={{ fontWeight: 700 }}>{moneyExact(n.amount)}</span>
                </div>
                <div className="hstack wrap t-xs muted" style={{ gap: 6, marginTop: 4 }}>
                  <span>{methodLabel(n)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDate(n.issuedAt ?? n.createdAt)}</span>
                  {n.issuedBy && <span>{t('drawer.issuedBy', { name: n.issuedBy })}</span>}
                  {n.source === 'stripe' && <span>{t('drawer.recordedFromStripe')}</span>}
                  <Badge xs tone={NOTE_TONE[n.status]}>
                    {t(`noteStatus.${n.status}`)}
                  </Badge>
                </div>
                {n.reason && (
                  <p className="t-sm" style={{ margin: '6px 0 0' }}>
                    {n.reason}
                  </p>
                )}
                {n.failureReason && (
                  <p className="t-xs fg-bad" style={{ margin: '4px 0 0' }}>
                    {n.failureReason}
                  </p>
                )}
                {n.hasPdf && n.number && (
                  <button
                    type="button"
                    className="link t-xs"
                    style={{ marginTop: 6 }}
                    disabled={downloading === n.id}
                    onClick={() => download(n)}
                    aria-label={t('drawer.pdfFor', { number: n.number })}
                  >
                    {downloading === n.id ? t('drawer.downloading') : t('drawer.pdf')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
