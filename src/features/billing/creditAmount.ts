// Credit-note helpers shared by the credit dialog and the invoice drawer.
import { intlLocale } from '@/lib/i18n';
import { t } from './creditI18n';
import type { CreditNote, Invoice, InvoiceStatus } from './types';

/** Statuses a credit or refund can be issued on (a paid invoice, possibly already part-credited). */
export const CREDITABLE_STATUSES: readonly InvoiceStatus[] = ['Paid', 'Partially credited', 'Partially refunded'];

export const isCreditable = (v: Pick<Invoice, 'status' | 'creditable'>) => CREDITABLE_STATUSES.includes(v.status) && v.creditable > 0;

/**
 * A typed USD amount → integer cents, or null when it isn't one. Strict, like the tenant dashboard's refund drawer
 * (`parseMoneyMinor`) but for the console's single currency (USD, `.` decimals): digits with optional `,` thousands
 * groups of three and at most two decimals — `120`, `120.5`, `1,200.00`. Anything else (`12.345`, `1e3`, `-1`, `$5`,
 * `1,23`, letters, blank) is refused rather than guessed, so the amount sent is always the amount typed.
 */
export function parseUsdMinor(text: string): number | null {
  const clean = text.trim().replace(/[\s\u00a0\u202f]/g, '');
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(clean);
  if (!m) return null;
  const whole = m[1]!.replace(/,/g, '');
  if (whole.length > 11) return null;
  return Number(whole) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** Cents → the amount as typed in the field: `12000` → `120.00`. */
export const minorToInput = (minor: number) => (minor / 100).toFixed(2);

/** Cents → `$120.00` (always two decimals: the exact amount a confirm button commits to). */
export const formatMinor = (minor: number) =>
  new Intl.NumberFormat(intlLocale(), { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    minor / 100,
  );

/** The reason is shown to the school on the credit note; the API caps it at this many characters. */
export const MAX_CREDIT_REASON = 500;

/** "Account credit" · "Refund to card" · "Refunded by Paddle" (an old Lemon Squeezy refund reads "… (retired)"). */
export function methodLabel(n: Pick<CreditNote, 'method' | 'source'>) {
  if (n.method === 'credit') return t('methods.credit');
  if (n.source === 'paddle') return t('methods.refundPaddle');
  if (n.source === 'lemon_squeezy') return t('methods.refundLemon');
  return t('methods.refund');
}
