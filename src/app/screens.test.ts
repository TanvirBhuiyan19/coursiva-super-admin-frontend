import { describe, expect, it } from 'vitest';
import { navScreenOf, screenForPath } from './screens';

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
