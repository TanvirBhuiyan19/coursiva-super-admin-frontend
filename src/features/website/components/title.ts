import type { ProofItem } from '../types';

/** How an entry is named in the list, toasts and control labels: name / platform — label / who. */
export const titleOf = (i: ProofItem) =>
  (i.kind === 'testimonial' ? i.name : i.kind === 'badge' ? [i.platform, i.label].filter(Boolean).join(' — ') : i.who) ?? i.id;
