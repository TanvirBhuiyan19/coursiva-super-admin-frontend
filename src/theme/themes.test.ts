import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio, luminance, oklchToLinearSrgb } from './oklch';
import { buildTokens, THEMES, type UiMode } from './themes';

const MODES: UiMode[] = ['Light', 'Dark'];
const STYLES = resolve(__dirname, '../styles');
const css = (file: string) => readFileSync(resolve(STYLES, file), 'utf8');
const shellCss = css('shell.css');

/** Every `oklch(l c h)` in a token value, as numbers. */
function oklchs(value: string): [number, number, number][] {
  return [...value.matchAll(/oklch\(([\d.]+) ([\d.]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
}

function toHex(l: number, c: number, h: number) {
  return `#${oklchToLinearSrgb(l, c, h)
    .map((v) => Math.min(1, Math.max(0, v)))
    .map((v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

describe('oklch maths', () => {
  it('matches known sRGB values', () => {
    expect(toHex(1, 0, 0)).toBe('#ffffff');
    expect(toHex(0, 0, 0)).toBe('#000000');
    // oklch(0.628 0.2577 29.23) is sRGB red.
    expect(toHex(0.628, 0.2577, 29.23)).toBe('#ff0000');
    expect(contrastRatio(luminance(1, 0, 0), luminance(0, 0, 0))).toBeCloseTo(21, 1);
  });
});

describe('sidebar group label token (--sbLabel)', () => {
  it.each(THEMES.flatMap(([name]) => MODES.map((mode) => [name, mode] as const)))(
    '%s / %s: is a light brand tint with ≥ 4.5:1 on every sidebar background',
    (brand, mode) => {
      const t = buildTokens(brand, mode);
      const label = oklchs(t['--sbLabel'] ?? '');
      expect(label).toHaveLength(1);
      const [l, c] = label[0]!;
      expect(l).toBeGreaterThanOrEqual(0.82);
      expect(c).toBeGreaterThanOrEqual(0.08); // a real tint, not grey
      const fg = luminance(...label[0]!);
      const backgrounds = [...oklchs(t['--sb']!), ...oklchs(t['--sbH']!), ...oklchs(t['--sbB']!)];
      expect(backgrounds).toHaveLength(3);
      for (const bg of backgrounds) expect(contrastRatio(fg, luminance(...bg))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('gives each brand its own tint', () => {
    const tints = new Set(THEMES.map(([name]) => buildTokens(name, 'Dark')['--sbLabel']));
    expect(tints.size).toBe(THEMES.length);
  });

  it('is what the sidebar group labels use', () => {
    expect(shellCss).toMatch(/\.sb-group-label \{[^}]*color: var\(--sbLabel\)/);
  });
});

describe('tokens', () => {
  it('defines every theme token the shell stylesheet references', () => {
    const defined = new Set(Object.keys(buildTokens('Indigo', 'Light')));
    const allCss = readdirSync(STYLES)
      .filter((f) => f.endsWith('.css'))
      .map(css)
      .join('\n');
    const declaredInCss = new Set([...allCss.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    const used = new Set([...shellCss.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]!));
    const missing = [...used].filter((v) => !defined.has(v) && !declaredInCss.has(v) && !v.startsWith('--font-'));
    expect(missing).toEqual([]);
    for (const mode of MODES) expect(Object.keys(buildTokens('Teal', mode)).sort()).toEqual([...defined].sort());
  });
});
