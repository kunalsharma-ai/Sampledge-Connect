/**
 * Colour effects for photos of the 3D avatar. One 4×5 matrix each: the browser previews it as an
 * SVG filter and `paint` puts the same numbers on the finished picture, so both always match
 * (canvas filters do not exist in every browser).
 */
export interface Effect {
  id: string;
  name: string;
  matrix: readonly number[] | null;
}
const row = (r: number, g: number, b: number, add = 0) => [r, g, b, 0, add];
const ALPHA = [0, 0, 0, 1, 0];
/** Saturation `s` (1 = as it is), then contrast `c` around the middle, then a tint per channel. */
function mix(s: number, c = 1, tint: [number, number, number] = [1, 1, 1], lift = 0) {
  const w = [0.2126, 0.7152, 0.0722];
  const add = (1 - c) / 2 + lift;
  return [0, 1, 2].flatMap((i) => {
    const [r, g, b] = w.map((x, j) => (x * (1 - s) + (i === j ? s : 0)) * c * tint[i]!);
    return row(r!, g!, b!, add);
  });
}
export const EFFECTS: readonly Effect[] = [
  { id: 'none', name: 'Original', matrix: null },
  { id: 'vivid', name: 'Vivid', matrix: [...mix(1.45, 1.1), ...ALPHA] },
  { id: 'warm', name: 'Golden', matrix: [...mix(1.1, 1.04, [1.12, 1.01, 0.82]), ...ALPHA] },
  { id: 'cool', name: 'Ice', matrix: [...mix(1.05, 1.04, [0.86, 1, 1.16]), ...ALPHA] },
  { id: 'dreamy', name: 'Dreamy', matrix: [...mix(0.85, 0.82, [1.06, 0.98, 1.08], 0.06), ...ALPHA] },
  { id: 'film', name: 'Film', matrix: [...mix(0.7, 1.16, [1.05, 1, 0.9], 0.02), ...ALPHA] },
  { id: 'neon', name: 'Neon', matrix: [...mix(1.7, 1.18, [1.06, 0.9, 1.2]), ...ALPHA] },
  { id: 'comic', name: 'Comic', matrix: [...mix(1.35, 1.5), ...ALPHA] },
  { id: 'sepia', name: 'Old photo', matrix: [...row(0.393, 0.769, 0.189), ...row(0.349, 0.686, 0.168), ...row(0.272, 0.534, 0.131), ...ALPHA] },
  { id: 'mono', name: 'Black and white', matrix: [...mix(0, 1.12), ...ALPHA] },
]; // prettier-ignore
export const effect = (id: string): Effect => EFFECTS.find((e) => e.id === id) ?? EFFECTS[0]!;

/** Puts the effect on a finished picture. */
export function paint(c: HTMLCanvasElement, { matrix: m }: Effect) {
  if (!m) return c;
  const g = c.getContext('2d')!;
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const [r, gr, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
    d[i] = m[0]! * r + m[1]! * gr + m[2]! * b + m[4]! * 255;
    d[i + 1] = m[5]! * r + m[6]! * gr + m[7]! * b + m[9]! * 255;
    d[i + 2] = m[10]! * r + m[11]! * gr + m[12]! * b + m[14]! * 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
