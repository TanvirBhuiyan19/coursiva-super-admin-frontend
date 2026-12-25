import { PLANS } from '@/lib/domain';
import {
  arrayOf,
  defineSpec,
  file,
  noContent,
  paginated,
  pagedResource,
  ref,
  resource,
  type EndpointDef,
  type ParamDef,
} from '@/openapi/dsl';
import { creditNoteEndpoints } from './creditNotes.openapi';
import { PROMO_STATUSES } from './types';

const invoiceId: Record<string, ParamDef> = { id: { type: 'string', description: 'Invoice id, e.g. `in_20260818`.' } };
const pastDue = { params: { id: 'in_20260818' } };
const promoId: Record<string, ParamDef> = { id: { type: 'string', description: 'Promo code id, e.g. `pc_launch30`.' } };
const batchId: Record<string, ParamDef> = { id: { type: 'string', description: 'Batch id, e.g. `pmb_partners`.' } };
const promoCounts = {
  type: 'object',
  required: ['counts'],
  properties: {
    counts: arrayOf({
      type: 'object',
      required: ['status', 'count'],
      properties: { status: ref('PromoStatus'), count: { type: 'integer' } },
    }),
  },
};

/** POST /billing/invoices/{id}/{action} — past-due invoice actions returning the updated invoice. */
const invoiceAction = (path: string, summary: string, audit: string, description: string): EndpointDef => ({
  method: 'POST',
  path: `/billing/invoices/{id}/${path}`,
  summary,
  description,
  auth: 'billing.manage',
  path_params: invoiceId,
  response: resource(ref('Invoice')),
  errors: [404, 422],
  audit: { text: audit, category: 'Billing' },
  example: pastDue,
});

export const spec = defineSpec({
  tag: 'Billing',
  description: 'Revenue, invoices and dunning, usage overages, plans & pricing, and promo codes.',
  endpoints: [
    // ---------- Revenue ----------
    {
      method: 'GET',
      path: '/billing/revenue',
      summary: 'MRR/ARR, last month’s movement, churn reasons and payouts',
      auth: 'billing.view',
      response: resource(ref('RevenueSummary')),
    },
    {
      method: 'GET',
      path: '/billing/invoices',
      summary: 'List invoices, newest first',
      auth: 'billing.view',
      query: {
        page: { type: 'integer', description: 'Page number (1-based).' },
        per_page: { type: 'integer', description: 'Items per page (max 100, default 25).' },
        status: {
          type: 'string',
          enum: ['Paid', 'Past due', 'Waived', 'Credited'],
          description: '`Credited`: any paid invoice with an issued credit note.',
        },
        focus: { type: 'string', description: 'Invoice id; when `page` is omitted, returns the page containing it.' },
        tenant: { type: 'string', description: 'Tenant id: only that school’s invoices (the tenant drawer’s “View all invoices”).' },
      },
      response: paginated(ref('Invoice')),
      example: { query: { focus: 'in_20260728', per_page: 2 } },
    },
    {
      method: 'GET',
      path: '/billing/dunning',
      summary: 'Past-due invoices and the retry policy',
      description:
        'Oldest failure first. `items` is one page (`page`, `per_page`, max 100, default 25); `meta` is the standard pagination meta.',
      auth: 'billing.view',
      query: {
        page: { type: 'integer', description: 'Page number (1-based).' },
        per_page: { type: 'integer', description: 'Items per page (max 100, default 25).' },
      },
      response: pagedResource(ref('DunningQueue')),
      example: { query: { per_page: 5 } },
    },
    invoiceAction(
      'retry',
      'Retry a failed charge',
      'Retried failed charge for {tenant} — ${amount} collected',
      'Marks the invoice Paid; the tenant leaves Past due once it has no past-due invoices left. 422 unless the invoice is Past due, or when a merchant of record (`provider`) bills it.',
    ),
    invoiceAction(
      'waive',
      'Waive a past-due invoice',
      'Waived ${amount} invoice {number} for {tenant}',
      'Marks the invoice Waived; the tenant leaves Past due once it has no past-due invoices left. 422 unless the invoice is Past due, or when a merchant of record (`provider`) bills it.',
    ),
    ...creditNoteEndpoints,
    {
      method: 'PUT',
      path: '/billing/invoices/{id}/dunning',
      summary: 'Pause or resume dunning retries',
      description:
        '422 unless the invoice is Past due, or when a merchant of record (`provider`) bills it — it retries on its own schedule. No audit entry when the state is unchanged.',
      auth: 'billing.manage',
      path_params: invoiceId,
      body: { type: 'object', required: ['paused'], properties: { paused: { type: 'boolean' } } },
      response: resource(ref('Invoice')),
      errors: [404],
      audit: { text: 'Paused/Resumed dunning for {tenant} ({number})', category: 'Billing' },
      example: { ...pastDue, body: { paused: true } },
    },
    {
      method: 'GET',
      path: '/billing/overages',
      summary: 'Usage overages for the current metering period',
      description:
        'Largest first. `items` is one page (`page`, `per_page`, max 100, default 25); `unbilled_total` covers the whole month; `meta` is the standard pagination meta.',
      auth: 'billing.view',
      query: {
        page: { type: 'integer', description: 'Page number (1-based).' },
        per_page: { type: 'integer', description: 'Items per page (max 100, default 25).' },
      },
      response: pagedResource(ref('OverageList')),
      example: { query: { per_page: 5 } },
    },
    {
      method: 'POST',
      path: '/billing/overages/{id}/bill',
      summary: 'Add an overage to the tenant’s next invoice',
      description: 'For a Paddle school the overage becomes a one-off charge on its next Paddle renewal.',
      auth: 'billing.manage',
      path_params: { id: { type: 'string', description: 'Overage id, e.g. `ov_1`.' } },
      response: resource(ref('Overage')),
      errors: [404, 409, 422],
      audit: { text: 'Added ${amount} {meter} overage to {tenant}’s next invoice', category: 'Billing' },
      example: { params: { id: 'ov_1' } },
    },

    // ---------- Plans & pricing ----------
    {
      method: 'GET',
      path: '/billing/pricing',
      summary: 'Plans, prices, add-ons and plan features',
      auth: 'billing.view',
      response: resource(ref('PricingConfig')),
    },
    {
      method: 'PUT',
      path: '/billing/pricing',
      summary: 'Update prices, annual discount, monthly billing, trial length and add-on prices',
      description:
        'All keys optional. `monthly_billing` (boolean, default true): offer monthly billing next to yearly (yearly is always the first, ' +
        'preselected option); off = every plan is billed yearly and schools already on monthly keep it until they switch. `rollout`: `new_signups` (default — existing tenants keep their locked-in price) or `migrate_all` ' +
        '(every tenant on a changed plan moves to the new price). One audit entry per actual change.',
      auth: 'billing.manage',
      body: ref('PricingUpdateInput'),
      response: resource(ref('PricingUpdateResult')),
      audit: {
        text:
          'Changed {plan} plan price from ${a} to ${b} (new signups only | migrated {n} tenants) · ' +
          'Changed annual billing discount from {a}% to {b}% · Changed {add-on} add-on price from ${a} to ${b}/mo · ' +
          'Changed free trial length from {a} to {b} days · Turned monthly billing on | off',
        category: 'Billing',
      },
      example: {
        body: {
          prices: [{ plan: 'Growth', price: 449 }],
          annual_discount_pct: 20,
          monthly_billing: true,
          trial_days: 21,
          addons: [{ key: 'seat', price: 9 }],
          rollout: 'migrate_all',
        },
      },
    },
    {
      method: 'PUT',
      path: '/billing/plan-features/{key}/plans/{plan}',
      summary: 'Include or remove a feature from a plan',
      auth: 'billing.manage',
      path_params: {
        key: { type: 'string', description: 'Plan feature key, e.g. `sso`.' },
        plan: { type: 'string', enum: PLANS },
      },
      body: { type: 'object', required: ['included'], properties: { included: { type: 'boolean' } } },
      response: resource(ref('PricingConfig')),
      errors: [404],
      audit: { text: 'Included {feature} in the {plan} plan · Removed {feature} from the {plan} plan', category: 'Billing' },
      example: { params: { key: 'sso', plan: 'Growth' }, body: { included: true } },
    },

    // ---------- Promo codes ----------
    {
      method: 'GET',
      path: '/billing/promos',
      summary: 'Promo codes by status, newest first',
      description:
        'One status tab (default `active`; others 422). Status is derived: archived > paused > scheduled (before `starts_at`) > expired (past `expires_at` or `max_redemptions` reached) > active. Batch codes are left out unless `batch` is given. `meta.counts` gives every status tab’s count over the same search and batch.',
      auth: 'billing.view',
      query: {
        status: { type: 'string', enum: PROMO_STATUSES, description: 'Status tab (default active).' },
        search: { type: 'string', description: 'Code or note contains.' },
        batch: { type: 'string', description: 'A batch id: lists its codes.' },
        page: { type: 'integer', description: 'Page number (1-based).' },
        per_page: { type: 'integer', description: 'Items per page (max 100, default 25).' },
      },
      response: paginated(ref('PromoCode'), promoCounts),
      example: { query: { per_page: 5 } },
    },
    {
      method: 'POST',
      path: '/billing/promos',
      summary: 'Create a promo code',
      description:
        'Exactly one of `percent_off` (1–100) / `amount_off` (dollars, 1–1,000,000, per billed month; once for `Once`). The code (3–20 letters or digits) is trimmed and upper-cased; unique among codes not archived (422 `code`: “That code already exists.”).',
      auth: 'billing.manage',
      body: ref('PromoInput'),
      response: resource(ref('PromoCode'), 201),
      audit: { text: 'Created promo code {code} ({summary})', category: 'Billing' },
      example: { body: { code: 'SPRING25', percent_off: 25, duration: '3 months', plans: ['Growth'], cycle: 'annual' } },
    },
    {
      method: 'GET',
      path: '/billing/promos/{id}',
      summary: 'A promo code with what its redemptions have discounted',
      auth: 'billing.view',
      path_params: promoId,
      response: resource(ref('PromoCode')),
      errors: [404],
      example: { params: { id: 'pc_launch30' } },
    },
    {
      method: 'PATCH',
      path: '/billing/promos/{id}',
      summary: 'Edit a promo code',
      description:
        'Only the keys sent change. Note, expiry and limit any time (the limit never below the redemptions so far); `starts_at` only while scheduled; the discount terms (type, value, duration, plans, cycle, new schools only) only until the first redemption — then 422 with `reason: terms_locked`. 404 when archived.',
      auth: 'billing.manage',
      path_params: promoId,
      body: ref('PromoPatch'),
      response: resource(ref('PromoCode')),
      errors: [404],
      audit: { text: 'Updated promo code {code} ({changed fields})', category: 'Billing' },
      example: { params: { id: 'pc_launch30' }, body: { note: 'Partners only', expires_at: '2099-01-01T00:00:00Z' } },
    },
    {
      method: 'DELETE',
      path: '/billing/promos/{id}',
      summary: 'Archive a promo code',
      description:
        'Final. Schools already discounted keep their discount; the code string can be reused by a new code. 404 when already archived.',
      auth: 'billing.manage',
      path_params: promoId,
      response: noContent(),
      errors: [404],
      audit: { text: 'Deactivated promo code {code}', category: 'Billing' },
      example: { params: { id: 'pc_fresh10' } },
    },
    {
      method: 'POST',
      path: '/billing/promos/{id}/pause',
      summary: 'Pause a promo code',
      description: 'No new redemptions; running discounts continue. 409 when already paused.',
      auth: 'billing.manage',
      path_params: promoId,
      response: resource(ref('PromoCode')),
      errors: [404, 409],
      audit: { text: 'Paused promo code {code}', category: 'Billing' },
      example: { params: { id: 'pc_annual15' } },
    },
    {
      method: 'POST',
      path: '/billing/promos/{id}/resume',
      summary: 'Resume a paused promo code',
      description: '409 when not paused.',
      auth: 'billing.manage',
      path_params: promoId,
      response: resource(ref('PromoCode')),
      errors: [404, 409],
      audit: { text: 'Resumed promo code {code}', category: 'Billing' },
      example: { params: { id: 'pc_winback50' } },
    },
    {
      method: 'GET',
      path: '/billing/promos/{id}/redemptions',
      summary: 'Schools that redeemed a code, newest first',
      auth: 'billing.view',
      path_params: promoId,
      query: {
        page: { type: 'integer', description: 'Page number (1-based).' },
        per_page: { type: 'integer', description: 'Items per page (max 100, default 25).' },
      },
      response: paginated(ref('PromoRedemption')),
      errors: [404],
      example: { params: { id: 'pc_launch30' } },
    },
    {
      method: 'GET',
      path: '/billing/promo-batches',
      summary: 'Batches of single-use codes, newest first',
      auth: 'billing.view',
      query: {
        page: { type: 'integer', description: 'Page number (1-based).' },
        per_page: { type: 'integer', description: 'Items per page (max 100, default 25).' },
      },
      response: paginated(ref('PromoBatch')),
    },
    {
      method: 'POST',
      path: '/billing/promo-batches',
      summary: 'Generate single-use codes',
      description:
        '`count` (1–500) unique codes: the optional prefix (≤ 12 letters or digits, upper-cased) + 8 crypto-random characters without 0/O/1/I/L, each redeemable once (`max_redemptions` is ignored). The same terms as a code.',
      auth: 'billing.manage',
      body: ref('PromoBatchInput'),
      response: resource(ref('PromoBatch'), 201),
      audit: { text: 'Created {count} single-use promo codes ({summary})', category: 'Billing' },
      example: { body: { prefix: 'event', count: 3, percent_off: 20, duration: 'Once' } },
    },
    {
      method: 'GET',
      path: '/billing/promo-batches/{id}',
      summary: 'A batch',
      description: 'Its codes: `GET /billing/promos?batch={id}`.',
      auth: 'billing.view',
      path_params: batchId,
      response: resource(ref('PromoBatch')),
      errors: [404],
      example: { params: { id: 'pmb_partners' } },
    },
    {
      method: 'GET',
      path: '/billing/promo-batches/{id}/export',
      summary: 'Export a batch as CSV',
      description: 'Columns `code,status,redeemed_by,redeemed_at`; cells formula-guarded. Audited.',
      auth: 'billing.view',
      path_params: batchId,
      response: file('text/csv', 'promo-codes.csv'),
      errors: [404],
      audit: { text: 'Exported a batch of {count} promo codes', category: 'Billing' },
      example: { params: { id: 'pmb_partners' } },
    },
    {
      method: 'POST',
      path: '/billing/promo-batches/{id}/pause',
      summary: 'Pause a batch and its codes',
      description: '409 when already paused.',
      auth: 'billing.manage',
      path_params: batchId,
      response: resource(ref('PromoBatch')),
      errors: [404, 409],
      audit: { text: 'Paused a batch of {count} promo codes', category: 'Billing' },
      example: { params: { id: 'pmb_partners' } },
    },
    {
      method: 'POST',
      path: '/billing/promo-batches/{id}/resume',
      summary: 'Resume a paused batch',
      description: '409 when not paused.',
      auth: 'billing.manage',
      path_params: batchId,
      response: resource(ref('PromoBatch')),
      errors: [404, 409],
      audit: { text: 'Resumed a batch of {count} promo codes', category: 'Billing' },
      example: { params: { id: 'pmb_partners' }, skip: 'The seeded batch is not paused (409).' },
    },
    {
      method: 'DELETE',
      path: '/billing/promo-batches/{id}',
      summary: 'Archive a batch and its codes',
      description: 'Final. Redemptions keep their discount.',
      auth: 'billing.manage',
      path_params: batchId,
      response: noContent(),
      errors: [404],
      audit: { text: 'Deactivated a batch of {count} promo codes', category: 'Billing' },
      example: { params: { id: 'pmb_partners' } },
    },
  ],
});
