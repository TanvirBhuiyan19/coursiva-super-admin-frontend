// Word-level diff between two versions of a document (client-side, docs/legal-pages.md §12): sections are aligned by
// their stable anchor id, and each section's heading, "In short" line and body are compared word by word (LCS).
import type { LegalSection } from './types';

export type DiffOp = 'eq' | 'ins' | 'del';
export interface DiffPart {
  op: DiffOp;
  text: string;
}

/** Words and the whitespace between them (whitespace is kept so the text reads as written). */
const tokenize = (s: string) => s.match(/\s+|[^\s]+/g) ?? [];

/** Above this many cells the middle of a diff is shown as one replacement (keeps a huge rewrite from freezing the tab). */
const MAX_CELLS = 4_000_000;

function push(out: DiffPart[], op: DiffOp, text: string) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last?.op === op) last.text += text;
  else out.push({ op, text });
}

/** Word-level diff of `a` → `b`: runs of unchanged (`eq`), removed (`del`) and added (`ins`) text. */
export function diffWords(a: string, b: string): DiffPart[] {
  const x = tokenize(a);
  const y = tokenize(b);
  let start = 0;
  while (start < x.length && start < y.length && x[start] === y[start]) start++;
  let endX = x.length;
  let endY = y.length;
  while (endX > start && endY > start && x[endX - 1] === y[endY - 1]) {
    endX--;
    endY--;
  }
  const out: DiffPart[] = [];
  push(out, 'eq', x.slice(0, start).join(''));
  const mx = x.slice(start, endX);
  const my = y.slice(start, endY);
  const n = mx.length;
  const m = my.length;
  if (n * m > MAX_CELLS) {
    push(out, 'del', mx.join(''));
    push(out, 'ins', my.join(''));
  } else if (n || m) {
    // lcs[i][j] = LCS length of mx[i..] and my[j..], in one flat array.
    const w = m + 1;
    const lcs = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        lcs[i * w + j] =
          mx[i] === my[j] ? (lcs[(i + 1) * w + j + 1] ?? 0) + 1 : Math.max(lcs[(i + 1) * w + j] ?? 0, lcs[i * w + j + 1] ?? 0);
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (mx[i] === my[j]) {
        push(out, 'eq', mx[i++] ?? '');
        j++;
      } else if ((lcs[(i + 1) * w + j] ?? 0) >= (lcs[i * w + j + 1] ?? 0)) push(out, 'del', mx[i++] ?? '');
      else push(out, 'ins', my[j++] ?? '');
    }
    while (i < n) push(out, 'del', mx[i++] ?? '');
    while (j < m) push(out, 'ins', my[j++] ?? '');
  }
  push(out, 'eq', x.slice(endX).join(''));
  return out;
}

export const changed = (parts: readonly DiffPart[]) => parts.some((p) => p.op !== 'eq');

export type SectionChange = 'same' | 'changed' | 'added' | 'removed' | 'moved';

export interface SectionDiff {
  id: string;
  change: SectionChange;
  heading: DiffPart[];
  summary: DiffPart[];
  body: DiffPart[];
}

const whole = (op: DiffOp, s: LegalSection): Pick<SectionDiff, 'heading' | 'summary' | 'body'> => ({
  heading: s.heading ? [{ op, text: s.heading }] : [],
  summary: s.summary ? [{ op, text: s.summary }] : [],
  body: s.body ? [{ op, text: s.body }] : [],
});

/**
 * Sections of `from` → `to`, aligned by id, in `to`'s order with removed sections where they used to be. A section
 * that kept its text but changed place is `moved`.
 */
export function diffSections(from: readonly LegalSection[], to: readonly LegalSection[]): SectionDiff[] {
  const before = new Map(from.map((s, i) => [s.id, { s, i }]));
  const after = new Set(to.map((s) => s.id));
  const out: SectionDiff[] = [];
  const fromOrder = from.filter((s) => after.has(s.id)).map((s) => s.id);
  const toOrder = to.filter((s) => before.has(s.id)).map((s) => s.id);
  to.forEach((s) => {
    const old = before.get(s.id);
    if (!old) {
      out.push({ id: s.id, change: 'added', ...whole('ins', s) });
      return;
    }
    const heading = diffWords(old.s.heading, s.heading);
    const summary = diffWords(old.s.summary, s.summary);
    const body = diffWords(old.s.body, s.body);
    const edited = changed(heading) || changed(summary) || changed(body);
    const moved = fromOrder.indexOf(s.id) !== toOrder.indexOf(s.id);
    out.push({ id: s.id, change: edited ? 'changed' : moved ? 'moved' : 'same', heading, summary, body });
  });
  // Removed sections go back after the section that preceded them in `from` (or first).
  from.forEach((s, i) => {
    if (after.has(s.id)) return;
    const prev = from
      .slice(0, i)
      .reverse()
      .find((p) => out.some((o) => o.id === p.id));
    const at = prev ? out.findIndex((o) => o.id === prev.id) + 1 : 0;
    out.splice(at, 0, { id: s.id, change: 'removed', ...whole('del', s) });
  });
  return out;
}
