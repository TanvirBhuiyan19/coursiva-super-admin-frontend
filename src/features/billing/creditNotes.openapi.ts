// Credit notes on paid platform invoices (part of the Billing spec: spread into ./openapi.ts).
import { file, ref, resource, type EndpointDef, type ParamDef } from '@/openapi/dsl';

const invoiceId: Record<string, ParamDef> = { id: { type: 'string', description: 'Invoice id, e.g. `in_20260728`.' } };

export const creditNoteEndpoints: EndpointDef[] = [
  {
    method: 'GET',
    path: '/billing/invoices/{id}',
    summary: 'One invoice with its lines, credit notes and credit options',
    description:
      '`creditable_minor` is the exact maximum (integer cents) a credit or refund may be. `credit_notes` are oldest first, pending and ' +
      'failed ones included. `credit_options.{credit|refund}`: `{ available, reason }` — `reason` is empty when available, otherwise a ' +
      'sentence to show (a merchant-of-record school: refund it in Paddle / Lemon Squeezy; not paid or nothing left: neither).',
    auth: 'billing.view',
    path_params: invoiceId,
    response: resource(ref('InvoiceDetail')),
    errors: [404],
    example: { params: { id: 'in_20260728' } },
  },
  {
    method: 'POST',
    path: '/billing/invoices/{id}/credit',
    summary: 'Issue a credit note (account credit) or a card refund on a paid invoice',
    description:
      'Body amounts are integer MINOR units (cents): `amount` > 0 and ≤ `creditable_minor`; `reason` required, ≤ 500 characters, shown to ' +
      'the school on the credit note; `method`: `credit` | `refund`; optional `lines: [{ label (≤ 200), amount (cents > 0) }]` (≤ 20, summing ' +
      'to `amount`). 201 `{ data: { credit_note, invoice } }` when issued. 202 with the same data plus `message` while Stripe hasn’t ' +
      'confirmed a refund (the note is `pending`, retried automatically, never refunded twice). 409 `conflict` when the invoice isn’t paid. ' +
      '422 `validation_failed` with `errors.amount` / `reason` / `method` (an unavailable method, with its reason) / `lines`. 423 ' +
      '`password_confirmation_required` unless the password was confirmed in the last 15 minutes. 429 after 10 a minute per staff member. ' +
      '503 when card payments aren’t connected (nothing refunded).',
    auth: 'billing.manage',
    path_params: invoiceId,
    body: ref('CreditInvoiceInput'),
    response: resource(ref('CreditInvoiceResult'), 201),
    errors: [404, 409, 422, 423, 429],
    audit: {
      text: 'Credited ${amount} on {number} to {tenant}’s account · Refunded ${amount} of {number} to {tenant}’s card',
      category: 'Billing',
    },
    example: { params: { id: 'in_20260815' }, body: { amount: 12000, reason: 'Service credit for the August outage.', method: 'credit' } },
  },
  {
    method: 'GET',
    path: '/billing/invoices/{id}/pdf',
    summary: 'Download an invoice as PDF',
    description:
      'Any school’s invoice, drawn from what it was issued with (the platform’s legal details and brand, the school’s billing profile): a later settings change never rewrites it. 404 for an unknown invoice.',
    auth: 'billing.view',
    path_params: { ...invoiceId },
    response: file('application/pdf', 'INV-1002.pdf'),
    errors: [404],
    example: { params: { id: 'in_20260728' } },
  },
  {
    method: 'GET',
    path: '/billing/invoices/{id}/credit-notes/{note}/pdf',
    summary: 'Download an issued credit note as PDF',
    description: '404 unless the note is issued and belongs to the invoice.',
    auth: 'billing.view',
    path_params: { ...invoiceId, note: { type: 'string', description: 'Credit note id, e.g. `icn_seed1`.' } },
    response: file('application/pdf', 'CN-1001.pdf'),
    errors: [404],
    example: { params: { id: 'in_20260728', note: 'icn_seed1' } },
  },
];
