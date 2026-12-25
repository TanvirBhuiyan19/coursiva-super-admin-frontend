// API resources for /billing. These types are the contract the Laravel billing controllers must match.
import type { Plan } from '@/lib/domain';

// ---------- Revenue ----------
export type MovementKind = 'new' | 'expansion' | 'contraction' | 'churn';

/** GET /billing/revenue — headline revenue figures, derived server-side from tenants. */
export interface RevenueSummary {
  mrr: number;
  arr: number;
  /** Sum of every movement amount for `movementMonth` (not just the ones listed). */
  netChange: number;
  pastDueTenants: number;
  /** First day (ISO date) of the last closed month the movement covers. */
  movementMonth: string;
  /** The largest movements of the month (at most 12), biggest first; `id` is a stable key. */
  movements: { id: string; kind: MovementKind; label: string; detail: string; amount: number }[];
  /** How many movements the month had in total. */
  movementCount: number;
  churnReasons: { reason: string; pct: number }[];
  payouts: { id: string; date: string; amount: number; status: 'Scheduled' | 'Paid' }[];
  /**
   * Domain sales of `movementMonth` — their own line, never in MRR or plan revenue: domain receipts paid in the month
   * (`gross`, `receipts`) less the card refunds of those same receipts, whenever made (`refunded`; never a stray capture's late refund); `net = gross - refunded`, never below 0.
   */
  domainSales: { gross: number; refunded: number; net: number; receipts: number };
}

/**
 * Laravel BillingPresenter::adminInvoice. `Open` = issued, not charged yet; `Void` = cancelled. A paid invoice with issued
 * credit notes reads `Partially credited` / `Credited`, or `Partially refunded` / `Refunded` when every note was a refund.
 */
export type InvoiceStatus =
  'Paid' | 'Past due' | 'Waived' | 'Void' | 'Open' | 'Partially credited' | 'Credited' | 'Partially refunded' | 'Refunded';

/** Merchants of record that bill schools themselves (the console's `billing_provider` setting picks one for new checkouts). `lemon_squeezy` is retired: it only appears on old invoices. */
export type InvoiceProvider = 'paddle' | 'lemon_squeezy';

export interface Invoice {
  id: string;
  number: string;
  tenantId: string;
  tenantName: string;
  plan: Plan;
  amount: number;
  issuedAt: string;
  status: InvoiceStatus;
  /** Charge attempts made so far (the first charge counts as attempt 1). */
  attempts: number;
  nextRetryAt: string | null;
  dunningPaused: boolean;
  /**
   * The merchant of record that billed it, or null for Coursiva's own (Stripe) invoices. A provider retries its
   * invoices on its own schedule: retry, waive and pause dunning answer 422 for them — manage them at the provider.
   */
  provider: InvoiceProvider | null;
  /** Dollars credited or refunded by issued credit notes. */
  credited: number;
  /** Dollars that can still be credited or refunded: 0 unless the invoice is paid. */
  creditable: number;
}

export interface InvoiceListParams {
  page?: number;
  perPage?: number;
  /** `Credited` matches any paid invoice with an issued credit note. */
  status?: 'Paid' | 'Past due' | 'Waived' | 'Credited';
  /** Returns the page that contains this invoice id (deep links from global search). */
  focus?: string;
  /** Only this tenant's invoices (the tenant drawer's "View all invoices"). */
  tenant?: string;
}

/** GET /billing/dunning — past-due invoices and the retry policy. */
export interface DunningQueue {
  /** Total attempts before suspension (first charge + automatic retries). */
  maxAttempts: number;
  /** Days after the failed charge on which retries run, e.g. [1, 3, 7]. */
  retryDays: number[];
  autoSuspend: boolean;
  /** One page, oldest failure first (the response's `meta` pages it). */
  items: Invoice[];
}

/** Metered usage billed beyond the plan allowance (Laravel `coursiva.billing.overage`). */
export const OVERAGE_METERS = ['ai_credits', 'live_room_minutes', 'sms_credits'] as const;
export type OverageMeter = (typeof OVERAGE_METERS)[number];

export interface Overage {
  id: string;
  tenantId: string;
  tenantName: string;
  meter: OverageMeter;
  /** Units used this month (credits, minutes). */
  usage: number;
  /** Units included in the tenant's plan (or its override). */
  allowance: number;
  /** Price in dollars per `per` units over the allowance. */
  rate: number;
  per: number;
  amount: number;
  billedAt: string | null;
}

/** GET /billing/overages — the current metering period. */
export interface OverageList {
  /** First day (ISO date) of the metering month. */
  period: string;
  /** Unbilled amount across the whole month, not just this page. */
  unbilledTotal: number;
  /** One page, largest first (the response's `meta` pages it). */
  items: Overage[];
}

// ---------- Plans & pricing ----------
export interface PlanPricing {
  plan: Plan;
  /** Current list price for new signups. */
  price: number;
  tenants: number;
  /** Tenants currently paying (not on trial or suspended). */
  payingTenants: number;
  mrr: number;
  /** Plan default limits. `0` = unlimited. */
  limits: { staffSeats: number; students: number; storageGb: number; liveRoomMinutes: number };
  /** The recommended plan (Laravel: Growth), badged on its card and on the marketing pricing page. */
  highlight: boolean;
}

export interface Addon {
  key: string;
  label: string;
  price: number;
  availability: string;
}

export interface PlanFeature {
  key: string;
  label: string;
  plans: Plan[];
}

/** GET /billing/pricing */
export interface PricingConfig {
  plans: PlanPricing[];
  annualDiscountPct: number;
  /**
   * Whether schools may choose monthly billing. On (default) = schools choose yearly (the first, preselected option) or
   * monthly. Off = every plan is billed yearly at the annual price; schools already on monthly keep it until they switch.
   */
  monthlyBilling: boolean;
  /** Free-trial length of new schools, 0–90 (0 = pay at sign-up). The single source: also `GET /settings` → `trialDays`. */
  trialDays: number;
  addons: Addon[];
  features: PlanFeature[];
}

export const ROLLOUTS = ['new_signups', 'migrate_all'] as const;
export type Rollout = (typeof ROLLOUTS)[number];

/** PUT /billing/pricing */
export interface PricingUpdate {
  prices: { plan: Plan; price: number }[];
  annualDiscountPct: number;
  /** Offer monthly billing (off = yearly only). Omitted = unchanged. */
  monthlyBilling: boolean;
  /** 0–90; saved to the same platform setting as `PATCH /settings` → `trialDays`. */
  trialDays: number;
  addons: { key: string; price: number }[];
  rollout: Rollout;
}

export interface PricingUpdateResult {
  pricing: PricingConfig;
  /** Tenants whose locked-in price changed (only with `migrate_all`). */
  migratedTenants: number;
}

// ---------- Promo codes (platform promotions: Plans → Promo codes) ----------
/** `Once` = the next invoice only; a number of billed months; `Forever`. */
export const PROMO_DURATIONS = ['Once', '1 month', '2 months', '3 months', '12 months', 'Forever'] as const;
export type PromoDuration = (typeof PROMO_DURATIONS)[number];

/** Derived server-side, never stored: archived > paused > scheduled (before `starts_at`) > expired (past `expires_at` or limit reached) > active. */
export const PROMO_STATUSES = ['active', 'scheduled', 'paused', 'expired', 'archived'] as const;
export type PromoStatus = (typeof PROMO_STATUSES)[number];

export type PromoDiscountType = 'percent' | 'amount';
/** Billing-cycle restriction: `annual` = yearly billing only. */
export const PROMO_CYCLES = ['monthly', 'annual'] as const;
export type PromoCycle = (typeof PROMO_CYCLES)[number];
/** Where a school redeemed the code. */
export type PromoSource = 'dashboard' | 'signup' | 'console' | 'api';

/**
 * A platform promo code. Exactly one of `percentOff` / `amountOff` (US dollars, per billed month; once for `Once`) is set.
 * `termsLocked`: redeemed at least once, so the discount terms (type, value, duration, plans, cycle, new schools only)
 * can no longer change — duplicate the code instead.
 */
export interface PromoCode {
  id: string;
  /** Upper-case, 3–20 letters or digits. */
  code: string;
  discountType: PromoDiscountType;
  percentOff: number | null;
  amountOff: number | null;
  duration: PromoDuration;
  /** The terms in words, from the server: "20% off for 3 months", "$20 off / month for 3 months", "$50 off once". */
  summary: string;
  startsAt: string | null;
  expiresAt: string | null;
  /** Null = unlimited. */
  maxRedemptions: number | null;
  redemptions: number;
  /** Plan restriction; empty = every plan. */
  plans: Plan[];
  cycle: PromoCycle | null;
  /** Only schools that never paid a subscription invoice above $0. */
  newSchoolsOnly: boolean;
  /** Internal note (staff only). */
  note: string | null;
  status: PromoStatus;
  /** The batch it belongs to (batch codes are single-use). */
  batchId: string | null;
  /** Dollars its redemptions have discounted so far. */
  discountGiven: number;
  /** Schools whose subscription still runs this code's discount. */
  activeDiscounts: number;
  termsLocked: boolean;
  createdAt: string;
  updatedAt: string | null;
}

/** A code's discount terms and window, as the create / edit / batch forms send them. */
export interface PromoTermsInput {
  /** 1–100; send `amountOff` instead for a fixed amount. */
  percentOff?: number | null;
  /** US dollars, 1–1,000,000. */
  amountOff?: number | null;
  duration: PromoDuration;
  startsAt?: string | null;
  expiresAt?: string | null;
  /** At least 1; never below the redemptions so far. */
  maxRedemptions?: number | null;
  plans?: Plan[] | null;
  cycle?: PromoCycle | null;
  newSchoolsOnly?: boolean;
  /** At most 500 characters. */
  note?: string | null;
}

/** POST /billing/promos */
export interface PromoInput extends PromoTermsInput {
  /** 3–20 letters or digits; trimmed and upper-cased. Unique among codes not archived. */
  code: string;
}

/** PATCH /billing/promos/{id}: only the keys sent change. Terms after the first redemption → 422 `terms_locked`. */
export type PromoPatch = Partial<PromoTermsInput>;

/** GET /billing/promos query. */
export interface PromoListParams {
  status?: PromoStatus;
  /** Code or note contains. */
  search?: string;
  /** A batch id: lists that batch's codes (batch codes are left out otherwise). */
  batch?: string;
  page?: number;
  perPage?: number;
}

/** `meta.counts` of GET /billing/promos: every status tab's count over the same search and batch. */
export interface PromoListMeta {
  counts: { status: PromoStatus; count: number }[];
}

/** GET /billing/promos/{id}/redemptions: one school's redemption. */
export interface PromoRedemption {
  tenantId: string;
  tenantName: string;
  redeemedAt: string;
  /** Plan and cycle at redemption. */
  plan: Plan | null;
  cycle: PromoCycle | null;
  source: PromoSource;
  /** Dollars discounted so far. */
  discountGiven: number;
  /** The school's subscription still runs this discount. */
  active: boolean;
}

export type PromoBatchStatus = 'active' | 'paused' | 'expired' | 'archived';

/** A batch of single-use codes sharing their terms. Its codes: GET /billing/promos?batch={id}. */
export interface PromoBatch {
  id: string;
  prefix: string | null;
  count: number;
  /** Codes redeemed so far. */
  used: number;
  summary: string;
  note: string | null;
  status: PromoBatchStatus;
  expiresAt: string | null;
  discountGiven: number;
  createdAt: string;
}

/** POST /billing/promo-batches: `count` codes = prefix + 8 random characters without 0/O/1/I/L, each redeemable once. */
export interface PromoBatchInput extends Omit<PromoTermsInput, 'maxRedemptions'> {
  /** Up to 12 letters or digits; upper-cased. */
  prefix?: string | null;
  /** 1–500. */
  count: number;
}

/** PUT /billing/pricing request body: every key is optional; only actual changes are applied and audited. */
export type PricingUpdateInput = Partial<PricingUpdate>;

// ---------- Credit notes ----------
export type CreditMethod = 'credit' | 'refund';
/** `issued` (has a number and a PDF), `pending` (Stripe hasn't confirmed the refund yet), `failed` (nothing was refunded). */
export type CreditNoteStatus = 'issued' | 'pending' | 'failed';
/** Who made it: `staff` from the console; `stripe` = a refund made in Stripe's dashboard; a merchant of record's refund. */
export type CreditNoteSource = 'staff' | 'stripe' | 'paddle' | 'lemon_squeezy';

/** A credit or refund against a paid invoice. Amounts are dollars and include tax. */
export interface CreditNote {
  id: string;
  /** `CN-1001`; null while a refund is pending or when it failed. */
  number: string | null;
  invoiceId: string;
  status: CreditNoteStatus;
  method: CreditMethod;
  source: CreditNoteSource;
  amount: number;
  /** The invoice tax this note reverses (dollars). */
  tax: number;
  currency: string;
  /** Shown to the school on the credit note. */
  reason: string;
  /** Sum = `amount`. */
  lines: { label: string; amount: number }[];
  issuedAt: string | null;
  createdAt: string;
  /** True only when issued. */
  hasPdf: boolean;
  /** Staff member who issued it (absent for provider/Stripe-recorded notes). */
  issuedBy?: string;
  /** Why a refund failed. */
  failureReason?: string;
}

export interface CreditOption {
  available: boolean;
  /** Empty when available; otherwise a sentence to show next to the option. */
  reason: string;
}

export interface InvoiceLine {
  kind: string;
  label: string;
  /** Extension key for an extension line, else null. */
  extension: string | null;
  amount: number;
}

/** GET /billing/invoices/{id} */
export interface InvoiceDetail extends Invoice {
  currency: string;
  tax: number;
  periodStart: string | null;
  periodEnd: string | null;
  paidAt: string | null;
  lines: InvoiceLine[];
  /** The exact maximum, in cents, a credit or refund may be. */
  creditableMinor: number;
  /** Oldest first; pending and failed notes included. */
  creditNotes: CreditNote[];
  creditOptions: { credit: CreditOption; refund: CreditOption };
}

/** POST /billing/invoices/{id}/credit. Amounts are integer cents (minor units). */
export interface CreditInvoiceInput {
  amount: number;
  reason: string;
  method: CreditMethod;
  /** Optional breakdown (at most 20); must sum to `amount`. */
  lines?: { label: string; amount: number }[];
}

/** 201 (issued) or 202 (refund pending, with `message`). */
export interface CreditInvoiceResult {
  creditNote: CreditNote;
  invoice: InvoiceDetail;
}
