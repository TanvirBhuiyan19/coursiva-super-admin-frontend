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
