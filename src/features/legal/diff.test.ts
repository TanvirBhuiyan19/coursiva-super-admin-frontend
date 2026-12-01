import { describe, expect, it } from 'vitest';
import { diffSections, diffWords, type DiffPart } from './diff';

const text = (parts: DiffPart[], op: DiffPart['op']) =>
  parts
    .filter((p) => p.op === op)
    .map((p) => p.text)
    .join('|');
const rebuild = (parts: DiffPart[], side: 'from' | 'to') =>
  parts
    .filter((p) => p.op === 'eq' || p.op === (side === 'from' ? 'del' : 'ins'))
    .map((p) => p.text)
    .join('');

describe('diffWords', () => {
  it('marks only the words that changed', () => {
    const parts = diffWords('We keep logs for 1 year.', 'We keep audit logs for 2 years.');
    expect(text(parts, 'del').replace(/[|\s]/g, '')).toBe('1year.');
    expect(text(parts, 'ins').replace(/[|\s]/g, '')).toBe('audit2years.');
    expect(parts[0]).toEqual({ op: 'eq', text: 'We keep ' });
    expect(rebuild(parts, 'from')).toBe('We keep logs for 1 year.');
    expect(rebuild(parts, 'to')).toBe('We keep audit logs for 2 years.');
  });

  it('returns one unchanged run for identical text, and whole runs for empty sides', () => {
    expect(diffWords('Same text', 'Same text')).toEqual([{ op: 'eq', text: 'Same text' }]);
    expect(diffWords('', 'New')).toEqual([{ op: 'ins', text: 'New' }]);
    expect(diffWords('Old', '')).toEqual([{ op: 'del', text: 'Old' }]);
  });

  it('keeps {{variables}} as whole words', () => {
    const parts = diffWords('Contact {{support.email}} today', 'Contact {{privacy.email}} today');
    expect(text(parts, 'del')).toBe('{{support.email}}');
    expect(text(parts, 'ins')).toBe('{{privacy.email}}');
  });

  it('rebuilds both sides for any edit (the LCS is consistent)', () => {
    const a = 'the quick brown fox jumps over the lazy dog and runs away';
    const b = 'a quick red fox leaps over the dog and then runs far away';
    const parts = diffWords(a, b);
    expect(rebuild(parts, 'from')).toBe(a);
    expect(rebuild(parts, 'to')).toBe(b);
  });
});

describe('diffSections', () => {
  const s = (id: string, body: string, heading = id) => ({ id, heading, summary: '', body });

  it('aligns sections by id: changed, added, removed (in place), unchanged and moved', () => {
    const from = [s('intro', 'Hello'), s('data', 'We collect email.'), s('old', 'Gone soon'), s('law', 'Delaware')];
    const to = [s('intro', 'Hello'), s('law', 'Delaware'), s('data', 'We collect email and name.'), s('new', 'Brand new')];
    const rows = diffSections(from, to);
    expect(rows.map((r) => [r.id, r.change])).toEqual([
      ['intro', 'same'],
      ['law', 'moved'],
      ['data', 'changed'],
      ['old', 'removed'],
      ['new', 'added'],
    ]);
    const data = rows.find((r) => r.id === 'data')!;
    expect(rebuild(data.body, 'from')).toBe('We collect email.');
    expect(rebuild(data.body, 'to')).toBe('We collect email and name.');
    expect(data.heading).toEqual([{ op: 'eq', text: 'data' }]);
    expect(rows.find((r) => r.id === 'old')!.body).toEqual([{ op: 'del', text: 'Gone soon' }]);
    expect(rows.find((r) => r.id === 'new')!.heading).toEqual([{ op: 'ins', text: 'new' }]);
  });

  it('puts a removed first section first', () => {
    expect(diffSections([s('a', '1'), s('b', '2')], [s('b', '2')]).map((r) => r.id)).toEqual(['a', 'b']);
  });
});
