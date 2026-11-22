import type { Tone } from '@/lib/domain';
import type { InvoiceStatus } from '../types';

/** Badge tone per invoice status (the invoices list and the invoice drawer). */
export const INVOICE_STATUS_TONE: Record<InvoiceStatus, Tone> = {
  Paid: 'good',
  'Past due': 'bad',
  Waived: 'flat',
  Void: 'flat',
  Open: 'info',
  'Partially credited': 'info',
  Credited: 'flat',
  'Partially refunded': 'warn',
  Refunded: 'flat',
};
