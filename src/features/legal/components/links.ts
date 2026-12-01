// Console links of the legal feature (registered in app/deepLinks.ts).
import { toCamel } from '@/lib/api/case';
import type { LegalScope } from '../types';

export const editorPath = (scope: LegalScope, key: string) => `/governance/legal/${scope}/${encodeURIComponent(key)}`;

/** Where a document's list lives: coursiva.com's on Website → Legal pages, the templates on Governance → Policies → Legal. */
export const SITE_LEGAL_HREF = '/website/legal';
export const listHref = (scope: LegalScope) =>
  scope === 'platform' ? `${SITE_LEGAL_HREF}#legal-platform` : '/governance/policies?section=legal#legal-templates';

export const PROFILE_HREF = `${SITE_LEGAL_HREF}?section=details#legal-profile`;

/**
 * The console setting a variable comes from (`legal_company_name`) → its field in Settings: the legal_* fields are in
 * the Legal section, the rest (platform name, support email) in Platform.
 */
export function settingHref(setting: string) {
  const anchor = toCamel(setting).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const section = setting.startsWith('legal_') ? 'legal' : 'platform';
  return `/settings?section=${section}#setting-${anchor}`;
}
