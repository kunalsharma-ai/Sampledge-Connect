/**
 * Builds the data of Climate Explorer (docs/climate-explorer.md → Data) into
 * apps/web/public/learn/climate/. Temperatures, sea ice, plants, snow and Landsat pictures: NASA
 * GIBS. Heights: "Terrain Tiles" of the Registry of Open Data on AWS. Not part of the build:
 *   cd /tmp/lh/npm && npm i sharp && cd - && LEARN_DEPS=/tmp/lh node scripts/learning/build-climate.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const deps = process.env.LEARN_DEPS ?? '/tmp/lh';
const sharp = createRequire(path.join(deps, 'npm', 'x.js'))('sharp');
const pub = path.join(process.cwd(), 'apps/web/public/learn');
const out = path.join(pub, 'climate');
fs.mkdirSync(out, { recursive: true });
const RAD = Math.PI / 180;
const two = (n) => String(n).padStart(2, '0');

const kept = async (file, url) => {
  const f = path.join(deps, file);
  if (fs.existsSync(f)) return f;
  for (let round = 0; ; round++) {
    const r = await fetch(url, { headers: { 'User-Agent': 'LearningHubBuild/1.0' } });
    if (r.ok) {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
      return f;
    }
    if (round === 3) throw new Error(`${url}: ${r.status}`);
    await new Promise((go) => setTimeout(go, 5000 * (round + 1)));
  }
};
const gibs = (layer, day, w, h, box = '-180,-90,180,90', format = 'image/png') =>
  `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&STYLES=&SRS=EPSG:4326&BBOX=${box}&WIDTH=${w}&HEIGHT=${h}&FORMAT=${format}&TRANSPARENT=true&LAYERS=${layer}&TIME=${day}`;
const pixels = async (f) => sharp(f).ensureAlpha().raw().toBuffer();
/** What each colour of a NASA map means: its place in the list, or the number it stands for. */
const colours = async (name) => {
  const f = await kept(
    `climate/${name}.xml`,
    `https://gibs.earthdata.nasa.gov/colormaps/v1.3/${name}.xml`,
  );
  const list = [
    ...fs
      .readFileSync(f, 'utf8')
      .matchAll(
        /<ColorMapEntry rgb="(\d+),(\d+),(\d+)" transparent="(\w+)"[^>]*?sourceValue="([^"]+)"/g,
      ),
  ];
  return list
    .filter((m) => m[4] === 'false')
    .map((m) => [(+m[1] << 16) | (+m[2] << 8) | +m[3], m[5]]);
};
const key = (px, i) => (px[i * 4] << 16) | (px[i * 4 + 1] << 8) | px[i * 4 + 2];

// ─── how much warmer, year by year ────────────────────────────────────────────
const FROM = 1980;
const TO = 2025;
{
  const [W, H] = [576, 360];
  const list = await colours('MERRA2_2m_Air_Temperature_Monthly');
  const place = new Map(list.map(([k], i) => [k, i]));
  // [year][month] of half degrees; NaN where the map only says "colder than" or "hotter than".
  const maps = [];
  for (let y = FROM; y <= TO; y++) {
    const year = [];
    for (let m = 1; m <= 12; m++) {
      const px = await pixels(await kept(`climate/t/${y}-${two(m)}.png`, gibs('MERRA2_2m_Air_Temperature_Monthly', `${y}-${two(m)}-01`, W, H))); // prettier-ignore
      const v = new Float32Array(W * H);
      let none = 0;
      for (let i = 0; i < v.length; i++) {
        const k = px[i * 4 + 3] ? place.get(key(px, i)) : undefined;
        if (k === undefined) none++;
        v[i] =
          k === undefined || k === 0 || k === list.length - 1 ? NaN : 220 + (k - 1) * 0.5 + 0.25;
      }
      if (none) console.log(`${y}-${two(m)}: ${none} dots without a value`);
      year.push(none > v.length / 2 ? null : v);
    }
    maps.push(year);
  }
  const years = maps.length;
  const sum = Array.from({ length: years }, () => new Float32Array(W * H));
  const count = Array.from({ length: years }, () => new Uint8Array(W * H));
  let blind = 0;
  for (let i = 0; i < W * H; i++) {
    let used = 0;
    for (let m = 0; m < 12; m++) {
      let base = 0;
      let n = 0;
      let whole = true;
      for (let y = 0; y < years && whole; y++) {
        const map = maps[y][m];
        if (!map) continue;
        if (Number.isNaN(map[i])) whole = false;
        else if (y < 10) {
          base += map[i];
          n++;
        }
      }
      if (!whole) continue;
      used++;
      for (let y = 0; y < years; y++) {
        const map = maps[y][m];
        if (!map) continue;
        sum[y][i] += map[i] - base / n;
        count[y][i]++;
      }
    }
    if (!used) blind++;
  }
  console.log('dots without any month:', ((blind / (W * H)) * 100).toFixed(2), '%');
  const world = [];
  const cells = Array.from({ length: years }, () => new Float32Array(180 * 90));
  for (let y = 0; y < years; y++) {
    let all = 0;
    let area = 0;
    const weight = new Float32Array(180 * 90);
    for (let j = 0; j < H; j++) {
      const w = Math.cos((89.75 - j / 2) * RAD);
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        if (!count[y][k]) continue;
        const v = sum[y][k] / count[y][k];
        all += v * w;
        area += w;
        const c = (j >> 2) * 180 + Math.floor((i / W) * 180);
        cells[y][c] += v;
        weight[c]++;
      }
    }
    for (let c = 0; c < weight.length; c++) cells[y][c] = weight[c] ? cells[y][c] / weight[c] : 0;
    world.push(+(all / area).toFixed(2));
  }
  // A place's weather jumps from year to year: five years are averaged, fewer at both ends.
  const file = new Int8Array(years * 180 * 90);
  for (let y = 0; y < years; y++) {
    const r = Math.min(2, y, years - 1 - y);
    for (let c = 0; c < 180 * 90; c++) {
      let v = 0;
      for (let k = y - r; k <= y + r; k++) v += cells[k][c];
      file[y * 180 * 90 + c] = Math.max(-127, Math.min(127, Math.round((v / (2 * r + 1)) * 20)));
    }
  }
  fs.writeFileSync(path.join(out, 'warm.bin'), Buffer.from(file.buffer));
  console.log('CLIMATE_WARMER', JSON.stringify(world));
  const band = (a, b) => {
    let v = 0;
    let w = 0;
    for (let y = years - 10; y < years; y++)
      for (let j = 0; j < 90; j++) {
        const lat = 89 - j * 2;
        if (lat < a || lat > b) continue;
        for (let i = 0; i < 180; i++) {
          v += cells[y][j * 180 + i] * Math.cos(lat * RAD);
          w += Math.cos(lat * RAD);
        }
      }
    return (v / w).toFixed(2);
  };
  console.log('2016 to 2025: Arctic', band(66, 90), 'tropics', band(-23, 23), 'all', band(-90, 90));
}

// ─── sea ice of the Arctic each September ─────────────────────────────────────
const iceOf = new Map(
  (await colours('AMSR_Sea_Ice_Concentration'))
    .filter(([, v]) => /^\d+$/.test(v) && +v <= 100)
    .map(([k, v]) => [k, +v]),
);
{
  const [W, H, SIDE] = [1440, 160, 256];
  const sheets = [];
  const extent = [];
  for (let y = 2002; y <= 2024; y++) {
    const sum = new Float32Array(W * H);
    const n = new Uint8Array(W * H);
    for (const d of [5, 10, 15, 20, 25]) {
      const layer = `${y < 2012 ? 'AMSRE' : 'AMSRU2'}_Sea_Ice_Concentration_25km`;
      const px = await pixels(await kept(`climate/i/${y}-09-${two(d)}.png`, gibs(layer, `${y}-09-${two(d)}`, W, H, '-180,50,180,90'))); // prettier-ignore
      for (let i = 0; i < sum.length; i++) {
        const v = px[i * 4 + 3] ? iceOf.get(key(px, i)) : 0;
        if (v === undefined) continue;
        sum[i] += v;
        n[i]++;
      }
    }
    let km = 0;
    for (let j = 0; j < H; j++) {
      const lat = 90 - (j + 0.5) / 4;
      const cell = (6371 * RAD * 0.25) ** 2 * Math.cos(lat * RAD);
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        sum[k] = n[k] ? sum[k] / n[k] : 0;
        if (sum[k] >= 15) km += cell;
      }
    }
    extent.push(+(km / 1e6).toFixed(2));
    // Seen from above the pole, 30 degrees to every side.
    const g = Buffer.alloc(SIDE * SIDE);
    for (let b = 0; b < SIDE; b++)
      for (let a = 0; a < SIDE; a++) {
        const [x, z] = [((a + 0.5) / SIDE) * 2 - 1, ((b + 0.5) / SIDE) * 2 - 1];
        const far = Math.hypot(x, z);
        if (far >= 1) continue;
        const i = Math.floor((((Math.atan2(x, z) / RAD + 540) % 360) / 360) * W) % W;
        const j = Math.min(H - 1, Math.floor(far * 30 * 4));
        // Straight over the pole the satellite sees nothing; there is ice round it.
        g[b * SIDE + a] = far < 0.04 ? 255 : Math.round(sum[j * W + i] * 2.55);
      }
    const k = y - 2002;
    sheets.push({
      input: g,
      raw: { width: SIDE, height: SIDE, channels: 1 },
      left: (k % 6) * SIDE,
      top: Math.floor(k / 6) * SIDE,
    });
  }
  await sharp({ create: { width: 6 * SIDE, height: 4 * SIDE, channels: 3, background: '#000' } })
    .composite(sheets)
    .webp({ quality: 82, effort: 6 })
    .toFile(path.join(out, 'ice.webp'));
  console.log('CLIMATE_ICE', JSON.stringify(extent));
}

// ─── twelve months of 2024 ────────────────────────────────────────────────────
{
  const [W, H] = [2048, 1024];
  const snowOf = new Map(
    (await colours('MODIS_NDSI_Snow_Cover'))
      .map(([k, v]) => [k, parseFloat(v.replace(/[^\d.]*/, ''))])
      .filter(([, v]) => v <= 100),
  );
  const base = await pixels(path.join(pub, 'img/satellite-2048.webp'));
  const read = (n, layer, m, d) => kept(`climate/m/${n}-${two(m)}.png`, gibs(layer, `2024-${two(m)}-${d}`, W, H)).then(pixels); // prettier-ignore
  for (let m = 1; m <= 12; m++) {
    // In the polar night the satellite sees no snow: the lighter month beside it stands in.
    const beside = { 1: 2, 12: 11 }[m];
    const lit = beside && (await read('snow', 'MODIS_Terra_L3_Snow_Cover_Monthly_Average_Pct', beside, '01')); // prettier-ignore
    const [snow, evi, ice] = await Promise.all([
      read('snow', 'MODIS_Terra_L3_Snow_Cover_Monthly_Average_Pct', m, '01'),
      read('evi', 'MODIS_Terra_L3_EVI_Monthly', m, '01'),
      read('ice', 'AMSRU2_Sea_Ice_Concentration_25km', m, '15'),
    ]);
    const px = Buffer.alloc(W * H * 3);
    const white = Buffer.alloc(W * H);
    for (let i = 0; i < W * H; i++) {
      const north = i < W * Math.round((H * 28) / 180);
      const from = !snow[i * 4 + 3] && lit && north ? lit : snow;
      const s = from[i * 4 + 3] ? (snowOf.get(key(from, i)) ?? 0) : 0;
      const f = ice[i * 4 + 3] ? (iceOf.get(key(ice, i)) ?? 0) : 0;
      white[i] = Math.round(Math.max(s, f) * 2.55);
      const live = evi[i * 4 + 3] > 128;
      for (let c = 0; c < 3; c++)
        px[i * 3 + c] = live ? evi[i * 4 + c] * 0.8 + base[i * 4 + c] * 0.2 : base[i * 4 + c];
    }
    const soft = await sharp(white, { raw: { width: W, height: H, channels: 1 } }).blur(1.2).extractChannel(0).raw().toBuffer(); // prettier-ignore
    for (let i = 0; i < W * H; i++) {
      const k = (soft[i] / 255) ** 0.8;
      px[i * 3] = px[i * 3] * (1 - k) + 240 * k;
      px[i * 3 + 1] = px[i * 3 + 1] * (1 - k) + 246 * k;
      px[i * 3 + 2] = px[i * 3 + 2] * (1 - k) + 252 * k;
    }
    await sharp(px, { raw: { width: W, height: H, channels: 3 } })
      .webp({ quality: 74, effort: 6 })
      .toFile(path.join(out, `month-${two(m)}.webp`));
  }
}

// ─── coasts ───────────────────────────────────────────────────────────────────
const N = 385;
const Z = 10;
const SIZE = 2 ** Z * 256;
const down = (lat) => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2;
const have = new Map();
const tile = async (k) => {
  if (have.has(k)) return;
  const [x, y] = k.split('_');
  const px = await sharp(await kept(`terrarium/${Z}/${k}.png`, `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`)).removeAlpha().raw().toBuffer(); // prettier-ignore
  const m = new Float32Array(65536);
  for (let i = 0; i < 65536; i++)
    m[i] = px[i * 3] * 256 + px[i * 3 + 1] + px[i * 3 + 2] / 256 - 32768;
  have.set(k, m);
};
const dot = (x, y) => have.get(`${x >> 8}_${y >> 8}`)[(y & 255) * 256 + (x & 255)];
const { coasts } = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'scripts/learning/climate-coasts.json'), 'utf8'),
);
for (const [id, [lat, lon, tall, dikes]] of Object.entries(coasts)) {
  const wide = tall / Math.cos(lat * RAD);
  const [w, e, s, n] = [lon - wide / 2, lon + wide / 2, lat - tall / 2, lat + tall / 2];
  const X = (l) => ((l + 180) / 360) * SIZE;
  const need = [];
  for (let y = (down(n) * SIZE - 3) >> 8; y <= (down(s) * SIZE + 3) >> 8; y++)
    for (let x = (X(w) - 3) >> 8; x <= (X(e) + 3) >> 8; x++) need.push(`${x}_${y}`);
  await Promise.all(need.map(tile));
  const photo = await kept(`climate/sea/${id}.jpg`, gibs('Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual', '1999-12-01', 1024, 1024, `${w},${s},${e},${n}`, 'image/jpeg')); // prettier-ignore
  const px = await sharp(photo).resize(N, N).blur(1).removeAlpha().raw().toBuffer();
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = Math.round(X(w + (wide * i) / (N - 1)));
      const y = Math.round(down(n - (tall * j) / (N - 1)) * SIZE);
      // The middle one of nine: radar heights jump by metres from dot to dot.
      const near = [];
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) near.push(dot(x + a, y + b));
      h[j * N + i] = near.sort((p, q) => p - q)[4];
    }
  // Today's sea: low dots that hang together with the deep ones. Where dikes keep low land dry it
  // must also look like water in the picture.
  const watery = (k) =>
    !dikes || px[k * 3 + 2] > px[k * 3 + 1] * 0.86 || px[k * 3] + px[k * 3 + 1] < 90;
  const sea = new Uint8Array(N * N);
  const go = [];
  for (let k = 0; k < N * N; k++) if (h[k] < -8) go.push(((sea[k] = 1), k));
  while (go.length) {
    const k = go.pop();
    const [i, j] = [k % N, Math.floor(k / N)];
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [x, y] = [i + a, j + b];
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const q = y * N + x;
      if (sea[q] || h[q] > 0 || !watery(q)) continue;
      sea[q] = 1;
      go.push(q);
    }
  } // prettier-ignore
  const file = new Int16Array(N * N);
  let top = 0;
  let low = 0;
  for (let k = 0; k < N * N; k++) {
    top = Math.max(top, h[k]);
    if (!sea[k]) low += h[k] < 1 ? 1 : 0;
    // Tenths of a metre; the sea lies 1,500 metres lower than it is, which marks it.
    file[k] = sea[k] ? -15000 + Math.max(-9000, Math.min(-1, h[k] * 10)) : Math.max(-99, Math.min(32000, Math.round(h[k] * 10))); // prettier-ignore
  }
  fs.writeFileSync(path.join(out, `${id}.bin`), Buffer.from(file.buffer));
  await sharp(photo)
    .webp({ quality: 76, effort: 6 })
    .toFile(path.join(out, `${id}.webp`));
  const land = N * N - sea.reduce((a, b) => a + b, 0);
  console.log(id, 'km', (tall * 111.2).toFixed(0), 'top', top.toFixed(0), 'land', ((land / N / N) * 100).toFixed(0), '% of it under 1 m', ((low / land) * 100).toFixed(0), '%'); // prettier-ignore
}
// The round signs of the coasts, three in a row.
await sharp({ create: { width: 384, height: 384, channels: 3, background: '#000' } })
  .composite(
    await Promise.all(
      Object.keys(coasts).map(async (id, i) => ({
        input: await sharp(path.join(out, `${id}.webp`))
          .resize(128, 128)
          .toBuffer(),
        left: (i % 3) * 128,
        top: Math.floor(i / 3) * 128,
      })),
    ),
  )
  .webp({ quality: 80 })
  .toFile(path.join(out, 'sheet.webp'));
