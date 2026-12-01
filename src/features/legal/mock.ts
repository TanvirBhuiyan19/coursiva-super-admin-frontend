// Mock implementation of /legal/* (what the Go console handlers in internal/modules/legal do): coursiva.com's documents
// and the school templates, versioned (draft → published, one scheduled at a time), variables resolved from the legal
// profile and the console settings, the preview renderer and signup acceptance records.
import { http } from 'msw';
import { platformSettings, tenants } from '@/mocks/collections';
import { ago, collection, fromNow, id, singleton } from '@/mocks/db';
import { authorize, handle, invalid, notFound, ok, paginate, query, readBody, recordAudit, route } from '@/mocks/http';
import { policies, retention } from '@/features/governance/mock';
import { toSnake } from '@/lib/api/case';
import { runes } from './text';
import { SEED_BUILT_INS, SEED_VARIABLES, type SeedBinding, type SeedSection, type SeedVariable } from './mockSeed';
import type {
  LegalAcceptance,
  LegalDocDetail,
  LegalDocStatus,
  LegalPreview,
  LegalProfile,
  LegalPublicDocument,
  LegalRenderedSection,
  LegalScope,
  LegalSection,
  LegalTable,
  LegalVariable,
  LegalVersion,
  LegalVersionSummary,
  LegalVersionView,
} from './types';

// ---------- Catalogue (internal/legal/docs.go) ----------
interface DocDef {
  key: string;
  title: string;
  path: string;
  family: string | null;
  required: boolean;
}
const d = (key: string, title: string, path: string, family: string | null = null, required = true): DocDef => ({
  key,
  title,
  path,
  family,
  required,
});
export const PLATFORM_DOCS: DocDef[] = [
  d('terms', 'Terms of Service', '/legal/terms', 'tos'),
  d('billing', 'Subscription, Billing & Refund Terms', '/legal/billing'),
  d('privacy', 'Privacy Policy', '/legal/privacy'),
  d('cookies', 'Cookie Policy', '/legal/cookies'),
  d('dpa', 'Data Processing Agreement', '/legal/dpa', 'dpa'),
  d('subprocessors', 'Subprocessors', '/legal/subprocessors'),
  d('acceptable-use', 'Acceptable Use Policy', '/legal/acceptable-use', 'aup'),
  d('copyright', 'Copyright & Takedown Policy', '/legal/copyright'),
  d('accessibility', 'Accessibility Statement', '/legal/accessibility'),
  d('imprint', 'Legal Notice', '/legal/imprint'),
];
export const TEMPLATE_DOCS: DocDef[] = [
  d('terms', 'Terms of Use', '/terms', 'student_terms'),
  d('privacy', 'Privacy Policy', '/privacy'),
  d('refund', 'Refund Policy', '/refund-policy', null, false),
  d('cookies', 'Cookie Policy', '/cookie-policy', null, false),
  d('accessibility', 'Accessibility Statement', '/accessibility', null, false),
  d('imprint', 'Legal Notice', '/imprint', null, false),
  d('community', 'Community Guidelines', '/community-guidelines', null, false),
];
const docsOf = (scope: LegalScope) => (scope === 'platform' ? PLATFORM_DOCS : TEMPLATE_DOCS);
const isScope = (s: unknown): s is LegalScope => s === 'platform' || s === 'template';

// ---------- Limits (internal/legal/sections.go) ----------
const MAX_TITLE = 160;
const MAX_SECTIONS = 60;
const MAX_HEADING = 200;
const MAX_SUMMARY = 500;
const MAX_BODY = 20_000;
const MAX_CHANGE = 500;
const MAX_AHEAD_MS = 366 * 86_400_000;

// ---------- Tables ----------
export interface LegalVersionRow {
  id: string;
  scope: LegalScope;
  docKey: string;
  /** null while a draft. */
  number: number | null;
  status: 'draft' | 'published';
  title: string;
  sections: LegalSection[];
  changeSummary: string | null;
  material: boolean;
  effectiveAt: string | null;
  publishedAt: string | null;
  authorName: string | null;
  updatedAt: string;
}

/** The built-in texts are version 1; in the mock they took effect half a year ago, so seeded versions follow them. */
const BUILT_IN_AT = ago({ d: 180 });
const builtIn = (scope: LegalScope, key: string) => SEED_BUILT_INS[scope].find((t) => t.key === key);
const copy = (sections: SeedSection[]): LegalSection[] => sections.map((s) => ({ ...s }));
/** The built-in sections with one paragraph appended to section `i` (seeded versions differ from version 1). */
function edited(scope: LegalScope, key: string, i: number, extra: string): LegalSection[] {
  const sections = copy(builtIn(scope, key)?.sections ?? []);
  const s = sections[i];
  if (s) s.body = `${s.body}\n\n${extra}`;
  return sections;
}

export const legalVersions = collection<LegalVersionRow>('legalVersions', () => {
  const v = (row: Omit<LegalVersionRow, 'id' | 'updatedAt'> & { updatedAt?: string }): LegalVersionRow => ({
    id: id('lgv'),
    ...row,
    updatedAt: row.updatedAt ?? row.publishedAt ?? ago({ h: 2 }),
  });
  const termsTitle = builtIn('platform', 'terms')?.title ?? 'Terms of Service';
  return [
    v({
      scope: 'platform',
      docKey: 'terms',
      number: 2,
      status: 'published',
      title: termsTitle,
      sections: edited(
        'platform',
        'terms',
        0,
        'Where a School uses AI features of the Service, these Terms also cover the content those features generate.',
      ),
      changeSummary: 'Adds terms for AI features and clarifies who owns generated content.',
      material: true,
      effectiveAt: ago({ d: 40 }),
      publishedAt: ago({ d: 70 }),
      authorName: 'Sam Ortega',
    }),
    v({
      scope: 'platform',
      docKey: 'terms',
      number: 3,
      status: 'published',
      title: termsTitle,
      sections: edited(
        'platform',
        'terms',
        1,
        'You can export your School’s content at any time from Settings → Data, including after you cancel, for 30 days.',
      ),
      changeSummary: 'Explains how to export content after cancelling.',
      material: false,
      effectiveAt: fromNow({ d: 12 }),
      publishedAt: ago({ d: 2 }),
      authorName: 'Priya Shah',
    }),
    v({
      scope: 'platform',
      docKey: 'dpa',
      number: 2,
      status: 'published',
      title: builtIn('platform', 'dpa')?.title ?? 'Data Processing Agreement',
      sections: edited('platform', 'dpa', 0, 'Contact {{privacy.dpo}} for any question about this DPA.'),
      changeSummary: 'Names the data protection officer as the DPA contact.',
      material: false,
      effectiveAt: ago({ d: 90 }),
      publishedAt: ago({ d: 90 }),
      authorName: 'Sam Ortega',
    }),
    v({
      scope: 'platform',
      docKey: 'privacy',
      number: null,
      status: 'draft',
      title: builtIn('platform', 'privacy')?.title ?? 'Privacy Policy',
      sections: edited(
        'platform',
        'privacy',
        0,
        'Our data protection officer is {{privacy.dpo}}; our EU representative is {{privacy.eu_representative}}.',
      ),
      changeSummary: null,
      material: false,
      effectiveAt: null,
      publishedAt: null,
      authorName: 'Priya Shah',
      updatedAt: ago({ h: 3 }),
    }),
    v({
      scope: 'template',
      docKey: 'terms',
      number: 2,
      status: 'published',
      title: builtIn('template', 'terms')?.title ?? 'Terms of Use',
      sections: edited('template', 'terms', 0, 'Learners under {{min_age}} need a parent or guardian to agree to these terms for them.'),
      changeSummary: 'Adds the guardian rule for younger learners.',
      material: true,
      effectiveAt: ago({ d: 30 }),
      publishedAt: ago({ d: 30 }),
      authorName: 'Sam Ortega',
    }),
  ];
});

/** The console's legal profile (`platform_settings` row `legal.profile`), keyed by variable key. */
export const legalProfile = singleton<{ values: Record<string, string> }>('legalProfile', () => ({
  values: {
    'company.country': 'United States',
    'privacy.email': 'privacy@coursiva.com',
    'legal.email': 'legal@coursiva.com',
    governing_law: 'the laws of the State of Delaware',
    jurisdiction_courts: 'the state and federal courts in Wilmington, Delaware',
  },
}));

export const legalAcceptances = collection<LegalAcceptance>('legalAcceptances', () => {
  const rows: LegalAcceptance[] = [];
  const signupDocs: [string, number][] = [
    ['terms', 2],
    ['billing', 1],
    ['privacy', 1],
    ['acceptable-use', 1],
    ['dpa', 2],
  ];
  tenants
    .all()
    .slice(0, 14)
    .forEach((tn, i) => {
      const at = ago({ d: i * 3 + 1, h: i });
      for (const [docKey, versionNumber] of signupDocs)
        rows.push({
          id: id('lga'),
          docKey,
          versionNumber,
          accountId: `acc_${tn.id}`,
          accountEmail: tn.ownerEmail,
          tenantId: tn.id,
          context: 'signup',
          ipRecorded: i % 5 !== 4,
          acceptedAt: at,
        });
    });
  return rows;
});

// ---------- Values (internal/modules/legal/values.go) ----------
interface Value {
  text: string;
  source: string;
  missing?: boolean;
  table?: LegalTable;
}
type Values = Record<string, Value>;

const MARKETING = 'https://coursiva.com';
const RETENTION_DEFAULTS: Record<string, string> = {
  deleted_students: '90 days',
  cancelled_workspaces: '1 year',
  payment_records: '7 years',
  audit_logs: '1 year',
};
const SUBPROCESSORS: string[][] = [
  ['Amazon Web Services', 'Hosting and database', 'EU (Frankfurt)'],
  ['Cloudflare', 'CDN, security and custom domains', 'Global'],
  ['Stripe', 'Payments and subscription billing', 'United States / EU'],
  ['Mux', 'Video encoding and delivery', 'United States / EU'],
  ['Postmark', 'Transactional email', 'United States'],
];
const COOKIES: string[][] = [
  ['coursiva_session', 'Coursiva', 'Essential', 'Session', 'Keeps you signed in'],
  ['XSRF-TOKEN', 'Coursiva', 'Essential', 'Session', 'Protects forms against cross-site requests'],
  ['cookie_consent', 'Coursiva', 'Essential', '12 months', 'Remembers your cookie choice'],
];

function retentionTable(scope: LegalScope): LegalTable {
  const periods = retention.get().periods;
  const p = (k: string) => periods[k] ?? RETENTION_DEFAULTS[k] ?? '';
  const rows =
    scope === 'platform'
      ? [
          ['Deleted student records', p('deleted_students')],
          ['Cancelled workspaces', p('cancelled_workspaces')],
          ['Payment and invoice records', p('payment_records')],
          ['Audit and security logs', p('audit_logs')],
        ]
      : [
          ['Your learning records', 'While your account is active, then {{data_retention.student_data}}'],
          ['Payment records', p('payment_records')],
        ];
  return { caption: 'How long we keep data', columns: ['Data', 'Kept for'], rows, empty: '' };
}

function sourceValues(scope: LegalScope): Values {
  const v: Values = {};
  const put = (key: string, text: string, source: string) => {
    v[key] = { text: text.trim(), source };
  };
  const set = platformSettings.get();
  const name = set.platformName || 'Coursiva';
  put('platform.name', name, 'Settings → Platform');
  put('platform.legal_name', set.legalCompanyName || name, 'Settings → Legal');
  put('platform.url', MARKETING, 'Deployment');
  for (const [key, slug] of [
    ['platform.terms_url', 'terms'],
    ['platform.privacy_url', 'privacy'],
    ['platform.dpa_url', 'dpa'],
    ['platform.subprocessors_url', 'subprocessors'],
  ] as const)
    put(key, `${MARKETING}/legal/${slug}`, 'coursiva.com');
  if (scope === 'template') {
    // A sample school stands in for every school (internal/modules/legal TemplateSample).
    const src = 'Sample school';
    for (const [key, text] of [
      ['school.name', 'Northwind Academy'],
      ['company.name', 'Northwind Academy'],
      ['company.legal_name', 'Northwind Learning Ltd'],
      ['company.address', '12 Harbour Street, Bristol BS1 4QA, United Kingdom'],
      ['support.email', 'help@northwind.example'],
      ['school.url', 'https://learn.northwind.example'],
      ['company.website', 'https://learn.northwind.example'],
      ['privacy.request_url', 'https://learn.northwind.example/account'],
      ['payment_processors', 'Stripe'],
      ['data_retention.student_data', '30 days after you delete your account'],
      ['data_retention.payment_records', RETENTION_DEFAULTS.payment_records ?? ''],
    ] as const)
      put(key, text, src);
    v.subprocessors_table = {
      text: '',
      source: src,
      table: {
        caption: 'Who processes your data',
        columns: ['Name', 'Purpose', 'Location'],
        rows: [['Coursiva', 'Course platform', 'EU'], ...SUBPROCESSORS],
        empty: '',
      },
    };
    v.cookies_table = {
      text: '',
      source: src,
      table: {
        caption: 'Cookies on this site',
        columns: ['Name', 'Provider', 'Category', 'Duration', 'Purpose'],
        rows: COOKIES,
        empty: '',
      },
    };
    v['data_retention.table'] = { text: '', source: src, table: retentionTable('template') };
    return v;
  }
  for (const [key, val] of Object.entries(legalProfile.get().values)) put(key, val, 'Legal profile');
  put('company.name', name, 'Settings → Platform');
  put('company.legal_name', set.legalCompanyName, 'Settings → Legal');
  put('company.address', set.legalAddress, 'Settings → Legal');
  put('support.email', set.supportEmail, 'Settings → Platform');
  if (set.legalTaxId) put('company.vat_id', set.legalTaxId, 'Settings → Legal');
  put('company.website', MARKETING, 'Deployment');
  put('privacy.request_url', `${MARKETING}/contact`, 'coursiva.com');
  put('payment_processors', 'Stripe and Paddle', 'Connections');
  for (const k of Object.keys(RETENTION_DEFAULTS))
    put(`data_retention.${k}`, retention.get().periods[k] ?? RETENTION_DEFAULTS[k] ?? '', 'Governance → Retention');
  v.subprocessors_table = {
    text: '',
    source: 'Connections',
    table: {
      caption: 'Our subprocessors',
      columns: ['Name', 'Purpose', 'Location'],
      rows: SUBPROCESSORS,
      empty: 'We use no subprocessors.',
    },
  };
  v.cookies_table = {
    text: '',
    source: 'Cookie catalogue',
    table: { caption: 'Cookies we use', columns: ['Name', 'Provider', 'Category', 'Duration', 'Purpose'], rows: COOKIES, empty: '' },
  };
  v['data_retention.table'] = { text: '', source: 'Governance → Retention', table: retentionTable('platform') };
  return v;
}

const bindingOf = (variable: SeedVariable, scope: LegalScope): SeedBinding | undefined =>
  scope === 'platform' ? variable.platform : variable.school;
const variableOf = (key: string) => SEED_VARIABLES.find((v) => v.key === key);
const offered = (scope: LegalScope, key: string) => {
  const variable = variableOf(key);
  const b = variable && bindingOf(variable, scope);
  return variable && b ? { variable, b } : null;
};

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

/** The scope's values completed from the registry (legal.Fill) plus the version-level ones (withVersion). */
function valuesFor(scope: LegalScope, version: { number: number; effectiveAt: string | null; publishedAt: string | null } | null): Values {
  const out = sourceValues(scope);
  if (version && version.number > 0) {
    const src = `Version ${String(version.number)}`;
    out.effective_date = { text: day(version.effectiveAt), source: src };
    out.last_updated = { text: day(version.publishedAt), source: src };
    out['document.version'] = { text: String(version.number), source: src };
  } else {
    const today = new Date().toISOString();
    out.effective_date = { text: day(today), source: 'On publish' };
    out.last_updated = { text: day(today), source: 'On publish' };
    out['document.version'] = { text: 'draft', source: 'On publish' };
  }
  for (const variable of SEED_VARIABLES) {
    const b = bindingOf(variable, scope);
    if (!b) continue;
    const got: Value = out[variable.key] ?? { text: '', source: b.source };
    got.text = got.text.trim();
    if (got.table) got.missing = false;
    else if (got.text) got.missing = false;
    else if (b.default) {
      got.text = b.default;
      got.missing = false;
    } else got.missing = true;
    out[variable.key] = got;
  }
  return out;
}

// ---------- Rendering (internal/legal/render.go, simplified Markdown) ----------
const TOKEN = /\{\{\s*([a-z0-9_.]+)\s*\}\}/g;
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
const safeHref = (h: string) => /^(https?:\/\/|mailto:|\/(?!\/))/i.test(h);

function text(scope: LegalScope, key: string, vals: Values, depth = 0): string {
  const o = offered(scope, key);
  if (!o || o.variable.kind === 'table') return '';
  const got = vals[key];
  if (got && !got.missing && got.text) return got.text;
  if (depth > 0 || !o.b.fallback) return '';
  return o.b.fallback.replace(TOKEN, (_, k: string) => text(scope, k, vals, depth + 1));
}
const plain = (scope: LegalScope, s: string, vals: Values) => s.replace(TOKEN, (_, k: string) => text(scope, k, vals));

function inlineValue(kind: string, value: string) {
  if (kind === 'email' && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(value)) return `<a href="mailto:${esc(value)}">${esc(value)}</a>`;
  if (kind === 'url' && /^https?:\/\//.test(value))
    return `<a href="${esc(value)}">${esc(value.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>`;
  return esc(value);
}

function varHtml(scope: LegalScope, key: string, vals: Values) {
  const o = offered(scope, key);
  if (!o || o.variable.kind === 'table') return '';
  const got = vals[key];
  if (got && !got.missing && got.text) return `<span data-legal-var="${key}">${inlineValue(o.variable.kind, got.text)}</span>`;
  return `<span data-legal-var="${key}" data-legal-missing="">${esc(text(scope, key, vals))}</span>`;
}

function tableHtml(scope: LegalScope, key: string, vals: Values) {
  const t = vals[key]?.table;
  if (!t || t.rows.length === 0) return `<p data-legal-var="${key}" data-legal-missing="">${esc(t ? plain(scope, t.empty, vals) : '')}</p>`;
  const head = t.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('');
  const body = t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(plain(scope, c, vals))}</td>`).join('')}</tr>`).join('');
  return `<div class="legal-table" data-legal-var="${key}"><table><caption>${esc(plain(scope, t.caption, vals))}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

const S_OPEN = '';
const S_CLOSE = '';
function inline(s: string) {
  return esc(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => (safeHref(href) ? `<a href="${href}">${label}</a>` : label))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());

/** Markdown → HTML: headings, paragraphs, lists, quotes, tables, bold/italic, safe links; raw HTML is escaped. */
function markdown(src: string) {
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  const LIST = /^\s*([-*]|\d+\.)\s+/;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (!line.trim()) {
      i++;
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const n = Math.max(3, h[1]?.length ?? 3);
      out.push(`<h${String(n)}>${inline(h[2] ?? '')}</h${String(n)}>`);
      i++;
      continue;
    }
    if (line.trim().startsWith('|')) {
      const rows: string[] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('|')) rows.push(lines[i++] ?? '');
      const [header = '', , ...rest] = rows;
      const th = cells(header)
        .map((c) => `<th>${inline(c)}</th>`)
        .join('');
      const tb = rest
        .map(
          (r) =>
            `<tr>${cells(r)
              .map((c) => `<td>${inline(c)}</td>`)
              .join('')}</tr>`,
        )
        .join('');
      out.push(`<table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table>`);
      continue;
    }
    if (LIST.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && LIST.test(lines[i] ?? '')) items.push((lines[i++] ?? '').replace(LIST, ''));
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((it) => `<li>${inline(it)}</li>`).join('')}</${tag}>`);
      continue;
    }
    if (line.startsWith('>')) {
      const quoted: string[] = [];
      while (i < lines.length && (lines[i] ?? '').startsWith('>')) quoted.push((lines[i++] ?? '').replace(/^>\s?/, ''));
      out.push(`<blockquote><p>${inline(quoted.join(' '))}</p></blockquote>`);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length) {
      const l = lines[i] ?? '';
      if (!l.trim() || /^#{1,6}\s/.test(l) || l.trim().startsWith('|') || LIST.test(l) || l.startsWith('>')) break;
      para.push(l.trim());
      i++;
    }
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return out.join('\n');
}

function bodyHtml(scope: LegalScope, body: string, vals: Values) {
  const html = markdown(body.replace(/[]/g, '').replace(TOKEN, (_, k: string) => `${S_OPEN}${k}${S_CLOSE}`));
  return html
    .replace(new RegExp(`<p>${S_OPEN}([a-z0-9_.]+)${S_CLOSE}</p>`, 'g'), (m, k: string) =>
      offered(scope, k)?.variable.kind === 'table' ? tableHtml(scope, k, vals) : m,
    )
    .replace(new RegExp(`${S_OPEN}([a-z0-9_.]+)${S_CLOSE}`, 'g'), (_, k: string) => varHtml(scope, k, vals));
}

function render(scope: LegalScope, sections: LegalSection[], vals: Values): LegalRenderedSection[] {
  return sections.map((s) => {
    const summary = plain(scope, s.summary, vals).trim();
    return {
      id: s.id,
      heading: plain(scope, s.heading, vals),
      summary: summary || null,
      html: bodyHtml(scope, s.body, vals),
      text: plain(scope, s.body, vals)
        .replace(/[*#>|]/g, '')
        .trim(),
    };
  });
}

/** Distinct tokens a document uses (title, headings, summaries, bodies), in first-use order. */
function tokens(title: string, sections: LegalSection[]) {
  const seen = new Set<string>();
  for (const s of [title, ...sections.flatMap((x) => [x.heading, x.summary, x.body])])
    for (const m of s.matchAll(TOKEN)) if (m[1]) seen.add(m[1]);
  return [...seen];
}

function variableViews(scope: LegalScope, vals: Values): LegalVariable[] {
  const out: LegalVariable[] = [];
  for (const variable of SEED_VARIABLES) {
    const b = bindingOf(variable, scope);
    if (!b) continue;
    const got = vals[variable.key] ?? { text: '', source: b.source, missing: true };
    out.push({
      key: variable.key,
      label: variable.label,
      group: variable.group,
      kind: variable.kind,
      description: variable.description,
      source: got.source || b.source,
      editable: b.source === 'profile',
      setting: b.source.startsWith('setting:') ? b.source.slice('setting:'.length) : null,
      value: !got.missing && got.text ? got.text : null,
      missing: !!got.missing,
      default: b.default ?? null,
      fallback: got.missing && b.fallback ? plain(scope, b.fallback, vals) : null,
      ...(got.table ? { table: got.table } : {}),
    });
  }
  return out;
}

function missingIn(scope: LegalScope, v: { title: string; sections: LegalSection[] } | null, vals: Values) {
  if (!v) return [];
  return tokens(v.title, v.sections).filter((k) => vals[k]?.missing && offered(scope, k));
}

// ---------- Versions (internal/legal/store.go) ----------
const refOf = (scope: LegalScope, n: number) => (n === 0 ? '' : scope === 'template' ? `t${String(n)}` : String(n));

function toVersion(row: LegalVersionRow): LegalVersion {
  const n = row.number ?? 0;
  return {
    id: row.id,
    number: n,
    ref: refOf(row.scope, n),
    status: row.status,
    title: row.title,
    sections: row.sections.map((s) => ({ ...s })),
    changeSummary: row.changeSummary,
    material: row.material,
    notifyStudents: false,
    requireReacceptance: false,
    basedOnTemplate: null,
    effectiveAt: row.effectiveAt,
    publishedAt: row.publishedAt,
    authorName: row.authorName,
    builtIn: false,
    updatedAt: row.updatedAt,
  };
}

function builtInVersion(scope: LegalScope, key: string): LegalVersion | null {
  const t = builtIn(scope, key);
  if (!t) return null;
  return {
    id: 'builtin',
    number: 1,
    ref: refOf(scope, 1),
    status: 'published',
    title: t.title,
    sections: copy(t.sections),
    changeSummary: 'Initial version',
    material: false,
    notifyStudents: false,
    requireReacceptance: false,
    basedOnTemplate: null,
    effectiveAt: BUILT_IN_AT,
    publishedAt: BUILT_IN_AT,
    authorName: null,
    builtIn: true,
    updatedAt: BUILT_IN_AT,
  };
}

const rowsOf = (scope: LegalScope, key: string) => legalVersions.where((r) => r.scope === scope && r.docKey === key);
const draftRow = (scope: LegalScope, key: string) => rowsOf(scope, key).find((r) => r.status === 'draft');

/** Published versions, newest number first, the built-in text as version 1. */
function history(scope: LegalScope, key: string): LegalVersion[] {
  const list = rowsOf(scope, key)
    .filter((r) => r.status === 'published')
    .map(toVersion)
    .sort((a, b) => b.number - a.number);
  if (!list.some((v) => v.number === 1)) {
    const b = builtInVersion(scope, key);
    if (b) list.push(b);
  }
  return list;
}

const time = (iso: string | null) => (iso ? new Date(iso).getTime() : NaN);
function liveOf(list: LegalVersion[], now = Date.now()) {
  let best: LegalVersion | null = null;
  for (const v of list) {
    const at = time(v.effectiveAt);
    if (Number.isNaN(at) || at > now) continue;
    const bestAt = best ? time(best.effectiveAt) : -Infinity;
    if (!best || at > bestAt || (at === bestAt && v.number > best.number)) best = v;
  }
  return best;
}
function upcomingOf(list: LegalVersion[], now = Date.now()) {
  let best: LegalVersion | null = null;
  for (const v of list) {
    const at = time(v.effectiveAt);
    if (Number.isNaN(at) || at <= now) continue;
    if (!best || at < time(best.effectiveAt)) best = v;
  }
  return best;
}

function summarise(scope: LegalScope, list: LegalVersion[], live: LegalVersion | null, up: LegalVersion | null): LegalVersionSummary[] {
  return list.map((v) => ({
    ref: v.ref,
    number: v.number,
    source: scope === 'platform' ? 'platform' : 'template',
    title: v.title,
    effectiveAt: v.effectiveAt,
    publishedAt: v.publishedAt,
    changeSummary: v.changeSummary,
    material: v.material,
    authorName: v.authorName,
    state: live?.ref === v.ref ? 'live' : up?.ref === v.ref || time(v.effectiveAt) > Date.now() ? 'scheduled' : 'archived',
  }));
}

function status(scope: LegalScope, doc: DocDef): LegalDocStatus {
  const list = history(scope, doc.key);
  const live = liveOf(list);
  const up = upcomingOf(list);
  const draft = draftRow(scope, doc.key);
  const one = (v: LegalVersion | null) => (v ? (summarise(scope, [v], live, up)[0] ?? null) : null);
  return {
    scope,
    key: doc.key,
    title: doc.title,
    path: doc.path,
    family: doc.family,
    required: doc.required,
    live: one(live),
    upcoming: one(up),
    draft: draft ? { updatedAt: draft.updatedAt, authorName: draft.authorName } : null,
    versions: list.length,
    missing: missingIn(scope, live, valuesFor(scope, live)),
  };
}

function detail(scope: LegalScope, doc: DocDef): LegalDocDetail {
  const list = history(scope, doc.key);
  const live = liveOf(list);
  const up = upcomingOf(list);
  const draftR = draftRow(scope, doc.key);
  const draft = draftR ? toVersion(draftR) : null;
  return {
    ...status(scope, doc),
    draft,
    liveVersion: live,
    history: summarise(scope, list, live, up),
    draftMissing: missingIn(scope, draft, valuesFor(scope, null)),
  };
}

function renderDoc(scope: LegalScope, doc: DocDef, v: LegalVersion, list: LegalVersion[]): LegalPublicDocument {
  const vals = valuesFor(scope, v);
  const live = liveOf(list);
  const up = upcomingOf(list);
  const n = String(v.number);
  return {
    key: doc.key,
    slug: doc.key,
    path: doc.path,
    title: plain(scope, v.title, vals),
    description: plain(scope, builtIn(scope, doc.key)?.description ?? '', vals),
    version: { ref: v.ref, number: v.number, label: scope === 'template' ? `Version ${n} (standard)` : `Version ${n}` },
    effectiveAt: v.effectiveAt,
    lastUpdated: v.publishedAt,
    updatedAt: v.publishedAt,
    source: scope === 'platform' ? 'platform' : 'template',
    isLive: live?.ref === v.ref,
    sections: render(scope, v.sections, vals),
    upcoming: up && up.ref !== v.ref ? { ref: up.ref, effectiveAt: up.effectiveAt, changeSummary: up.changeSummary } : null,
  };
}

// ---------- Validation (legal.Normalise) ----------
const slug = (s: string) => {
  let out = s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (out.length > 80) out = out.slice(0, 80).replace(/-+$/g, '');
  return out;
};

interface DraftBody {
  title?: unknown;
  sections?: unknown;
}
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const sectionsOf = (raw: unknown): LegalSection[] =>
  (Array.isArray(raw) ? raw : []).map((s: unknown) => {
    const o = (s ?? {}) as Record<string, unknown>;
    return { id: str(o.id), heading: str(o.heading), summary: str(o.summary), body: str(o.body) };
  });

function normalise(body: DraftBody): { title: string; sections: LegalSection[] } {
  const errors: Record<string, string> = {};
  const title = str(body.title).trim();
  if (!title) errors.title = 'Give the document a title.';
  else if (runes(title) > MAX_TITLE) errors.title = `Keep the title under ${String(MAX_TITLE)} characters.`;
  const raw = sectionsOf(body.sections);
  if (raw.length === 0) errors.sections = 'Add at least one section.';
  else if (raw.length > MAX_SECTIONS) errors.sections = `A document holds up to ${String(MAX_SECTIONS)} sections.`;
  const seen = new Set<string>();
  const sections = raw.map((s, i) => {
    const at = `sections.${String(i)}.`;
    const heading = s.heading.trim();
    const summary = s.summary.trim();
    const text = s.body.replace(/\r\n/g, '\n').trim();
    if (!heading) errors[`${at}heading`] = 'Give the section a heading.';
    else if (runes(heading) > MAX_HEADING) errors[`${at}heading`] = `Keep the heading under ${String(MAX_HEADING)} characters.`;
    if (runes(summary) > MAX_SUMMARY) errors[`${at}summary`] = `Keep the summary under ${String(MAX_SUMMARY)} characters.`;
    if (!text) errors[`${at}body`] = 'Write the section’s text.';
    else if (runes(text) > MAX_BODY) errors[`${at}body`] = `Keep a section under ${String(MAX_BODY)} characters — split it in two.`;
    let anchor = slug(s.id) || slug(heading) || `section-${String(i + 1)}`;
    const base = anchor;
    for (let n = 2; seen.has(anchor); n++) anchor = `${base}-${String(n)}`;
    seen.add(anchor);
    return { id: anchor, heading, summary, body: text };
  });
  if (Object.keys(errors).length) throw invalid(errors);
  return { title, sections };
}

/** {scope}/{key} → the document, or 404. */
function docOf(params: Record<string, string | readonly string[] | undefined>) {
  const scope = params.scope;
  const doc = isScope(scope) ? docsOf(scope).find((x) => x.key === params.key) : undefined;
  if (!isScope(scope) || !doc) throw notFound('Legal document');
  return { scope, doc };
}
const scopeName = (scope: LegalScope) => (scope === 'template' ? 'the school template ' : '');

// ---------- Handlers ----------
export const handlers = [
  http.get(
    route('/legal/documents'),
    handle(() => {
      authorize('governance.view');
      return ok((['platform', 'template'] as const).flatMap((scope) => docsOf(scope).map((doc) => status(scope, doc))));
    }),
  ),

  http.get(
    route('/legal/documents/:scope/:key'),
    handle(({ params }) => {
      authorize('governance.view');
      const { scope, doc } = docOf(params);
      return ok(detail(scope, doc));
    }),
  ),

  http.get(
    route('/legal/documents/:scope/:key/versions/:number'),
    handle(({ params }) => {
      authorize('governance.view');
      const { scope, doc } = docOf(params);
      const list = history(scope, doc.key);
      const v = list.find((x) => x.number === Number(params.number));
      if (!v) throw notFound('Version');
      const view: LegalVersionView = { ...v, rendered: renderDoc(scope, doc, v, list) };
      return ok(view);
    }),
  ),

  http.put(
    route('/legal/documents/:scope/:key/draft'),
    handle(async ({ request, params }) => {
      const user = authorize('governance.manage');
      const { scope, doc } = docOf(params);
      const { title, sections } = normalise(await readBody<DraftBody>(request));
      const existing = draftRow(scope, doc.key);
      const now = new Date().toISOString();
      if (existing) legalVersions.update(existing.id, { title, sections, authorName: user.name, updatedAt: now });
      else
        legalVersions.insert({
          id: id('lgv'),
          scope,
          docKey: doc.key,
          number: null,
          status: 'draft',
          title,
          sections,
          changeSummary: null,
          material: false,
          effectiveAt: null,
          publishedAt: null,
          authorName: user.name,
          updatedAt: now,
        });
      return ok(detail(scope, doc));
    }),
  ),

  http.delete(
    route('/legal/documents/:scope/:key/draft'),
    handle(({ params }) => {
      authorize('governance.manage');
      const { scope, doc } = docOf(params);
      const draft = draftRow(scope, doc.key);
      if (draft) {
        legalVersions.remove(draft.id);
        recordAudit(`Discarded the draft of ${scopeName(scope)}${doc.title}`, 'Tenants');
      }
      return ok(detail(scope, doc));
    }),
  ),

  http.post(
    route('/legal/documents/:scope/:key/publish'),
    handle(async ({ request, params }) => {
      const user = authorize('governance.manage');
      const { scope, doc } = docOf(params);
      const body = await readBody<{ changeSummary?: unknown; material?: unknown; effectiveAt?: unknown }>(request);
      const summary = str(body.changeSummary).trim();
      const errors: Record<string, string> = {};
      if (!summary) errors.changeSummary = 'Summarise what changed — readers see it in the version history.';
      else if (runes(summary) > MAX_CHANGE) errors.changeSummary = 'Keep the summary under 500 characters.';
      const now = Date.now();
      let effective: number | null = null;
      if (body.effectiveAt != null) {
        const at = new Date(str(body.effectiveAt)).getTime();
        if (Number.isNaN(at) || at < now - 60_000) errors.effectiveAt = 'Choose now or a future date.';
        else if (at > now + MAX_AHEAD_MS) errors.effectiveAt = 'Choose a date within a year.';
        else if (at > now) effective = at;
      }
      if (Object.keys(errors).length) throw invalid(errors);
      const draft = draftRow(scope, doc.key);
      if (!draft) throw invalid({ draft: 'There is no draft to publish.' });
      const list = history(scope, doc.key);
      if (upcomingOf(list)) throw invalid({ effectiveAt: 'A version is already scheduled — cancel it before publishing another.' });
      const number = Math.max(0, ...list.map((v) => v.number)) + 1;
      const nowIso = new Date(now).toISOString();
      const material = body.material === true;
      const effectiveAt = effective ? new Date(effective).toISOString() : nowIso;
      legalVersions.update(draft.id, {
        status: 'published',
        number,
        changeSummary: summary,
        material,
        effectiveAt,
        publishedAt: nowIso,
        authorName: user.name,
        updatedAt: nowIso,
      });
      if (material && doc.family && !policies.where((p) => p.docKey === doc.family && p.version === `v${String(number)}`).length) {
        for (const p of policies.where((x) => x.docKey === doc.family && x.state === 'Live'))
          policies.update(p.id, { state: 'Superseded' });
        const deadline = Math.max(now + 30 * 86_400_000, effective ?? 0);
        const names: Record<string, string> = {
          tos: 'Platform Terms of Service',
          dpa: 'Data Processing Agreement',
          aup: 'Acceptable Use Policy',
          student_terms: 'Student Terms template',
        };
        policies.insert({
          id: id('pd'),
          docKey: doc.family,
          name: names[doc.family] ?? doc.title,
          version: `v${String(number)}`,
          state: 'Live',
          note: summary,
          publishedAt: nowIso,
          acceptanceDeadline: new Date(deadline).toISOString(),
        });
      }
      const when = effective
        ? `effective ${new Date(effective).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
        : 'effective now';
      recordAudit(
        `Published ${scopeName(scope)}${doc.title} version ${String(number)} (${material ? 'a material change' : 'a minor change'}, ${when})`,
        'Tenants',
      );
      return ok(detail(scope, doc));
    }),
  ),

  http.delete(
    route('/legal/documents/:scope/:key/scheduled'),
    handle(({ params }) => {
      authorize('governance.manage');
      const { scope, doc } = docOf(params);
      const up = upcomingOf(history(scope, doc.key));
      const row = up ? rowsOf(scope, doc.key).find((r) => r.id === up.id) : undefined;
      if (!row) throw invalid({ effectiveAt: 'Nothing is scheduled.' });
      if (draftRow(scope, doc.key)) throw invalid({ draft: 'Discard or publish the current draft first.' });
      legalVersions.update(row.id, {
        status: 'draft',
        number: null,
        effectiveAt: null,
        publishedAt: null,
        updatedAt: new Date().toISOString(),
      });
      recordAudit(`Cancelled the scheduled version of ${scopeName(scope)}${doc.title}`, 'Tenants');
      return ok(detail(scope, doc));
    }),
  ),

  http.post(
    route('/legal/preview'),
    handle(async ({ request }) => {
      authorize('governance.view');
      const body = await readBody<DraftBody & { scope?: unknown }>(request);
      if (!isScope(body.scope)) throw invalid({ scope: 'Choose platform or template.' });
      const scope = body.scope;
      const seen = new Set<string>();
      const sections = sectionsOf(body.sections)
        .slice(0, MAX_SECTIONS)
        .map((s, i) => {
          let anchor = slug(s.id) || slug(s.heading);
          if (!anchor || seen.has(anchor)) anchor = `section-${String(i + 1)}`;
          seen.add(anchor);
          return { ...s, id: anchor };
        });
      const title = str(body.title);
      const vals = valuesFor(scope, null);
      const views = variableViews(scope, vals);
      const used = tokens(title, sections);
      const preview: LegalPreview = {
        title: plain(scope, title, vals),
        sections: render(scope, sections, vals),
        variables: used.flatMap((k) => views.filter((v) => v.key === k)),
        unknown: used.filter((k) => !views.some((v) => v.key === k)),
      };
      return ok(preview);
    }),
  ),

  http.get(
    route('/legal/variables'),
    handle(({ request }) => {
      authorize('governance.view');
      const scope = query(request).get('scope') ?? 'platform';
      if (!isScope(scope)) throw invalid({ scope: 'Choose platform or template.' });
      return ok(variableViews(scope, valuesFor(scope, null)));
    }),
  ),

  http.get(
    route('/legal/profile'),
    handle(() => {
      authorize('governance.view');
      return ok(profileView());
    }),
  ),

  http.put(
    route('/legal/profile'),
    handle(async ({ request }) => {
      authorize('governance.manage');
      const body = await readBody<{ values?: Record<string, unknown> }>(request);
      const errors: Record<string, string> = {};
      const clean: Record<string, string> = {};
      // readBody camelised the variable keys (data used as keys): restore them.
      for (const [camel, raw] of Object.entries(body.values ?? {})) {
        const key = toSnake(camel);
        const o = offered('platform', key);
        const field = `values.${camel}`;
        if (!o || o.b.source !== 'profile') {
          errors[field] = 'This detail can’t be set here.';
          continue;
        }
        const val = typeof raw === 'string' ? raw.trim() : '';
        if (val && runes(val) > 500) errors[field] = 'Keep it under 500 characters.';
        else if (val && o.variable.kind === 'email' && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(val))
          errors[field] = 'Enter a valid email address.';
        else if (val && o.variable.kind === 'number' && !(/^\d+$/.test(val) && Number(val) <= 3650))
          errors[field] = 'Enter a whole number between 0 and 3650.';
        clean[key] = val;
      }
      if (Object.keys(errors).length) throw invalid(errors);
      const values = { ...legalProfile.get().values };
      for (const [k, v] of Object.entries(clean)) {
        if (v) values[k] = v;
        else Reflect.deleteProperty(values, k);
      }
      legalProfile.set({ values });
      recordAudit('Updated the legal profile', 'Tenants');
      return ok(profileView());
    }),
  ),

  http.get(
    route('/legal/acceptances'),
    handle(({ request }) => {
      authorize('governance.view');
      const q = query(request);
      const docKey = q.get('doc_key');
      const rows = legalAcceptances
        .where((r) => (!docKey || r.docKey === docKey) && (!q.search || (r.accountEmail ?? '').toLowerCase().includes(q.search)))
        .sort((a, b) => b.acceptedAt.localeCompare(a.acceptedAt) || b.id.localeCompare(a.id));
      return paginate(rows, request);
    }),
  ),
];

function profileView(): LegalProfile {
  const fields = variableViews('platform', valuesFor('platform', null)).filter((v) => v.editable);
  return { values: { ...legalProfile.get().values }, fields };
}
