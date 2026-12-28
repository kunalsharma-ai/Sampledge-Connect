/**
 * Builds the solar system's pictures and sky (docs/solar-system.md → Pictures) into
 * apps/web/public/learn/solar/. Not part of the build; run it only to change a picture:
 *   LEARN_DEPS=/tmp/lh SOLAR_IN=/tmp/solar node scripts/learning/build-solar.mjs
 *
 * SOLAR_IN holds one map per body, `<id>.jpg|webp|png`, longitude 0 in the middle and north up,
 * `saturn-rings.*` (one row of colours from the inner to the outer edge), and `sky/` with the files
 * stars.6.json, constellations.json and constellations.lines.json of the `d3-celestial` package.
 * Who made each map and what was changed is in apps/web/components/learning/solar/maps.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(path.join(process.env.LEARN_DEPS ?? '/tmp/lh', 'npm', 'x.js'));
const sharp = require('sharp');
const from = process.env.SOLAR_IN ?? '/tmp/solar';
const out = path.join(process.cwd(), 'apps/web/public/learn/solar');
fs.mkdirSync(out, { recursive: true });

let all = 0;
const save = async (img, name, quality) => {
  const { size } = await img.webp({ quality, effort: 6 }).toFile(path.join(out, name));
  all += size;
};
for (const f of fs.readdirSync(from)) {
  const { name, ext } = path.parse(f);
  if (!/^\.(jpe?g|webp|png)$/.test(ext)) continue;
  const src = path.join(from, f);
  if (name === 'saturn-rings') {
    await save(sharp(src).resize(1024, 1, { fit: 'fill' }), 'saturn-rings.webp', 92);
    continue;
  }
  const { width } = await sharp(src).metadata();
  const wide = Math.min(width, 2048);
  // Mars: a little less red, nearer to what cameras on the ground see.
  const look = (img) =>
    name === 'mars' ? img.modulate({ saturation: 0.78, brightness: 1.04 }) : img;
  await save(look(sharp(src)).resize(512, 256, { fit: 'fill' }), `${name}-small.webp`, 78);
  await save(look(sharp(src)).resize(wide, wide / 2, { fit: 'fill' }), `${name}-large.webp`, 80);
}

const sky = (f) => JSON.parse(fs.readFileSync(path.join(from, 'sky', f), 'utf8')).features;
const r = (x, d = 2) => Number(Number(x).toFixed(d));
const signs = new Map(sky('constellations.json').map((c) => [c.id, c]));
const seen = new Set();
const data = {
  stars: sky('stars.6.json').map(({ properties: p, geometry: g }) => [
    r(g.coordinates[0]), r(g.coordinates[1]), r(p.mag), r(p.bv || 0.6),
  ]), // prettier-ignore
  lines: sky('constellations.lines.json').map((c) => {
    const s = signs.get(c.id);
    // Serpens is in two parts with one name.
    const name = seen.has(c.id) ? '' : (s?.properties.en ?? c.id);
    seen.add(c.id);
    return {
      id: c.id,
      name,
      at: (s ?? c).geometry.coordinates
        .flat(3)
        .slice(0, 2)
        .map((x) => r(x)),
      lines: c.geometry.coordinates.map((l) => l.map((p) => p.map((x) => r(x)))),
    };
  }),
};
fs.writeFileSync(path.join(out, 'sky.json'), JSON.stringify(data));
console.log(
  `${data.stars.length} stars, ${data.lines.length} figures, pictures ${Math.round(all / 1024)} KB`,
);
