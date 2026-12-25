// Mock of the console promotions API (Go internal/modules/billing/promos.go, Laravel PromoCodesController +
// PromoBatchesController): codes with derived status, terms locked after the first redemption, redemption history and
// batches of single-use codes with a CSV export.
import { http, HttpResponse } from 'msw';
import { PLANS, type Plan } from '@/lib/domain';
import { tenants } from '@/mocks/collections';
import { ago, collection, fromNow, id } from '@/mocks/db';
import {
  authorize,
  handle,
  HttpError,
  invalid,
  noContent,
  notFound,
  ok,
  paginate,
  query,
  readBody,
  recordAudit,
  route,
} from '@/mocks/http';
import {
  PROMO_CYCLES,
  PROMO_DURATIONS,
  PROMO_STATUSES,
  type PromoBatch,
  type PromoCode,
  type PromoCycle,
  type PromoDuration,
  type PromoRedemption,
  type PromoSource,
  type PromoStatus,
} from '../types';

// ---------- Tables ----------
export interface PromoRow {
  id: string;
  code: string;
  percentOff: number | null;
  amountOff: number | null;
  duration: PromoDuration;
  startsAt: string | null;
  expiresAt: string | null;
  maxRedemptions: number | null;
  redemptions: number;
  plans: Plan[];
  cycle: PromoCycle | null;
  newSchoolsOnly: boolean;
  note: string | null;
  pausedAt: string | null;
  deactivatedAt: string | null;
  batchId: string | null;
  createdAt: string;
  updatedAt: string | null;
}

interface RedemptionRow {
  id: string;
  promoCodeId: string;
  tenantId: string;
  redeemedAt: string;
  plan: Plan | null;
  cycle: PromoCycle | null;
  source: PromoSource;
  discountGiven: number;
  active: boolean;
}

export interface PromoBatchRow {
  id: string;
  prefix: string | null;
  count: number;
  note: string | null;
  pausedAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
}

const code = (row: Partial<PromoRow> & Pick<PromoRow, 'id' | 'code' | 'duration' | 'createdAt'>): PromoRow => ({
  percentOff: null,
  amountOff: null,
  startsAt: null,
  expiresAt: null,
  maxRedemptions: null,
  redemptions: 0,
  plans: [],
  cycle: null,
  newSchoolsOnly: false,
  note: null,
  pausedAt: null,
  deactivatedAt: null,
  batchId: null,
  updatedAt: null,
  ...row,
});

const PARTNER_CODES = ['PARTNERK7M2QX9B', 'PARTNER4HTW8NZC', 'PARTNERR3DPV6YA', 'PARTNERJ9CE2MUF', 'PARTNER8XQB5SGH'];

export const promoCodes = collection<PromoRow>('promoCodesV2', () => [
  code({
    id: 'pc_launch30',
    code: 'LAUNCH30',
    percentOff: 30,
    duration: '3 months',
    redemptions: 3,
    note: 'Launch campaign',
    createdAt: ago({ d: 40 }),
  }),
  code({
    id: 'pc_annual15',
    code: 'ANNUAL15',
    percentOff: 15,
    duration: '12 months',
    redemptions: 2,
    cycle: 'annual',
    createdAt: ago({ d: 25 }),
  }),
  code({
    id: 'pc_fresh10',
    code: 'FRESH10',
    percentOff: 10,
    duration: 'Forever',
    plans: ['Launch'],
    newSchoolsOnly: true,
    maxRedemptions: 100,
    createdAt: ago({ d: 3 }),
  }),
  code({
    id: 'pc_winback50',
    code: 'WINBACK50',
    percentOff: 50,
    duration: '2 months',
    redemptions: 1,
    pausedAt: ago({ d: 2 }),
    createdAt: ago({ d: 12 }),
  }),
  code({
    id: 'pc_spring20',
    code: 'SPRING20',
    amountOff: 20,
    duration: '3 months',
    startsAt: fromNow({ d: 10 }),
    createdAt: ago({ d: 1 }),
  }),
  code({
    id: 'pc_summer25',
    code: 'SUMMER25',
    percentOff: 25,
    duration: 'Once',
    redemptions: 1,
    expiresAt: ago({ d: 5 }),
    note: 'Summer sale',
    createdAt: ago({ d: 60 }),
  }),
  code({ id: 'pc_old40', code: 'OLD40', percentOff: 40, duration: '1 month', deactivatedAt: ago({ d: 30 }), createdAt: ago({ d: 90 }) }),
  ...PARTNER_CODES.map((c, i) =>
    code({
      id: `pc_partner${String(i + 1)}`,
      code: c,
      amountOff: 50,
      duration: 'Once',
      maxRedemptions: 1,
      redemptions: i === 0 ? 1 : 0,
      batchId: 'pmb_partners',
      createdAt: ago({ d: 20 }),
    }),
  ),
]);

const R = (
  promoCodeId: string,
  tenantId: string,
  days: number,
  plan: Plan,
  cycle: PromoCycle,
  source: PromoSource,
  discountGiven: number,
  active: boolean,
): RedemptionRow => ({
  id: `${promoCodeId}_${tenantId}`,
  promoCodeId,
  tenantId,
  redeemedAt: ago({ d: days }),
  plan,
  cycle,
  source,
  discountGiven,
  active,
});

export const promoRedemptions = collection<RedemptionRow>('promoRedemptions', () => [
  R('pc_launch30', 'tn_amplify', 35, 'Growth', 'monthly', 'signup', 239.4, true),
  R('pc_launch30', 'tn_atlas', 20, 'Growth', 'monthly', 'dashboard', 119.7, true),
  R('pc_launch30', 'tn_kodo', 8, 'Launch', 'monthly', 'console', 29.7, true),
  R('pc_annual15', 'tn_nordic', 22, 'Scale', 'annual', 'dashboard', 1798.2, true),
  R('pc_annual15', 'tn_peak', 10, 'Scale', 'annual', 'signup', 0, true),
  R('pc_winback50', 'tn_silva', 11, 'Launch', 'monthly', 'dashboard', 49.5, true),
  R('pc_summer25', 'tn_devpath', 55, 'Scale', 'monthly', 'signup', 249.75, false),
  R('pc_partner1', 'tn_ledger', 15, 'Growth', 'monthly', 'signup', 50, false),
]);

export const promoBatches = collection<PromoBatchRow>('promoBatches', () => [
  {
    id: 'pmb_partners',
    prefix: 'PARTNER',
    count: 5,
    note: 'Agency partners',
    pausedAt: null,
    deactivatedAt: null,
    createdAt: ago({ d: 20 }),
  },
]);

// ---------- Rules (promos.StatusOf / Terms / Summary) ----------
const isPast = (iso: string | null, now: number) => iso != null && new Date(iso).getTime() <= now;

export function statusOf(p: PromoRow, now = Date.now()): PromoStatus {
  if (p.deactivatedAt) return 'archived';
  if (p.pausedAt) return 'paused';
  if (p.startsAt && new Date(p.startsAt).getTime() > now) return 'scheduled';
  if (isPast(p.expiresAt, now) || (p.maxRedemptions != null && p.redemptions >= p.maxRedemptions)) return 'expired';
  return 'active';
}

/** "$20", "$1,250.50" (money.Cents.Format). */
function dollars(n: number) {
  const cents = Math.round(n * 100);
  const whole = Math.floor(cents / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `$${whole}${cents % 100 ? `.${String(cents % 100).padStart(2, '0')}` : ''}`;
}

type Terms = Pick<PromoRow, 'percentOff' | 'amountOff' | 'duration'>;
function terms(p: Terms) {
  if (p.amountOff != null) return p.duration === 'Once' ? `${dollars(p.amountOff)} off once` : `${dollars(p.amountOff)} off / month`;
  return p.percentOff != null ? `${String(p.percentOff)}% off` : '';
}
export function summaryOf(p: Terms) {
  const t = terms(p);
  if (p.duration === 'Once') return p.amountOff != null ? t : `${t} once`;
  if (p.duration === 'Forever') return `${t} forever`;
  return `${t} for ${p.duration}`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function toPromo(p: PromoRow): PromoCode {
  const reds = promoRedemptions.where((r) => r.promoCodeId === p.id);
  return {
    id: p.id,
    code: p.code,
    discountType: p.amountOff != null ? 'amount' : 'percent',
    percentOff: p.percentOff,
    amountOff: p.amountOff,
    duration: p.duration,
    summary: summaryOf(p),
    startsAt: p.startsAt,
    expiresAt: p.expiresAt,
    maxRedemptions: p.maxRedemptions,
    redemptions: p.redemptions,
    plans: PLANS.filter((pl) => p.plans.includes(pl)),
    cycle: p.cycle,
    newSchoolsOnly: p.newSchoolsOnly,
    note: p.note,
    status: statusOf(p),
    batchId: p.batchId,
    discountGiven: round2(reds.reduce((s, r) => s + r.discountGiven, 0)),
    activeDiscounts: reds.filter((r) => r.active).length,
    termsLocked: p.redemptions > 0,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

function toBatch(b: PromoBatchRow): PromoBatch {
  const codes = promoCodes.where((p) => p.batchId === b.id).sort((x, y) => x.id.localeCompare(y.id));
  const sample = codes[0];
  let status: PromoBatch['status'] = b.deactivatedAt ? 'archived' : b.pausedAt ? 'paused' : 'active';
  if (status === 'active' && sample && isPast(sample.expiresAt, Date.now())) status = 'expired';
  const ids = new Set(codes.map((c) => c.id));
  return {
    id: b.id,
    prefix: b.prefix,
    count: b.count,
    used: codes.reduce((s, c) => s + c.redemptions, 0),
    summary: sample ? summaryOf(sample) : '',
    note: b.note,
    status,
    expiresAt: sample?.expiresAt ?? null,
    discountGiven: round2(promoRedemptions.where((r) => ids.has(r.promoCodeId)).reduce((s, r) => s + r.discountGiven, 0)),
    createdAt: b.createdAt,
  };
}

const newestFirst = <T extends { createdAt: string; id: string }>(a: T, b: T) =>
  b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

// ---------- Input (parsePromoTerms / checkTerms) ----------
const TERM_KEYS = ['percentOff', 'amountOff', 'duration', 'plans', 'cycle', 'newSchoolsOnly'] as const;
type Body = Record<string, unknown>;
interface ParsedTerms {
  percentOff: number | null;
  amountOff: number | null;
  duration: PromoDuration | '';
  startsAt: string | null;
  expiresAt: string | null;
  maxRedemptions: number | null;
  plans: Plan[];
  cycle: PromoCycle | null;
  newSchoolsOnly: boolean;
  note: string | null;
}

const isWhole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v));

function parseTerms(body: Body, errors: Record<string, string>): ParsedTerms {
  const t: ParsedTerms = {
    percentOff: null,
    amountOff: null,
    duration: '',
    startsAt: null,
    expiresAt: null,
    maxRedemptions: null,
    plans: [],
    cycle: null,
    newSchoolsOnly: false,
    note: null,
  };
  const has = (k: string) => k in body && body[k] !== null;
  if (has('percentOff')) {
    if (isWhole(body.percentOff, 1, 100)) t.percentOff = body.percentOff;
    else errors.percentOff = 'Enter a whole percent from 1 to 100.';
  }
  if (has('amountOff')) {
    const a = body.amountOff;
    if (typeof a === 'number' && Number.isFinite(a) && a >= 1 && a <= 1_000_000) t.amountOff = round2(a);
    else errors.amountOff = 'Enter an amount from $1 to $1,000,000.';
  }
  if ('duration' in body) {
    if (PROMO_DURATIONS.includes(body.duration as PromoDuration)) t.duration = body.duration as PromoDuration;
    else errors.duration = 'The selected duration is invalid.';
  }
  for (const k of ['startsAt', 'expiresAt'] as const) {
    if (!has(k)) continue;
    const v = body[k];
    if (isDate(v)) t[k] = new Date(v).toISOString();
    else errors[k] = 'Enter a valid date and time.';
  }
  if (has('maxRedemptions')) {
    if (isWhole(body.maxRedemptions, 1, 1_000_000)) t.maxRedemptions = body.maxRedemptions;
    else errors.maxRedemptions = 'Enter a whole number from 1 to 1,000,000.';
  }
  if (has('plans')) {
    const v = body.plans;
    if (Array.isArray(v) && v.every((p) => PLANS.includes(p as Plan))) t.plans = v as Plan[];
    else errors.plans = 'The selected plans are invalid.';
  }
  if (has('cycle')) {
    if (PROMO_CYCLES.includes(body.cycle as PromoCycle)) t.cycle = body.cycle as PromoCycle;
    else errors.cycle = 'The selected billing cycle is invalid.';
  }
  if ('newSchoolsOnly' in body) {
    if (typeof body.newSchoolsOnly === 'boolean') t.newSchoolsOnly = body.newSchoolsOnly;
    else errors.newSchoolsOnly = 'The new schools only field must be true or false.';
  }
  if (has('note')) {
    if (typeof body.note !== 'string') errors.note = 'The note must be text.';
    else if (body.note.trim().length > 500) errors.note = 'The note must not be greater than 500 characters.';
    else t.note = body.note.trim() || null;
  }
  return t;
}

function checkTerms(
  t: Pick<ParsedTerms, 'percentOff' | 'amountOff' | 'duration' | 'startsAt' | 'expiresAt'>,
  errors: Record<string, string>,
) {
  if (t.percentOff == null && t.amountOff == null && !errors.percentOff && !errors.amountOff)
    errors.percentOff = 'Enter a percent off or an amount off.';
  else if (t.percentOff != null && t.amountOff != null) errors.amountOff = 'Use a percent off or an amount off, not both.';
  if (!t.duration && !errors.duration) errors.duration = 'The duration field is required.';
  if (t.startsAt && t.expiresAt && new Date(t.expiresAt) <= new Date(t.startsAt)) errors.expiresAt = 'The expiry must be after the start.';
}

const liveCodeExists = (c: string) => promoCodes.where((p) => p.code === c && !p.deactivatedAt).length > 0;

function findPromo(pid: string | readonly string[] | undefined) {
  const p = typeof pid === 'string' ? promoCodes.find(pid) : undefined;
  if (!p) throw notFound('Promo code');
  return p;
}
function findBatch(bid: string | readonly string[] | undefined) {
  const b = typeof bid === 'string' ? promoBatches.find(bid) : undefined;
  if (!b) throw new HttpError(404, 'Batch not found.');
  return b;
}

/** Batch codes: no 0/O, 1/I/L. */
const BATCH_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function randomSuffix() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => BATCH_ALPHABET[b % BATCH_ALPHABET.length]).join('');
}

const csvCell = (v: string) => {
  const guarded = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
};

type Params = { id: string };
const now = () => new Date().toISOString();

export const handlers = [
  // ---------- Codes ----------
  http.get(
    route('/billing/promos'),
    handle(({ request }) => {
      authorize('billing.view');
      const q = query(request);
      const batch = q.get('batch');
      const scoped = promoCodes
        .where((p) => (batch ? p.batchId === batch : p.batchId === null))
        .filter((p) => !q.search || p.code.toLowerCase().includes(q.search) || (p.note ?? '').toLowerCase().includes(q.search));
      const status = (q.get('status') ?? 'active') as PromoStatus;
      if (!PROMO_STATUSES.includes(status)) throw invalid({ status: 'The selected status is invalid.' });
      const t = Date.now();
      const counts = PROMO_STATUSES.map((s) => ({ status: s, count: scoped.filter((p) => statusOf(p, t) === s).length }));
      const rows = scoped
        .filter((p) => statusOf(p, t) === status)
        .sort(newestFirst)
        .map(toPromo);
      return paginate(rows, request, { counts });
    }),
  ),

  http.post(
    route('/billing/promos'),
    handle(async ({ request }) => {
      authorize('billing.manage');
      const body = await readBody<Body>(request);
      const errors: Record<string, string> = {};
      const raw = typeof body.code === 'string' ? body.code.trim() : '';
      if (!raw) errors.code = 'The code field is required.';
      else if (!/^[A-Za-z0-9]{3,20}$/.test(raw)) errors.code = 'Use 3–20 letters or digits.';
      const t = parseTerms(body, errors);
      checkTerms(t, errors);
      if (Object.keys(errors).length) throw invalid(errors);
      const c = raw.toUpperCase();
      if (liveCodeExists(c)) throw invalid({ code: 'That code already exists.' });
      const row: PromoRow = {
        ...code({ id: id('pc'), code: c, duration: t.duration as PromoDuration, createdAt: now() }),
        ...t,
        duration: t.duration as PromoDuration,
        updatedAt: now(),
      };
      promoCodes.insert(row);
      recordAudit(`Created promo code ${c} (${summaryOf(row)})`, 'Billing');
      return ok(toPromo(row), 201);
    }),
  ),

  http.get<Params>(
    route('/billing/promos/:id'),
    handle<Params>(({ params }) => {
      authorize('billing.view');
      return ok(toPromo(findPromo(params.id)));
    }),
  ),

  http.patch<Params>(
    route('/billing/promos/:id'),
    handle<Params>(async ({ request, params }) => {
      authorize('billing.manage');
      const body = await readBody<Body>(request);
      delete body.code;
      const errors: Record<string, string> = {};
      const input = parseTerms(body, errors);
      if (Object.keys(errors).length) throw invalid(errors);
      const cur = findPromo(params.id);
      if (cur.deactivatedAt) throw notFound('Promo code');
      const changed: string[] = [];
      for (const k of TERM_KEYS) {
        if (!(k in body)) continue;
        if (cur.redemptions > 0)
          throw new HttpError(
            422,
            'This code has been redeemed, so its discount can’t change. Duplicate it to offer different terms.',
            { [k]: ['This code has been redeemed, so its discount can’t change. Duplicate it to offer different terms.'] },
            undefined,
            { reason: 'terms_locked' },
          );
        changed.push(k);
      }
      const next: PromoRow = { ...cur };
      if ('percentOff' in body || 'amountOff' in body) {
        if ('percentOff' in body) next.percentOff = input.percentOff;
        if ('amountOff' in body) next.amountOff = input.amountOff;
        if ('percentOff' in body && !('amountOff' in body) && input.percentOff != null) next.amountOff = null;
        if ('amountOff' in body && !('percentOff' in body) && input.amountOff != null) next.percentOff = null;
      }
      if ('duration' in body && input.duration) next.duration = input.duration;
      if ('plans' in body) next.plans = input.plans;
      if ('cycle' in body) next.cycle = input.cycle;
      if ('newSchoolsOnly' in body) next.newSchoolsOnly = input.newSchoolsOnly;
      if ('startsAt' in body) {
        if (statusOf(cur) !== 'scheduled' && (cur.startsAt != null || input.startsAt != null))
          throw invalid({ startsAt: 'The start can only change before the code starts.' });
        next.startsAt = input.startsAt;
        changed.push('startsAt');
      }
      if ('expiresAt' in body) {
        next.expiresAt = input.expiresAt;
        changed.push('expiresAt');
      }
      if ('maxRedemptions' in body) {
        if (input.maxRedemptions != null && input.maxRedemptions < cur.redemptions)
          throw invalid({ maxRedemptions: `The limit can’t be below the ${String(cur.redemptions)} redemptions so far.` });
        next.maxRedemptions = input.maxRedemptions;
        changed.push('maxRedemptions');
      }
      if ('note' in body) {
        next.note = input.note;
        changed.push('note');
      }
      const check: Record<string, string> = {};
      checkTerms(next, check);
      if (Object.keys(check).length) throw invalid(check);
      if (changed.length) {
        promoCodes.update(cur.id, { ...next, updatedAt: now() });
        const words = changed.map((k) => k.replace(/([A-Z])/g, ' $1').toLowerCase());
        recordAudit(`Updated promo code ${cur.code} (${words.join(', ')})`, 'Billing');
      }
      return ok(toPromo(promoCodes.find(cur.id)!));
    }),
  ),

  ...(['pause', 'resume'] as const).map((action) =>
    http.post<Params>(
      route(`/billing/promos/:id/${action}`),
      handle<Params>(({ params }) => {
        authorize('billing.manage');
        const p = findPromo(params.id);
        if (p.deactivatedAt) throw notFound('Promo code');
        if (action === 'pause') {
          if (p.pausedAt) throw new HttpError(409, 'This code is already paused.');
          promoCodes.update(p.id, { pausedAt: now(), updatedAt: now() });
          recordAudit(`Paused promo code ${p.code}`, 'Billing');
        } else {
          if (!p.pausedAt) throw new HttpError(409, 'This code isn’t paused.');
          promoCodes.update(p.id, { pausedAt: null, updatedAt: now() });
          recordAudit(`Resumed promo code ${p.code}`, 'Billing');
        }
        return ok(toPromo(promoCodes.find(p.id)!));
      }),
    ),
  ),

  http.delete<Params>(
    route('/billing/promos/:id'),
    handle<Params>(({ params }) => {
      authorize('billing.manage');
      const p = findPromo(params.id);
      if (p.deactivatedAt) throw notFound('Promo code');
      promoCodes.update(p.id, { deactivatedAt: now(), updatedAt: now() });
      recordAudit(`Deactivated promo code ${p.code}`, 'Billing');
      return noContent();
    }),
  ),

  http.get<Params>(
    route('/billing/promos/:id/redemptions'),
    handle<Params>(({ request, params }) => {
      authorize('billing.view');
      const p = findPromo(params.id);
      const rows: PromoRedemption[] = promoRedemptions
        .where((r) => r.promoCodeId === p.id)
        .sort((a, b) => b.redeemedAt.localeCompare(a.redeemedAt) || b.tenantId.localeCompare(a.tenantId))
        .map((r) => ({
          tenantId: r.tenantId,
          tenantName: tenants.find(r.tenantId)?.name ?? '',
          redeemedAt: r.redeemedAt,
          plan: r.plan,
          cycle: r.cycle,
          source: r.source,
          discountGiven: r.discountGiven,
          active: r.active,
        }));
      return paginate(rows, request);
    }),
  ),

  // ---------- Batches ----------
  http.get(
    route('/billing/promo-batches'),
    handle(({ request }) => {
      authorize('billing.view');
      return paginate(promoBatches.all().sort(newestFirst).map(toBatch), request);
    }),
  ),

  http.post(
    route('/billing/promo-batches'),
    handle(async ({ request }) => {
      authorize('billing.manage');
      const body = await readBody<Body>(request);
      const errors: Record<string, string> = {};
      let prefix = '';
      if (body.prefix != null) {
        prefix = typeof body.prefix === 'string' ? body.prefix.trim() : '';
        if (typeof body.prefix !== 'string' || (prefix && !/^[A-Za-z0-9]{1,12}$/.test(prefix)))
          errors.prefix = 'Use up to 12 letters or digits.';
      }
      prefix = prefix.toUpperCase();
      if (!('count' in body)) errors.count = 'The count field is required.';
      else if (!isWhole(body.count, 1, 500)) errors.count = 'Enter a whole number from 1 to 500.';
      delete body.maxRedemptions; // every batch code is single-use
      const t = parseTerms(body, errors);
      checkTerms(t, errors);
      if (Object.keys(errors).length) throw invalid(errors);
      const count = body.count as number;
      const batch: PromoBatchRow = {
        id: id('pmb'),
        prefix: prefix || null,
        count,
        note: t.note,
        pausedAt: null,
        deactivatedAt: null,
        createdAt: now(),
      };
      promoBatches.insert(batch);
      const made = new Set<string>();
      while (made.size < count) {
        const c = prefix + randomSuffix();
        if (made.has(c) || liveCodeExists(c)) continue; // collided: draw again
        made.add(c);
        promoCodes.insert({
          ...code({ id: id('pc'), code: c, duration: t.duration as PromoDuration, createdAt: batch.createdAt }),
          ...t,
          duration: t.duration as PromoDuration,
          note: null,
          maxRedemptions: 1,
          batchId: batch.id,
        });
      }
      recordAudit(
        `Created ${String(count)} single-use promo codes (${summaryOf({ ...t, duration: t.duration as PromoDuration })})`,
        'Billing',
      );
      return ok(toBatch(batch), 201);
    }),
  ),

  http.get<Params>(
    route('/billing/promo-batches/:id/export'),
    handle<Params>(({ params }) => {
      authorize('billing.view');
      const b = findBatch(params.id);
      const lines = [['code', 'status', 'redeemed_by', 'redeemed_at'].join(',')];
      for (const p of promoCodes.where((c) => c.batchId === b.id).sort((x, y) => x.code.localeCompare(y.code))) {
        const r = promoRedemptions.where((x) => x.promoCodeId === p.id)[0];
        lines.push([csvCell(p.code), statusOf(p), csvCell(r ? (tenants.find(r.tenantId)?.name ?? '') : ''), r?.redeemedAt ?? ''].join(','));
      }
      recordAudit(`Exported a batch of ${String(b.count)} promo codes`, 'Billing');
      return new HttpResponse(lines.join('\n') + '\n', {
        headers: {
          'Content-Type': 'text/csv; charset=UTF-8',
          'Content-Disposition': 'attachment; filename="promo-codes.csv"',
          'Cache-Control': 'no-store',
        },
      });
    }),
  ),

  http.get<Params>(
    route('/billing/promo-batches/:id'),
    handle<Params>(({ params }) => {
      authorize('billing.view');
      return ok(toBatch(findBatch(params.id)));
    }),
  ),

  ...(['pause', 'resume'] as const).map((action) =>
    http.post<Params>(
      route(`/billing/promo-batches/:id/${action}`),
      handle<Params>(({ params }) => {
        authorize('billing.manage');
        const b = findBatch(params.id);
        if (b.deactivatedAt) throw new HttpError(404, 'Batch not found.');
        if (action === 'pause' ? b.pausedAt : !b.pausedAt)
          throw new HttpError(409, action === 'pause' ? 'This batch is already paused.' : 'This batch isn’t paused.');
        const pausedAt = action === 'pause' ? now() : null;
        promoBatches.update(b.id, { pausedAt });
        promoCodes
          .where((p) => p.batchId === b.id && !p.deactivatedAt)
          .forEach((p) => promoCodes.update(p.id, { pausedAt, updatedAt: now() }));
        recordAudit(`${action === 'pause' ? 'Paused' : 'Resumed'} a batch of ${String(b.count)} promo codes`, 'Billing');
        return ok(toBatch(promoBatches.find(b.id)!));
      }),
    ),
  ),

  http.delete<Params>(
    route('/billing/promo-batches/:id'),
    handle<Params>(({ params }) => {
      authorize('billing.manage');
      const b = findBatch(params.id);
      if (b.deactivatedAt) throw new HttpError(404, 'Batch not found.');
      const at = now();
      promoBatches.update(b.id, { deactivatedAt: at });
      promoCodes
        .where((p) => p.batchId === b.id && !p.deactivatedAt)
        .forEach((p) => promoCodes.update(p.id, { deactivatedAt: at, updatedAt: at }));
      recordAudit(`Deactivated a batch of ${String(b.count)} promo codes`, 'Billing');
      return noContent();
    }),
  ),
];
