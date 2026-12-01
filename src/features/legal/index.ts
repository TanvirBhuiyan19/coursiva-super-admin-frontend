// Public surface of the legal feature: the Legal section of Governance → Policies & terms (lazy, so the feature stays
// off the policies page's first load until the section is opened).
import { lazy } from 'react';

export const LegalSection = lazy(() => import('./components/LegalSection'));
