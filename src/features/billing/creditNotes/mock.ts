// Mock implementation of platform-invoice credit notes (Go backend: GET /billing/invoices/{id},
// POST /billing/invoices/{id}/credit, GET /billing/invoices/{id}/credit-notes/{note}/pdf). Auto-discovered like every
// feature's mock.ts; ../mock.ts reads `creditSummary` for the invoice list.
import { HttpResponse } from 'msw';
import { invoices, tenants, type InvoiceRow } from '@/mocks/collections';
import { collection, id, singleton } from '@/mocks/db';
import { authorize, handle, http, HttpError, json, notFound, ok, readBody, recordAudit, requireRecentPassword, route } from '@/mocks/http';
import type { CreditMethod, CreditNote, CreditNoteSource, CreditNoteStatus, InvoiceDetail, InvoiceStatus } from '../types';

/** A credit note row; amounts in cents like the Go backend's `money.Cents`. */
export interface CreditNoteRow {
  id: string;
  number: string | null;
  invoiceId: string;
  status: CreditNoteStatus;
  method: CreditMethod;
  source: CreditNoteSource;
  amountMinor: number;
  taxMinor: number;
  reason: string;
  lines: { label: string; amountMinor: number }[];
  issuedAt: string | null;
  createdAt: string;
  issuedBy: string | null;
  failureReason: string | null;
}

export const creditNotes = collection<CreditNoteRow>('creditNotes', () => [
  {
    id: 'icn_seed1',
    number: 'CN-1001',
    invoiceId: 'in_20260728',
    status: 'issued',
    method: 'credit',
    source: 'staff',
    amountMinor: 2000,
    taxMinor: 0,
    reason: 'Goodwill credit for the course-player outage on 27 July.',
    lines: [{ label: 'Goodwill credit', amountMinor: 2000 }],
    issuedAt: '2026-07-30T10:15:00Z',
    createdAt: '2026-07-30T10:15:00Z',
    issuedBy: 'Sam Ortega',
    failureReason: null,
  },
]);

/** Mock-only: when on, a card refund answers 202 (Stripe hasn't confirmed it yet) and stays pending. */
export const refundBehaviour = singleton<{ pending: boolean }>('creditRefundBehaviour', () => ({ pending: false }));

// `lemon_squeezy` only labels old (retired) invoices.
const PROVIDER_NAMES = { paddle: 'Paddle', lemon_squeezy: 'Lemon Squeezy (retired)' } as const;
const MAX_REASON = 500;

const cents = (dollars: number) => Math.round(dollars * 100);
const dollars = (minor: number) => minor / 100;
/** `$120` when whole, else `$79.20` — how the backend writes amounts in messages. */
const usd = (minor: number) => `$${minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2)}`;
const tenantName = (tenantId: string) => tenants.find(tenantId)?.name ?? 'Unknown tenant';
const notesOf = (invoiceId: string) =>
  creditNotes.where((n) => n.invoiceId === invoiceId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

/** Credited (issued notes) and what is left (pending refunds hold their amount), in cents; the list status shown. */
export function creditSummary(v: InvoiceRow): { credited: number; creditable: number; status: InvoiceStatus } {
  const notes = notesOf(v.id);
  const issued = notes.filter((n) => n.status === 'issued');
  const creditedMinor = issued.reduce((s, n) => s + n.amountMinor, 0);
  const heldMinor = notes.filter((n) => n.status === 'pending').reduce((s, n) => s + n.amountMinor, 0);
  const creditableMinor = v.status === 'Paid' ? Math.max(0, cents(v.amount) - creditedMinor - heldMinor) : 0;
  let status: InvoiceStatus = v.status;
  if (v.status === 'Paid' && issued.length) {
    const full = creditedMinor >= cents(v.amount);
    const allRefunds = issued.every((n) => n.method === 'refund');
    status = full ? (allRefunds ? 'Refunded' : 'Credited') : allRefunds ? 'Partially refunded' : 'Partially credited';
  }
  return { credited: dollars(creditedMinor), creditable: dollars(creditableMinor), status };
}

const creditableMinorOf = (v: InvoiceRow) => cents(creditSummary(v).creditable);

function creditOptions(v: InvoiceRow): InvoiceDetail['creditOptions'] {
  if (v.status !== 'Paid') {
    const reason = `${v.number} isn’t paid: only a paid invoice can be credited or refunded.`;
    return { credit: { available: false, reason }, refund: { available: false, reason } };
  }
  if (creditableMinorOf(v) === 0) {
    const reason = `Nothing is left to credit on ${v.number}.`;
    return { credit: { available: false, reason }, refund: { available: false, reason } };
  }
  if (v.provider) {
    const name = PROVIDER_NAMES[v.provider];
    return {
      credit: { available: false, reason: `${name} bills this school, so account credit wouldn’t be used. Refund it in ${name} instead.` },
      refund: {
        available: false,
        reason: `${name} billed ${v.number}: refund it in the ${name} dashboard. The refund is recorded here when ${name} reports it.`,
      },
    };
  }
  return { credit: { available: true, reason: '' }, refund: { available: true, reason: '' } };
}

export const toCreditNote = (n: CreditNoteRow): CreditNote => ({
  id: n.id,
  number: n.number,
  invoiceId: n.invoiceId,
  status: n.status,
  method: n.method,
  source: n.source,
  amount: dollars(n.amountMinor),
  tax: dollars(n.taxMinor),
  currency: 'USD',
  reason: n.reason,
  lines: n.lines.map((l) => ({ label: l.label, amount: dollars(l.amountMinor) })),
  issuedAt: n.issuedAt,
  createdAt: n.createdAt,
  hasPdf: n.status === 'issued',
  ...(n.issuedBy ? { issuedBy: n.issuedBy } : {}),
  ...(n.failureReason ? { failureReason: n.failureReason } : {}),
});

const addMonth = (iso: string) => {
  const d = new Date(iso);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString();
};

export function toInvoiceDetail(v: InvoiceRow): InvoiceDetail {
  const summary = creditSummary(v);
  return {
    id: v.id,
    number: v.number,
    tenantId: v.tenantId,
    tenantName: tenantName(v.tenantId),
    plan: v.plan,
    amount: v.amount,
    issuedAt: v.issuedAt,
    status: summary.status,
    attempts: v.attempts,
    nextRetryAt: v.dunningPaused ? null : v.nextRetryAt,
    dunningPaused: v.dunningPaused,
    provider: v.provider ?? null,
    credited: summary.credited,
    creditable: summary.creditable,
    currency: 'USD',
    tax: 0,
    periodStart: v.issuedAt,
    periodEnd: addMonth(v.issuedAt),
    paidAt: v.status === 'Paid' ? v.issuedAt : null,
    lines: [{ kind: 'plan', label: `${v.plan} plan — monthly`, extension: null, amount: v.amount }],
    creditableMinor: cents(summary.creditable),
    creditNotes: notesOf(v.id).map(toCreditNote),
    creditOptions: creditOptions(v),
  };
}

function findInvoice(invoiceId: unknown) {
  const v = typeof invoiceId === 'string' ? invoices.find(invoiceId) : undefined;
  if (!v) throw notFound('Invoice');
  return v;
}

const isPositiveInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0;

function nextNumber() {
  const used = creditNotes
    .all()
    .map((n) => Number(/^CN-(\d+)$/.exec(n.number ?? '')?.[1] ?? 0))
    .reduce((a, b) => Math.max(a, b), 1000);
  return `CN-${String(used + 1)}`;
}

/** A minimal one-page PDF naming the credit note (a real backend renders the full document). */
function creditNotePdf(n: CreditNoteRow, v: InvoiceRow) {
  return simplePdf(`${n.number ?? ''} - credit note for ${v.number} - ${usd(n.amountMinor)}`);
}

/** A minimal one-page PDF naming the invoice (`GET /billing/invoices/{id}/pdf`). */
function invoicePdf(v: InvoiceRow) {
  return simplePdf(`Invoice ${v.number} - ${tenantName(v.tenantId)}`);
}

/** A one-page PDF with one line of text (the mocks' stand-in for a rendered document). */
export function simplePdf(raw: string) {
  const text = raw.replace(/[()\\]/g, '');
  const stream = `BT /F1 14 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(body.length);
    body += `${String(i + 1)} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  for (const off of offsets) body += `${String(off).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return body;
}

interface CreditBody {
  amount?: unknown;
  reason?: unknown;
  method?: unknown;
  lines?: unknown;
}

type Params = { id: string };

export const handlers = [
  http.get<Params>(
    route('/billing/invoices/:id'),
    handle(({ params }) => {
      authorize('billing.view');
      return ok(toInvoiceDetail(findInvoice(params.id)));
    }),
  ),

  http.post<Params>(
    route('/billing/invoices/:id/credit'),
    handle(async ({ request, params }) => {
      const user = authorize('billing.manage');
      requireRecentPassword();
      const v = findInvoice(params.id);
      if (v.status !== 'Paid')
        throw new HttpError(409, `${v.number} isn’t paid: only a paid invoice can be credited or refunded.`, undefined, 'conflict');
      const body = await readBody<CreditBody>(request);
      const errors: Record<string, string> = {};
      const left = creditableMinorOf(v);

      const amount = body.amount;
      if (!isPositiveInt(amount)) errors.amount = 'The amount must be a whole number of cents more than zero.';
      else if (left === 0) errors.amount = `Nothing is left to credit on ${v.number}.`;
      else if (amount > left) errors.amount = `You can credit at most ${usd(left)} on ${v.number}.`;

      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      if (!reason) errors.reason = 'Give a reason: it’s shown to the school on the credit note.';
      else if (reason.length > MAX_REASON) errors.reason = `The reason may not be greater than ${String(MAX_REASON)} characters.`;

      const method = body.method;
      if (method !== 'credit' && method !== 'refund') errors.method = 'Choose account credit or a refund to the card.';
      else {
        const option = creditOptions(v)[method];
        if (!option.available) errors.method = option.reason;
      }

      let lines: { label: string; amountMinor: number }[] | null = null;
      if (body.lines !== undefined && body.lines !== null) {
        const raw = body.lines;
        if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) errors.lines = 'Give between 1 and 20 lines.';
        else {
          const parsed = (raw as { label?: unknown; amount?: unknown }[]).map((l) => ({
            label: typeof l.label === 'string' ? l.label.trim() : '',
            amountMinor: l.amount,
          }));
          if (parsed.some((l) => !l.label || l.label.length > 200)) errors.lines = 'Every line needs a label of at most 200 characters.';
          else if (!parsed.every((l) => isPositiveInt(l.amountMinor))) errors.lines = 'Every line amount must be more than zero.';
          else if (isPositiveInt(amount) && parsed.reduce((s, l) => s + (l.amountMinor as number), 0) !== amount)
            errors.lines = 'The lines must add up to the amount.';
          else lines = parsed as { label: string; amountMinor: number }[];
        }
      }
      if (Object.keys(errors).length)
        throw new HttpError(
          422,
          Object.values(errors)[0]!,
          Object.fromEntries(Object.entries(errors).map(([k, m]) => [k, [m]])),
          'validation_failed',
        );

      const minor = amount as number;
      const how = method as CreditMethod;
      const now = new Date().toISOString();
      const pending = how === 'refund' && refundBehaviour.get().pending;
      const note: CreditNoteRow = {
        id: id('icn'),
        number: pending ? null : nextNumber(),
        invoiceId: v.id,
        status: pending ? 'pending' : 'issued',
        method: how,
        source: 'staff',
        amountMinor: minor,
        taxMinor: 0,
        reason,
        lines: lines ?? [{ label: how === 'refund' ? `Refund of ${v.number}` : `Credit on ${v.number}`, amountMinor: minor }],
        issuedAt: pending ? null : now,
        createdAt: now,
        issuedBy: user.name,
        failureReason: null,
      };
      creditNotes.insert(note);
      const data = { creditNote: toCreditNote(note), invoice: toInvoiceDetail(v) };
      if (pending)
        return json(
          {
            data,
            message: `Stripe hasn’t confirmed the ${usd(minor)} refund on ${v.number} yet. It’s retried automatically and never refunded twice.`,
          },
          202,
        );
      const school = tenantName(v.tenantId);
      recordAudit(
        how === 'refund'
          ? `Refunded ${usd(minor)} of ${v.number} to ${school}’s card`
          : `Credited ${usd(minor)} on ${v.number} to ${school}’s account`,
        'Billing',
        v.tenantId,
      );
      return ok(data, 201);
    }),
  ),

  http.get<{ id: string }>(
    route('/billing/invoices/:id/pdf'),
    handle(({ params }) => {
      authorize('billing.view');
      const v = findInvoice(params.id);
      return new HttpResponse(invoicePdf(v), {
        headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${v.number}.pdf"` },
      });
    }),
  ),

  http.get<{ id: string; note: string }>(
    route('/billing/invoices/:id/credit-notes/:note/pdf'),
    handle(({ params }) => {
      authorize('billing.view');
      const v = findInvoice(params.id);
      const n = creditNotes.find(params.note);
      if (!n || n.invoiceId !== v.id || n.status !== 'issued' || !n.number) throw notFound('Credit note');
      return new HttpResponse(creditNotePdf(n, v), {
        headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${n.number}.pdf"` },
      });
    }),
  ),
];
