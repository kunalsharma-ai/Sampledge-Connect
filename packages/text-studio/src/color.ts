import type { StudioFill } from '@sampledge/contracts';

export type RGBA = [number, number, number, number];

export function hexToRgba(hex: string): RGBA {
  const h = hex.replace('#', '');
  const n = (i: number) => Number.parseInt(h.slice(i, i + 2), 16);
  return [n(0), n(2), n(4), h.length >= 8 ? n(6) / 255 : 1];
}

export const rgbaCss = ([r, g, b, a]: RGBA) =>
  `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${+a.toFixed(3)})`;

/** Rotate hue by `deg` (keeps lightness), for rainbow cycling and holographic shifts. */
export function hueRotate([r, g, b, a]: RGBA, deg: number): RGBA {
  if (!deg) return [r, g, b, a];
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // W3C hue-rotate matrix
  const m = [
    0.213 + cos * 0.787 - sin * 0.213,
    0.715 - cos * 0.715 - sin * 0.715,
    0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143,
    0.715 + cos * 0.285 + sin * 0.14,
    0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787,
    0.715 - cos * 0.715 + sin * 0.715,
    0.072 + cos * 0.928 + sin * 0.072,
  ];
  const cl = (v: number) => Math.max(0, Math.min(255, v));
  return [
    cl(m[0]! * r + m[1]! * g + m[2]! * b),
    cl(m[3]! * r + m[4]! * g + m[5]! * b),
    cl(m[6]! * r + m[7]! * g + m[8]! * b),
    a,
  ];
}

export const mix = (a: RGBA, b: RGBA, k: number): RGBA => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
  a[3] + (b[3] - a[3]) * k,
];

/** Colour at 0..1 along evenly spaced stops; `wrap` makes the gradient seamless when shifted. */
export function colorAt(stops: readonly RGBA[], p: number, wrap = false): RGBA {
  if (stops.length === 1) return stops[0]!;
  const list = wrap ? [...stops, stops[0]!] : stops;
  let x = wrap ? p - Math.floor(p) : Math.max(0, Math.min(1, p));
  x *= list.length - 1;
  const i = Math.min(list.length - 2, Math.floor(x));
  return mix(list[i]!, list[i + 1]!, x - i);
}

/** A representative solid colour for a fill (swatches, outlines, mobile fallbacks). */
export function fillMainColor(f: StudioFill): string {
  if (f.k === 'solid') return f.c;
  if (f.k === 'grad') return f.stops[Math.floor(f.stops.length / 2)]!;
  return 'transparent';
}

/** CSS background for a fill (swatches and UI previews). */
export function fillCss(f: StudioFill): string {
  if (f.k === 'none') return 'transparent';
  if (f.k === 'solid') return f.c;
  return f.radial
    ? `radial-gradient(circle, ${f.stops.join(', ')})`
    : `linear-gradient(${(f.angle + 90) % 360}deg, ${f.stops.join(', ')})`;
}

/** Relative luminance 0..1 (WCAG) of a hex colour. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgba(hex).map((v, i) => (i < 3 ? v / 255 : v)) as RGBA;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** Average colour of a fill (for contrast checks). */
export function fillAverage(f: StudioFill): string {
  if (f.k === 'solid') return f.c.slice(0, 7);
  if (f.k === 'none') return '#000000';
  const s = f.stops.map(hexToRgba);
  const avg = s.reduce((acc, c) => [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2], 1] as RGBA, [
    0, 0, 0, 1,
  ] as RGBA);
  const h = (v: number) =>
    Math.round(v / s.length)
      .toString(16)
      .padStart(2, '0');
  return `#${h(avg[0])}${h(avg[1])}${h(avg[2])}`;
}
