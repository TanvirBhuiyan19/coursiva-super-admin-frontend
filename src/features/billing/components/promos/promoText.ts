// Words and date helpers for the promo screens (no components, so fast refresh keeps working in their files).
import { moneyExact } from '@/lib/format';
import { t as tBilling } from '../../i18n';
import type { PromoCycle, PromoDuration } from '../../types';

/** "Growth", "Growth and Scale", "Launch, Growth and Scale" (promos.JoinNames). */
export function joinNames(names: readonly string[]) {
  if (names.length <= 1) return names[0] ?? '';
  return tBilling('promos.summary.and', { a: names.slice(0, -1).join(', '), b: names[names.length - 1] ?? '' });
}

export interface SummaryInput {
  percentOff: number | null;
  amountOff: number | null;
  duration: PromoDuration;
  plans?: readonly string[];
  cycle?: PromoCycle | null;
  newSchoolsOnly?: boolean;
}

/**
 * The live summary in the create/edit drawer: the terms in the server's words ("$20 off / month for 3 months") and the
 * restrictions ("Growth plan · yearly billing · new schools only"). Words only — every amount charged comes from the API.
 */
export function promoSummary(p: SummaryInput): string {
  const terms =
    p.amountOff != null
      ? tBilling(p.duration === 'Once' ? 'promos.summary.amountOnce' : 'promos.summary.amountMonthly', { amount: moneyExact(p.amountOff) })
      : p.percentOff != null
        ? tBilling('promos.summary.percent', { pct: p.percentOff })
        : '';
  if (!terms) return '';
  const head =
    p.duration === 'Once'
      ? p.amountOff != null
        ? terms
        : tBilling('promos.summary.once', { terms })
      : p.duration === 'Forever'
        ? tBilling('promos.summary.forever', { terms })
        : tBilling('promos.summary.forMonths', { terms, duration: tBilling(`promos.durations.${p.duration}`) });
  const parts = [head];
  if (p.plans?.length) parts.push(tBilling('promos.summary.plans', { count: p.plans.length, plans: joinNames(p.plans) }));
  if (p.cycle) parts.push(tBilling(p.cycle === 'annual' ? 'promos.summary.annual' : 'promos.summary.monthly'));
  if (p.newSchoolsOnly) parts.push(tBilling('promos.summary.newSchools'));
  return parts.join(' · ');
}

/** `YYYY-MM-DDTHH:mm` in the viewer's zone, for a datetime-local input. */
export function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const ms = new Date(iso).getTime();
  return new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** A datetime-local value as UTC RFC 3339 (no milliseconds), or null when empty; undefined when it isn't a date. */
export function fromLocalInput(v: string): string | null | undefined {
  if (!v.trim()) return null;
  const ms = new Date(v).getTime();
  if (Number.isNaN(ms)) return undefined;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
