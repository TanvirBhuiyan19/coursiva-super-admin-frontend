// API resources for /extensions. These types are the contract the Laravel ExtensionResource must match.
import type { Plan } from '@/lib/domain';

export type ExtensionStatus = 'Live' | 'Beta' | 'Hidden';

/** Row in the extension catalogue. Install and MRR figures are computed server-side. */
export interface Extension {
  key: string;
  name: string;
  category: string;
  blurb: string;
  /** What schools get today, derived from the platform's capabilities (never more than it delivers). */
  features: string[];
  /** For staff: what is held back and how to offer it (e.g. DRM without a Mux DRM configuration ID); null: nothing. */
  offerNote: string | null;
  /** Tenant module the extension belongs to. */
  module: string;
  /** True when the extension gates the whole module (its plan inclusion drives Plan entitlements). */
  gatesModule: boolean;
  /** Current price per month in USD. */
  price: number;
  /** `Hidden` when removed from the catalogue (existing installs keep working). */
  status: ExtensionStatus;
  hidden: boolean;
  /** Plans that get the extension free, in plan order. */
  includedPlans: Plan[];
  installs: number;
  payingInstalls: number;
  freeInstalls: number;
  /** price × payingInstalls. */
  mrr: number;
  /** installs ÷ tenants, 0–100. */
  attachPct: number;
}

export interface ExtensionSummary {
  /**
   * What billing charges each month for extensions: every billed add-on at its locked price (hidden extensions too —
   * their holders still pay) plus `bundleMrr`. Plan-included, comped and unavailable extensions are never billed.
   */
  mrr: number;
  /** The bundle price × schools on the all-access bundle (`bundles`). */
  bundleMrr: number;
  bundles: number;
  payingInstalls: number;
  freeInstalls: number;
  tenants: number;
  /** Paying customers: tenants billed for an add-on or the bundle, or trialling one (plan-included and comps don't count). */
  tenantsWithAny: number;
  /** tenantsWithAny ÷ tenants, 0–100. */
  attachPct: number;
  /** mrr ÷ tenantsWithAny. */
  avgPerTenant: number;
  trialConversionPct: number;
  /** Extensions offered now (not hidden in the console or by platform availability)… */
  extensions: number;
  /** …of this many in the catalogue. */
  catalogueExtensions: number;
  categories: number;
}

export const EXTENSION_TRIAL_DAYS = [0, 7, 14, 30] as const;
export type ExtensionTrialDays = (typeof EXTENSION_TRIAL_DAYS)[number];

export const SELLING_RULES = ['self_serve', 'prorate', 'retain_data', 'auto_include_on_upgrade'] as const;
export type SellingRuleKey = (typeof SELLING_RULES)[number];

export interface SellingRule {
  key: SellingRuleKey;
  label: string;
  description: string;
  enabled: boolean;
}

/**
 * The all-access bundle's value on one plan, computed by the server (the same figure the school dashboard shows a
 * school on that plan): the monthly list prices of every offered extension (not hidden, available; Live and Beta) the
 * plan doesn't include, against the bundle price.
 */
export interface BundlePlanValue {
  plan: Plan;
  bundlePrice: number;
  /** What buying each counted extension separately costs per month. */
  separatePrice: number;
  /** separatePrice − bundlePrice; ≤ 0 when the bundle saves that plan's schools nothing. */
  saving: number;
  /** Whole percent of separatePrice; 0 unless saving > 0. */
  savingPct: number;
  /** Extension keys counted, in catalogue order. */
  extensions: string[];
}

export interface ExtensionSettings {
  bundlePrice: number;
  /** The bundle's value per plan (Launch, Growth, Scale). */
  byPlan: BundlePlanValue[];
  trialDays: ExtensionTrialDays;
  rules: SellingRule[];
}

export type ExtensionUpdate = Partial<{ price: number; hidden: boolean }>;

export type ExtensionSettingsUpdate = Partial<{
  bundlePrice: number;
  trialDays: ExtensionTrialDays;
  rules: { key: SellingRuleKey; enabled: boolean }[];
}>;
