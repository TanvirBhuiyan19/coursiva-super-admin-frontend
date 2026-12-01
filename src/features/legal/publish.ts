// Publish dialog rules (the server repeats them: internal/legal ValidatePublish).
import { t as tStatic } from './i18n';
import { runes } from './text';

export const MAX_CHANGE = 500;
export const YEAR_MS = 365 * 86_400_000;

export interface PublishErrors {
  changeSummary?: string;
  effectiveAt?: string;
}

/** Client-side checks (the server repeats them): summary required and ≤ 500, a date in the future and within a year. */
export function validatePublish(summary: string, when: 'now' | 'later', at: string, now = Date.now()): PublishErrors {
  const errors: PublishErrors = {};
  const s = summary.trim();
  if (!s) errors.changeSummary = tStatic('publish.errors.summaryRequired');
  else if (runes(s) > MAX_CHANGE) errors.changeSummary = tStatic('publish.errors.summaryLong', { max: MAX_CHANGE });
  if (when === 'later') {
    const ms = at ? new Date(at).getTime() : NaN;
    if (Number.isNaN(ms)) errors.effectiveAt = tStatic('publish.errors.dateRequired');
    else if (ms <= now) errors.effectiveAt = tStatic('publish.errors.datePast');
    else if (ms > now + YEAR_MS) errors.effectiveAt = tStatic('publish.errors.dateFar');
  }
  return errors;
}
