// Number formats this screen needs beyond lib/format: sub-cent model costs and rates. Both follow the active locale.
import { moneyFine } from '@/lib/format';
import { intlLocale } from '@/lib/i18n';

/** $0.0004 under a dollar (model costs are fractions of a cent), otherwise `moneyFine`. */
export const usd = (n: number) =>
  n > 0 && n < 1
    ? new Intl.NumberFormat(intlLocale(), {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: 4,
      }).format(n)
    : moneyFine(n);

/** 0.873 → 87.3 %; null (no denominator) → null. */
export const rate = (r: number | null) =>
  r == null ? null : new Intl.NumberFormat(intlLocale(), { style: 'percent', maximumFractionDigits: 1 }).format(r);

/** Today's date (UTC, `YYYY-MM-DD`) — the server's day boundary. */
export const todayUtc = () => new Date().toISOString().slice(0, 10);

/** `day` shifted by `days` (UTC). */
export const shiftDay = (day: string, days: number) =>
  new Date(new Date(`${day}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
