/**
 * Backgrounds from openly licensed (CC0) 360° photos, as an out-of-focus view with the horizon where
 * the studio's camera has it. Runs in a browser (see run.cjs), because three.js reads the format.
 */
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';

const W = 960;
const H = 720;
/** Must match HORIZON in apps/web/lib/avatar3d/stage.ts. */
const HORIZON = 0.81;
const VIEW = 100;

/** Name here: photo, direction in degrees, brightness, colour cast. */
export const PLACES: Record<string, [string, number, number, [number, number, number]?]> = {
  sunset: ['sunrise', 20, 0.75, [1.12, 0.92, 0.72]],
  sky: ['sky', 40, 0.85],
  beach: ['venice', 90, 0.9],
  mountains: ['dawn', 140, 1.05],
  garden: ['sunrise', -60, 1.05],
  park: ['park', 130, 1],
  forest: ['forest', 140, 1],
  town: ['sunset', -60, 1],
  street: ['city', 50, 0.9],
  home: ['apartment', 40, 0.85],
  office: ['lobby', 30, 0.8],
  arcade: ['esplanade', -60, 0.85],
  hall: ['hall', 160, 0.9],
  loft: ['warehouse', 0, 0.85],
};

/** Texels the compression broke (negative or no number) take the middle of their neighbours. */
function mend(d: Float32Array, w: number, h: number, ch: number) {
  const bad = (i: number) => {
    const [r, g, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
    const m = Math.max(r, g, b);
    return !(r >= 0 && g >= 0 && b >= 0) || (b > 0.05 && r + g < b * 0.25) || m > 60;
  };
  const out = d.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * ch;
      if (!bad(i)) continue;
      const near: number[] = [];
      for (let r = 1; r < 6 && near.length < 4; r++)
        for (let v = -r; v <= r; v++)
          for (let u = -r; u <= r; u++) {
            const k = (Math.min(h - 1, Math.max(0, y + v)) * w + ((x + u + w) % w)) * ch;
            if (!bad(k)) near.push(k);
          }
      for (let c = 0; c < 3; c++) {
        const s = near.map((k) => d[k + c]!).sort((a, b) => a - b);
        out[i + c] = s[s.length >> 1] ?? 1;
      }
    }
  return out;
}
/** The usual filmic curve, then sRGB. */
const film = (x: number) =>
  255 * Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)) ** (1 / 2.2);

export async function place(id: string) {
  const [file, yaw, light, cast = [1, 1, 1]] = PLACES[id]!;
  const t = await new EXRLoader().setDataType(THREE.FloatType).loadAsync(`/source/${file}.exr`);
  const { width: tw, height: th } = t.image as { width: number; height: number };
  const raw = t.image.data as Float32Array;
  const ch = raw.length / (tw * th);
  const data = mend(raw, tw, th, ch);
  const c = document.createElement('canvas');
  [c.width, c.height] = [W, H];
  const g = c.getContext('2d')!;
  const im = g.createImageData(W, H);
  const f = W / 2 / Math.tan((VIEW * Math.PI) / 360);
  const at = (x: number, y: number, k: number) =>
    Math.min(8, data[(Math.min(th - 1, Math.max(0, y)) * tw + ((x + tw) % tw)) * ch + k]!);
  const ease = (q: number) => q * q * (3 - 2 * q);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const [dx, dy] = [i - W / 2, H * HORIZON - j];
      const u = ((Math.atan2(dx, f) + (yaw * Math.PI) / 180) / (2 * Math.PI) + 0.5) * tw - 0.5;
      const v = (0.5 + Math.atan2(dy, Math.hypot(dx, f)) / Math.PI) * th - 0.5;
      const [x, y] = [Math.floor(u), Math.floor(v)];
      const [a, b] = [ease(u - x), ease(v - y)];
      for (let k = 0; k < 3; k++) {
        const top = at(x, y, k) * (1 - a) + at(x + 1, y, k) * a;
        const low = at(x, y + 1, k) * (1 - a) + at(x + 1, y + 1, k) * a;
        im.data[(j * W + i) * 4 + k] = film((top * (1 - b) + low * b) * light * cast[k]!);
      }
      im.data[(j * W + i) * 4 + 3] = 255;
    }
  g.putImageData(im, 0, 0);
  const o = document.createElement('canvas');
  [o.width, o.height] = [W, H];
  const q = o.getContext('2d')!;
  q.filter = 'blur(5px)';
  q.drawImage(c, -12, -9, W + 24, H + 18);
  return o.toDataURL('image/webp', 0.82);
}
