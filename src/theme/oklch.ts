// Minimal OKLCH → sRGB maths (Björn Ottosson's OKLab matrices) for deriving in-gamut tints and checking contrast.

/** Linear-light sRGB channels for an oklch colour (may fall outside 0–1 when the colour is out of gamut). */
export function oklchToLinearSrgb(l: number, c: number, h: number): [number, number, number] {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1,
    -1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1,
    -0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1,
  ];
}

export function inSrgbGamut(l: number, c: number, h: number): boolean {
  return oklchToLinearSrgb(l, c, h).every((v) => v >= -1e-4 && v <= 1 + 1e-4);
}

/** WCAG relative luminance (channels clipped to the sRGB gamut, as browsers render them). */
export function luminance(l: number, c: number, h: number): number {
  const [r, g, b] = oklchToLinearSrgb(l, c, h).map((v) => Math.min(1, Math.max(0, v))) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(y1: number, y2: number): number {
  return (Math.max(y1, y2) + 0.05) / (Math.min(y1, y2) + 0.05);
}

/**
 * A light, saturated tint of a hue for text on the dark sidebar: as light as possible (≤ maxL) while keeping the
 * requested chroma inside sRGB, never darker than minL (chroma is then reduced to fit), so every brand gets a
 * vivid tint of its own hue instead of a clipped, hue-shifted one.
 */
export function lightTint(h: number, chroma: number, maxL = 0.9, minL = 0.82): [l: number, c: number] {
  let l = maxL;
  while (l > minL + 1e-9 && !inSrgbGamut(l, chroma, h)) l = Math.round((l - 0.01) * 100) / 100;
  if (inSrgbGamut(l, chroma, h)) return [l, Math.floor(chroma * 1000) / 1000];
  let lo = 0;
  let hi = chroma;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (inSrgbGamut(l, mid, h)) lo = mid;
    else hi = mid;
  }
  return [l, Math.floor(lo * 1000) / 1000];
}
