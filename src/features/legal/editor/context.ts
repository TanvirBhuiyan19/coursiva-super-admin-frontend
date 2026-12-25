// The variables of a legal document's scope, for the chips inside its editors.
import { createContext } from 'react';
import type { LegalVariable } from '../types';

/** The variables of the document's scope, by key (with current values), for the chips' state and tooltips. */
export interface LegalVariablesValue {
  byKey: ReadonlyMap<string, LegalVariable>;
}
export const LegalVariablesContext = createContext<LegalVariablesValue | null>(null);
