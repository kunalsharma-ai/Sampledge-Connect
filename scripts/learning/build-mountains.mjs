/**
 * Builds the reliefs of Mountain Explorer (docs/mountain-explorer.md → Data) into
 * apps/web/public/learn/mountains/. Heights: "Terrain Tiles" of the Registry of Open Data on AWS.
 * Pictures: Landsat 8 and 9, as NASA's Harmonized Landsat Sentinel-2 (HLS L30) in NASA GIBS, one
 * clear day for each place. Not part of the build:
 *   cd /tmp/lh/npm && npm i sharp && cd - && LEARN_DEPS=/tmp/lh node scripts/learning/build-mountains.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const deps = process.env.LEARN_DEPS ?? '/tmp/lh';
const sharp = createRequire(path.join(deps, 'npm', 'x.js'))('sharp');
const out = path.join(process.cwd(), 'apps/web/public/learn/mountains');
fs.mkdirSync(out, { recursive: true });
/** Dots along a side, close up and in the line of all peaks. */
const N = 385;
const SMALL = 97;
/** How wide a peak is in that line, and a degree of latitude, in km. */
const LINE = 16;
const KM = 111.2;
const Z = 12;
const SIZE = 2 ** Z * 256;

const kept = async (file, url) => {
  const f = path.join(deps, file);
  if (!fs.existsSync(f)) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  return f;
};
const down = (lat) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
const have = new Map();
const tile = async (k) => {
  if (have.has(k)) return;
  const [x, y] = k.split('_');
  const f = await kept(
    `terrarium/${Z}/${k}.png`,
    `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`,
  );
  const px = await sharp(f).removeAlpha().raw().toBuffer();
  const m = new Float32Array(65536);
  for (let i = 0; i < 65536; i++)
    m[i] = px[i * 3] * 256 + px[i * 3 + 1] + px[i * 3 + 2] / 256 - 32768;
  have.set(k, m);
};
const dot = (x, y) => have.get(`${x >> 8}_${y >> 8}`)[(y & 255) * 256 + (x & 255)];
const metres = (lat, lon) => {
  const x = ((lon + 180) / 360) * SIZE - 0.5;
  const y = down(lat) * SIZE - 0.5;
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  return (
    (dot(i, j) * (1 - u) + dot(i + 1, j) * u) * (1 - v) +
    (dot(i, j + 1) * (1 - u) + dot(i + 1, j + 1) * u) * v
  );
};

/**
 * Steep faces have holes in the radar heights, hundreds of metres deep and a few dots wide. A dot
 * far below what is usual round it takes the usual height. How many is printed.
 */
const fillHoles = (h) => {
  let count = 0;
  for (let round = 0; round < 3; round++) {
    const was = Int16Array.from(h);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const near = [];
        for (let b = -4; b <= 4; b++)
          for (let a = -4; a <= 4; a++)
            if (i + a >= 0 && j + b >= 0 && i + a < N && j + b < N) near.push(was[(j + b) * N + i + a]); // prettier-ignore
        const usual = near.sort((x, y) => x - y)[near.length >> 1];
        if (usual - was[j * N + i] < 420) continue;
        h[j * N + i] = usual;
        count++;
      }
  }
  return count;
};

const { places } = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'scripts/learning/mountain-places.json'), 'utf8'),
);
const small = [];
const pictures = [];
for (const [id, [lat, lon, tall, day]] of Object.entries(places)) {
  const wide = tall / Math.cos((lat * Math.PI) / 180);
  const [w, e, s, n] = [lon - wide / 2, lon + wide / 2, lat - tall / 2, lat + tall / 2];
  const need = [];
  for (let y = (down(n) * SIZE - 2) >> 8; y <= (down(s) * SIZE + 2) >> 8; y++)
    for (let x = (((w + 180) / 360) * SIZE - 2) >> 8; x <= (((e + 180) / 360) * SIZE + 2) >> 8; x++)
      need.push(`${x}_${y}`);
  await Promise.all(need.map(tile));
  const h = new Int16Array(N * N);
  let [low, top] = [
    [1e5, 0, 0],
    [-1e5, 0, 0],
  ];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const at = [n - (tall * j) / (N - 1), w + (wide * i) / (N - 1)];
      const v = Math.round(metres(...at));
      h[j * N + i] = v;
      if (v < low[0]) low = [v, ...at];
      if (v > top[0]) top = [v, ...at];
    }
  const filled = fillHoles(h);
  fs.writeFileSync(path.join(out, `${id}.bin`), Buffer.from(h.buffer));
  // For the line of all peaks: 16 km round the top (of the canyon: round the middle), one scale.
  const cut = LINE / KM / tall;
  const inside = (v) => Math.max(cut / 2, Math.min(1 - cut / 2, v));
  const canyon = id === 'grand-canyon';
  const cu = inside(canyon ? 0.5 : (top[2] - w) / wide);
  const cv = inside(canyon ? 0.5 : (n - top[1]) / tall);
  const few = new Int16Array(SMALL * SMALL);
  for (let j = 0; j < SMALL; j++)
    for (let i = 0; i < SMALL; i++) {
      const x = (cu + cut * (i / (SMALL - 1) - 0.5)) * (N - 1);
      const y = (cv + cut * (j / (SMALL - 1) - 0.5)) * (N - 1);
      let v = -1e5;
      // The highest dot near by, so that no summit is lost; in the canyon the nearest.
      for (const a of canyon ? [0] : [-1, 0, 1])
        for (const b of canyon ? [0] : [-1, 0, 1]) {
          const at = [x + a, y + b].map((k) => Math.max(0, Math.min(N - 1, Math.round(k))));
          v = Math.max(v, h[at[1] * N + at[0]]);
        }
      few[j * SMALL + i] = v;
    }
  small.push(Buffer.from(few.buffer));
  const px = 1024;
  const f = await kept(
    `hls/${id}_${day}_${tall}.jpg`,
    `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=HLS_L30_Nadir_BRDF_Adjusted_Reflectance&STYLES=&SRS=EPSG:4326&FORMAT=image/jpeg&TIME=${day}&WIDTH=${px}&HEIGHT=${px}&BBOX=${w},${s},${e},${n}`,
  );
  await sharp(f)
    .webp({ quality: 78, effort: 6 })
    .toFile(path.join(out, `${id}.webp`));
  const side = Math.round(cut * px);
  const k = pictures.length;
  pictures.push({
    input: await sharp(f)
      .extract({
        left: Math.round((cu - cut / 2) * px),
        top: Math.round((cv - cut / 2) * px),
        width: side,
        height: side,
      }) // prettier-ignore
      .resize(256, 256)
      .toBuffer(),
    left: (k % 4) * 256,
    top: Math.floor(k / 4) * 256,
  });
  const kb = (x) => Math.round(fs.statSync(path.join(out, x)).size / 1024);
  console.log(
    id,
    'top',
    top.map((v) => +v.toFixed(3)).join(' '),
    'low',
    low.map((v) => +v.toFixed(3)).join(' '),
    kb(`${id}.bin`),
    kb(`${id}.webp`),
    'KB',
    filled,
    'dots filled',
  );
}
fs.writeFileSync(path.join(out, 'line.bin'), Buffer.concat(small));
await sharp({ create: { width: 1024, height: 768, channels: 3, background: '#000' } })
  .composite(pictures)
  .webp({ quality: 80, effort: 6 })
  .toFile(path.join(out, 'line.webp'));
