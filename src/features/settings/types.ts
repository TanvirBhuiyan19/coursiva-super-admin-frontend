// API resources for /settings — platform-wide configuration shared by every staff member.
// Personal appearance (brand colour, light/dark) is client-only and never sent to the API.
import type { ImageDescriptor } from '@/lib/api/types';
import type { Plan } from '@/lib/domain';

export const SESSION_HOURS = [4, 8, 12, 24] as const;
export type SessionHours = (typeof SESSION_HOURS)[number];

export const IDLE_LOCK_MINUTES = [5, 10, 15, 30, 60] as const;

export const SETTINGS_SECTIONS = [
  'platform',
  'signup',
  'branding',
  'legal',
  'email',
  'security',
  'billing',
  'notifications',
  'sounds',
  'maintenance',
] as const;
/** Sections of `PlatformSettings` (each has its own Save, Restore defaults and "where these values are read"). */
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export const DATA_REGIONS = ['US', 'EU', 'APAC'] as const;
export type DataRegion = (typeof DATA_REGIONS)[number];

/** What the marketing site's header, mobile menu, footer and checkout show (the same four choices as a school's header Brand). */
export const MARKETING_BRANDS = ['auto', 'logo', 'name', 'logo_name'] as const;
export type MarketingBrand = (typeof MARKETING_BRANDS)[number];

/** Who bills schools' subscriptions for new checkouts. Paddle is a merchant of record. */
export const BILLING_PROVIDERS = ['stripe', 'paddle'] as const;
/** Paper size of invoice and credit note PDFs: `auto` = Letter for schools in North America, else A4. */
export const PAPER_SIZES = ['auto', 'a4', 'letter'] as const;
export type PaperSize = (typeof PAPER_SIZES)[number];
export type BillingProvider = (typeof BILLING_PROVIDERS)[number];

export const BRAND_ASSET_SLOTS = ['logo', 'logo_dark', 'favicon', 'og_image'] as const;
export type BrandAssetSlot = (typeof BRAND_ASSET_SLOTS)[number];

/** A platform brand image (uploaded separately: `POST /settings/brand-assets/{slot}`). */
export interface BrandAsset {
  slot: BrandAssetSlot;
  /** Public URL, or null when not uploaded. */
  url: string | null;
  /** The master's descriptor (README → Image descriptors); null for none or a legacy file. */
  image?: ImageDescriptor | null;
  updatedAt: string | null;
}

/** The `platformSettings` singleton. */
export interface PlatformSettings {
  // Platform
  /** Shown in the console, platform emails and to tenants that keep platform branding. 2–60 characters. */
  platformName: string;
  supportEmail: string;
  primaryDomain: string;
  /** Linked from tenant admin screens; '' hides the link. https URL. */
  helpCentreUrl: string;
  /** IANA zone applied to new workspaces and console date rendering. */
  defaultTimezone: string;

  // Signup & provisioning
  /** Self-service sign-up on the marketing site. Off: /signup refuses, the console can still create tenants. */
  publicSignup: boolean;
  /** Extra subdomains nobody may claim (on top of the platform's built-in reserved list). */
  reservedSubdomains: string[];
  /** Shortest subdomain a new workspace may take, 3–20. */
  minSubdomainLength: number;

  // Branding (images: `brandAssets`, uploaded separately)
  /** Brand colour new workspaces start with (#RRGGBB). */
  defaultBrandColor: string;
  /** Where new workspaces' data lives unless chosen otherwise. */
  defaultDataRegion: DataRegion;
  /** Footer line of platform emails and pages, ≤ 300 characters. */
  footerText: string;
  /** Accent colour of the platform's invoice and credit note PDFs (#RRGGBB); the logo is the Logo brand asset. */
  documentAccentColor: string;
  /**
   * The marketing site's brand (`GET /marketing/branding` → `brand`): `auto` (default) the logo when uploaded, else the
   * platform name · `logo` the logo alone · `name` the platform name alone · `logo_name` both. No logo = the name.
   */
  marketingBrand: MarketingBrand;
  brandAssets: BrandAsset[];

  // Legal
  legalCompanyName: string;
  legalAddress: string;
  /** VAT / GST / tax registration number printed on invoices and credit notes ('' = none). */
  legalTaxId: string;
  /** What the tax ID is called on documents (VAT, GST, EIN; '' = “Tax ID”), ≤ 20. */
  legalTaxIdLabel: string;
  /** https website printed on invoices ('' = none). */
  legalWebsite: string;
  termsUrl: string;
  privacyUrl: string;
  /** https profile URLs shown in platform email footers, ≤ 10. */
  socialLinks: string[];

  // Email (platform mail; schools send under their own sender)
  mailFromName: string;
  mailFromAddress: string;
  /** '' = no Reply-To. */
  mailReplyTo: string;
  emailFooter: string;

  /**
   * Free-trial length of new schools, 0–90 days (section `signup`). The single source: the same value as
   * `GET /billing/pricing` → `trialDays`. 0 = no free trial, schools pay the first period at sign-up.
   */
  trialDays: number;
  /**
   * Checkout needs a card before the trial starts (the trial deposit is charged to it). Off restores card-less trials,
   * which pause at the trial's end until a card is added. Section `signup`.
   */
  trialRequiresCard: boolean;
  /**
   * The trial deposit ("Trial deposit" in the UI; key unchanged) in minor units of `billingCurrency`: 0 (no deposit: the
   * card is checked, not charged) or 50–10000, default 100 (Stripe's minimum is 50 = $0.50 in USD; Paddle adds tax on top).
   * New sign-ups only. Charged at checkout, credited to the first payment after tax, refunded when
   * the trial is cancelled / the school is closed in its trial / staff end the trial with a refund. Shown as
   * `amount / 100` in that currency.
   */
  cardCheckAmount: number;
  /** Read-only ISO 4217 code Coursiva bills schools in (`USD` today; backend config). Ignored by `PATCH`. */
  billingCurrency: string;
  defaultPlan: Plan;
  /**
   * Where schools check out and pay (section `billing`). Changing it needs `billing.manage` too, and a connected
   * provider (Platform → Connections); schools already subscribed keep theirs. Not resettable.
   */
  billingProvider: BillingProvider;
  /** Failed-payment retries before a tenant is suspended, 1–5. */
  dunningRetries: number;
  autoSuspend: boolean;
  /** Billing documents (section `billing`): paper size, footer note (≤ 300) and payment terms (≤ 500). */
  invoicePaperSize: PaperSize;
  invoiceFooterNote: string;
  invoicePaymentTerms: string;
  requireStaffTwoFactor: boolean;
  enforceSso: boolean;
  /** Staff inactivity timeout: 4, 8, 12 or 24 hours. */
  sessionHours: number;
  /** Idle lock: the console locks after this many minutes without activity (5, 10, 15, 30 or 60). */
  idleLockMinutes: number;
  /** IPs or CIDR ranges the console accepts sign-ins from; empty = anywhere. ≤ 50. */
  consoleIpAllowlist: string[];
  /** Staff must give a reason before impersonating a tenant. */
  impersonationRequiresReason: boolean;
  /** Impersonation sessions end after this many minutes, 15–240. */
  impersonationMaxMinutes: number;
  /**
   * Google One Tap on school sites (section `security`, default false). coursiva.com always offers it while the platform
   * Google OAuth app (`oauth_google`) is connected; school sites only for the hosts in `googleOneTapHosts`.
   */
  googleOneTapSchools: boolean;
  /**
   * School hosts whose origin is listed in the Google OAuth client's Authorized JavaScript origins (Google allows no
   * wildcards). Lower-cased host names, ≤ 200; no scheme, port, path or wildcard.
   */
  googleOneTapHosts: string[];
  weeklyDigest: boolean;
  billingAlerts: boolean;
  incidentAlerts: boolean;

  // Sound effects (backend-golang/docs/ui-sounds.md): short, quiet click sounds. Each person can still mute them on
  // their own device.
  /** Clicks in this console (`GET /auth/me` → `ui_sounds.enabled`). Default true. */
  soundsConsole: boolean;
  /** Clicks in school dashboards (`GET /tenant/auth/me` → `ui_sounds.enabled`). Default true. */
  soundsDashboard: boolean;
  /**
   * Lets schools turn click sounds on for their own site (Site builder → Settings). Off = off on every school site,
   * whatever the school chose. Default true.
   */
  soundsSchoolSites: boolean;
  /** Clicks on the marketing site (`GET /marketing/branding` → `ui_sounds.enabled`). Default false. */
  soundsMarketingSite: boolean;
  /**
   * Loudness of every interface sound, 5–100 (percent). Default 40.
   * @minimum 5
   * @maximum 100
   */
  soundsVolume: number;

  // Maintenance
  /** Tenant dashboards and school sites answer 503 with `maintenanceMessage`; the console keeps working. */
  maintenanceMode: boolean;
  maintenanceMessage: string;
  /** Tenant ids exempt from maintenance mode (e.g. for testing a fix), ≤ 100. */
  maintenanceExemptTenants: string[];
}

/** Not editable through `PATCH /settings`: brand assets are uploaded separately; the billing currency is config. */
export type ReadOnlySetting = 'brandAssets' | 'billingCurrency';

/** Every editable setting (everything except the read-only ones). */
export type SettingKey = keyof Omit<PlatformSettings, ReadOnlySetting>;

export type PlatformSettingsUpdate = Partial<Omit<PlatformSettings, ReadOnlySetting>>;

/** A setting's shipped default and what reads it (`GET /settings/meta`). */
export interface SettingMeta {
  key: SettingKey;
  section: SettingsSection;
  /** Shipped default (JSON), or null when the setting has none or isn't resettable (primary domain, billing provider). */
  default: unknown;
  /** Where the value is read, e.g. "Marketing sign-up (POST /signup)". Not translated. */
  effect: string;
}

export interface SettingsMeta {
  fields: SettingMeta[];
}

/**
 * `GET /settings/meta` as Laravel sends it: `key` is a snake_case *value* (`public_signup`), which the API client
 * doesn't convert (it camelises object keys only). `useSettingsMeta` maps it to `SettingsMeta`.
 */
export interface SettingsMetaWire {
  fields: (Omit<SettingMeta, 'key'> & {
    /** @pattern ^[a-z][a-z0-9_]*$ */
    key: string;
  })[];
}

/** A school host listed for Google One Tap. */
export interface GoogleOneTapHost {
  host: string;
  /** `https://{host}` — what goes into the Google client's Authorized JavaScript origins. */
  origin: string;
  /** The school whose site answers on the host, or null when no school does. */
  school: { id: string; name: string } | null;
  /** Whether the host is that school's verified primary host. One Tap only works there. */
  primary: boolean;
}

/** `GET /settings/google-one-tap`: what to register in Google Cloud, and whether learners see One Tap. */
export interface GoogleOneTapSetup {
  /** The platform Google OAuth app (`oauth_google`) is connected. */
  connected: boolean;
  /** `google_one_tap_schools`. */
  schoolsEnabled: boolean;
  /** Learners are offered One Tap on at least one listed school site now. */
  offeredToLearners: boolean;
  /**
   * Always null: One Tap is for school sites only (the marketing site has no sign-in). Kept so older clients don't
   * break.
   */
  marketingOrigin: string | null;
  /** Each listed school host's origin — the Google client's Authorized JavaScript origins. */
  javascriptOrigins: string[];
  /** The Google client's Authorized redirect URI. */
  redirectUri: string;
  hosts: GoogleOneTapHost[];
}

/** `POST /settings/email/test` → 202. */
export interface EmailTestResult {
  /** The signed-in staff member's address the test was sent to. */
  sentTo: string;
}

export interface IntegrationPolicy {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
}

export interface IntegrationAdoption {
  name: string;
  category: string;
  /** Tenants that have connected the app. */
  tenants: number;
  totalTenants: number;
  note: string | null;
}

export interface IntegrationRequest {
  id: string;
  name: string;
  requests: number;
  onRoadmap: boolean;
}

export interface IntegrationSettings {
  liveApps: number;
  categories: number;
  /** Always empty: replaced by Platform → Feature availability. */
  policies: IntegrationPolicy[];
  adoption: IntegrationAdoption[];
  requests: IntegrationRequest[];
}

/** A tax registration on the platform's Stripe account (Stripe Tax registrations). */
export interface TaxRegion {
  /** Stripe's registration id (`taxreg_…`). */
  id: string;
  /** ISO country code, e.g. `GB`. */
  region: string;
  /** Stripe's registration type, e.g. `standard`, `oss_union`. */
  kind: string;
  /** Stripe Tax computes the rate per invoice: always null. */
  rate: string | null;
  status: string;
  activeFrom: string | null;
  expiresAt: string | null;
}

/** `GET /settings/payments`: which ways schools may take learner payments, by default (a school can be overridden). */
export interface PaymentsSettings {
  schoolModes: { connect: boolean; ownKeys: boolean };
}

/** `PUT /settings/payments`: both modes and why (10–500 characters, audited). */
export interface PaymentsSettingsUpdate extends PaymentsSettings {
  reason: string;
}

/** The image CDN that resizes stored masters for srcsets: Cloudflare Image Transformations (default) or Bunny Optimizer. */
export type ImageDeliveryProvider = 'cloudflare' | 'bunny';

/** `GET /settings/image-delivery` (Video & storage → Storage → Image delivery). */
export interface ImageDelivery {
  provider: ImageDeliveryProvider;
  /** The public host name serving the public assets bucket (no scheme, port or path); null when unset. */
  host: string | null;
  enabled: boolean;
  /** WebP quality of every edge-resized image, 60–90 (default 80). */
  quality: number;
  /** The API runs in production: delivery off there means full-size masters everywhere (the card warns). */
  production: boolean;
  /** The probe URL Verify requests (null without a host). */
  probeUrl: string | null;
  /** A Bunny API key (for cache purges) is stored. The key itself is write-only and never returned. */
  hasBunnyApiKey: boolean;
}

/** `PUT /settings/image-delivery` (platform.manage + a recent password). */
export interface ImageDeliveryUpdate {
  provider?: ImageDeliveryProvider;
  host?: string | null;
  enabled?: boolean;
  /** 60–90; applies on the next page load. */
  quality?: number;
  /** Write-only: replaces the stored Bunny API key used for cache purges (absent → kept). Never read back. */
  bunnyApiKey?: string;
}

/** `POST /settings/image-delivery/verify`: the probe requested through the CDN. */
export interface ImageDeliveryVerify {
  ok: boolean;
  resized: boolean;
  reason: string | null;
  url: string;
}

/** POST /settings/tax/regions. `activeFrom` is an ISO date (default: now). */
export interface TaxRegistrationInput {
  country: string;
  type: string;
  activeFrom?: string;
}

export interface TaxSettings {
  stripeTax: boolean;
  taxInclusive: boolean;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  /** Lowest allowed next number (last issued + 1) — numbering is sequential and gap-free. */
  minNextInvoiceNumber: number;
  /** e.g. "CV-20261" (prefix + the plain number). */
  nextInvoicePreview: string;
  /** Stripe's registrations (empty when Stripe isn't connected or a merchant of record collects tax). */
  regions: TaxRegion[];
  /** Stripe answered (false: not connected or unreachable). */
  registrationsAvailable: boolean;
  /** `paddle` when a merchant of record collects tax itself (the toggles don't apply), else null. */
  handledBy: string | null;
}

export type TaxSettingsUpdate = Partial<Pick<TaxSettings, 'stripeTax' | 'taxInclusive' | 'invoicePrefix' | 'nextInvoiceNumber'>>;

/** Stripe registration types the console offers (Stripe validates them per country). */
export const TAX_REGISTRATION_TYPES = [
  'standard',
  'simplified',
  'oss_union',
  'oss_non_union',
  'ioss',
  'state_sales_tax',
  'province_standard',
] as const;
