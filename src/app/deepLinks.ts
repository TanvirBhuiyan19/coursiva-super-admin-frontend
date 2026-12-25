// Deep-link registry: every console URL a link may point at — `path?section=<id>&<param>=…#<card-id>`.
//
// - `sections`: the page's `?section=` ids (`useSection`); the first is the default (left out of the URL).
//   Pages import their section list from here, so the registry can't drift from what the page reads.
// - `cards`: ids of the cards / fields a link may target, per section ('' = a page without sections). An id ending in
//   `*` is a prefix for row ids built from data (`task-*` → `task-${id}`).
// - `params`: the other query params the page reads (`useUrlState`).
//
// `src/test/deepLinks.test.ts` collects every literal console link in the source, the mock seeds and both backends'
// console hrefs, and fails when a route, section, param or card isn't listed here — or a listed card isn't rendered.
// The mechanism (scroll, focus, ring) is `useDeepLinkTarget` in components/ui/deepLink.ts.

export const SECTION_IDS = {
  plans: ['pricing', 'features', 'promos'],
  ext: ['catalogue', 'bundle', 'rules'],
  partners: ['applications', 'partners', 'referrals', 'commissions', 'payouts', 'taxForms', 'settings'],
  abuse: ['signals', 'limits', 'blocked'],
  compliance: ['dsars', 'retention', 'processors'],
  policies: ['documents', 'acceptance', 'legal'],
  flags: ['flags', 'status', 'broadcast'],
  connections: ['payments', 'cdn', 'push', 'email', 'ads', 'insights', 'ai', 'security', 'monitoring', 'video', 'oauth'],
  media: ['live', 'drm', 'storage'],
  monitoring: ['overview', 'alerts', 'api', 'jobs', 'datastores', 'infra', 'uptime', 'logs', 'traces', 'settings'],
  deliver: ['domains', 'reputation', 'dedicated', 'suppression'],
  credentials: ['certificates', 'policy'],
  standards: ['support', 'imports', 'a11y'],
  api: ['keys', 'webhooks', 'failed'],
  entitlements: ['modules', 'limits'],
  backup: ['points', 'policy', 'exports', 'activity'],
  settings: [
    'platform',
    'signup',
    'branding',
    'legal',
    'email',
    'security',
    'billing',
    'tax',
    'payments',
    'notifications',
    'sounds',
    'integrations',
    'maintenance',
    'appearance',
  ],
  proof: ['facts', 'testimonials', 'badges', 'results'],
  blog: ['posts', 'taxonomy', 'authors', 'subscribers'],
  sitelegal: ['documents', 'details', 'acceptances'],
} as const;

export interface DeepLinkPage {
  /** Route pattern; `:x` matches one dynamic segment. */
  path: string;
  sections?: readonly string[];
  cards?: Readonly<Record<string, readonly string[]>>;
  params?: readonly string[];
}

const P = (path: string, rest: Omit<DeepLinkPage, 'path'> = {}): DeepLinkPage => ({ path, ...rest });

export const DEEP_LINK_PAGES: readonly DeepLinkPage[] = [
  P('/', { params: ['range'] }),
  P('/login'),
  P('/forgot-password'),
  P('/reset-password', { params: ['token', 'email', 'invite'] }),
  P('/account'),

  // Main
  P('/tenants', { params: ['q', 'segment', 'plan', 'status', 'sort', 'page'] }),
  P('/tenants/:id', { params: ['q', 'segment', 'plan', 'status', 'sort', 'page'] }),
  P('/support', { params: ['view', 'q', 'ticket', 'page', 'tenant'], cards: { '': ['support-tickets'] } }),
  P('/support/assistant', { params: ['from', 'to'], cards: { '': ['assistant-budget-usage'] } }),
  P('/support/assistant/gaps', { params: ['kind', 'page', 'conversation'] }),
  P('/support/assistant/articles', { params: ['status', 'q', 'page'] }),
  P('/support/assistant/articles/new'),
  P('/support/assistant/articles/:id'),
  P('/support/assistant/settings', { cards: { '': ['assistant-connection', 'assistant-enabled', 'assistant-budget'] } }),
  P('/domains', { params: ['q', 'status', 'tenant', 'expiring', 'page'] }),
  P('/domains/:id', { params: ['q', 'status', 'tenant', 'expiring', 'page'] }),
  P('/domains/tasks', { params: ['status', 'kind', 'tenant', 'page'], cards: { '': ['task-*'] } }),
  P('/domains/orders', { params: ['status', 'kind', 'tenant', 'page'], cards: { '': ['order-*'] } }),
  P('/domains/settings'),

  // Business
  P('/revenue', {
    params: ['invoice', 'page', 'tenant', 'dunningPage', 'overagesPage'],
    cards: { '': ['revenue-invoices', 'revenue-payouts', 'revenue-dunning', 'revenue-overages'] },
  }),
  P('/plans', {
    sections: SECTION_IDS.plans,
    params: ['view', 'status', 'q', 'page', 'drawer', 'id'],
    cards: { pricing: ['plans-addons'] },
  }),
  P('/extensions', { sections: SECTION_IDS.ext, cards: { catalogue: ['ext-catalogue'] } }),
  P('/partners', {
    sections: SECTION_IDS.partners,
    params: ['page', 'q', 'status', 'rpage', 'rstatus', 'cpage', 'cstatus', 'bpage', 'tpage', 'batch'],
    cards: { payouts: ['partner-batches', 'partner-batch'] },
  }),
  P('/website/proof', { sections: SECTION_IDS.proof }),
  P('/website/blog', {
    sections: SECTION_IDS.blog,
    // `stats` + `days`: a post's stats drawer; `sub*`: the subscribers list.
    params: ['status', 'category', 'tag', 'featured', 'locale', 'q', 'page', 'stats', 'days', 'subStatus', 'subQ', 'subPage'],
    cards: {
      posts: ['blog-posts'],
      taxonomy: ['blog-categories', 'blog-tags'],
      authors: ['blog-authors'],
      subscribers: ['blog-subscribers'],
    },
  }),
  // The full-page post editor (`/new` for a new post); its sidebar panels are cards.
  P('/website/blog/posts/:id', {
    cards: {
      '': ['blog-panel-publish', 'blog-panel-cover', 'blog-panel-organise', 'blog-panel-cta', 'blog-panel-seo', 'blog-panel-revisions'],
    },
  }),
  P('/website/legal', {
    sections: SECTION_IDS.sitelegal,
    params: ['legalDoc', 'legalQ', 'legalPage'],
    // `legal-profile-<variable key, dots and underscores as hyphens>`: one legal profile field.
    cards: { documents: ['legal-platform'], details: ['legal-profile', 'legal-profile-*'], acceptances: ['legal-acceptances'] },
  }),
  P('/analytics/growth', { params: ['health', 'healthPage'] }),
  P('/analytics/usage'),
  P('/analytics/live', { params: ['period'] }),
  P('/analytics/health'),
  P('/analytics/ai', { params: ['tenants', 'tenantsPage'], cards: { '': ['ai-cap'] } }),
  P('/analytics/experiments'),

  // Trust
  P('/governance/compliance', { sections: SECTION_IDS.compliance, params: ['dsarPage'], cards: { dsars: ['compliance-dsars'] } }),
  P('/governance/moderation', {
    params: ['strikesPage', 'severity', 'status', 'page'],
    cards: { '': ['moderation-reports'] },
  }),
  P('/governance/policies', {
    sections: SECTION_IDS.policies,
    params: ['doc', 'acceptanceQ', 'acceptancePage'],
    cards: { legal: ['legal-templates'] },
  }),
  P('/governance/legal'),
  P('/governance/legal/:scope/:key', { cards: { '': ['legal-checklist', 'legal-preview', 'legal-history'] } }),
  P('/governance/regions', { params: ['regionQ', 'region', 'regionPage'] }),
  P('/governance/abuse', { sections: SECTION_IDS.abuse, params: ['signalsPage', 'ipsQ', 'ipsPage'] }),
  P('/audit', { params: ['q', 'category', 'page'] }),

  // Platform
  P('/platform/flags', { sections: SECTION_IDS.flags, cards: { status: ['system-status'] } }),
  P('/platform/connections', {
    sections: SECTION_IDS.connections,
    // `conn-<key>`: the test checks each linked key is a connection of that section's kind.
    cards: Object.fromEntries(SECTION_IDS.connections.map((s) => [s, ['conn-*']])),
  }),
  // Monitoring: the range and auto-refresh apply to every section; `route`/`method` open an API route's drill-down,
  // the log filters search Loki, `trace` opens a trace's waterfall; `hStatus`/`hSeverity`/`page` filter Settings' alert history.
  P('/platform/monitoring', {
    sections: SECTION_IDS.monitoring,
    params: [
      'range',
      'refresh',
      'route',
      'method',
      'service',
      'level',
      'q',
      'requestId',
      'tenantId',
      'traceId',
      'trace',
      'hStatus',
      'hSeverity',
      'page',
    ],
    cards: {
      overview: ['mon-slos', 'mon-alerts-summary', 'mon-instances', 'mon-readiness'],
      alerts: ['mon-alerts', 'mon-silences', 'mon-rules'],
      api: ['mon-routes', 'mon-route'],
      jobs: ['mon-job-failures'],
      infra: ['mon-targets'],
      uptime: ['mon-probes'],
      logs: ['mon-logs'],
      traces: ['mon-trace', 'mon-traces-slow', 'mon-traces-errors'],
      settings: [
        'mon-settings-switch',
        'mon-settings-advanced',
        'mon-settings-health',
        'mon-settings-general',
        'mon-settings-targets',
        'mon-settings-channels',
        'mon-settings-rules',
        'mon-settings-history',
        'mon-settings-checks',
        'mon-settings-maintenance',
        'mon-settings-transfer',
      ],
    },
  }),
  // `avail-<group>`: a group card; `avail-cap-<key>`: one capability's row (e.g. from the tenant drawer's modules).
  P('/platform/availability', { params: ['q', 'show'], cards: { '': ['avail-*', 'avail-cap-*'] } }),
  P('/platform/media', {
    sections: SECTION_IDS.media,
    params: ['usageQ', 'usagePage'],
    cards: { live: ['media-live-rooms'], drm: ['conn-*'], storage: ['conn-*', 'setting-image-delivery'] },
  }),
  P('/platform/deliverability', {
    sections: SECTION_IDS.deliver,
    cards: { domains: ['deliver-domains'], reputation: ['deliver-ips'], dedicated: ['deliver-dedicated'] },
  }),
  P('/platform/certificates', { sections: SECTION_IDS.credentials, params: ['q', 'page'] }),
  P('/platform/standards', { sections: SECTION_IDS.standards, params: ['importsPage'] }),
  P('/platform/api', { sections: SECTION_IDS.api, params: ['keysPage', 'failedPage'] }),
  P('/platform/entitlements', {
    sections: SECTION_IDS.entitlements,
    params: ['q'],
    cards: { modules: ['ent-summary', 'ent-modules'], limits: ['ent-limits'] },
  }),
  P('/platform/backup', {
    sections: SECTION_IDS.backup,
    params: ['restoresPage', 'pointsPage', 'exportsPage', 'activityPage', 'export'],
    cards: { '': ['backup-restore'], points: ['backup-points'], exports: ['backup-exports'] },
  }),
  // `setting-<kebab key>` (settingAnchor): the test checks the key is a field of that section.
  P('/settings', { sections: SECTION_IDS.settings, cards: Object.fromEntries(SECTION_IDS.settings.map((s) => [s, ['setting-*']])) }),
  P('/announcements', { params: ['page'] }),
  P('/staff', { params: ['q', 'role', 'member'] }),
];

export interface DeepLinkProblem {
  href: string;
  problem: string;
}

const segMatch = (pattern: string, path: string) => {
  const a = pattern.split('/');
  const b = path.split('/');
  return a.length === b.length && a.every((s, i) => s === b[i] || (s.startsWith(':') && !!b[i]));
};

/** The registered page a console path belongs to (exact routes win over `:param` ones). */
export function deepLinkPage(pathname: string): DeepLinkPage | undefined {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return DEEP_LINK_PAGES.find((p) => p.path === clean) ?? DEEP_LINK_PAGES.find((p) => segMatch(p.path, clean));
}

/**
 * Why `href` (a console-relative URL; a `*` stands for a dynamic value) isn't a valid deep link, or null.
 * A `*` in the section skips the section check; a card id ending in `*` must match a registered prefix.
 */
export function checkDeepLink(href: string): string | null {
  const [beforeHash = '', hash] = href.split('#', 2);
  const [pathname = '', search = ''] = beforeHash.split('?', 2);
  const page = deepLinkPage(pathname.replace(/\*/g, 'x'));
  if (!page) return `no console page at ${pathname}`;
  const params = new URLSearchParams(search);
  let section = '';
  for (const key of params.keys()) {
    if (key === 'section') continue;
    if (!page.params?.includes(key)) return `${page.path} doesn't read ?${key}=`;
  }
  const raw = params.get('section');
  if (raw !== null) {
    if (!page.sections) return `${page.path} has no sections (it doesn't read ?section=)`;
    if (raw !== '*' && !page.sections.includes(raw)) return `${page.path} has no section "${raw}" (${page.sections.join(', ')})`;
    section = raw;
  } else if (page.sections) {
    section = page.sections[0] ?? '';
  }
  if (hash !== undefined) {
    if (!hash) return 'empty #card id';
    const cards =
      section === '*' ? Object.values(page.cards ?? {}).flat() : [...(page.cards?.[section] ?? []), ...(page.cards?.[''] ?? [])];
    const ok = cards.some((c) => (c.endsWith('*') ? hash.startsWith(c.slice(0, -1)) : c === hash));
    if (!ok) return `${page.path}${section ? `?section=${section}` : ''} has no card "#${hash}" (${cards.join(', ') || 'none registered'})`;
  }
  return null;
}
