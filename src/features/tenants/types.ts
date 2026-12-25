// API resources for /tenants. These types are the contract the Laravel TenantResource must match.
import type { LimitKeyWire, Plan, Region, TenantHealth, TenantStatus } from '@/lib/domain';

export const TENANT_SEGMENTS = ['all', 'watchlist', 'at_risk', 'trials_ending', 'past_due', 'dormant', 'top_mrr'] as const;
export type TenantSegment = (typeof TENANT_SEGMENTS)[number];

export type TenantSort =
  'name' | '-name' | 'students' | '-students' | 'mrr' | '-mrr' | 'created_at' | '-created_at' | 'last_active_at' | '-last_active_at';

export interface TenantListParams {
  page?: number;
  perPage?: number;
  search?: string;
  segment?: TenantSegment;
  plan?: Plan;
  status?: TenantStatus;
  sort?: TenantSort;
  /** Comma-separated ids (at most 100 read): only those tenants. */
  ids?: string;
}

/** Known `suspension_reason` values; staff suspensions may carry any other string. */
export type SuspensionReason = 'billing' | 'canceled' | 'payment_method_required' | 'maintenance' | 'staff' | (string & {});

/** `TenantDetail.trial`: the subscription's trial and card state (null: no subscription yet). */
export interface TenantTrial {
  /** A card saved with Coursiva will be charged when the trial ends. */
  cardVerified: boolean;
  /** Trialing or paused with no way to charge (no card; or a merchant-of-record school that never checked out). */
  requiresCard: boolean;
  /** The trial ended without a card (`suspension_reason: payment_method_required`). */
  paused: boolean;
  /** While trialing or paused, else null. */
  trialEndsAt: string | null;
  /**
   * What the first paid period costs when the trial converts, in USD before tax (plan + add-ons for one cycle, less a
   * promo). Only while trialing or paused.
   */
  firstCharge?: number;
  /** The length of that first period. Only while trialing or paused. */
  cycle?: 'monthly' | 'annual';
}

/** Row in the tenant directory. */
export interface Tenant {
  id: string;
  name: string;
  domain: string;
  ownerName: string;
  ownerEmail: string;
  plan: Plan;
  status: TenantStatus;
  students: number;
  /** Monthly recurring revenue in USD (0 while on trial or suspended). */
  mrr: number;
  health: TenantHealth;
  healthReason: string | null;
  /** Student-limit utilisation, 0–100. */
  utilization: number;
  /** Human lifecycle stage, e.g. "Trial", "Dunning · retry 2 of 4", "Dormant". */
  stage: string;
  createdAt: string;
  lastActiveAt: string;
  trialEndsAt: string | null;
  /**
   * Set only while `status` is `Suspended`, else null: `billing` (final failed payment), `canceled` (subscription
   * ended), `payment_method_required` (**paused**: the trial ended without a card; `extend-trial` reopens it),
   * `maintenance`, or a staff reason (any other string, e.g. `staff`). The first three are billing holds.
   */
  suspensionReason: SuspensionReason | null;
  /** Whether the signed-in staff member watches this tenant. */
  watched: boolean;
}

export interface TenantSummary {
  total: number;
  active: number;
  trials: number;
  mrr: number;
  arpa: number;
  atRisk: number;
  atRiskMrr: number;
  learners: number;
  /** Count per segment. An array (not a map) so segment ids survive the snake/camel key conversion. */
  segments: { segment: TenantSegment; count: number }[];
}

export interface TenantLimit {
  /** Snake_case value (`storage_gb`), as Laravel sends it; `limitKeyOf()` gives the app key. */
  key: LimitKeyWire;
  value: number;
  planDefault: number;
  overridden: boolean;
}

export interface TenantModule {
  id: string;
  label: string;
  group: string;
  enabled: boolean;
  planDefault: boolean;
  overridden: boolean;
  /** An unavailable platform capability hides the module for every school: `enabled` is false whatever is stored. */
  platformOff: boolean;
  /** The blocking capability (Platform → Availability), e.g. `products`; null when available. */
  availabilityKey: string | null;
}

export interface TenantDetail extends Tenant {
  /** Where the data is now. */
  region: Region;
  /**
   * A requested data-residency move the platform team hasn't carried out yet (there is no automatic cutover), or null.
   * Changing `region` via PATCH creates one; it never moves the data by itself.
   */
  regionRequest: { region: Region; requestedAt: string; requestedBy?: string } | null;
  notes: string | null;
  storageUsedGb: number;
  /**
   * The image pipeline's progress: images that are pipeline masters out of every stored image, and the masters' bytes.
   * Written by the daily image GC and the legacy backfill; null until either has run for the school.
   */
  images: { converted: number; total: number; bytes: number } | null;
  seatsUsed: number;
  healthScore: {
    score: number;
    churnRisk: 'Low' | 'Medium' | 'High';
    drivers: { label: string; value: string; trend: 'up' | 'down' }[];
  };
  limits: TenantLimit[];
  modules: TenantModule[];
  extensions: {
    key: string;
    name: string;
    price: number;
    state: 'comped' | 'paying' | 'none';
    /**
     * False while platform availability hides the extension: a school paying for it is paused and not billed until
     * it is available again. Absent (a server that predates it) means available.
     */
    available?: boolean;
    /** Why it is unavailable, e.g. "Not available on Coursiva right now — not billed"; null when available. */
    unavailableReason?: string | null;
  }[];
  flags: { key: string; name: string; enabled: boolean; overridden: boolean }[];
  invoices: { id: string; issuedAt: string; amount: number; status: 'Paid' | 'Past due' | 'Waived' | 'Void' | 'Open' }[];
  /** The newest 20 entries; older ones via `GET /tenants/{id}/activity`. */
  timeline: TenantActivity[];
  /** Trial and card state of the subscription; null when the tenant has no subscription yet. */
  trial: TenantTrial | null;
  /**
   * When the abuse queue's "Freeze checkout" blocked new card payments; null when not frozen. Lifted with
   * `DELETE /governance/tenants/{id}/checkout-freeze` (governance.manage).
   */
  checkoutFrozenAt: string | null;
  /**
   * The $1 trial deposit taken at checkout (same shape as the dashboard billing `trial_deposit`); null when the school
   * paid none (console-created, card-less trial, or a school from before the deposit). **Not yet sent by either
   * backend's console tenant resource** — the console shows nothing while it is absent.
   */
  trialDeposit?: TrialDeposit | null;
}

/** `TenantDetail.trialDeposit`. */
export interface TrialDeposit {
  /** Minor units of `currency` (100 = $1.00). Once a refund exists, what it gives back. */
  amount: number;
  /**
   * Minor units: what ending the trial now would refund — the unused remainder (with its tax share) of a held deposit,
   * 0 once credited or a refund was requested. Absent from older APIs: read as `amount` while held.
   */
  refundable?: number;
  /** ISO 4217, the price book currency (`USD`). */
  currency: string;
  /**
   * `held` until the first payment; `credited` once applied to it (after tax); on a trial cancel / close / staff end:
   * `refund_pending` (opened, the provider hasn't confirmed; retried automatically), `refunded` (confirmed) or
   * `refund_failed` (the provider refused it: staff refund it by hand).
   */
  status: 'held' | 'credited' | 'refund_pending' | 'refunded' | 'refund_failed';
  /** When the provider confirmed the refund; set only for `refunded`. */
  refundedAt: string | null;
  /** When a refund was requested (trial cancel, school deleted, console end, unpaid end); null unless one was. */
  refundRequestedAt?: string | null;
}

/** Plan key on the provisioning wire (`launch|growth|scale`; the API also accepts the display names). */
export type PlanKey = 'launch' | 'growth' | 'scale';

/** `POST /tenants` body. */
export interface ProvisionTenantInput {
  name: string;
  ownerEmail: string;
  plan: PlanKey;
  /** IANA time zone for the school (`site.timezone`); omitted → the console's default timezone. */
  timezone?: string;
  /**
   * Optional promo code (needs `billing.manage` as well: 403 on `promo_code` otherwise). Checked before the school is
   * created (422 `promo_code` when it can't apply); applied once it exists — see `ProvisionedTenant.promo`.
   */
  promoCode?: string;
}

/** Outcome of the promo code sent to `POST /tenants` (absent when none was sent). */
export interface ProvisionPromoOutcome {
  applied: boolean;
  /**
   * Why it wasn't applied, only when `applied` is false: `promo_invalid` · `promo_not_started` · `promo_paused` ·
   * `promo_expired` · `promo_plan` · `promo_cycle` · `promo_new_schools_only` · `promo_used` · `promo_already_applied` ·
   * `promo_batch_used` · `promo_failed` (anything else). The owner is emailed.
   */
  reason?: string;
  /** The server's sentence for it (e.g. “This promo code is paused.”), only when `applied` is false. */
  message?: string;
}

/** `POST /tenants` 201 `data`: the new tenant plus, when a promo code was sent, its outcome. */
export interface ProvisionedTenant extends Tenant {
  /** Outcome of the sent `promo_code`; absent when none was sent. */
  promo?: ProvisionPromoOutcome;
}

/** `POST /tenants` 201, as the console reads it: the tenant and `data.promo` (null when no code was sent). */
export interface ProvisionTenantResult {
  tenant: Tenant;
  promo: ProvisionPromoOutcome | null;
}

/** `POST /tenants/{id}/end-trial` body. */
export interface EndTrialInput {
  /** Refund the trial deposit (default true). Untick only for abuse: the deposit is then kept. */
  refundTrialDeposit?: boolean;
}

export type TenantUpdate = Partial<{ plan: Plan; region: Region; notes: string | null }>;

export type TenantAction =
  'suspend' | 'reactivate' | 'extend-trial' | 'export' | 'purge' | 'revoke-sessions' | 'reset-password' | 'reissue-ssl';

/** `POST /tenants/{id}/extend-trial` body. */
export interface ExtendTrialInput {
  /**
   * Days to add, 1–90 (default 14). A paused tenant gets a new trial of this many days from now.
   * @minimum 1
   * @maximum 90
   */
  days?: number;
}

/** `POST /tenants/{id}/trial-end` body. */
export interface TrialEndInput {
  /**
   * `now` (the default) ends the trial at once: the school's renewal runs within about a minute (a saved card is
   * charged; without one the school is paused). An RFC 3339 date-time in the future and before the current trial end
   * shortens it; the billing run converts the school then.
   */
  endsAt?: 'now' | (string & {});
}

export type BulkTenantAction = 'suspend' | 'watch' | 'export';

/** `POST /tenants/{id}/impersonate` body. */
export interface ImpersonationInput {
  /**
   * What the operator is investigating, 5–300 characters. Required when the platform setting
   * `impersonation_requires_reason` is on; appended to the audit entry.
   */
  reason?: string;
}

export interface Impersonation {
  tenantId: string;
  /** URL of the tenant dashboard with a short-lived, read-only impersonation token. */
  url: string;
  expiresAt: string;
}

/** One entry of a tenant's activity (`GET /tenants/{id}/activity`, and the detail's `timeline`). */
export interface TenantActivity {
  at: string;
  text: string;
}

// ---------- Domains (GET /tenants/{id}/domains; the Owner's Domains page shapes, tenant-dashboard domains.md) ----------

/** An address's health: the worst finding of its latest DNS diagnosis and the edge (the platform subdomain is always healthy). */
export type TenantDomainHealth = 'healthy' | 'pending' | 'warning' | 'failing';

/** One DNS record an address needs, with the latest diagnosis verdict (`null` until a diagnosis has seen it). */
export interface TenantDomainRecord {
  type: string;
  host: string;
  value: string;
  found: boolean;
  optional: boolean;
  /** `ok` · `missing` · `wrong` · `conflict` · `unknown`. */
  state: string | null;
  /** A fix code (e.g. `cname_missing`, `caa_blocks`). */
  fix: string | null;
}

/** One address of a school: its platform subdomain or a custom domain. */
export interface TenantDomainAddress {
  id: string;
  host: string;
  hostUnicode: string;
  registrableDomain: string;
  kind: 'subdomain' | 'custom';
  role: 'primary' | 'alias';
  status: 'pending' | 'verified' | 'failed';
  sslStatus: 'none' | 'pending' | 'active' | 'failed';
  sslExpiresAt: string | null;
  health: TenantDomainHealth;
  healthChangedAt: string | null;
  dnsProvider: string | null;
  connectMethod: string;
  records: TenantDomainRecord[];
  /** The latest DNS diagnosis (resolver answers per record, CAA, propagation), or `null` before the first. */
  diagnosis: Record<string, unknown> | null;
  timeline: { step: string; at: string }[];
  rdapExpiresAt: string | null;
  rdapRegistrar: string | null;
  verifiedAt: string | null;
  nextCheckAt: string | null;
  createdAt: string;
}

/** A domain registered (or being registered) through the platform. */
export interface TenantDomainRegistration {
  id: string;
  status: string;
  provider: string;
  environment: string;
  expiresAt: string | null;
  autoRenew: boolean;
  addressId: string | null;
}

/** One registrable domain (or the platform subdomain on its own) with its addresses, primary first. */
export interface TenantDomainGroup {
  domain: string;
  unicode: string;
  addresses: TenantDomainAddress[];
  registration: TenantDomainRegistration | null;
  health: TenantDomainHealth;
}

/** One domain activity entry (`domain_events`). `actor.type` `platform_user` is console staff, `account` a school member. */
export interface TenantDomainEvent {
  id: string;
  domain: string;
  addressId: string | null;
  kind: string;
  actor: { type: string; id: string | null } | null;
  data: Record<string, unknown>;
  createdAt: string;
}

/** `GET /tenants/{id}/domains`: the Domains page overview plus the school's latest 10 events, newest first. */
export interface TenantDomains {
  domains: TenantDomainGroup[];
  usage: { used: number; limit: number; plan: string };
  connect: { allowed: boolean; reason: string | null; requiredPlan: string | null };
  recentEvents: TenantDomainEvent[];
}

/** `GET /tenants/{id}/domains/{domain}/activity`: one page, newest first. */
export interface TenantDomainActivity {
  data: TenantDomainEvent[];
  meta: { nextCursor: string | null };
}

/** `DELETE /tenants/{id}/domains/addresses/{address}` body. */
export interface RemoveTenantDomainInput {
  /** 3–500 characters; emailed to the school's Owner(s) and recorded in the audit log. */
  reason: string;
}

// ---------- Payments policy (GET/PUT /tenants/{id}/payment-policy) ----------
/** Per-school override of one payment mode: follow the platform default, or force it on or off. */
export const PAYMENT_POLICIES = ['inherit', 'allow', 'deny'] as const;
export type PaymentPolicy = (typeof PAYMENT_POLICIES)[number];

/** The two ways a school can take learner payments (Stripe Connect on Coursiva's platform, or the school's own keys). */
export type PaymentMode = 'connect' | 'own_keys';

/**
 * `GET /tenants/{id}/payment-policy`. The wire's `own_keys` key means the override of the own-keys mode; the connected
 * account is `own_keys_account` (one key can't be both an enum and an object once snake_case becomes camelCase).
 */
export interface TenantPaymentPolicy {
  connect: PaymentPolicy;
  ownKeys: PaymentPolicy;
  /** Why the override was last changed; null while it never was. */
  reason: string | null;
  updatedAt: string | null;
  /** Platform user id of whoever last changed it. */
  updatedBy: string | null;
  /** What the school may use now: the override, else the platform default (Settings → Payments). */
  effective: { connect: boolean; ownKeys: boolean };
  /** Where each effective value comes from. */
  sources: { connect: 'default' | 'override'; ownKeys: 'default' | 'override' };
  /** The mode the school charges on now; null when it takes no payments. Revoking a mode never ends the active one's renewals. */
  activeMode: PaymentMode | null;
  /** The school's own Stripe account (masked: `acct_…AbCd`); never the keys. Null when none is connected. */
  ownKeysAccount: {
    accountIdMasked: string;
    keyLast4: string;
    status: 'pending_publishable' | 'active' | 'retired';
    connectedAt: string;
  } | null;
  /** What blocks the school switching its active mode (counts on the current account). */
  switchBlockers: { paymentPlans: number; memberships: number; disputes: number; pendingPayments: number };
}

/** `PUT /tenants/{id}/payment-policy` body (billing.manage + a recent password). `reason` is 10–500 characters. */
export interface TenantPaymentPolicyInput {
  connect: PaymentPolicy;
  ownKeys: PaymentPolicy;
  reason: string;
}
