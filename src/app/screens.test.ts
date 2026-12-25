import { describe, expect, it } from 'vitest';
import { SCREENS, navScreenOf, screenForPath, skeletonFor, type ScreenId } from './screens';
import type { PageKind } from '@/components/ui';

const KINDS: readonly PageKind[] = ['overview', 'table', 'cards', 'form', 'detail', 'report', 'list'];

// The expected kind per screen. Every entry follows the brief's default mapping; the pages are thin wrappers around
// feature components, so the kind was confirmed against what each screen leads with (KPI row, table, cards, form).
// Deviations from the brief: none.
const EXPECTED: Record<ScreenId, PageKind> = {
  overview: 'overview',
  tenants: 'table',
  support: 'table',
  assistant: 'table',
  domains: 'table',
  partners: 'table',
  blog: 'table',
  revenue: 'report',
  growth: 'report',
  usage: 'report',
  liveusage: 'report',
  health: 'report',
  ai: 'report',
  exp: 'report',
  plans: 'cards',
  ext: 'cards',
  proof: 'cards',
  policies: 'form',
  legal: 'form',
  sitelegal: 'form',
  settings: 'form',
  account: 'form',
  announce: 'list',
  audit: 'list',
  compliance: 'table',
  moderation: 'table',
  regions: 'table',
  abuse: 'table',
  flags: 'table',
  connections: 'table',
  monitoring: 'table',
  availability: 'table',
  media: 'table',
  deliver: 'table',
  credentials: 'table',
  standards: 'table',
  api: 'table',
  entitlements: 'table',
  backup: 'table',
  staff: 'table',
};

describe('sidebar highlight', () => {
  it('highlights the list a legal document belongs to: Website → Legal pages or Governance → Policies & terms', () => {
    const editor = (p: string) => navScreenOf(screenForPath(p), p)?.id;
    expect(screenForPath('/governance/legal/platform/terms')?.id).toBe('legal');
    expect(editor('/governance/legal/platform/terms')).toBe('sitelegal');
    expect(editor('/governance/legal/template/privacy')).toBe('policies');
    expect(screenForPath('/website/legal')?.id).toBe('sitelegal');
    expect(editor('/website/legal')).toBe('sitelegal');
  });

  it('leaves screens with their own entry alone', () => {
    expect(navScreenOf(screenForPath('/governance/policies'))?.id).toBe('policies');
    expect(navScreenOf(screenForPath('/support/assistant'))?.id).toBe('assistant');
    expect(navScreenOf(undefined)).toBeUndefined();
  });
});

describe('screen skeleton kinds', () => {
  it('every screen has a skeleton kind', () => {
    for (const s of SCREENS) expect(KINDS, s.id).toContain((s as { skeleton?: PageKind }).skeleton);
  });

  it('matches the expected kind per screen', () => {
    for (const s of SCREENS) expect((s as { skeleton?: PageKind }).skeleton, s.id).toBe(EXPECTED[s.id]);
  });

  it('skeletonFor resolves a pathname to its screen kind', () => {
    expect(skeletonFor('/')).toBe('overview');
    expect(skeletonFor('/analytics/growth')).toBe('report');
    expect(skeletonFor('/tenants')).toBe('table');
    expect(skeletonFor('/nope')).toBe('table');
  });

  it('gives detail routes the detail kind', () => {
    expect(skeletonFor('/tenants/t_123')).toBe('detail');
    expect(skeletonFor('/tenants/t_123/')).toBe('detail');
    expect(skeletonFor('/domains/d_1')).toBe('detail');
    // Domains' own sections are not registrations.
    expect(skeletonFor('/domains/tasks')).toBe('table');
    expect(skeletonFor('/domains/orders')).toBe('table');
    expect(skeletonFor('/domains/settings')).toBe('form');
    expect(skeletonFor('/support/assistant/articles/a_1')).toBe('form');
    expect(skeletonFor('/support/assistant/articles/new')).toBe('form');
  });
});
