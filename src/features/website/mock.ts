// Mock implementation of /website/proof (what the Laravel WebsiteProofController will do).
// Facts are the platform setting `marketing.proof_facts`; entries are `marketing_proof_items`. Every write is audited
// (category Website); Laravel also revalidates the marketing site with the cache tag `m:proof`.
import { http } from 'msw';
import { tenants } from '@/mocks/collections';
import { ago, collection, id, singleton } from '@/mocks/db';
import { authorize, handle, invalid, noContent, notFound, ok, readBody, recordAudit, route } from '@/mocks/http';
import {
  CONSENT_KINDS,
  PROOF_KINDS,
  PROOF_LOCALES,
  PROOF_MAX_PER_KIND,
  RESULT_PERIODS,
  type NewProofItem,
  type ProofFacts,
  type ProofItem,
  type ProofItemUpdate,
  type ProofKind,
  type ProofOrder,
  type WebsiteProof,
} from './types';

// ---------- Seed (sample content: replace before launch) ----------
export const proofFacts = singleton<ProofFacts>('websiteProofFacts', () => ({
  foundedYear: 2022,
  teamSize: 24,
  countries: 31,
  uptimePct: 99.95,
  earnedTotal: null,
  showSchoolCount: true,
  rating: { value: 4.8, count: 126, sources: ['G2', 'Capterra'] },
}));

const blank = {
  quote: null,
  name: null,
  role: null,
  rating: null,
  platform: null,
  label: null,
  url: null,
  who: null,
  amount: null,
  period: null,
  summary: null,
} as const;

function seedItem(kind: ProofKind, position: number, fields: Partial<ProofItem>, days: number): ProofItem {
  const at = ago({ d: days });
  return {
    ...blank,
    id: `mpi_seed_${kind}${position}`,
    kind,
    locale: null,
    published: true,
    position,
    consentAt: kind === 'badge' ? null : at,
    createdAt: at,
    updatedAt: at,
    ...fields,
  };
}

export const proofItems = collection<ProofItem>('websiteProofItems', () => [
  seedItem(
    'testimonial',
    1,
    {
      quote: 'Sample quote: we moved our whole academy over in a weekend, and checkout just worked from day one.',
      name: 'Sample Customer A',
      role: 'Founder, Example Coaching',
      rating: 5,
    },
    40,
  ),
  seedItem(
    'testimonial',
    2,
    {
      quote: 'Sample quote: certificates and cohorts in one place saved our team hours every week.',
      name: 'Sample Customer B',
      role: 'Head of Training, Example Clinics',
      rating: null,
      published: false,
    },
    12,
  ),
  seedItem('badge', 1, { platform: 'G2', label: 'High Performer · 2026', url: 'https://www.g2.com/products/example/reviews' }, 30),
  seedItem(
    'badge',
    2,
    { platform: 'Capterra', label: 'Best Value · 2026', url: 'https://www.capterra.com/p/example/reviews/', published: false },
    20,
  ),
  seedItem('result', 1, { who: 'Orthodontics · UK', amount: 190000, period: 'year', summary: 'training dental teams' }, 25),
  seedItem('result', 2, { who: 'Language school · DE', amount: 42000, period: 'month', summary: 'selling cohort courses' }, 18),
  seedItem(
    'result',
    3,
    { who: 'Fitness coach · US', amount: 1200000, period: 'total', summary: 'coaching programmes', locale: 'en', published: false },
    6,
  ),
]);

// ---------- Rules ----------
const FIELDS: Record<ProofKind, readonly (keyof ProofItem)[]> = {
  testimonial: ['quote', 'name', 'role', 'rating'],
  badge: ['platform', 'label', 'url'],
  result: ['who', 'amount', 'period', 'summary'],
};
const ALL_FIELDS = new Set(Object.values(FIELDS).flat());

/** The live count of schools: every tenant that isn't suspended (deleted tenants aren't in the table). */
const liveSchools = () => tenants.where((t) => t.status !== 'Suspended').length;

const byPosition = (kind: ProofKind) => proofItems.where((i) => i.kind === kind).sort((a, b) => a.position - b.position);

function proof(): WebsiteProof {
  return {
    facts: proofFacts.get(),
    live: { schools: liveSchools() },
    testimonials: byPosition('testimonial'),
    badges: byPosition('badge'),
    results: byPosition('result'),
  };
}

/** The entry's name in audit text: name / platform / who. */
const titleOf = (i: ProofItem) => (i.kind === 'testimonial' ? i.name : i.kind === 'badge' ? i.platform : i.who) ?? i.id;

const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const decimals = (n: number) => (String(n).split('.')[1] ?? '').length;

type Errors = Record<string, string>;

/** Validates a string field (trimmed) of `min`–`max` characters; returns the trimmed value. */
function text(errors: Errors, field: string, value: unknown, min: number, max: number, label: string): string | undefined {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    errors[field] = `The ${label} is required.`;
    return undefined;
  }
  if (typeof value !== 'string') {
    errors[field] = `The ${label} must be text.`;
    return undefined;
  }
  const v = value.trim();
  if (v.length < min || v.length > max) errors[field] = `The ${label} must be ${min}–${max} characters.`;
  return v;
}

function intIn(errors: Errors, field: string, value: unknown, min: number, max: number, message: string) {
  if (!isInt(value) || value < min || value > max) errors[field] = message;
}

// ---------- Facts ----------
function validateFacts(body: Partial<ProofFacts>): ProofFacts {
  const errors: Errors = {};
  const year = new Date().getUTCFullYear();
  const present = (k: keyof ProofFacts) => {
    if (!(k in body)) errors[k] = 'This field must be present (send null to hide it).';
    return k in body && body[k] !== null;
  };
  if (present('foundedYear'))
    intIn(errors, 'foundedYear', body.foundedYear, 1990, year, `The founding year must be a year from 1990 to ${year}.`);
  if (present('teamSize')) intIn(errors, 'teamSize', body.teamSize, 1, 100000, 'The team size must be a whole number from 1 to 100,000.');
  if (present('countries')) intIn(errors, 'countries', body.countries, 1, 250, 'Countries must be a whole number from 1 to 250.');
  if (present('uptimePct')) {
    const u = body.uptimePct;
    if (!isNum(u) || u < 90 || u > 100 || decimals(u) > 2) errors.uptimePct = 'Uptime must be 90–100% with at most 2 decimals.';
  }
  if (present('earnedTotal'))
    intIn(
      errors,
      'earnedTotal',
      body.earnedTotal,
      0,
      Number.MAX_SAFE_INTEGER,
      'Creator earnings must be a whole number of dollars, 0 or more.',
    );
  if (typeof body.showSchoolCount !== 'boolean') errors.showSchoolCount = 'Show school count must be true or false.';
  let rating: ProofFacts['rating'] = null;
  if (present('rating')) {
    const r = body.rating;
    if (!r || typeof r !== 'object') errors.rating = 'The rating must have a value, a count and sources.';
    else {
      if (!isNum(r.value) || r.value < 1 || r.value > 5 || decimals(r.value) > 1)
        errors['rating.value'] = 'The rating must be 1.0–5.0 with one decimal.';
      intIn(errors, 'rating.count', r.count, 1, Number.MAX_SAFE_INTEGER, 'The review count must be a whole number, 1 or more.');
      const sources = Array.isArray(r.sources) ? r.sources : null;
      if (!sources || sources.length < 1 || sources.length > 4) errors['rating.sources'] = 'Name 1–4 review sites.';
      else
        sources.forEach((s, i) => {
          if (typeof s !== 'string' || !s.trim() || s.trim().length > 40)
            errors[`rating.sources.${i}`] = 'Each review site name must be 1–40 characters.';
        });
      if (!Object.keys(errors).some((k) => k.startsWith('rating')))
        rating = { value: r.value, count: r.count, sources: r.sources.map((s) => s.trim()) };
    }
  }
  if (Object.keys(errors).length) throw invalid(errors);
  return {
    foundedYear: body.foundedYear ?? null,
    teamSize: body.teamSize ?? null,
    countries: body.countries ?? null,
    uptimePct: body.uptimePct ?? null,
    earnedTotal: body.earnedTotal ?? null,
    showSchoolCount: body.showSchoolCount!,
    rating,
  };
}

// ---------- Items ----------
/**
 * Validates the fields present in `body` for `kind` (all of the kind's required fields on create) and returns the
 * normalised patch. Fields of another kind are rejected.
 */
function validateItem(kind: ProofKind, body: ProofItemUpdate, creating: boolean): Partial<ProofItem> {
  const errors: Errors = {};
  const out: Partial<ProofItem> = {};
  const has = (k: keyof ProofItemUpdate) => creating || k in body;
  const own = FIELDS[kind];
  for (const k of ALL_FIELDS)
    if (!own.includes(k) && k in body && body[k as keyof ProofItemUpdate] !== undefined)
      errors[k] = `The ${k} field doesn’t apply to a ${kind}.`;

  if (kind === 'testimonial') {
    if (has('quote')) out.quote = text(errors, 'quote', body.quote, 20, 600, 'quote');
    if (has('name')) out.name = text(errors, 'name', body.name, 2, 80, 'name');
    if (has('role')) out.role = text(errors, 'role', body.role, 2, 120, 'role');
    if ('rating' in body) {
      if (body.rating !== null && !(isInt(body.rating) && body.rating >= 1 && body.rating <= 5))
        errors.rating = 'The rating must be 1–5 stars or empty.';
      else out.rating = body.rating ?? null;
    } else if (creating) out.rating = null;
  } else if (kind === 'badge') {
    if (has('platform')) out.platform = text(errors, 'platform', body.platform, 2, 40, 'review site');
    if (has('label')) out.label = text(errors, 'label', body.label, 2, 60, 'badge label');
    if (has('url')) {
      const url = text(errors, 'url', body.url, 1, 500, 'link');
      if (url !== undefined && !errors.url) {
        let valid = false;
        try {
          const u = new URL(url);
          valid = u.protocol === 'https:' && !!u.hostname;
        } catch {
          valid = false;
        }
        if (!valid) errors.url = 'The link must be a full https:// URL.';
        else out.url = url;
      }
    }
  } else {
    if (has('who')) out.who = text(errors, 'who', body.who, 2, 80, 'customer');
    if (has('amount')) {
      if (!isInt(body.amount) || body.amount < 1 || body.amount > 1_000_000_000)
        errors.amount = 'The amount must be whole dollars from 1 to 1,000,000,000.';
      else out.amount = body.amount;
    }
    if (has('period')) {
      if (!body.period || !RESULT_PERIODS.includes(body.period)) errors.period = 'Choose per year, per month or in total.';
      else out.period = body.period;
    }
    if (has('summary')) out.summary = text(errors, 'summary', body.summary, 2, 160, 'summary');
  }

  if ('locale' in body) {
    if (body.locale !== null && !PROOF_LOCALES.includes(body.locale!)) errors.locale = 'Choose a site language or all languages.';
    else out.locale = body.locale ?? null;
  } else if (creating) out.locale = null;
  if ('published' in body) {
    if (typeof body.published !== 'boolean') errors.published = 'Published must be true or false.';
    else out.published = body.published;
  } else if (creating) out.published = false;
  if ('consent' in body && typeof body.consent !== 'boolean') errors.consent = 'Consent must be true or false.';

  // The customer's permission is optional (sample entries have none): recorded as consentAt only when ticked.

  if (Object.keys(errors).length) throw invalid(errors);
  return out;
}

function findItem(itemId: string | readonly string[] | undefined) {
  const row = typeof itemId === 'string' ? proofItems.find(itemId) : undefined;
  if (!row) throw notFound('Entry');
  return row;
}

type Params = { id: string };

export const handlers = [
  http.get(
    route('/website/proof'),
    handle(() => {
      authorize('website.view');
      return ok(proof());
    }),
  ),

  http.put(
    route('/website/proof/facts'),
    handle(async ({ request }) => {
      authorize('website.manage');
      const next = validateFacts(await readBody<Partial<ProofFacts>>(request));
      const prev = proofFacts.get();
      // Laravel stores the changed fields with their before/after values as the entry's metadata.
      const changed = (Object.keys(next) as (keyof ProofFacts)[]).filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
      proofFacts.set(next);
      if (changed.length) recordAudit('Updated the website facts', 'Website');
      return ok(proof());
    }),
  ),

  http.put(
    route('/website/proof/order'),
    handle(async ({ request }) => {
      authorize('website.manage');
      const body = await readBody<Partial<ProofOrder>>(request);
      if (!body.kind || !PROOF_KINDS.includes(body.kind)) throw invalid({ kind: 'Choose testimonial, badge or result.' });
      const kind = body.kind;
      const current = byPosition(kind).map((i) => i.id);
      const ids = Array.isArray(body.ids) ? body.ids : null;
      if (!ids || ids.length !== current.length || new Set(ids).size !== ids.length || ids.some((x) => !current.includes(x)))
        throw invalid({ ids: `Send every ${kind} id exactly once.` });
      const now = new Date().toISOString();
      ids.forEach((itemId, i) => proofItems.update(itemId, { position: i + 1, updatedAt: now }));
      recordAudit(`Reordered the ${kind}s`, 'Website');
      return ok(byPosition(kind));
    }),
  ),

  http.post(
    route('/website/proof/items'),
    handle(async ({ request }) => {
      authorize('website.manage');
      const body = await readBody<Partial<NewProofItem>>(request);
      if (!body.kind || !PROOF_KINDS.includes(body.kind)) throw invalid({ kind: 'Choose testimonial, badge or result.' });
      const kind = body.kind;
      const fields = validateItem(kind, body, true);
      const siblings = byPosition(kind);
      if (siblings.length >= PROOF_MAX_PER_KIND) throw invalid({ kind: `You can keep at most ${PROOF_MAX_PER_KIND} ${kind}s.` });
      const now = new Date().toISOString();
      const row: ProofItem = {
        ...blank,
        id: id('mpi'),
        kind,
        locale: null,
        published: false,
        position: Math.max(0, ...siblings.map((s) => s.position)) + 1,
        consentAt: CONSENT_KINDS.includes(kind) && body.consent === true ? now : null,
        createdAt: now,
        updatedAt: now,
        ...fields,
      };
      proofItems.insert(row);
      recordAudit(`Added a ${kind}: ${titleOf(row)}`, 'Website');
      return ok(row, 201);
    }),
  ),

  http.patch<Params>(
    route('/website/proof/items/:id'),
    handle<Params>(async ({ request, params }) => {
      authorize('website.manage');
      const row = findItem(params.id);
      const body = await readBody<ProofItemUpdate & { kind?: unknown }>(request);
      if ('kind' in body) throw invalid({ kind: 'An entry’s kind can’t be changed.' });
      const fields = validateItem(row.kind, body, false);
      const { published, ...rest } = fields;
      const contentChanged = (Object.keys(rest) as (keyof typeof rest)[]).some((k) => rest[k] !== row[k]);
      const publishChanged = published !== undefined && published !== row.published;
      const updated = proofItems.update(row.id, {
        ...fields,
        // Keeps the first recorded permission; stamps it if an older entry had none.
        consentAt: CONSENT_KINDS.includes(row.kind) ? (row.consentAt ?? (body.consent ? new Date().toISOString() : null)) : null,
        ...(contentChanged || publishChanged ? { updatedAt: new Date().toISOString() } : {}),
      })!;
      if (contentChanged) recordAudit(`Updated a ${row.kind}: ${titleOf(updated)}`, 'Website');
      if (publishChanged) recordAudit(`${published ? 'Published' : 'Unpublished'} a ${row.kind}: ${titleOf(updated)}`, 'Website');
      return ok(updated);
    }),
  ),

  http.delete<Params>(
    route('/website/proof/items/:id'),
    handle<Params>(({ params }) => {
      authorize('website.manage');
      const row = findItem(params.id);
      proofItems.remove(row.id);
      recordAudit(`Removed a ${row.kind}: ${titleOf(row)}`, 'Website');
      return noContent();
    }),
  ),
];
