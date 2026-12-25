// Deep-link contract: every console link in the source (components, the command palette, mock seeds) and every
// console href the two backends generate lands on a registered page, `?section=` and `#card` (app/deepLinks.ts),
// and every registered card id is actually rendered somewhere. A renamed section, a moved card or a stale backend path
// fails here.
import { describe, expect, it } from 'vitest';
import { checkDeepLink, DEEP_LINK_PAGES, deepLinkPage } from '@/app/deepLinks';
import { SCREENS } from '@/app/screens';
import { CAPABILITIES, CAPABILITY_GROUPS, CONNECTIONS as PLATFORM_CONNECTIONS } from '@/features/platform/mock';
import { CONNECTIONS as MEDIA_CONNECTIONS } from '@/features/media/mock';
import { SECTION_FIELDS, settingAnchor } from '@/features/settings/components/sectionConfig';

const sources = import.meta.glob<string>(
  ['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}', '!../**/*.stories.tsx', '!../**/openapi.ts', '!../test/**'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);
// The backends' single source of console URLs, read from the sibling checkouts (skipped when the console is checked out
// on its own). Outside Vite's root, so read with node:fs (the app tsconfig has no Node types: a minimal shape here).
interface FsLike {
  existsSync(path: URL): boolean;
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fsModule = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsModule)) as FsLike;
const backends = Object.fromEntries(
  ['../../../backend-golang/internal/consolelinks/consolelinks.go', '../../../backend/app/Modules/Platform/Directory/ConsoleLinks.php']
    .map((rel) => [rel, new URL(rel, import.meta.url)] as const)
    .filter(([, url]) => fs.existsSync(url))
    .map(([rel, url]) => [rel, fs.readFileSync(url, 'utf8')]),
);

const pathOfScreen = Object.fromEntries((SCREENS as readonly { id: string; path: string }[]).map((s) => [s.id, s.path]));
/** Contexts that make a '/…' string a link (not an API path): JSX `to`/`href`, link objects, navigate/go calls. */
const LINK_CONTEXT = /(?:\bto=\{?|\bto:\s*|\bhref:\s*|\bhref=\{?|\bnavigate\(\s*(?:\{\s*pathname:\s*)?|\bgo\(|\bpathname:\s*)$/;
const API_CONTEXT = /(?:\bapi\.\w+\(|\broute\(|\bhttp\.\w+\(|\bdownload\(|\bget\(|\bpost\(|\bput\(|\bpatch\(|\bdelete\()\s*$/;

interface Found {
  file: string;
  href: string;
}

/** Console link literals in one source file; `${…}` parts become `*` (`${pathOf('x')}` becomes the screen's path). */
function linksIn(file: string, src: string): Found[] {
  const out: Found[] = [];
  const text = src
    // Comment lines (docs show example URLs) aren't links.
    .replace(/^\s*(?:\/\/|\/\*|\*).*$/gm, '')
    .replace(/\$\{pathOf\('(\w+)'\)\}/g, (_, id: string) => pathOfScreen[id] ?? `/__unknown_screen_${id}`);
  const literal = /'(\/[^'\n]*)'|"(\/[^"\n]*)"|`(\/[^`]*)`/g;
  for (const m of text.matchAll(literal)) {
    const raw = m[1] ?? m[2] ?? m[3] ?? '';
    if (raw.startsWith('//') || raw.startsWith('/api')) continue;
    const before = text.slice(Math.max(0, m.index - 60), m.index);
    const deep = raw.includes('?section=') || /#[\w$]/.test(raw);
    if (API_CONTEXT.test(before)) continue;
    if (!deep && !LINK_CONTEXT.test(before)) continue;
    out.push({ file, href: raw.replace(/\$\{[^}]*\}/g, '*') });
  }
  return out;
}

/** Hrefs a backend helper file returns: consts and single-expression returns, non-literal operands as `*`. */
function backendLinks(file: string, src: string): Found[] {
  const out: Found[] = [];
  const go = file.endsWith('.go');
  const lines = src
    .split('\n')
    .filter((l) => (go ? /^\s*(?:\w+\s*=\s*"\/|return\s+"\/)/ : /^\s*(?:public const \w+ = '\/|return\s+'\/)/).test(l));
  for (const line of lines) {
    const expr = line.replace(go ? /^\s*(?:\w+\s*=|return)\s*/ : /^\s*(?:public const \w+ =|return)\s*/, '').replace(/;\s*$/, '');
    const parts = go ? expr.split(/\s*\+\s*/) : expr.split(/\s*\.\s*(?=['a-z])/);
    out.push({
      file,
      href: parts
        .map((p) => {
          const lit = go ? /^"(.*)"$/.exec(p.trim()) : /^'(.*)'$/.exec(p.trim());
          return lit ? (lit[1] ?? '') : '*';
        })
        .join(''),
    });
  }
  return out;
}

const all = Object.entries(sources).flatMap(([file, src]) => linksIn(file, src));
const backendFound = Object.entries(backends).map(([file, src]) => ({ file, links: backendLinks(file, src) }));

const connectionKind = new Map<string, string>([
  ...PLATFORM_CONNECTIONS.map((c) => [c.key, c.kind] as [string, string]),
  ...MEDIA_CONNECTIONS.map((c) => [c.key, c.kind] as [string, string]),
]);

/** Beyond the registry: data-keyed card ids name something real (a connection of that tab, a group, a setting). */
function checkKeyedCard(href: string): string | null {
  const [beforeHash = '', hash = ''] = href.split('#', 2);
  if (!hash || hash.endsWith('*')) return null;
  const [pathname = '', search = ''] = beforeHash.split('?', 2);
  const page = deepLinkPage(pathname);
  const section = new URLSearchParams(search).get('section') ?? page?.sections?.[0] ?? '';
  if (hash.startsWith('conn-')) {
    const kind = connectionKind.get(hash.slice(5));
    if (!kind) return `no connection "${hash.slice(5)}"`;
    if (section !== '*' && kind !== section) return `connection "${hash.slice(5)}" is on the "${kind}" tab, not "${section}"`;
  }
  if (hash.startsWith('avail-cap-')) {
    if (!CAPABILITIES.some((c) => `avail-cap-${c.key}` === hash)) return `no availability capability "${hash.slice(10)}"`;
  } else if (hash.startsWith('avail-') && !CAPABILITY_GROUPS.some((g) => `avail-${g.key}` === hash))
    return `no availability group "${hash}"`;
  if (hash.startsWith('setting-')) {
    const fields = (SECTION_FIELDS as Record<string, readonly { key: string }[]>)[section] ?? [];
    if (!fields.some((f) => settingAnchor(f.key) === hash)) return `no setting "${hash}" in the ${section} section`;
  }
  return null;
}

describe('console deep links', () => {
  it('finds the links (the scanner still works)', () => {
    expect(all.length).toBeGreaterThan(40);
    expect(all.map((l) => l.href)).toContain('/platform/connections?section=ai#conn-anthropic');
    expect(all.map((l) => l.href)).toContain('/support/assistant/settings#assistant-budget');
  });

  it('every console link in the source lands on a registered page, section, param and card', () => {
    const problems = all
      .map((l) => ({ ...l, problem: checkDeepLink(l.href) ?? checkKeyedCard(l.href) }))
      .filter((l) => l.problem)
      .map((l) => `${l.file}: ${l.href} — ${l.problem ?? ''}`);
    expect(problems).toEqual([]);
  });

  it('every registered page is a real route', () => {
    const screenPaths = new Set((SCREENS as readonly { path: string }[]).map((s) => s.path));
    const extra = new Set(['/login', '/forgot-password', '/reset-password']);
    for (const p of DEEP_LINK_PAGES) {
      const owner = [...screenPaths].some((s) => p.path === s || (s !== '/' && p.path.startsWith(`${s}/`)));
      expect(owner || extra.has(p.path), p.path).toBe(true);
    }
    // And every screen is registered.
    for (const s of screenPaths)
      expect(
        DEEP_LINK_PAGES.some((p) => p.path === s),
        s,
      ).toBe(true);
  });

  it('every registered card id is rendered by some component', () => {
    const code = Object.entries(sources)
      .filter(([file]) => !file.endsWith('app/deepLinks.ts'))
      .map(([, src]) => src)
      .join('\n');
    const missing: string[] = [];
    for (const p of DEEP_LINK_PAGES)
      for (const id of Object.values(p.cards ?? {}).flat()) {
        if (id.endsWith('*')) {
          if (!code.includes(`\`${id.slice(0, -1)}\${`)) missing.push(`${p.path} #${id}`);
        } else if (!new RegExp(`["']${id}["']`).test(code)) missing.push(`${p.path} #${id}`);
      }
    expect(missing).toEqual([]);
  });

  it('the checker rejects mismatches', () => {
    expect(checkDeepLink('/settings?section=billing')).toBeNull();
    expect(checkDeepLink('/settings?section=bill')).toMatch(/no section/);
    expect(checkDeepLink('/backup')).toMatch(/no console page/);
    expect(checkDeepLink('/tenants?tenant=tn_1')).toMatch(/doesn't read \?tenant=/);
    expect(checkDeepLink('/support?section=assistant')).toMatch(/no sections/);
    expect(checkDeepLink('/platform/connections?section=ai#nope')).toMatch(/no card/);
    expect(checkKeyedCard('/platform/connections?section=cdn#conn-anthropic')).toMatch(/"ai" tab/);
    expect(checkKeyedCard('/settings?section=billing#setting-require-staff-two-factor')).toMatch(/no setting/);
  });

  describe.skipIf(backendFound.length < 2)('backend console hrefs (Go internal/consolelinks, Laravel ConsoleLinks)', () => {
    it('land on registered pages, sections and cards', () => {
      const problems = backendFound
        .flatMap((b) => b.links)
        .map((l) => ({ ...l, problem: checkDeepLink(l.href) ?? checkKeyedCard(l.href) }))
        .filter((l) => l.problem)
        .map((l) => `${l.file}: ${l.href} — ${l.problem ?? ''}`);
      expect(problems).toEqual([]);
    });

    it('are identical in both backends', () => {
      const [a, b] = backendFound.map((x) => x.links.map((l) => l.href).sort());
      expect(a?.length).toBeGreaterThan(10);
      expect(a).toEqual(b);
    });
  });
});
