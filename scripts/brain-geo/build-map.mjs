/**
 * Builds the Geography & Flags map and flag files (docs/brain-geography.md → Data):
 *   apps/web/public/brain/geo/world.json     world map paths (Natural Earth 1:50m, public domain)
 *   apps/web/public/brain/geo/outlines.json  one fitted outline per country
 *   apps/web/public/brain/flags/<code>.svg   flag-icons 7 (MIT), 4:3
 * Not part of the build. To run it again:
 *   mkdir /tmp/geo-deps && cd /tmp/geo-deps && npm i world-atlas@2 flag-icons@7 topojson-client@3 \
 *     topojson-simplify@3 d3-geo@3 i18n-iso-countries@7
 *   GEO_DEPS=/tmp/geo-deps node scripts/brain-geo/build-map.mjs   (Node 26, from the repo root)
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { GEO_COUNTRIES } from '../../packages/contracts/src/brain-geo-data.ts';
const require = createRequire(
  path.join(process.env.GEO_DEPS ?? '/tmp/geo-deps', 'node_modules', 'x.js'),
);
const topo = require('topojson-client');
const d3 = require('d3-geo');
const iso = require('i18n-iso-countries');
const repo = process.cwd();
const C = GEO_COUNTRIES;
const codes = new Set(C.map((c) => c.code));
const ts = require('topojson-simplify');
let w = require('world-atlas/countries-50m.json');
w = ts.presimplify(w);
w = ts.simplify(w, ts.quantile(w, 0.55));
const geoms = w.objects.countries.geometries;
const MERGE = { Somaliland: 'SO', 'N. Cyprus': 'CY' };
const groups = {};
const others = [];
geoms.forEach((g) => {
  let c = g.id ? iso.numericToAlpha2(g.id) : MERGE[g.properties.name];
  if (g.id === '010') return;
  if (c && codes.has(c)) (groups[c] = groups[c] || []).push(g);
  else others.push(g);
});
const W = 1000,
  H = 520;
const proj = d3.geoNaturalEarth1().fitExtent(
  [
    [4, 4],
    [W - 4, H - 4],
  ],
  { type: 'Sphere' },
);
const pathGen = d3.geoPath(proj).digits(1);
const feat = (gs) => topo.merge(w, gs);
const OUTL = {};
const out = {
  w: W,
  h: H,
  sphere: pathGen({ type: 'Sphere' }),
  graticule: pathGen(d3.geoGraticule10()),
  countries: {},
  others: [],
};
for (const g of others) {
  const d = pathGen(topo.feature(w, g));
  if (d) out.others.push(d);
}
for (const c of C) {
  const gs = groups[c.code];
  const capPt = proj([c.cap[1], c.cap[0]]).map((v) => +v.toFixed(1));
  if (!gs) {
    out.countries[c.code] = {
      d: '',
      box: [capPt[0] - 2, capPt[1] - 2, 4, 4],
      dot: capPt,
      cap: capPt,
    };
    continue;
  }
  const f = feat(gs);
  const d = pathGen(f);
  const b = pathGen.bounds(f);
  const area = pathGen.area(f);
  // main body for outline: polygons >= 3% of the largest
  const polys = (f.type === 'MultiPolygon' ? f.coordinates : [f.coordinates]).map((p) => ({
    type: 'Polygon',
    coordinates: p,
  }));
  const areas = polys.map((p) => d3.geoArea(p));
  const mx = Math.max(...areas);
  let main = polys.filter((p, i) => areas[i] >= mx * 0.03);
  // keep only parts near the largest (drop far overseas parts)
  const big = polys[areas.indexOf(mx)];
  const bc = d3.geoCentroid(big);
  main = main.filter((p) => d3.geoDistance(d3.geoCentroid(p), bc) < 0.5);
  const mf = { type: 'MultiPolygon', coordinates: main.map((p) => p.coordinates) };
  const ctr = d3.geoCentroid(mf);
  const op = d3
    .geoAzimuthalEqualArea()
    .rotate([-ctr[0], -ctr[1]])
    .fitExtent(
      [
        [4, 4],
        [96, 96],
      ],
      mf,
    );
  const outline = d3.geoPath(op).digits(0)(mf);
  OUTL[c.code] = outline;
  const mb = pathGen.bounds(mf);
  const small = b[1][0] - b[0][0] < 6 && b[1][1] - b[0][1] < 6;
  const ctrP = proj(ctr);
  out.countries[c.code] = {
    d,
    box: [
      +mb[0][0].toFixed(1),
      +mb[0][1].toFixed(1),
      +(mb[1][0] - mb[0][0]).toFixed(1),
      +(mb[1][1] - mb[0][1]).toFixed(1),
    ],
    cap: capPt,
    ...(small ? { dot: ctrP.map((v) => +v.toFixed(1)) } : {}),
  };
}
const dir = path.join(repo, 'apps/web/public/brain/geo');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'world.json'), JSON.stringify(out));
fs.writeFileSync(path.join(dir, 'outlines.json'), JSON.stringify(OUTL));
const fdir = path.join(repo, 'apps/web/public/brain/flags');
fs.mkdirSync(fdir, { recursive: true });
for (const c of C)
  fs.copyFileSync(
    require.resolve('flag-icons/flags/4x3/' + c.code.toLowerCase() + '.svg'),
    path.join(fdir, c.code.toLowerCase() + '.svg'),
  );
fs.copyFileSync(require.resolve('flag-icons/LICENSE'), path.join(fdir, 'LICENSE-flag-icons.txt'));
console.log(
  'world.json',
  (fs.statSync(path.join(dir, 'world.json')).size / 1024).toFixed(0),
  'KB; small:',
  Object.entries(out.countries)
    .filter(([k, v]) => v.dot)
    .map(([k]) => k)
    .join(' '),
);
