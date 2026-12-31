/**
 * Builds the sea floor of Ocean Explorer (docs/ocean-explorer.md → Data) into
 * apps/web/public/learn/ocean/. The heights are metres from "Terrain Tiles" of the Registry of Open
 * Data on AWS, whose sea floor is NOAA's ETOPO1 (public domain). Not part of the build:
 *   cd /tmp/lh/npm && npm i sharp && cd - && LEARN_DEPS=/tmp/lh node scripts/learning/build-ocean.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const deps = process.env.LEARN_DEPS ?? '/tmp/lh';
const sharp = createRequire(path.join(deps, 'npm', 'x.js'))('sharp');
const cache = path.join(deps, 'terrarium');
const out = path.join(process.cwd(), 'apps/web/public/learn/ocean');
fs.mkdirSync(out, { recursive: true });
const report = (f) =>
  console.log(f, `${Math.round(fs.statSync(path.join(out, f)).size / 1024)} KB`);

const tile = async (z, x, y) => {
  const f = path.join(cache, `${z}/${x}_${y}.png`);
  if (!fs.existsSync(f)) {
    const r = await fetch(
      `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`,
    );
    if (!r.ok) throw new Error(`${z}/${x}/${y}: ${r.status}`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  const px = await sharp(f).removeAlpha().raw().toBuffer();
  const m = new Float32Array(65536);
  for (let i = 0; i < 65536; i++)
    m[i] = px[i * 3] * 256 + px[i * 3 + 1] + px[i * 3 + 2] / 256 - 32768;
  return m;
};
const down = (lat) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
/** Metres at any place, between the four nearest dots of a zoom. */
const reader = (z) => {
  const n = 2 ** z * 256;
  const have = new Map();
  const load = async (tiles) => {
    const list = [...tiles].filter((k) => !have.has(k));
    for (let i = 0; i < list.length; i += 12)
      await Promise.all(
        list
          .slice(i, i + 12)
          .map(async (k) => have.set(k, await tile(z, ...k.split('_').map(Number)))),
      );
  };
  const dot = (x, y) => {
    x = ((x % n) + n) % n;
    y = Math.max(0, Math.min(n - 1, y));
    return have.get(`${x >> 8}_${y >> 8}`)?.[(y & 255) * 256 + (x & 255)] ?? 0;
  };
  return {
    load,
    n,
    at(lat, lon) {
      const x = ((lon + 180) / 360) * n - 0.5;
      const y = down(Math.max(-85, Math.min(85, lat))) * n - 0.5;
      const [i, j] = [Math.floor(x), Math.floor(y)];
      const [u, v] = [x - i, y - j];
      return (
        (dot(i, j) * (1 - u) + dot(i + 1, j) * u) * (1 - v) +
        (dot(i, j + 1) * (1 - u) + dot(i + 1, j + 1) * u) * v
      );
    },
  };
};

// ─── the whole world ─────────────────────────────────────────────────────────
const W = 4096;
const H = 2048;
{
  const z = 5;
  const all = reader(z);
  await all.load(Array.from({ length: 4 ** z }, (_, i) => `${i % 2 ** z}_${i >> z}`));
  const m = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      m[y * W + x] = all.at(90 - ((y + 0.5) / H) * 180, ((x + 0.5) / W) * 360 - 180);
  // The tiles end at 85°: from there to the pole the picture is one even depth, not a measured one.
  const rim = Math.round((5.2 / 180) * H);
  let mean = 0;
  for (let x = 0; x < W; x++) mean += m[rim * W + x] / W;
  for (let y = 0; y < rim; y++)
    for (let x = 0; x < W; x++)
      m[y * W + x] = mean + (m[rim * W + x] - mean) * Math.max(0, 1 - (rim - y) / 14);
  // Round the South Pole the numbers give the rock under the ice; what is ice is land here.
  const photo = await sharp(
    path.join(process.cwd(), 'apps/web/public/learn/img/satellite-4096.webp'),
  )
    .removeAlpha()
    .raw()
    .toBuffer();
  for (let y = Math.round((150 / 180) * H); y < H; y++)
    for (let x = 0; x < W; x++)
      if (photo[(y * W + x) * 3] > 120 || y > (172 / 180) * H)
        m[y * W + x] = Math.max(1, m[y * W + x]);
  const ramp = [
    [0, [150, 236, 220]],
    [120, [92, 206, 208]],
    [250, [52, 166, 200]],
    [1500, [44, 138, 194]],
    [2800, [40, 112, 184]],
    [3800, [36, 84, 160]],
    [4700, [36, 60, 134]],
    [5600, [40, 40, 106]],
    [6600, [60, 28, 92]],
    [8000, [96, 26, 92]],
    [11000, [168, 34, 88]],
  ];
  const tint = (d) => {
    let i = 1;
    while (i < ramp.length - 1 && d > ramp[i][0]) i++;
    const k = Math.max(0, Math.min(1, (d - ramp[i - 1][0]) / (ramp[i][0] - ramp[i - 1][0])));
    return ramp[i - 1][1].map((c, j) => c + (ramp[i][1][j] - c) * k);
  };
  const px = Buffer.alloc(W * H * 3);
  const code = Buffer.alloc(W * H);
  for (let y = 0; y < H; y++) {
    const wide = Math.max(0.12, Math.cos(((y + 0.5) / H - 0.5) * Math.PI));
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const sea = (v) => Math.min(0, v);
      const dx = (sea(m[y * W + ((x + 1) % W)]) - sea(m[y * W + ((x + W - 1) % W)])) / wide;
      const dy = sea(m[Math.min(H - 1, y + 1) * W + x]) - sea(m[Math.max(0, y - 1) * W + x]);
      const shade = Math.max(0.5, Math.min(1.55, 1 + (dx + dy) / 2600));
      tint(Math.max(0, -m[i])).forEach((c, j) => (px[i * 3 + j] = Math.min(255, c * shade)));
      // Dry land is black; the deeper, the brighter, with more steps where it is shallow.
      code[i] =
        m[i] >= 0 ? 0 : Math.max(3, Math.round(255 * Math.sqrt(Math.min(1, -m[i] / 11000))));
    }
  }
  for (const w of [4096, 2048]) {
    await sharp(px, { raw: { width: W, height: H, channels: 3 } })
      .resize(w, w / 2)
      .webp({ quality: 80, effort: 6 })
      .toFile(path.join(out, `floor-${w}.webp`));
    report(`floor-${w}.webp`);
  }
  await sharp(code, { raw: { width: W, height: H, channels: 1 } })
    .resize(2048, 1024, { kernel: 'cubic' })
    .webp({ quality: 90, effort: 6 })
    .toFile(path.join(out, 'depth-2048.webp'));
  report('depth-2048.webp');
}

// ─── the places to see close up ──────────────────────────────────────────────
/** id: [latitude, longitude, how many degrees of latitude it is wide, zoom] */
const { places } = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'scripts/learning/ocean-places.json'), 'utf8'),
);
const N = 257;
const lines = [];
for (const [id, [lat, lon, tall, z]] of Object.entries(places)) {
  const r = reader(z);
  const wide = tall / Math.cos((lat * Math.PI) / 180);
  const spot = (i, j) => [lat + tall * (0.5 - j / (N - 1)), lon + wide * (i / (N - 1) - 0.5)];
  const need = new Set();
  for (let j = 0; j < N; j += 4)
    for (let i = 0; i < N; i += 4) {
      const [a, o] = spot(i, j);
      for (const s of [-2, 2])
        for (const t of [-2, 2])
          need.add(
            `${(((((o + 180) / 360) * r.n + s) >> 8) + 2 ** z) % 2 ** z}_${(down(a) * r.n + t) >> 8}`,
          );
    }
  await r.load(need);
  const h = new Int16Array(N * N);
  let low = [0, 0, 0];
  let top = -1e5;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const v = Math.round(r.at(...spot(i, j)));
      h[j * N + i] = v;
      if (v < low[0]) low = [v, i, j];
      top = Math.max(top, v);
    }
  fs.writeFileSync(path.join(out, `${id}.bin`), Buffer.from(h.buffer));
  lines.push(
    `${id}: ${low[0]} m at ${spot(low[1], low[2]).map((x) => x.toFixed(2))}, top ${top} m, ${need.size} tiles`,
  );
}
console.log(lines.join('\n'));
