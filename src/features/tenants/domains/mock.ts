// Mock of a school's addresses in the console (docs/api/tenants.md → Domains; what both backends' console handlers do).
// Each tenant gets its platform subdomain plus its directory `domain` as a live custom primary (when it isn't the
// subdomain); `tn_amplify` also has a pending alias with a missing CNAME, so every badge and action shows in mock mode.
import { http } from 'msw';
import { platformSettings, tenants, type TenantRow } from '@/mocks/collections';
import { id as newId, singleton } from '@/mocks/db';
import {
  authorize,
  handle,
  HttpError,
  invalid,
  json,
  noContent,
  notFound,
  ok,
  readBody,
  recordAudit,
  requireRecentPassword,
  route,
} from '@/mocks/http';
import type { TenantDomainAddress, TenantDomainEvent, TenantDomainGroup, TenantDomainHealth, TenantDomains } from '../types';

type Params = { id: string; domain?: string; address?: string };

type SchoolDomains = { addresses: TenantDomainAddress[]; events: TenantDomainEvent[] };
// A mock collection, so resetDb() (every test) and the dev menu's reset start from the seed again.
const store = singleton<Record<string, SchoolDomains>>('tenantDomains', () => ({}));
const HEALTH_RANK: Record<TenantDomainHealth, number> = { healthy: 0, pending: 1, warning: 2, failing: 3 };

const registrable = (host: string) => host.split('.').slice(-2).join('.');
const groupOf = (a: TenantDomainAddress) => (a.kind === 'subdomain' ? a.host : a.registrableDomain);

function address(host: string, kind: 'subdomain' | 'custom', primary: boolean, live: boolean, createdAt: string): TenantDomainAddress {
  return {
    id: newId('dom'),
    host,
    hostUnicode: host,
    registrableDomain: kind === 'subdomain' ? host : registrable(host),
    kind,
    role: primary ? 'primary' : 'alias',
    status: live ? 'verified' : 'pending',
    sslStatus: kind === 'subdomain' ? 'active' : live ? 'active' : 'none',
    sslExpiresAt: kind === 'custom' && live ? new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 19) + 'Z' : null,
    health: kind === 'subdomain' || live ? 'healthy' : 'pending',
    healthChangedAt: null,
    dnsProvider: kind === 'custom' ? 'cloudflare' : null,
    connectMethod: 'manual',
    records:
      kind === 'custom'
        ? [
            {
              type: 'CNAME',
              host,
              value: 'edge.example.com',
              found: live,
              optional: false,
              state: live ? 'ok' : 'missing',
              fix: live ? null : 'cname_missing',
            },
          ]
        : [],
    diagnosis: null,
    timeline: [{ step: 'added', at: createdAt }],
    // A live custom address registered elsewhere: its RDAP expiry and registrar.
    rdapExpiresAt: live && kind === 'custom' ? new Date(Date.UTC(2027, 5, 30)).toISOString() : null,
    rdapRegistrar: live && kind === 'custom' ? 'Example Registrar' : null,
    verifiedAt: live ? createdAt : null,
    nextCheckAt: null,
    createdAt,
  };
}

function seed(t: TenantRow) {
  let s = store.get()[t.id];
  if (s) return s;
  const root = platformSettings.get().primaryDomain;
  const sub = `${t.id.replace(/^tn_/, '')}.${root}`;
  const custom = t.domain && !t.domain.endsWith(`.${root}`);
  const addresses = [address(sub, 'subdomain', !custom, true, t.createdAt)];
  const events: TenantDomainEvent[] = [];
  if (custom) {
    const a = address(t.domain, 'custom', true, true, t.createdAt);
    addresses.unshift(a);
    events.push(
      {
        id: newId('dev'),
        domain: a.registrableDomain,
        addressId: a.id,
        kind: 'address_added',
        actor: { type: 'account', id: null },
        data: { host: a.host },
        createdAt: t.createdAt,
      },
      {
        id: newId('dev'),
        domain: a.registrableDomain,
        addressId: a.id,
        kind: 'live',
        actor: null,
        data: { primary: true },
        createdAt: t.createdAt,
      },
    );
    if (t.id === 'tn_amplify') {
      const alias = address(
        `www.${registrable(t.domain)}`,
        'custom',
        false,
        false,
        new Date(Date.now() - 3_600_000).toISOString().slice(0, 19) + 'Z',
      );
      addresses.push(alias);
      events.push({
        id: newId('dev'),
        domain: alias.registrableDomain,
        addressId: alias.id,
        kind: 'address_added',
        actor: { type: 'account', id: null },
        data: { host: alias.host },
        createdAt: alias.createdAt,
      });
    }
  }
  s = { addresses, events };
  store.patch({ [t.id]: s });
  return s;
}

function findTenant(tid: string | undefined) {
  const t = tid ? tenants.find(tid) : undefined;
  if (!t) throw notFound('Tenant');
  return t;
}

function findAddress(t: TenantRow, addressId: string | undefined) {
  const a = seed(t).addresses.find((x) => x.id === addressId);
  if (!a) throw notFound('Domain');
  return a;
}

const newest = (a: TenantDomainEvent, b: TenantDomainEvent) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

function overview(t: TenantRow): TenantDomains {
  const s = seed(t);
  const groups = new Map<string, TenantDomainGroup>();
  for (const a of [...s.addresses].sort(
    (x, y) => Number(y.role === 'primary') - Number(x.role === 'primary') || x.createdAt.localeCompare(y.createdAt),
  )) {
    const key = groupOf(a);
    const g = groups.get(key) ?? { domain: key, unicode: key, addresses: [], registration: null, health: 'healthy' as TenantDomainHealth };
    g.addresses.push(a);
    if (HEALTH_RANK[a.health] > HEALTH_RANK[g.health]) g.health = a.health;
    groups.set(key, g);
  }
  const used = s.addresses.filter((a) => a.kind === 'custom').length;
  const limit = t.plan === 'Scale' ? 10 : t.plan === 'Growth' ? 3 : 1;
  return {
    domains: [...groups.values()],
    usage: { used, limit, plan: t.plan },
    connect: {
      allowed: t.plan !== 'Launch' && used < limit,
      reason: t.plan === 'Launch' ? 'plan_required' : used >= limit ? 'plan_limit' : null,
      requiredPlan: t.plan === 'Launch' ? 'Growth' : null,
    },
    recentEvents: [...s.events].sort(newest).slice(0, 10),
  };
}

const staffEvent = (a: TenantDomainAddress, kind: string, staffId: string, data: Record<string, unknown> = {}): TenantDomainEvent => ({
  id: newId('dev'),
  domain: groupOf(a),
  addressId: a.id,
  kind,
  actor: { type: 'platform_user', id: staffId },
  data,
  createdAt: new Date().toISOString().slice(0, 19) + 'Z',
});

export const handlers = [
  http.get<Params>(
    route('/tenants/:id/domains'),
    handle<Params>(({ params }) => {
      authorize('tenants.view');
      return ok(overview(findTenant(params.id)));
    }),
  ),
  http.get<Params>(
    route('/tenants/:id/domains/:domain/activity'),
    handle<Params>(({ request, params }) => {
      authorize('tenants.view');
      const t = findTenant(params.id);
      const cursor = new URL(request.url).searchParams.get('cursor');
      if (cursor !== null && !/^\d+$/.test(cursor)) throw invalid({ cursor: 'The cursor is invalid.' });
      const all = seed(t)
        .events.filter((e) => e.domain === params.domain)
        .sort(newest);
      const start = cursor ? Number(cursor) : 0;
      const page = all.slice(start, start + 50);
      return json({ data: page, meta: { nextCursor: start + 50 < all.length ? String(start + 50) : null } });
    }),
  ),
  http.post<Params>(
    route('/tenants/:id/domains/addresses/:address/check'),
    handle<Params>(({ params }) => {
      authorize('tenants.manage');
      const t = findTenant(params.id);
      const a = findAddress(t, params.address);
      if (a.kind === 'custom' && a.status === 'failed') a.status = 'pending';
      recordAudit(`Checked domain ${a.host}`, 'Tenants', t.id);
      return ok(a);
    }),
  ),
  http.post<Params>(
    route('/tenants/:id/domains/addresses/:address/ssl'),
    handle<Params>(({ params }) => {
      const viewer = authorize('tenants.manage');
      const t = findTenant(params.id);
      const a = findAddress(t, params.address);
      if (a.kind !== 'custom' || a.status !== 'verified')
        throw new HttpError(409, 'Verify the domain’s DNS before issuing a certificate.', undefined, 'conflict');
      seed(t).events.push(staffEvent(a, 'ssl_reissued', viewer.id));
      recordAudit(`Reissued SSL certificate for ${a.host}`, 'Security', t.id);
      return ok(a);
    }),
  ),
  http.delete<Params>(
    route('/tenants/:id/domains/addresses/:address'),
    handle<Params>(async ({ request, params }) => {
      const viewer = authorize('tenants.manage');
      requireRecentPassword();
      const t = findTenant(params.id);
      const { reason } = await readBody<{ reason?: unknown }>(request);
      const text = typeof reason === 'string' ? reason.trim() : '';
      if (text.length < 3 || text.length > 500)
        throw invalid({ reason: 'Give a reason between 3 and 500 characters: the school’s Owner sees it.' });
      const a = findAddress(t, params.address);
      if (a.kind !== 'custom') throw new HttpError(409, 'Your built-in address can’t be removed.', undefined, 'conflict');
      const s = seed(t);
      s.addresses = s.addresses.filter((x) => x.id !== a.id);
      if (a.role === 'primary') {
        const next =
          s.addresses.find((x) => x.kind === 'custom' && x.status === 'verified' && x.sslStatus === 'active') ??
          s.addresses.find((x) => x.kind === 'subdomain');
        if (next) {
          next.role = 'primary';
          tenants.update(t.id, { domain: next.host });
        }
      }
      s.events.push(staffEvent(a, 'address_removed', viewer.id, { host: a.host, was_primary: a.role === 'primary' }));
      recordAudit(`Removed custom domain ${a.host} for the school. Reason: ${text}`, 'Security', t.id);
      return noContent();
    }),
  ),
];
