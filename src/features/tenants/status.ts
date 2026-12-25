// Tenant status rules the console reads from the API (billing.md → Card-first trials).
import { moneyMinor } from '@/lib/format';
import type { Tenant, TrialDeposit } from './types';

/** The trial deposit for display, from its minor units in its own currency: 100 USD → "$1.00", 250 EUR → "€2.50". */
export const depositAmount = (d: Pick<TrialDeposit, 'amount' | 'currency'>) => moneyMinor(d.amount, d.currency);

/** `suspension_reason` of a school whose card-less trial ended: paused until a card is added. */
export const PAUSED_FOR_CARD = 'payment_method_required';

export const isPausedForCard = (tn: Pick<Tenant, 'status' | 'suspensionReason'>) =>
  tn.status === 'Suspended' && tn.suspensionReason === PAUSED_FOR_CARD;

/** `POST /tenants/{id}/extend-trial` → `days`: 1–90, default 14. */
export const EXTEND_TRIAL = { min: 1, max: 90, default: 14 } as const;

/** Staff can extend a running trial, or give a paused school a new one. */
export const canExtendTrial = (tn: Pick<Tenant, 'status' | 'suspensionReason'>) => tn.status === 'Trial' || isPausedForCard(tn);

/** Staff can end a running trial now or shorten it (`POST /tenants/{id}/trial-end`); never a paused school's. */
export const canChangeTrialEnd = (tn: Pick<Tenant, 'status' | 'trialEndsAt'>) => tn.status === 'Trial' && tn.trialEndsAt !== null;

/**
 * A picked date at the current trial end's time of day (local): the last allowed date is then exactly a day before the
 * current end, and tomorrow is always in the future.
 */
export function pickedEnd(date: string, trialEndsAt: string) {
  const end = new Date(trialEndsAt);
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y!, m! - 1, d, end.getHours(), end.getMinutes(), end.getSeconds()).toISOString();
}
