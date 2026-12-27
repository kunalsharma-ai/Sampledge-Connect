import { parseHex, toHex } from './color.js';

/** Reads and writes a colour as HEX, RGB or HSL text (the icon studio's colour fields). */
export type ColorTextFormat = 'hex' | 'rgb' | 'hsl';

function toHsl(hex: string): [number, number, number] {
  const { r, g, b } = parseHex(hex);
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, Math.round(l * 100)];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === x ? ((y - z) / d) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [Math.round((h * 60 + 360) % 360), Math.round(s * 100), Math.round(l * 100)];
}
function fromHsl(h: number, s: number, l: number): string {
  const [S, L] = [s / 100, l / 100];
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (L - S * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return toHex({ r: f(0), g: f(8), b: f(4) });
}

export function formatColor(hex: string, as: ColorTextFormat): string {
  if (as === 'hex') return hex.toUpperCase();
  if (as === 'rgb') {
    const { r, g, b } = parseHex(hex);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const [h, s, l] = toHsl(hex);
  return `hsl(${h}, ${s}%, ${l}%)`;
}

/** Any of `#0af`, `00AAFF`, `rgb(0 170 255)`, `0, 170, 255` or `hsl(200, 100%, 50%)`; null if not a colour. */
export function parseColor(text: string): string | null {
  const v = text.trim().toLowerCase();
  const short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (short)
    return `#${short
      .slice(1)
      .map((c) => c + c)
      .join('')}`.toUpperCase();
  if (/^#?[0-9a-f]{6}$/.test(v)) return `#${v.replace('#', '')}`.toUpperCase();
  const m = /^(rgb|hsl)?a?\(?\s*(\d{1,3})(?:deg)?[\s,]+(\d{1,3})(%?)[\s,]+(\d{1,3})%?\s*\)?$/.exec(
    v,
  );
  if (!m) return null;
  const [a, b, c] = [Number(m[2]), Number(m[3]), Number(m[5])];
  if (m[1] === 'hsl' || m[4])
    return a <= 360 && b <= 100 && c <= 100 ? fromHsl(a, b, c).toUpperCase() : null;
  return Math.max(a, b, c) <= 255 ? toHex({ r: a, g: b, b: c }).toUpperCase() : null;
}
