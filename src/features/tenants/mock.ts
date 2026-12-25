// Mock implementation of /tenants (what the Laravel TenantController + policies will do).
import { http, HttpResponse } from 'msw';
import {
  audit,
  flags,
  invoices,
  paymentModes,
  platformSettings,
  pricing,
  staff,
  tenants,
  type StaffRow,
  type TenantRow,
} from '@/mocks/collections';
import { ago, id, singleton, slug } from '@/mocks/db';
import {
  effectiveLimits,
  extensionPrice,
  isDormant,
  lifecycleStage,
  PAUSED_FOR_CARD,
  planLimits,
  tenantHealth,
  tenantHealthScore,
  tenantModules,
  tenantMrr,
  utilization,
} from '@/mocks/derive';
import {
  authorize,
  handle,
  HttpError,
  invalid,
  notFound,
  ok,
  paginate,
  permissionsOf,
  query,
  readBody,
  recordAudit,
  requireRecentPassword,
  route,
  sortRows,
} from '@/mocks/http';
import { EXTENSIONS, FEATURE_FLAGS, TENANT_OVERRIDABLE_FLAGS } from '@/mocks/reference';
import { CAPABILITIES, unavailableCapabilities } from '@/features/platform/mock';
import { promoCodes, statusOf } from '@/features/billing/promos/mock';
import { LIMIT_KEYS, LIMIT_WIRE_KEYS, PLANS, REGIONS, type LimitKey, type Plan, type TenantStatus } from '@/lib/domain';
import {
  PAYMENT_POLICIES,
  type BulkTenantAction,
  type PaymentPolicy,
  type ProvisionTenantInput,
  type Tenant,
  type TenantDetail,
  type TenantModule,
  type TenantPaymentPolicy,
  type TenantPaymentPolicyInput,
  type TenantSegment,
  type TenantUpdate,
} from './types';
import { isTimezone } from '@/features/settings/validation';

const DAY = 86_400_000;

function toTenant(t: TenantRow, viewer: StaffRow): Tenant {
  const { health, reason } = tenantHealth(t);
  return {
    id: t.id,
    name: t.name,
    domain: t.domain,
    ownerName: t.ownerName,
    ownerEmail: t.ownerEmail,
    plan: t.plan,
    status: t.status,
    students: t.students,
    mrr: tenantMrr(t),
    health,
    healthReason: reason,
    utilization: utilization(t),
    stage: lifecycleStage(t),
    createdAt: t.createdAt,
    lastActiveAt: t.lastActiveAt,
    trialEndsAt: t.trialEndsAt,
    suspensionReason: t.status === 'Suspended' ? (t.suspensionReason ?? 'staff') : null,
    watched: viewer.watchlist.includes(t.id),
  };
}

/** Laravel BillingPresenter trial state, as the console's tenant detail reports it. */
function trialOf(t: TenantRow): TenantDetail['trial'] {
  const paused = t.status === 'Suspended' && t.suspensionReason === PAUSED_FOR_CARD;
  const trialing = t.status === 'Trial';
  const cardVerified = t.cardVerified ?? !(trialing || paused);
  return {
    cardVerified,
    requiresCard: (trialing || paused) && !cardVerified,
    paused,
    trialEndsAt: trialing || paused ? t.trialEndsAt : null,
    // What the first paid period costs (the mock bills monthly).
    ...(trialing || paused ? { firstCharge: t.monthlyPrice, cycle: 'monthly' as const } : {}),
  };
}

/**
 * `POST /tenants/{id}/trial-end` (Go platformtenants.EndTrial): `ends_at` "now" (default) converts at once — a saved card
 * is charged and the school goes Active; without one it is paused — or an RFC 3339 time in the future, before the
 * current end, shortens the trial.
 */
function changeTrialEnd(t: TenantRow, raw: unknown) {
  authorize('tenants.manage');
  requireRecentPassword();
  const value = raw === undefined || raw === null ? 'now' : raw;
  if (typeof value !== 'string') throw invalid({ ends_at: 'Send "now" or a date and time (RFC 3339).' });
  const now = value.trim() === '' || value.trim().toLowerCase() === 'now';
  const at = now ? Date.now() : Date.parse(value);
  if (!now && (Number.isNaN(at) || !/^\d{4}-\d{2}-\d{2}T/.test(value)))
    throw invalid({ ends_at: 'Send "now" or a date and time (RFC 3339).' });
  if (t.status !== 'Trial' || !t.trialEndsAt) throw invalid({ trial: `${t.name} is not on a trial.` });
  const current = new Date(t.trialEndsAt).getTime();
  if (!now && at <= Date.now()) throw invalid({ ends_at: 'The new trial end must be in the future. To end the trial now, send "now".' });
  if (!now && at >= current)
    throw invalid({ ends_at: 'The new trial end must be before the current one. To give more days, extend the trial.' });
  if (now) {
    const card = t.cardVerified ?? false;
    tenants.update(
      t.id,
      card
        ? { status: 'Active', trialEndsAt: null, suspensionReason: null }
        : { status: 'Suspended', suspensionReason: PAUSED_FOR_CARD, trialEndsAt: new Date(at).toISOString() },
    );
    recordAudit(`Ended ${t.name}'s trial early (converts now)`, 'Billing', t.id);
    return;
  }
  const date = new Date(at);
  tenants.update(t.id, { trialEndsAt: date.toISOString() });
  recordAudit(
    `Shortened ${t.name}'s trial to ${date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}`,
    'Billing',
    t.id,
  );
}

/**
 * `POST /tenants/{id}/end-trial` (Laravel TenantDirectoryController::endTrial): ends a running trial now with no charge —
 * the subscription is cancelled and the school closed (`suspension_reason: canceled`). `refund_trial_deposit` (default
 * true) refunds the trial deposit (`console_end`). 409 `not_trialing` unless trialing; 409 `billed_by_provider` when a
 * merchant of record bills the trial. The audit line says what happened to the deposit.
 */
function endTrial(t: TenantRow, raw: unknown) {
  authorize('tenants.manage');
  if (raw !== undefined && typeof raw !== 'boolean')
    throw invalid({ refundTrialDeposit: 'The refund trial deposit field must be true or false.' });
  const refund = raw ?? true;
  if (t.status !== 'Trial') throw new HttpError(409, `${t.name} is not on a trial.`, undefined, 'not_trialing');
  // (409 `billed_by_provider` — a Paddle-billed trial — isn't modelled by the mock's tenants.)
  const deposit = t.trialDeposit;
  const refundable = deposit?.status === 'held' ? (deposit.refundable ?? deposit.amount) : 0;
  const refunded = refund && !!deposit && refundable > 0;
  tenants.update(t.id, {
    status: 'Suspended',
    suspensionReason: 'canceled',
    trialEndsAt: null,
    ...(refunded
      ? {
          trialDeposit: {
            ...deposit,
            amount: refundable, // what the refund gives back (the unused remainder)
            refundable: 0,
            status: 'refunded' as const,
            refundedAt: new Date().toISOString(),
            refundRequestedAt: new Date().toISOString(),
          },
        }
      : {}),
  });
  // Laravel Money::format: "$1", "$1.50".
  const amount = refundable % 100 ? (refundable / 100).toFixed(2) : String(refundable / 100);
  // Laravel names the issued credit note (number from invoice_sequences.credit_note) in the audit line.
  const note = `CN-${String(Date.now()).slice(-6)}`;
  const outcome = !refund
    ? ' (trial deposit kept)'
    : refunded
      ? ` and refunded the trial deposit ($${amount}, ${note})`
      : ' (no trial deposit to refund)';
  recordAudit(`Ended ${t.name}'s trial${outcome}`, 'Billing', t.id);
}

/**
 * Console Create school's promo pre-check (PromoRules::check messages): 403 on `promo_code` without billing.manage,
 * 422 on `promo_code` when the code can't apply to a new school on `plan`. Returns the code to redeem.
 */
function checkProvisionPromo(code: string, plan: Plan) {
  const staffer = authorize();
  if (!permissionsOf(staffer).includes('billing.manage'))
    throw new HttpError(403, 'You need the Manage billing permission to apply a promo code.', {
      promoCode: ['You need the Manage billing permission to apply a promo code.'],
    });
  const row = promoCodes.where((p) => p.code === code && !p.deactivatedAt)[0];
  if (!row) throw invalid({ promoCode: 'This promo code isn’t valid.' });
  const status = statusOf(row);
  if (status === 'paused') throw invalid({ promoCode: 'This promo code is paused.' });
  if (status === 'scheduled') throw invalid({ promoCode: 'This promo code isn’t active yet.' });
  if (status === 'expired') throw invalid({ promoCode: 'This promo code has expired.' });
  if (row.plans.length && !row.plans.includes(plan))
    throw invalid({ promoCode: `This code is only for the ${row.plans.join(' and ')} plan.` });
  // A console-created school starts on the annual cycle.
  if (row.cycle === 'monthly') throw invalid({ promoCode: 'This code is only for monthly billing.' });
  return row;
}

/** The unavailable capability that hides a module for every school (Go availability.BlockingCapability), or null. */
function blockingCapability(moduleId: string): string | null {
  const off = unavailableCapabilities();
  return CAPABILITIES.find((c) => off.includes(c.key) && c.modules?.includes(moduleId))?.key ?? null;
}

/** The drawer's modules: a module an unavailable capability blocks is off whatever the plan or an override says. */
function drawerModules(t: TenantRow): TenantModule[] {
  return tenantModules(t).map((m) => {
    const availabilityKey = blockingCapability(m.id);
    return { ...m, enabled: m.enabled && !availabilityKey, platformOff: !!availabilityKey, availabilityKey };
  });
}

/** The image pipeline's progress, derived from the school's size (the backfill a third of the way through). */
function mockImages(students: number): TenantDetail['images'] {
  const total = Math.max(12, Math.round(students * 0.1));
  const converted = Math.round(total * 0.35);
  return { converted, total, bytes: converted * 400_000 };
}

function toDetail(t: TenantRow, viewer: StaffRow): TenantDetail {
  const limits = effectiveLimits(t);
  const defaults = planLimits(t.plan);
  const platformFlags = new Map(flags.all().map((f) => [f.id, f.enabled]));
  const bills = invoices.where((v) => v.tenantId === t.id).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  return {
    ...toTenant(t, viewer),
    region: t.region,
    regionRequest: t.regionRequest ?? null,
    notes: t.notes,
    storageUsedGb: Math.max(2, Math.round(t.students * 0.04)),
    images: mockImages(t.students),
    seatsUsed: Math.min(1 + (t.name.length % 5), limits.staffSeats || 99),
    healthScore: tenantHealthScore(t),
    // Laravel TenantQuota::limitsOf: the key is a snake_case *value* (`storage_gb`), never camelised by the client.
    limits: LIMIT_KEYS.map((key) => ({
      key: LIMIT_WIRE_KEYS[key],
      value: limits[key],
      planDefault: defaults[key],
      overridden: t.limitOverrides[key] != null,
    })),
    modules: drawerModules(t),
    extensions: EXTENSIONS.filter((e) => ['ai', 'app', 'drm', 'scorm', 'exam'].includes(e.key)).map((e) => {
      // An extension whose capability is unavailable is not billed: a paying school is paused (docs/api/tenants.md).
      const off = unavailableCapabilities();
      const available = !CAPABILITIES.some((c) => off.includes(c.key) && c.extensions?.includes(e.key));
      return {
        key: e.key,
        name: e.name,
        price: extensionPrice(e),
        state: t.compedExtensions.includes(e.key) ? 'comped' : t.paidExtensions.includes(e.key) ? 'paying' : 'none',
        available,
        unavailableReason: available ? null : 'Not available on Coursiva right now — not billed',
      };
    }),
    flags: FEATURE_FLAGS.filter((f) => TENANT_OVERRIDABLE_FLAGS.includes(f.key)).map((f) => ({
      key: f.key,
      name: f.name,
      enabled: t.flagOverrides[f.key] ?? platformFlags.get(f.key) ?? false,
      overridden: t.flagOverrides[f.key] != null,
    })),
    invoices: bills.length
      ? bills.map((v) => ({ id: v.id, issuedAt: v.issuedAt, amount: v.amount, status: v.status }))
      : [1, 2, 3].map((m) => ({
          id: `${t.id}-h${m}`,
          issuedAt: new Date(Date.now() - m * 30 * DAY).toISOString(),
          amount: t.monthlyPrice,
          status: 'Paid' as const,
        })),
    trial: trialOf(t),
    checkoutFrozenAt: t.checkoutFrozenAt ?? null,
    // `refundable`: a held deposit's scenario value (default all of it), 0 otherwise (Laravel TrialDeposit::summary).
    trialDeposit: t.trialDeposit
      ? { ...t.trialDeposit, refundable: t.trialDeposit.status === 'held' ? (t.trialDeposit.refundable ?? t.trialDeposit.amount) : 0 }
      : null,
    timeline: [
      t.status === 'Past due'
        ? { at: ago({ d: 4 }), text: 'Payment failed · retry 2 of 4 scheduled' }
        : { at: ago({ d: 4 }), text: `Invoice paid · $${t.monthlyPrice}` },
      { at: t.lastActiveAt, text: `Owner signed in (${t.ownerName})` },
      { at: ago({ d: 26 }), text: 'Published a new course' },
      { at: t.createdAt, text: 'Tenant created' },
    ],
  };
}

const SEGMENTS: Record<TenantSegment, (t: TenantRow, viewer: StaffRow) => boolean> = {
  all: () => true,
  watchlist: (t, v) => v.watchlist.includes(t.id),
  at_risk: (t) => tenantHealth(t).health === 'At risk',
  trials_ending: (t) => t.status === 'Trial' && !!t.trialEndsAt && new Date(t.trialEndsAt).getTime() - Date.now() <= 7 * DAY,
  past_due: (t) => t.status === 'Past due',
  dormant: (t) => isDormant(t),
  top_mrr: (t) => tenantMrr(t) >= 899,
};

/** Applies GET /tenants filters: segment, plan, status, search, sort. */
function filtered(request: Request, viewer: StaffRow) {
  const q = query(request);
  const segment = (q.get('segment') ?? 'all') as TenantSegment;
  const plan = q.get('plan');
  const status = q.get('status');
  let rows = tenants.all().filter((t) => (SEGMENTS[segment] ?? SEGMENTS.all)(t, viewer));
  if (plan) rows = rows.filter((t) => t.plan === plan);
  if (status) rows = rows.filter((t) => t.status === status);
  if (q.search) rows = rows.filter((t) => [t.name, t.ownerName, t.ownerEmail, t.domain].some((s) => s.toLowerCase().includes(q.search)));
  return sortRows(rows, q.sort, {
    name: (t) => t.name,
    students: (t) => t.students,
    mrr: (t) => tenantMrr(t),
    created_at: (t) => t.createdAt,
    last_active_at: (t) => t.lastActiveAt,
  });
}

// ---------- Payments policy (docs/api/tenants.md → Payments policy) ----------
interface PolicyRow {
  connect: PaymentPolicy;
  ownKeys: PaymentPolicy;
  reason: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}
/** Overrides by tenant id (a school without a row follows the platform default). A mock table: resetDb() reseeds it. */
const policies = singleton<Record<string, PolicyRow>>('tenantPaymentPolicies', () => ({
  // Own keys allowed for this school, and it already charges on them.
  tn_nordic: {
    connect: 'inherit',
    ownKeys: 'allow',
    reason: 'Pilot school for own Stripe keys',
    updatedAt: ago({ d: 9 }),
    updatedBy: 'st_sam',
  },
  // Connect revoked, but the school still charges on it (active mode stays until it switches).
  tn_bloom: {
    connect: 'deny',
    ownKeys: 'inherit',
    reason: 'Chargeback pattern under review',
    updatedAt: ago({ d: 2 }),
    updatedBy: 'st_sam',
  },
}));
/** Schools that charge on their own keys (the rest charge on Connect, trials on neither). */
const OWN_KEYS_ACCOUNTS: Record<string, NonNullable<TenantPaymentPolicy['ownKeysAccount']>> = {
  tn_nordic: { accountIdMasked: 'acct_…Q7xK', keyLast4: '4f2a', status: 'active', connectedAt: ago({ d: 8 }) },
};
/** Seeded blockers, so the drawer shows the "can't switch yet" state for one school. */
const BLOCKERS: Record<string, TenantPaymentPolicy['switchBlockers']> = {
  tn_amplify: { paymentPlans: 2, memberships: 1, disputes: 0, pendingPayments: 0 },
};
const NO_BLOCKERS = { paymentPlans: 0, memberships: 0, disputes: 0, pendingPayments: 0 };

function paymentPolicy(t: TenantRow): TenantPaymentPolicy {
  const row = policies.get()[t.id] ?? { connect: 'inherit', ownKeys: 'inherit', reason: null, updatedAt: null, updatedBy: null };
  const def = paymentModes.get();
  const allowed = (policy: PaymentPolicy, byDefault: boolean) => (policy === 'inherit' ? byDefault : policy === 'allow');
  const account = OWN_KEYS_ACCOUNTS[t.id] ?? null;
  return {
    ...row,
    effective: { connect: allowed(row.connect, def.connect), ownKeys: allowed(row.ownKeys, def.ownKeys) },
    sources: { connect: row.connect === 'inherit' ? 'default' : 'override', ownKeys: row.ownKeys === 'inherit' ? 'default' : 'override' },
    activeMode: account ? 'own_keys' : t.status === 'Trial' ? null : 'connect',
    ownKeysAccount: account,
    switchBlockers: BLOCKERS[t.id] ?? NO_BLOCKERS,
  };
}

function findTenant(tenantId: string | readonly string[] | undefined) {
  const t = typeof tenantId === 'string' ? tenants.find(tenantId) : undefined;
  if (!t) throw notFound('Tenant');
  return t;
}
const ownerNameFrom = (email: string) =>
  email
    .split('@')[0]!
    .replace(/[._-]+/g, ' ')
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase());
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

type Params = { id: string };

/** Single-purpose tenant actions (POST /tenants/{id}/{action}); each is its own route in the API. */
const TENANT_ACTIONS = [
  'suspend',
  'reactivate',
  'extend-trial',
  'export',
  'purge',
  'revoke-sessions',
  'reset-password',
  'reissue-ssl',
] as const;
type TenantActionName = (typeof TENANT_ACTIONS)[number];

/** Default and bounds of `POST /tenants/{id}/extend-trial` → `days`. */
export const TRIAL_EXTENSION_DAYS = 14;

function runTenantAction(action: TenantActionName, t: TenantRow, body: Record<string, unknown> = {}) {
  const set = (status: TenantStatus, text: string, perm: Parameters<typeof authorize>[0]) => {
    authorize(perm);
    tenants.update(t.id, { status, suspensionReason: status === 'Suspended' ? 'staff' : null });
    recordAudit(text, 'Tenants', t.id);
  };
  switch (action) {
    case 'suspend':
      if (t.status === 'Suspended') throw invalid({ status: `${t.name} is already suspended.` });
      set('Suspended', `Suspended ${t.name}`, 'tenants.suspend');
      break;
    case 'reactivate':
      set(t.trialEndsAt && new Date(t.trialEndsAt).getTime() > Date.now() ? 'Trial' : 'Active', `Reactivated ${t.name}`, 'tenants.suspend');
      break;
    case 'extend-trial': {
      authorize('tenants.manage');
      // Laravel TenantDirectoryController::extendTrial: `days` sometimes|integer|between:1,90.
      const days = body.days ?? TRIAL_EXTENSION_DAYS;
      if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 90)
        throw invalid({ days: 'Extend the trial by 1 to 90 days.' });
      const paused = t.status === 'Suspended' && t.suspensionReason === PAUSED_FOR_CARD;
      if (t.status !== 'Trial' && !paused) throw invalid({ trial: `${t.name} is not on a trial.` });
      // A paused school gets a new trial of `days` from now and reopens; a running trial is pushed back.
      const base = !paused && t.trialEndsAt ? new Date(t.trialEndsAt).getTime() : Date.now();
      tenants.update(t.id, {
        trialEndsAt: new Date(base + days * DAY).toISOString(),
        ...(paused ? { status: 'Trial' as const, suspensionReason: null } : {}),
      });
      recordAudit(`Extended ${t.name}'s trial by ${days} days`, 'Billing', t.id);
      break;
    }
    case 'export':
      authorize('tenants.manage');
      recordAudit(`Queued full data export for ${t.name}`, 'Security', t.id);
      break;
    case 'purge':
      authorize('tenants.purge');
      requireRecentPassword();
      recordAudit(`Scheduled data purge for ${t.name} (30-day grace period)`, 'Security', t.id);
      break;
    case 'revoke-sessions':
      authorize('tenants.manage');
      recordAudit(`Revoked all sessions for ${t.name}`, 'Security', t.id);
      break;
    case 'reset-password':
      authorize('tenants.manage');
      recordAudit(`Sent password reset to the owner of ${t.name}`, 'Security', t.id);
      break;
    case 'reissue-ssl':
      // The primary custom address only (409 when the primary is the platform subdomain).
      authorize('tenants.manage');
      if (t.domain.endsWith(`.${platformSettings.get().primaryDomain}`))
        throw new HttpError(409, 'Verify the domain’s DNS before issuing a certificate.', undefined, 'conflict');
      recordAudit(`Reissued SSL certificate for ${t.domain}`, 'Security', t.id);
      break;
  }
}

export const handlers = [
  http.get(
    route('/tenants/summary'),
    handle(() => {
      const viewer = authorize('tenants.view');
      const all = tenants.all();
      const paying = all.filter((t) => tenantMrr(t) > 0);
      const mrr = paying.reduce((s, t) => s + tenantMrr(t), 0);
      const risk = all.filter((t) => tenantHealth(t).health === 'At risk');
      const segments = (Object.keys(SEGMENTS) as TenantSegment[]).map((segment) => ({
        segment,
        count: all.filter((t) => SEGMENTS[segment](t, viewer)).length,
      }));
      return ok({
        total: all.length,
        active: all.filter((t) => t.status === 'Active').length,
        trials: all.filter((t) => t.status === 'Trial').length,
        mrr,
        arpa: paying.length ? Math.round(mrr / paying.length) : 0,
        atRisk: risk.length,
        atRiskMrr: risk.reduce((s, t) => s + tenantMrr(t), 0),
        learners: all.reduce((s, t) => s + t.students, 0),
        segments,
      });
    }),
  ),

  http.get(
    route('/tenants'),
    handle(({ request }) => {
      const viewer = authorize('tenants.view');
      // `ids` (comma-separated, at most 100 read): only those tenants — pickers resolve saved selections off their page.
      const rawIds = query(request).get('ids');
      if (rawIds && (rawIds.length > 3400 || !/^[A-Za-z0-9_]+(,[A-Za-z0-9_]+)*$/.test(rawIds)))
        throw invalid({ ids: 'The ids format is invalid.' });
      const ids = rawIds ? rawIds.split(',').slice(0, 100) : null;
      return paginate(
        filtered(request, viewer)
          .filter((t) => !ids || ids.includes(t.id))
          .map((t) => toTenant(t, viewer)),
        request,
      );
    }),
  ),

  // CSV export of the filtered directory (same filters as GET /tenants, no pagination).
  http.get(
    route('/tenants/export'),
    handle(({ request }) => {
      const viewer = authorize('tenants.view');
      // `ids` (comma-separated): only the rows selected in the directory (bulk bar → Export CSV).
      const ids = query(request).get('ids')?.split(',').filter(Boolean);
      const rows = filtered(request, viewer)
        .filter((t) => !ids || ids.includes(t.id))
        .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)); // Laravel: name, id
      const esc = (v: string | number | null) => {
        const s = String(v ?? '');
        // Spreadsheet formula injection: neutralise a leading = + - @ (Laravel does the same).
        return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
      };
      // Laravel TenantDirectoryController::export columns.
      const header = ['id', 'name', 'domain', 'owner_name', 'owner_email', 'plan', 'status', 'students', 'mrr', 'health'];
      const csv = [
        [...header, 'health_reason', 'utilization', 'stage', 'created_at', 'last_active_at'].join(','),
        ...rows.map((row) => {
          const t = toTenant(row, viewer);
          return [
            t.id,
            t.name,
            t.domain,
            t.ownerName,
            t.ownerEmail,
            t.plan,
            t.status,
            t.students,
            t.mrr,
            t.health,
            t.healthReason,
            t.utilization,
            t.stage,
            t.createdAt,
            t.lastActiveAt,
          ]
            .map(esc)
            .join(',');
        }),
      ].join('\n');
      recordAudit(`Exported ${rows.length} tenants to CSV`, 'Tenants');
      return new HttpResponse(csv, {
        headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="tenants.csv"' },
      });
    }),
  ),

  http.post(
    route('/tenants'),
    handle(async ({ request }) => {
      authorize('tenants.manage');
      const body = await readBody<Omit<ProvisionTenantInput, 'plan'> & { plan?: unknown }>(request);
      // Laravel accepts the plan case-insensitively (`growth` or `Growth`).
      const plan = PLANS.find((p) => typeof body.plan === 'string' && p.toLowerCase() === body.plan.trim().toLowerCase());
      const name = (body.name ?? '').trim();
      const email = (body.ownerEmail ?? '').trim().toLowerCase();
      const errors: Record<string, string> = {};
      if (name.length < 2) errors.name = 'The school name must be at least 2 characters.';
      else if (tenants.where((t) => t.name.toLowerCase() === name.toLowerCase()).length)
        errors.name = 'A tenant with this name already exists.';
      if (!isEmail(email)) errors.ownerEmail = 'The owner email must be a valid email address.';
      if (!plan) errors.plan = 'The selected plan is invalid.';
      // Laravel TenantRules: `timezone` is optional and must be an IANA zone.
      if (body.timezone != null && (typeof body.timezone !== 'string' || !isTimezone(body.timezone)))
        errors.timezone = 'The timezone field must be a valid timezone.';
      if (!plan || Object.keys(errors).length) throw invalid(errors);
      // Promo code (Laravel TenantRules::checkPromo + Task 15): applying one needs billing.manage too (403 on
      // promo_code); it is pre-checked like the checkout's (422 promo_code) and redeemed once the school exists.
      const promoCode = typeof body.promoCode === 'string' ? body.promoCode.trim().toUpperCase() : '';
      const promo = promoCode ? checkProvisionPromo(promoCode, plan) : null;
      // Laravel TenantRules::slugFrom: hyphenated, at most 40 characters.
      const base = slug(name).slice(0, 40).replace(/-+$/g, '') || 'school';
      const domain = `${base}.${platformSettings.get().primaryDomain}`;
      if (tenants.where((t) => t.domain === domain).length) throw invalid({ name: 'That subdomain is taken — try a different name.' });
      const now = new Date();
      const { trialDays } = platformSettings.get();
      const row: TenantRow = {
        id: id('tn'),
        name,
        domain,
        ownerName: ownerNameFrom(email),
        ownerEmail: email,
        plan,
        monthlyPrice: pricing.get().prices[plan],
        students: 0,
        // trial_days 0 = no free trial: the first period is invoiced at once. A console-created school has no card
        // yet, so that charge can't be taken: Past due, and dunning follows (retries, then suspension `billing`).
        status: trialDays > 0 ? 'Trial' : 'Past due',
        createdAt: now.toISOString(),
        lastActiveAt: now.toISOString(),
        trialEndsAt: trialDays > 0 ? new Date(now.getTime() + trialDays * DAY).toISOString() : null,
        region: 'EU',
        notes: null,
        limitOverrides: {},
        entitlementOverrides: {},
        flagOverrides: {},
        compedExtensions: [],
        paidExtensions: [],
      };
      tenants.insert(row);
      if (trialDays === 0)
        invoices.insert({
          id: id('in'),
          number: `CV-${row.id.slice(3, 11).toUpperCase()}`,
          tenantId: row.id,
          plan,
          amount: row.monthlyPrice,
          issuedAt: now.toISOString(),
          status: 'Past due',
          attempts: 1,
          nextRetryAt: new Date(now.getTime() + DAY).toISOString(),
          dunningPaused: false,
        });
      recordAudit(`Provisioned tenant "${name}" on ${plan}`, 'Tenants', row.id);
      if (!promo) return ok(toTenant(row, authorize()), 201);
      promoCodes.update(promo.id, { redemptions: promo.redemptions + 1 });
      recordAudit(`Applied promo code ${promo.code} to ${name}`, 'Billing', row.id);
      return ok({ ...toTenant(row, authorize()), promo: { applied: true } }, 201);
    }),
  ),

  http.post(
    route('/tenants/bulk'),
    handle(async ({ request }) => {
      const { action, ids } = await readBody<{ action: BulkTenantAction; ids: string[] }>(request);
      // Like Laravel: full data exports need tenants.manage (same as the single-tenant export).
      const viewer = authorize(action === 'suspend' ? 'tenants.suspend' : action === 'export' ? 'tenants.manage' : 'tenants.view');
      // Like both backends: suspending up to 200 schools at once needs a recently confirmed password.
      if (action === 'suspend') requireRecentPassword();
      const rows = (ids ?? []).map((i) => tenants.find(i)).filter((t): t is TenantRow => !!t);
      if (!rows.length) throw invalid({ ids: 'Select at least one tenant.' });
      if (action === 'suspend') {
        rows.forEach((t) => tenants.update(t.id, { status: 'Suspended', suspensionReason: 'staff' }));
        recordAudit(`Suspended ${rows.length} tenants in bulk`, 'Tenants');
      } else if (action === 'watch') {
        staff.update(viewer.id, { watchlist: [...new Set([...viewer.watchlist, ...rows.map((t) => t.id)])] });
      } else {
        recordAudit(`Exported ${rows.length} tenants to CSV`, 'Tenants');
      }
      return ok({ affected: rows.length });
    }),
  ),

  http.post(
    route('/tenants/email'),
    handle(async ({ request }) => {
      authorize('tenants.manage');
      const body = await readBody<{ ids: string[]; subject: string; body: string }>(request);
      const errors: Record<string, string> = {};
      if (!body.subject?.trim()) errors.subject = 'Add a subject line.';
      if (!body.body?.trim()) errors.body = 'Write a message.';
      else if (body.body.length > 10_000) errors.body = 'Keep the message under 10,000 characters.';
      if (!body.ids?.length) errors.ids = 'Select at least one tenant.';
      if (Object.keys(errors).length) throw invalid(errors);
      recordAudit(`Emailed ${body.ids.length} tenant owner${body.ids.length > 1 ? 's' : ''}: "${body.subject.trim()}"`, 'Tenants');
      return ok({ sent: body.ids.length });
    }),
  ),

  http.get<Params>(
    route('/tenants/:id'),
    handle<Params>(({ params }) => ok(toDetail(findTenant(params.id), authorize('tenants.view')))),
  ),

  // The school's whole history, newest first (lifecycle + console audit entries); the detail's `timeline` is the newest 20.
  http.get<Params>(
    route('/tenants/:id/activity'),
    handle<Params>(({ request, params }) => {
      const viewer = authorize('tenants.view');
      const t = findTenant(params.id);
      const entries = [
        ...toDetail(t, viewer).timeline,
        ...audit
          .all()
          .filter((a) => a.tenantId === t.id)
          .map((a) => ({ at: a.createdAt, text: a.action })),
      ].sort((a, b) => b.at.localeCompare(a.at));
      return paginate(entries, request);
    }),
  ),

  http.patch<Params>(
    route('/tenants/:id'),
    handle<Params>(async ({ request, params }) => {
      const viewer = authorize('tenants.manage');
      const t = findTenant(params.id);
      const body = await readBody<TenantUpdate>(request);
      if (body.plan !== undefined) {
        if (!PLANS.includes(body.plan)) throw invalid({ plan: 'The selected plan is invalid.' });
        if (body.plan !== t.plan) {
          recordAudit(`Moved ${t.name} from ${t.plan} to ${body.plan}`, 'Tenants', t.id);
          tenants.update(t.id, { plan: body.plan, monthlyPrice: pricing.get().prices[body.plan] });
        }
      }
      if (body.region !== undefined) {
        if (!REGIONS.includes(body.region)) throw invalid({ region: 'The selected region is invalid.' });
        if (body.region !== t.region) {
          recordAudit(`Scheduled data-residency move for ${t.name}: ${t.region} → ${body.region}`, 'Security', t.id);
          // Laravel: a request (`region_request`), not a field edit — `region` changes only once the data is migrated.
          tenants.update(t.id, {
            regionRequest: { region: body.region, requestedAt: new Date().toISOString(), requestedBy: 'Coursiva staff' },
          });
        }
      }
      if (body.notes !== undefined) {
        const notes = body.notes?.trim() || null;
        if (notes && notes.length > 2000) throw invalid({ notes: 'Notes may not be longer than 2,000 characters.' });
        tenants.update(t.id, { notes });
      }
      return ok(toDetail(t, viewer));
    }),
  ),

  http.put<Params>(
    route('/tenants/:id/limits'),
    handle<Params>(async ({ request, params }) => {
      const viewer = authorize('tenants.manage');
      const t = findTenant(params.id);
      const { limits } = await readBody<{ limits: Partial<Record<LimitKey, number | null>> }>(request);
      const errors: Record<string, string> = {};
      const next = { ...t.limitOverrides };
      for (const [key, value] of Object.entries(limits ?? {}) as [LimitKey, number | null][]) {
        if (!LIMIT_KEYS.includes(key)) continue;
        if (value === null) {
          Reflect.deleteProperty(next, key);
          continue;
        }
        if (!Number.isInteger(value) || value < 0) errors[`limits.${key}`] = 'Must be a whole number, 0 or more (0 = unlimited).';
        else next[key] = value;
      }
      if (Object.keys(errors).length) throw invalid(errors);
      tenants.update(t.id, { limitOverrides: next });
      recordAudit(`Updated limits for ${t.name}`, 'Tenants', t.id);
      return ok(toDetail(t, viewer));
    }),
  ),

  http.put<{ id: string; moduleId: string }>(
    route('/tenants/:id/modules/:moduleId'),
    handle<{ id: string; moduleId: string }>(async ({ request, params }) => {
      const viewer = authorize('tenants.manage');
      const t = findTenant(params.id);
      const mod = tenantModules(t).find((m) => m.id === params.moduleId);
      if (!mod) throw notFound('Module');
      const { enabled } = await readBody<{ enabled: boolean | null }>(request);
      const next = { ...t.entitlementOverrides };
      const reset = enabled === null || enabled === mod.planDefault;
      if (reset) Reflect.deleteProperty(next, mod.id);
      else next[mod.id] = enabled;
      // Audited only when the stored override changes, as what staff did relative to the plan (not the effective state).
      if (next[mod.id] !== t.entitlementOverrides[mod.id]) {
        tenants.update(t.id, { entitlementOverrides: next });
        const text = reset
          ? `Reset ${mod.label} to the plan default for ${t.name}`
          : `${enabled ? 'Granted' : 'Revoked'} ${mod.label} for ${t.name}`;
        const blocked = blockingCapability(mod.id) ? ' (still off for every school — Availability)' : '';
        recordAudit(`${text}${blocked}`, 'Tenants', t.id);
      }
      return ok(toDetail(t, viewer));
    }),
  ),

  http.delete<Params>(
    route('/tenants/:id/modules'),
    handle<Params>(({ params }) => {
      const viewer = authorize('tenants.manage');
      const t = findTenant(params.id);
      tenants.update(t.id, { entitlementOverrides: {} });
      recordAudit(`Reset module access for ${t.name} to the ${t.plan} plan`, 'Tenants', t.id);
      return ok(toDetail(t, viewer));
    }),
  ),

  http.put<{ id: string; key: string }>(
    route('/tenants/:id/flags/:key'),
    handle<{ id: string; key: string }>(async ({ request, params }) => {
      const viewer = authorize('flags.manage');
      const t = findTenant(params.id);
      if (!TENANT_OVERRIDABLE_FLAGS.includes(params.key)) throw notFound('Flag');
      const { enabled } = await readBody<{ enabled: unknown }>(request);
      tenants.update(t.id, { flagOverrides: { ...t.flagOverrides, [params.key]: enabled === true } });
      const name = FEATURE_FLAGS.find((f) => f.key === params.key)?.name ?? params.key;
      recordAudit(`${enabled ? 'Enabled' : 'Disabled'} "${name}" for ${t.name}`, 'Flags', t.id);
      return ok(toDetail(t, viewer));
    }),
  ),

  http.post<{ id: string; key: string }>(
    route('/tenants/:id/extensions/:key/comp'),
    handle<{ id: string; key: string }>(({ params }) => {
      const viewer = authorize('billing.manage');
      const t = findTenant(params.id);
      const ext = EXTENSIONS.find((e) => e.key === params.key);
      if (!ext) throw notFound('Extension');
      tenants.update(t.id, { compedExtensions: [...new Set([...t.compedExtensions, ext.key])] });
      recordAudit(`Comped ${ext.name} for ${t.name}`, 'Billing', t.id);
      return ok(toDetail(t, viewer));
    }),
  ),

  http.delete<{ id: string; key: string }>(
    route('/tenants/:id/extensions/:key/comp'),
    handle<{ id: string; key: string }>(({ params }) => {
      const viewer = authorize('billing.manage');
      const t = findTenant(params.id);
      const ext = EXTENSIONS.find((e) => e.key === params.key);
      tenants.update(t.id, { compedExtensions: t.compedExtensions.filter((k) => k !== params.key) });
      recordAudit(`Revoked ${ext?.name ?? params.key} comp for ${t.name}`, 'Billing', t.id);
      return ok(toDetail(t, viewer));
    }),
  ),

  http.get<Params>(
    route('/tenants/:id/payment-policy'),
    handle<Params>(({ params }) => {
      authorize('tenants.view');
      return ok(paymentPolicy(findTenant(params.id)));
    }),
  ),

  http.put<Params>(
    route('/tenants/:id/payment-policy'),
    handle<Params>(async ({ request, params }) => {
      const viewer = authorize('billing.manage');
      requireRecentPassword();
      const t = findTenant(params.id);
      const body = await readBody<Partial<TenantPaymentPolicyInput>>(request);
      const errors: Record<string, string> = {};
      const valid = (v: unknown): v is PaymentPolicy => (PAYMENT_POLICIES as readonly unknown[]).includes(v);
      if (!valid(body.connect)) errors.connect = 'Choose inherit, allow or deny.';
      if (!valid(body.ownKeys)) errors.ownKeys = 'Choose inherit, allow or deny.';
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      if (reason.length < 10 || reason.length > 500) errors.reason = 'Give a reason of 10 to 500 characters.';
      if (Object.keys(errors).length || !valid(body.connect) || !valid(body.ownKeys)) throw invalid(errors);
      const prev = paymentPolicy(t);
      policies.patch({
        [t.id]: { connect: body.connect, ownKeys: body.ownKeys, reason, updatedAt: new Date().toISOString(), updatedBy: viewer.id },
      });
      recordAudit(
        `Changed how ${t.name} takes payments: Connect ${prev.connect} → ${body.connect}, own keys ${prev.ownKeys} → ${body.ownKeys}. Reason: ${reason}`,
        'Billing',
        t.id,
      );
      return ok(paymentPolicy(t));
    }),
  ),

  // Lifts the abuse queue's "Freeze checkout" (Laravel GovernanceController::unfreezeCheckout). Not frozen = no-op.
  http.delete<Params>(
    route('/governance/tenants/:id/checkout-freeze'),
    handle<Params>(({ params }) => {
      const viewer = authorize('governance.manage');
      const t = findTenant(params.id);
      if (t.checkoutFrozenAt) {
        tenants.update(t.id, { checkoutFrozenAt: null });
        recordAudit(`Unfroze checkout for ${t.name} — new card payments allowed again`, 'Security', t.id);
      }
      return ok(toDetail(tenants.find(t.id)!, viewer));
    }),
  ),

  http.post<Params>(
    route('/tenants/:id/watch'),
    handle<Params>(({ params }) => {
      const viewer = authorize('tenants.view');
      const t = findTenant(params.id);
      staff.update(viewer.id, { watchlist: [...new Set([...viewer.watchlist, t.id])] });
      return ok(toDetail(t, staff.find(viewer.id)!));
    }),
  ),

  http.delete<Params>(
    route('/tenants/:id/watch'),
    handle<Params>(({ params }) => {
      const viewer = authorize('tenants.view');
      const t = findTenant(params.id);
      staff.update(viewer.id, { watchlist: viewer.watchlist.filter((x) => x !== t.id) });
      return ok(toDetail(t, staff.find(viewer.id)!));
    }),
  ),

  http.post<Params>(
    route('/tenants/:id/transfer-ownership'),
    handle<Params>(async ({ request, params }) => {
      const viewer = authorize('tenants.manage');
      const t = findTenant(params.id);
      const { email } = await readBody<{ email: string }>(request);
      const e = (email ?? '').trim().toLowerCase();
      if (!isEmail(e)) throw invalid({ email: 'Enter the new owner’s email address.' });
      if (e === t.ownerEmail) throw invalid({ email: 'That person already owns this tenant.' });
      recordAudit(`Started ownership transfer of ${t.name} to ${e}`, 'Security', t.id);
      tenants.update(t.id, { ownerEmail: e, ownerName: ownerNameFrom(e) });
      return ok(toDetail(t, viewer));
    }),
  ),

  http.post<Params>(
    route('/tenants/:id/impersonate'),
    handle<Params>(async ({ request, params }) => {
      authorize('tenants.impersonate');
      requireRecentPassword();
      const t = findTenant(params.id);
      const { reason: raw } = await readBody<{ reason?: unknown }>(request);
      const reason = typeof raw === 'string' ? raw.trim() : '';
      const { impersonationRequiresReason, impersonationMaxMinutes } = platformSettings.get();
      if ((reason === '' && impersonationRequiresReason) || (reason !== '' && (reason.length < 5 || reason.length > 300)))
        throw invalid({ reason: 'Give a reason for signing in as this tenant (5–300 characters).' });
      recordAudit(`Signed in as owner of ${t.name} (read-only)${reason ? ` — reason: ${reason}` : ''}`, 'Security', t.id);
      return ok({
        tenantId: t.id,
        // Laravel: `{coursiva.urls.tenant_admin}/auth/handoff?token=…` (single-use, short-lived handoff token).
        url: `https://app.example.com/auth/handoff?token=${id('hof')}`,
        expiresAt: new Date(Date.now() + impersonationMaxMinutes * 60_000).toISOString(),
      });
    }),
  ),

  http.post<Params>(
    route('/tenants/:id/end-trial'),
    handle<Params>(async ({ params, request }) => {
      const t = findTenant(params.id);
      const body: { refundTrialDeposit?: unknown } = await readBody<{ refundTrialDeposit?: unknown }>(request).catch(() => ({}));
      endTrial(t, body.refundTrialDeposit);
      return ok(toDetail(tenants.find(t.id)!, authorize()));
    }),
  ),

  http.post<Params>(
    route('/tenants/:id/trial-end'),
    handle<Params>(async ({ params, request }) => {
      const t = findTenant(params.id);
      const body: { endsAt?: unknown } = await readBody<{ endsAt?: unknown }>(request).catch(() => ({}));
      changeTrialEnd(t, body.endsAt);
      return ok(toDetail(tenants.find(t.id)!, authorize()));
    }),
  ),

  // Single-purpose actions: one explicit route each (mirrors the documented API).
  ...TENANT_ACTIONS.map((action) =>
    http.post<Params>(
      route(`/tenants/:id/${action}`),
      handle<Params>(async ({ params, request }) => {
        const t = findTenant(params.id);
        runTenantAction(action, t, action === 'extend-trial' ? await readBody<Record<string, unknown>>(request).catch(() => ({})) : {});
        return ok(toDetail(t, authorize()));
      }),
    ),
  ),
];
