/**
 * Builds the globe's pictures (docs/learning-hub.md → Data) into apps/web/public/learn/img/.
 * The satellite and night pictures are NASA's Blue Marble and Black Marble and the heights are
 * NASA's SRTM/GTOPO30 topography (all public domain), taken from the `three-globe` package's example
 * images (MIT). Relief and terrain are drawn here from the heights. Not part of the build:
 *   cd /tmp/lh/npm && npm i three-globe sharp && cd - && LEARN_DEPS=/tmp/lh node scripts/learning/build-imagery.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const deps = process.env.LEARN_DEPS ?? '/tmp/lh';
const require = createRequire(path.join(deps, 'npm', 'x.js'));
const sharp = require('sharp');
const src = (f) => path.join(deps, 'npm/node_modules/three-globe/example/img', f);
const out = path.join(process.cwd(), 'apps/web/public/learn/img');
fs.mkdirSync(out, { recursive: true });
const report = (f) =>
  console.log(f, `${Math.round(fs.statSync(path.join(out, f)).size / 1024)} KB`);
const webp = async (img, f, quality) => {
  await img.webp({ quality, effort: 6 }).toFile(path.join(out, f));
  report(f);
};

for (const [name, file] of [
  ['satellite', 'earth-blue-marble.jpg'],
  ['night', 'earth-night.jpg'],
]) {
  await webp(sharp(src(file)), `${name}-4096.webp`, 78);
  await webp(sharp(src(file)).resize(2048, 1024), `${name}-2048.webp`, 76);
}

// Heights, smoothed a little: 256 steps would show as terraces.
const W = 4096;
const H = 2048;
const { data: h } = await sharp(src('earth-topology.png'))
  .resize(W, H, { kernel: 'cubic' })
  .blur(2.2)
  .greyscale()
  .toColourspace('b-w')
  .raw({ depth: 'ushort' })
  .toBuffer({ resolveWithObject: true });
const z = new Uint16Array(h.buffer, h.byteOffset, W * H);
let max = 0;
for (const v of z) if (v > max) max = v;
const ramp = (stops, t) => {
  let i = 1;
  while (i < stops.length - 1 && t > stops[i][0]) i++;
  const [a, ca] = stops[i - 1];
  const [b, cb] = stops[i];
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return ca.map((c, j) => c + (cb[j] - c) * k);
};
const RELIEF = [
  [0, [148, 184, 128]],
  [0.05, [178, 201, 146]],
  [0.14, [222, 214, 165]],
  [0.3, [209, 178, 126]],
  [0.5, [176, 137, 98]],
  [0.75, [199, 184, 172]],
  [1, [250, 250, 252]],
];
const TERRAIN = [
  [0, [196, 190, 176]],
  [0.3, [214, 203, 182]],
  [0.7, [232, 226, 216]],
  [1, [255, 255, 255]],
];
const draw = (stops, strength) => {
  const px = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    const lat = Math.cos(((y + 0.5) / H - 0.5) * Math.PI);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const t = z[i] / max;
      const dx =
        (z[y * W + ((x + 1) % W)] - z[y * W + ((x + W - 1) % W)]) / max / Math.max(0.2, lat);
      const dy = (z[Math.min(H - 1, y + 1) * W + x] - z[Math.max(0, y - 1) * W + x]) / max;
      // Light from the north-west.
      const shade = Math.max(0.55, Math.min(1.3, 1 + (dx + dy) * strength));
      // The ice sheets are white, not brown.
      const ice = Math.max(0, Math.min(1, (y / H - 0.86) / 0.02));
      const c = ramp(stops, t);
      for (let k = 0; k < 3; k++)
        px[i * 3 + k] = Math.min(255, (c[k] + (246 - c[k]) * ice) * shade);
    }
  }
  return sharp(px, { raw: { width: W, height: H, channels: 3 } });
};
await webp(draw(RELIEF, 7), 'relief-4096.webp', 72);
await webp(draw(TERRAIN, 13), 'terrain-4096.webp', 72);
for (const n of ['relief', 'terrain'])
  await webp(sharp(path.join(out, `${n}-4096.webp`)).resize(2048, 1024), `${n}-2048.webp`, 72);
