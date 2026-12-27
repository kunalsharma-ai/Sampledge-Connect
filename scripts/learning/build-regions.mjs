/**
 * Builds the states, provinces and regions of every country (docs/learning-hub.md → Regions):
 *   apps/web/public/learn/data/regions/XX.json  one country: its regions, their borders, its cities
 *   apps/web/public/learn/data/regions.json     every region's name, for search
 *   apps/web/public/learn/data/coverage.json    what we have and miss per country, for the Console
 * One recipe for all countries: the list and each country's own words for its regions come from
 * ISO 3166-2, English names from CLDR, borders from geoBoundaries (or Natural Earth when that
 * matches more of the list), cities from GeoNames. What doesn't match is left out and counted.
 * Not part of the build. Run build-data.mjs first, then:
 *   cd /tmp/lh/npm && npm i --ignore-scripts all-the-cities cldr-subdivisions-full
 *   pip download pycountry --no-deps, unpacked into /tmp/lh/iso
 *   geoBoundariesOpen-meta.csv into /tmp/lh/gb/meta.csv and, for every ADM1 row, the file
 *   gbOpen/<ISO3>/ADM1/geoBoundaries-<ISO3>-ADM1_simplified.geojson (github.com/wmgeolab/geoBoundaries)
 *   into /tmp/lh/gb/f/<ISO3>.json (ADM2 for the countries in DEEPER)
 *   LEARN_DEPS=/tmp/lh node scripts/learning/build-regions.mjs   (from the repo root)
 * Then raise LEARN_DATA_VERSION in packages/contracts/src/learning.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { insideRings, readWorld, whatIsAt } from '../../packages/contracts/dist/index.js';

const deps = process.env.LEARN_DEPS ?? '/tmp/lh';
const require = createRequire(path.join(deps, 'npm', 'x.js'));
const out = path.join(process.cwd(), 'apps/web/public/learn');
fs.mkdirSync(path.join(out, 'data/regions'), { recursive: true });
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const round = (v, d) => +v.toFixed(d);
const topoServer = require('topojson-server');
const topoClient = require('topojson-client');
const topoSimplify = require('topojson-simplify');

const countries = json(path.join(out, 'data/countries.json'));
const byCode = new Map(countries.map((c) => [c.code, c]));
const world = readWorld(json(path.join(out, 'geo/world.json')));
const iso = json(path.join(deps, 'iso/pycountry/databases/iso3166-2.json'))['3166-2'];
const cldrNames = require('cldr-subdivisions-full/subdivisions/en/en.json').subdivisions
  .localeDisplayNames.subdivisions;
// CLDR still has the old numbering of Iran's and Morocco's regions, and a few old names.
const FIX = {
  AZ: { XA: 'Khankendi' },
  BD: { B: 'Chattogram Division' },
  CD: { BC: 'Kongo Central' },
  CN: { NM: 'Inner Mongolia' },
  RU: { MOS: 'Moscow Oblast', YEV: 'Jewish Autonomous Oblast' },
  US: { DC: 'District of Columbia' },
  VE: { X: 'La Guaira' },
  IR: Object.fromEntries(
    ('Markazi,Gilan,Mazandaran,East Azerbaijan,West Azerbaijan,Kermanshah,Khuzestan,Fars,Kerman,Razavi Khorasan,' +
      'Isfahan,Sistan and Baluchestan,Kurdistan,Hamadan,Chaharmahal and Bakhtiari,Lorestan,Ilam,' +
      'Kohgiluyeh and Boyer-Ahmad,Bushehr,Zanjan,Semnan,Yazd,Hormozgan,Tehran,Ardabil,Qom,Qazvin,Golestan,' +
      'North Khorasan,South Khorasan,Alborz').split(',').map((n, i) => [String(i).padStart(2, '0'), n]),
  ),
  MA: Object.fromEntries(
    ('Tangier-Tetouan-Al Hoceima,Oriental,Fès-Meknès,Rabat-Salé-Kénitra,Béni Mellal-Khénifra,Casablanca-Settat,' +
      'Marrakesh-Safi,Drâa-Tafilalet,Souss-Massa,Guelmim-Oued Noun,Laâyoune-Sakia El Hamra,Dakhla-Oued Ed-Dahab')
      .split(',').map((n, i) => [String(i + 1).padStart(2, '0'), n]),
  ),
  NP: { P1: 'Koshi', P2: 'Madhesh', P3: 'Bagmati', P5: 'Lumbini', P7: 'Sudurpashchim' },
  UA: {
    '05': 'Vinnytsia', '07': 'Volyn', '09': 'Luhansk', 12: 'Dnipropetrovsk', 14: 'Donetsk', 18: 'Zhytomyr',
    21: 'Zakarpattia', 23: 'Zaporizhzhia', 26: 'Ivano-Frankivsk', 30: 'Kyiv', 32: 'Kyiv Oblast',
    35: 'Kirovohrad', 40: 'Sevastopol', 43: 'Crimea', 46: 'Lviv', 48: 'Mykolaiv', 51: 'Odesa', 53: 'Poltava',
    56: 'Rivne', 59: 'Sumy', 61: 'Ternopil', 63: 'Kharkiv', 65: 'Kherson', 68: 'Khmelnytskyi', 71: 'Cherkasy',
    74: 'Chernihiv', 77: 'Chernivtsi',
  },
}; // prettier-ignore
const english = (code) =>
  (FIX[code.slice(0, 2)]?.[code.slice(3)] ?? cldrNames[code.toLowerCase().replace('-', '')])
    // A footnote mark or a local word for "region" left in a few names.
    ?.replace(/(?: †| oblysy|[²³])$/, '');
const natural = new Map();
for (const f of json(path.join(deps, 'ne/ne_10m_admin_1_states_provinces.json')).features) {
  const p = f.properties;
  if (!f.geometry) continue;
  const c = p.iso_a2;
  natural.set(c, [...(natural.get(c) ?? []), f]);
}
// What ISO lists is geoBoundaries' second level here.
const DEEPER = new Set(['PSE', 'STP']);
const [head, ...rows] = fs
  .readFileSync(path.join(deps, 'gb/meta.csv'), 'utf8')
  .trim()
  .split('\n')
  .map((l) =>
    [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '')),
  );
const meta = new Map(
  rows
    .map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])))
    .filter((r) => r.boundaryType === (DEEPER.has(r.boundaryISO) ? 'ADM2' : 'ADM1'))
    .map((r) => [r.boundaryISO === 'XKX' ? 'UNK' : r.boundaryISO, r]),
);

// ISO's first level here is only a grouping; people know the level below it.
const SECOND = new Set(['CV', 'DO', 'GQ', 'GW', 'ID', 'KN', 'MH']);
// Listed by ISO under a country, and also a place of its own with its own page. Taiwan's status is
// disputed, and so is Kosovo's: they are on their own pages only, in neutral words.
const SKIP = /^(CN-TW|RS-KM|RS-2[5-9])$/;
const own = new Map(
  countries.filter((c) => c.owner).map((c) => [`${c.owner} ${norm(c.name)}`, c.code]),
);
const OWN = {
  'CN-HK': 'HK', 'CN-MO': 'MO', 'FI-01': 'AX', 'NO-21': 'SJ', 'NO-22': 'SJ', 'NL-BQ1': 'BQ',
  'NL-BQ2': 'BQ', 'NL-BQ3': 'BQ', 'FR-971': 'GP', 'FR-972': 'MQ', 'FR-973': 'GF', 'FR-974': 'RE',
  'FR-976': 'YT', 'US-VI': 'VI', 'US-UM': 'UM', 'FR-BL': 'BL', 'FR-MF': 'MF', 'FR-TF': 'TF',
}; // prettier-ignore

// Seats of government where the two city lists disagree or say nothing, reviewed by hand.
const SEAT = {
  AR: 'B La Plata,R Viedma', BE: 'VLG Brussels', BO: 'L La Paz', BY: 'MI Minsk',
  CD: 'KG Kenge,KL Bandundu,LU Kolwezi,KS Tshikapa,LO Kabinda,MO Lisala,SU Gemena,TA Kalemie',
  CO: 'CUN Bogotá', CZ: '20 Prague', FR: 'GES Strasbourg', GB: 'ENG London', GR: 'A Komotiní,L Ermoúpolis',
  HU: 'BK Kecskemét,BA Pécs,BE Békéscsaba,BZ Miskolc,CS Szeged,FE Székesfehérvár,GS Győr,HB Debrecen,HE Eger,JN Szolnok,KE Tatabánya,NO Salgótarján,PE Budapest,SO Kaposvár,SZ Nyíregyháza,TO Szekszárd,VA Szombathely,VE Veszprém,ZA Zalaegerszeg',
  ID: 'BT Serang,KR Tanjung Pinang', IN: 'AP Amaravati,DH Daman,DL New Delhi,GJ Gandhinagar,HR Chandigarh,LA Leh,LD Kavaratti,PB Chandigarh',
  IR: '03 Tabriz,07 Shiraz,10 Isfahan,11 Zahedan,12 Sanandaj,17 Yasuj,28 Bojnūrd,30 Karaj',
  KE: '02 Bomet,19 Kwale,39 Mwatate', KG: 'B Batken,C Bishkek', KR: '43 Cheongju-si,45 Jeonju,47 Andong', KZ: '43 Kyzylorda',
  MA: '04 Rabat,08 Errachidia', ME: '16 Podgorica', MX: 'DUR Victoria de Durango', MY: '10 Shah Alam', MZ: 'L Matola',
  NG: 'DE Asaba,LA Ikeja,OS Osogbo', NL: 'ZH The Hague', NO: '34 Hamar,42 Kristiansand', NP: 'P1 Biratnagar,P2 Janakpur',
  PH: '01 San Fernando,03 San Fernando,05 Legazpi,06 Iloilo,08 Tacloban,10 Cagayan de Oro,40 Calamba',
  RS: '08 Šabac,09 Valjevo,10 Smederevo,11 Požarevac,12 Kragujevac,13 Jagodina,14 Bor,15 Zaječar,16 Užice,17 Čačak,18 Kraljevo,19 Kruševac,20 Niš,21 Prokuplje,22 Pirot,23 Leskovac,24 Vranje',
  RU: 'IN Magas', SN: 'TH Thiès', TZ: '27 Geita,30 Bariadi', UA: '32 Kyiv,43 Simferopol', VE: 'A Caracas,X La Guaira',
  ZA: 'GP Johannesburg,MP Mbombela,NW Mahikeng', ZW: 'MN Lupane',
}; // prettier-ignore
// The border file uses another name.
const ALIAS = { 'MX-CMX': 'Distrito Federal', 'ST-P': 'Pagué', 'PS-RBH': 'Ramallah & Al Bireh' };
// ISO's word, where English has a plainer one.
const TYPE = {
  Land: 'Federal state',
  'Islands, groups of islands': 'Island',
  'Geographical entity': 'Island',
};
// Border files still number these two countries' regions the old way: match them by name only.
const OLD_CODES = new Set(['IR', 'MA']);

/** Points of a 14 by 14 grid that lie inside, [lon, lat]. */
function grid(rings) {
  const b = [180, 90, -180, -90];
  for (const r of rings)
    for (let i = 0; i < r.length; i += 2) {
      b[0] = Math.min(b[0], r[i]);
      b[1] = Math.min(b[1], r[i + 1]);
      b[2] = Math.max(b[2], r[i]);
      b[3] = Math.max(b[3], r[i + 1]);
    }
  const points = [];
  for (let i = 0.5; i < 14; i++)
    for (let k = 0.5; k < 14; k++) {
      const p = [b[0] + ((b[2] - b[0]) * i) / 14, b[1] + ((b[3] - b[1]) * k) / 14];
      if (insideRings(rings, ...p)) points.push(p);
    }
  return points;
}
/** The share of a shape that the neutral world map draws in another country. */
function abroad(shape, cc) {
  const rings =
    shape.rings ??
    (shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates)
      .flat()
      .map((r) => r.flat());
  const lats = rings.flatMap((r) => r.filter((_, i) => i % 2));
  // The world map's simplified borders are too coarse to judge small shapes by.
  if (Math.max(...lats.slice(0, 5e4)) - Math.min(...lats.slice(0, 5e4)) < 0.7) return 0;
  const points = grid(rings);
  const out = points.filter(([lon, lat]) => {
    const { code } = whatIsAt(world, lat, lon);
    return code && code !== cc;
  });
  return points.length < 8 ? 0 : out.length / points.length;
}

function norm(s) {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f’'`ʻʼ‘.]/g, '')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/[đð]/g, 'd')
    .replace(/ø/g, 'o')
    .replace(/ł/g, 'l')
    .replace(/ə/g, 'a')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
const GENERIC =
  /\b(province|provincia|provincie|region|state|district|governorate|county|municipality|department|oblast|krai|prefecture|parish|city|of|the|de|del|la|autonomous|rayon|division|island|islands|al|el|ad|an|ar|as|ash|at|az|capital|territory|republic|voivodeship|canton|community)\b/g;
const bare = (s) => norm(s).replace(GENERIC, '').replace(/ +/g, '');
const near = (a, b) => {
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 2) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row.push(
        Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)),
      );
    prev = row;
  }
  return prev[b.length] <= (Math.max(a.length, b.length) >= 7 ? 2 : 1);
};

/** Which region each shape belongs to: by its name, then its code (some are old), then a near spelling. */
function match(features, list, children) {
  const codes = new Map(list.map((r) => [r.code, r]));
  const names = new Map();
  const old = OLD_CODES.has(list[0]?.code.slice(0, 2));
  for (const r of list)
    for (const n of new Set([r.name, r.iso, r.alias ?? ''].map(bare)))
      if (n) names.set(n, names.has(n) ? null : r);
  const got = new Map();
  const nameOf = (f) => f.names.map(bare).filter(Boolean);
  for (const f of features) {
    const r =
      nameOf(f)
        .map((n) => names.get(n))
        .find(Boolean) ??
      (old ? undefined : (codes.get(f.code) ?? codes.get(children.get(f.code))));
    if (r) got.set(f, r);
  }
  const taken = new Set(got.values());
  for (const f of features) {
    if (got.has(f)) continue;
    const r = list.find(
      (x) => !taken.has(x) && nameOf(f).some((n) => near(n, bare(x.name)) || near(n, bare(x.iso))),
    );
    if (r) {
      got.set(f, r);
      taken.add(r);
    }
  }
  return got;
}

/** A point well inside: the middle of the widest stretch over a few lines across the main part. */
function middle(shape) {
  const [w, s, e, n] = shape.main;
  let best = { len: -1, at: [(s + n) / 2, (w + e) / 2] };
  for (let k = 1; k < 10; k++) {
    const lat = s + ((n - s) * k) / 10;
    const xs = [];
    for (const r of shape.rings)
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
        if (r[i + 1] > lat !== r[j + 1] > lat)
          xs.push(((r[j] - r[i]) * (lat - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]);
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const len = (xs[i + 1] - xs[i]) * (1 - Math.abs(k - 5) / 12);
      if (xs[i] >= w - 1e-3 && xs[i + 1] <= e + 1e-3 && len > best.len)
        best = { len, at: [lat, (xs[i] + xs[i + 1]) / 2] };
    }
  }
  return best.at.map((x) => round(x, 3));
}
const away = (shape, lat, lon) => {
  let d = Infinity;
  const k = Math.cos((lat * Math.PI) / 180);
  for (const r of shape.rings)
    for (let i = 0; i < r.length; i += 2)
      d = Math.min(d, Math.hypot((r[i] - lon) * k, r[i + 1] - lat));
  return d;
};
const where = (shapes, lat, lon) => {
  const inside = shapes.find(
    (s) =>
      lon >= s.box[0] &&
      lon <= s.box[2] &&
      lat >= s.box[1] &&
      lat <= s.box[3] &&
      insideRings(s.rings, lon, lat),
  );
  if (inside) return inside.code;
  // On a coast the simplified line can cut a town off: the closest region within about 15 km.
  let best = null;
  for (const s of shapes) {
    if (
      lon < s.box[0] - 0.2 ||
      lon > s.box[2] + 0.2 ||
      lat < s.box[1] - 0.2 ||
      lat > s.box[3] + 0.2
    )
      continue;
    const d = away(s, lat, lon);
    if (d < 0.14 && (!best || d < best.d)) best = { d, code: s.code };
  }
  return best?.code ?? null;
};

const geonames = new Map();
for (const c of require('all-the-cities')) {
  if (c.featureCode === 'PPLX' || c.featureCode === 'PPLH' || c.featureCode === 'PPLQ') continue;
  geonames.set(c.country, [...(geonames.get(c.country) ?? []), c]);
}
const seats = json(path.join(deps, 'ne/ne_10m_populated_places_simple.json'))
  .features.map((f) => f.properties)
  .filter((p) => p.featurecla.startsWith('Admin-1'));

const index = [];
const coverage = [];
let bytes = 0;
for (const country of countries) {
  const cc = country.code;
  const all = iso.filter((s) => s.code.startsWith(`${cc}-`) && !SKIP.test(s.code));
  const second = SECOND.has(cc);
  const parentOf = (s) =>
    s.parent ? (s.parent.includes('-') ? s.parent : `${cc}-${s.parent}`) : null;
  const children = new Map(all.filter(parentOf).map((s) => [s.code, parentOf(s)]));
  const hasChild = new Set(children.values());
  let list = all
    .filter((s) => (second ? !hasChild.has(s.code) : !children.has(s.code)))
    .map((s) => ({
      alias: ALIAS[s.code],
      code: s.code,
      iso: s.name.replace(/\s*[[(].*$/, ''),
      name: english(s.code) ?? s.name.replace(/\s*[[(].*$/, ''),
      type: TYPE[s.type] ?? s.type.replace(/ \(.*/, ''),
      own: OWN[s.code] ?? own.get(`${cc} ${norm(english(s.code) ?? s.name)}`),
    }));

  // Borders: the source that covers most of the list.
  const gbFile = path.join(deps, 'gb/f', `${cc === 'XK' ? 'XKX' : country.a3}.json`);
  const gb = fs.existsSync(gbFile)
    ? json(gbFile).features.map((f) => ({
        code: f.properties.shapeISO,
        names: [f.properties.shapeName ?? ''],
        geometry: f.geometry,
      }))
    : [];
  const ne = (natural.get(cc) ?? []).map(({ properties: p, geometry }) => ({
    code: p.iso_3166_2?.replace('~', ''),
    names: [p.name, p.name_en, p.gn_name, p.woe_name, ...(p.name_alt?.split('|') ?? [])].filter(
      Boolean,
    ),
    local: p.name_local,
    geometry,
  }));
  const m = meta.get(cc === 'XK' ? 'UNK' : country.a3);
  if (!list.length && gb.length > 1)
    // ISO lists no regions here: the names come with the borders.
    list = gb.map((f, i) => ({
      code: `${cc}-x${i + 1}`,
      iso: f.names[0],
      name: f.names[0],
      type: 'District',
    }));
  const pairs = [
    { kind: 'gb', got: match(gb, list, children) },
    { kind: 'ne', got: match(ne, list, children) },
  ].map((x) => ({
    ...x,
    n: new Set(x.got.values()).size,
    // Regions drawn over a neighbour: the neutral map shows who administers what.
    over: [...x.got].filter(([f, r]) => !r.own && abroad(f.geometry, cc) > 0.2).length,
  }));
  const [a, b] = pairs;
  const pick = b.n - 2 * b.over > a.n - 2 * a.over ? b : a;
  const locals = new Map();
  for (const [f, r] of pairs[1].got)
    if (f.local && f.code === r.code && norm(f.local) !== norm(r.name))
      locals.set(r.code, f.local.split('|')[0]);

  let topo = null;
  let shapes = [];
  // Far fewer shapes than regions means another kind of division under a familiar name.
  if (pick.n && pick.n >= list.length * 0.4) {
    const features = [...pick.got].map(([f, r]) => ({
      type: 'Feature',
      id: r.code,
      properties: {},
      geometry: f.geometry,
    }));
    topo = topoServer.topology({ countries: { type: 'FeatureCollection', features } }, 1e6);
    topo = topoSimplify.presimplify(topo);
    const [w, s, e, n] = topo.bbox;
    const size = Math.min(
      60,
      Math.hypot(Math.min(e - w, 180) * Math.cos((((s + n) / 2) * Math.PI) / 180), n - s),
    );
    topo = topoSimplify.simplify(topo, (size / 900) ** 2);
    // Tiny islets go, unless one is all a region has.
    const fewer = topoSimplify.filter(
      topo,
      topoSimplify.filterAttachedWeight(topo, (size / 1500) ** 2),
    );
    if (fewer.objects.countries.geometries?.every((g) => g.type)) topo = fewer;
    const geoms = [...new Set(features.map((f) => f.id))].map((id) => ({
      ...topoClient.mergeArcs(
        topo,
        topo.objects.countries.geometries.filter((g) => g.id === id),
      ),
      id,
    }));
    topo.objects = { countries: { type: 'GeometryCollection', geometries: geoms } };
    topo = topoClient.quantize(topo, 2e4);
    const empty = { type: 'GeometryCollection', geometries: [] };
    topo.objects.areas = empty;
    topo.objects.disputed = empty;
    shapes = readWorld(topo).shapes;
  }
  // A border file can claim land the neutral map draws elsewhere: those shapes are left out.
  const bad = new Set();
  const at = new Map();
  const notes = new Map();
  for (const s of shapes) {
    const p = middle(s);
    const spot = whatIsAt(world, ...p);
    // Towns in very small countries can fall outside the world map's simplified borders.
    const tiny = Math.hypot(s.main[2] - s.main[0], s.main[3] - s.main[1]) < 0.5;
    const own = list.find((r) => r.code === s.code)?.own;
    if (!tiny && !own && ((spot.code && spot.code !== cc) || abroad(s, cc) > 0.3)) bad.add(s.code);
    else at.set(s.code, p);
    // Disputed areas that take up at least a fifth of it, by a grid of points.
    const over = new Map();
    const points = grid(s.rings);
    for (const [lon, lat] of points)
      for (const a of world.areas)
        if (insideRings(a.rings, lon, lat)) over.set(a, (over.get(a) ?? 0) + 1);
    const told = [...over].filter(([, n]) => n >= points.length / 5).sort((a, b) => b[1] - a[1]);
    if (told.length) notes.set(s.code, told.map(([a]) => `${a.name}: ${a.text}`).join(' '));
  }
  if (bad.size) {
    topo.objects.countries.geometries = topo.objects.countries.geometries.filter(
      (g) => !bad.has(g.id),
    );
    shapes = shapes.filter((s) => !bad.has(s.code));
  }

  const towns = (geonames.get(cc) ?? []).sort((a, b) => b.population - a.population);
  const inside = new Map();
  for (const t of towns) inside.set(t, where(shapes, t.loc.coordinates[1], t.loc.coordinates[0]));
  const byHand = new Map(
    (SEAT[cc]?.split(',') ?? []).map((x) => [
      `${cc}-${x.slice(0, x.indexOf(' '))}`,
      x.slice(x.indexOf(' ') + 1),
    ]),
  );
  const seatOf = (code) => {
    const hand = byHand.get(code);
    if (hand) {
      const called = towns.filter((t) => [t.name, t.altName].some((n) => norm(n) === norm(hand)));
      const t = called.find((x) => inside.get(x) === code) ?? called[0];
      // Known, but the city list has no town by that name: said without a place on the map.
      return t ?? { name: hand };
    }
    const mine = towns.filter((t) => inside.get(t) === code);
    const heads = mine.filter((t) => t.featureCode === 'PPLA' || t.featureCode === 'PPLC');
    const said = seats
      .filter((p) => p.iso_a2 === cc)
      .flatMap((p) => [norm(p.nameascii), norm(p.name)]);
    const both = heads.filter((t) => said.includes(norm(t.name)));
    if (both.length === 1) return both[0];
    // Only GeoNames says so: believe it when the town is one of the region's three largest.
    return heads.length === 1 && mine.indexOf(heads[0]) < 3 ? heads[0] : undefined;
  };
  const regions = list
    .map((r) => {
      const seat = at.has(r.code) && !r.own ? seatOf(r.code) : undefined;
      const parts = second
        ? []
        : all.filter((s) => parentOf(s) === r.code).map((s) => english(s.code) ?? s.name);
      return {
        code: r.code.includes('-x') ? undefined : r.code,
        id: r.code,
        name: r.name,
        local: locals.get(r.code) ?? (norm(r.iso) !== norm(r.name) ? r.iso : undefined),
        type: r.type,
        own: r.own,
        at: at.get(r.code),
        // GeoNames has a few old spellings: a town named like its region is written like it.
        seat: seat && (norm(seat.altName ?? '') === norm(r.name) ? r.name : seat.name),
        seatAt: seat?.loc && [round(seat.loc.coordinates[1], 3), round(seat.loc.coordinates[0], 3)],
        parts: parts.length ? parts.sort((a, b) => a.localeCompare(b, 'en')) : undefined,
        note: notes.get(r.code),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const order = new Map(regions.map((r, i) => [r.id, i]));
  // The 400 largest, and for every region its own 15 largest, so small regions aren't empty.
  const count = new Map();
  const cities = towns
    .filter((t, i) => {
      const r = inside.get(t);
      const n = (count.get(r) ?? 0) + 1;
      count.set(r, n);
      return t.population > 0 && (i < 400 || (r && n <= 15));
    })
    .map((t) => [
      t.name,
      round(t.loc.coordinates[1], 3),
      round(t.loc.coordinates[0], 3),
      t.population,
      order.get(inside.get(t)) ?? -1,
    ]);
  const drawn = regions.filter((r) => r.at).length;
  const file = {
    regions,
    cities,
    topo: drawn
      ? { type: topo.type, transform: topo.transform, objects: topo.objects, arcs: topo.arcs }
      : null,
    borders: !drawn
      ? null
      : pick.kind === 'gb'
        ? {
            name: 'geoBoundaries',
            from: m.boundarySource,
            licence: m.boundaryLicense,
            year: m.boundaryYearRepresented,
          }
        : { name: 'Natural Earth', from: 'Natural Earth', licence: 'Public domain', year: '2022' },
  };
  const s = JSON.stringify(file);
  bytes += s.length;
  fs.writeFileSync(path.join(out, 'data/regions', `${cc}.json`), s);
  for (const r of regions) index.push([r.id, r.name, cc, r.type, r.local ?? '', r.seat ?? '']);
  coverage.push({
    code: cc,
    regions: regions.length,
    drawn,
    seats: regions.filter((r) => r.seat).length,
    need: regions.filter((r) => !r.own).length,
    cities: cities.length,
    from: file.borders?.name ?? null,
    size: s.length,
    noSeat: regions.filter((r) => !r.own && r.at && !r.seat).map((r) => `${r.id} ${r.name}`),
    bad: [...bad],
    lost: regions.filter((r) => !r.at).map((r) => r.name),
  });
}
fs.writeFileSync(path.join(out, 'data/regions.json'), JSON.stringify(index));
if (process.env.REPORT) fs.writeFileSync(process.env.REPORT, JSON.stringify(coverage));
fs.writeFileSync(
  path.join(out, 'data/coverage.json'),
  JSON.stringify(coverage.map(({ size: _s, bad: _b, lost: _l, noSeat: _n, ...c }) => c)),
);
console.log(`${index.length} regions, ${Math.round(bytes / 1024)} KB in ${coverage.length} files`);
