import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enterRow, enterRowRef, ROW_ANIMATE_MAX, ROW_STAGGER, ROW_STAGGER_CAP } from './motion';

interface Call {
  el: Element;
  frames: Keyframe[];
  opts: KeyframeAnimationOptions;
}
let calls: Call[] = [];
let reduce = false;

beforeEach(() => {
  calls = [];
  reduce = false;
  // jsdom has no Web Animations API: record what would play.
  Element.prototype.animate = function (this: Element, frames: Keyframe[], opts: KeyframeAnimationOptions) {
    calls.push({ el: this, frames, opts });
    return {} as Animation;
  };
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce'), media: query }) as MediaQueryList);
});
afterEach(() => {
  delete (Element.prototype as Partial<Element>).animate;
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

/** Mounts `n` rows into `parent` in one commit and lets the batch run. */
async function mount(parent: HTMLElement, n: number, register: (el: HTMLElement) => void = enterRow) {
  const rows = Array.from({ length: n }, () => parent.appendChild(document.createElement('div')));
  rows.forEach(register);
  await Promise.resolve();
  return rows;
}
const body = () => document.body.appendChild(document.createElement('div'));
const delays = () => calls.map((c) => c.opts.delay ?? 0);
const opening = (c: Call) => c.frames[0]?.transform === 'translateY(4px)';
const freshDown = (c: Call) => c.frames[0]?.transform === 'translateY(-6px)';
const cascade = (n: number) => Array.from({ length: n }, (_, i) => Math.min(i, ROW_STAGGER_CAP) * ROW_STAGGER);

describe('enterRow', () => {
  it('opens the first batch top to bottom with a capped stagger', async () => {
    const rows = await mount(body(), 12);
    expect(calls.map((c) => c.el)).toEqual(rows);
    expect(calls.every(opening)).toBe(true);
    expect(delays()).toEqual(cascade(12));
    expect(delays()[1]).toBe(30);
    expect(Math.max(...delays())).toBe(ROW_STAGGER_CAP * ROW_STAGGER);
  });

  it('leaves rows past the cap to appear without motion', async () => {
    await mount(body(), 40);
    expect(calls).toHaveLength(ROW_ANIMATE_MAX);
  });

  it('opens a large later batch (a page or filter change) top to bottom too', async () => {
    const parent = body();
    const first = await mount(parent, 10);
    first.forEach((r) => r.remove());
    calls = [];
    await mount(parent, 10);
    expect(calls).toHaveLength(10);
    expect(calls.every(opening)).toBe(true);
    expect(delays()).toEqual(cascade(10));
  });

  it('gives a few new rows after a refetch the fresh fade-down', async () => {
    const parent = body();
    await mount(parent, 6);
    calls = [];
    await mount(parent, 2);
    expect(calls).toHaveLength(2);
    expect(calls.every(freshDown)).toBe(true);
  });

  it('never replays a row it has seen (StrictMode, re-sorting)', async () => {
    const parent = body();
    const rows = await mount(parent, 3);
    calls = [];
    parent.prepend(rows[2]!);
    rows.forEach(enterRow);
    await Promise.resolve();
    expect(calls).toHaveLength(0);
  });

  it('works as a ref callback for <tr> and <li> rows', async () => {
    const tbody = document.body.appendChild(document.createElement('table')).appendChild(document.createElement('tbody'));
    const rows = Array.from({ length: 3 }, () => tbody.appendChild(document.createElement('tr')));
    rows.forEach(enterRowRef);
    enterRowRef(null);
    await Promise.resolve();
    expect(calls.map((c) => c.el)).toEqual(rows);
    expect(delays()).toEqual(cascade(3));
  });

  it('plays nothing under reduced motion', async () => {
    reduce = true;
    const parent = body();
    await mount(parent, 5);
    await mount(parent, 5);
    await mount(parent, 1);
    expect(calls).toHaveLength(0);
  });
});
