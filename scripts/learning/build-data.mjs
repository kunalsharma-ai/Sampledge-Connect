/**
 * Builds the Learning Hub's map and fact files (docs/learning-hub.md → Data):
 *   apps/web/public/learn/geo/world.json       countries, borders and disputed lines (TopoJSON)
 *   apps/web/public/learn/geo/physical.json    rivers, lakes and the names of natural features
 *   apps/web/public/learn/data/countries.json  one record per ISO 3166-1 country or territory
 *   apps/web/public/learn/data/cities.json     cities with their time zone and estimated population
 * Not part of the build. To run it again:
 *   mkdir -p /tmp/lh/npm /tmp/lh/ne /tmp/lh/wb && cd /tmp/lh/npm && npm init -y && npm i --ignore-scripts \
 *     cldr-core cldr-localenames-full cldr-numbers-full topojson-server topojson-client \
 *     topojson-simplify world-countries countries-and-timezones @rapideditor/country-coder
 *   Natural Earth GeoJSON (github.com/nvkelso/natural-earth-vector/tree/master/geojson) into /tmp/lh/ne,
 *   World Bank population.csv and gdp.csv (github.com/datasets/{population,gdp}) into /tmp/lh/wb.
 *   LEARN_DEPS=/tmp/lh node scripts/learning/build-data.mjs   (from the repo root)
 * Then raise LEARN_DATA_VERSION in packages/contracts/src/learning.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { GEO_COUNTRIES } from '../../packages/contracts/src/brain-geo-data.ts';

const deps = process.env.LEARN_DEPS ?? '/tmp/lh';
const require = createRequire(path.join(deps, 'npm', 'x.js'));
const out = path.join(process.cwd(), 'apps/web/public/learn');
fs.mkdirSync(path.join(out, 'geo'), { recursive: true });
fs.mkdirSync(path.join(out, 'data'), { recursive: true });
const ne = (f) => JSON.parse(fs.readFileSync(path.join(deps, 'ne', `${f}.json`))).features;
const save = (f, v) => {
  const s = JSON.stringify(v);
  fs.writeFileSync(path.join(out, f), s);
  console.log(f, `${Math.round(s.length / 1024)} KB`);
};
const round = (v, d) => +v.toFixed(d);

const topoServer = require('topojson-server');
const topoClient = require('topojson-client');
const topoSimplify = require('topojson-simplify');
const list = require('world-countries/countries.json');
const tz = require('countries-and-timezones');
const cldr = (p) => require(p);
const coder = await import(
  pathToFileURL(
    path.join(deps, 'npm/node_modules/@rapideditor/country-coder/dist/country-coder.mjs'),
  ).href
);
const territoryInfo = cldr('cldr-core/supplemental/territoryInfo.json').supplemental.territoryInfo;
const langNames = cldr('cldr-localenames-full/main/en/languages.json').main.en.localeDisplayNames
  .languages;
const tender = cldr('cldr-core/supplemental/currencyData.json').supplemental.currencyData.region;
const currencies = cldr('cldr-numbers-full/main/en/currencies.json').main.en.numbers.currencies;

// ─── the map ────────────────────────────────────────────────────────────────

const countries50 = ne('ne_50m_admin_0_countries');
const units50 = ne('ne_50m_admin_0_map_units');
const codes = new Set(list.map((c) => c.cca2));
// Parts of a country that have an ISO code of their own are drawn as their own place.
const SPLIT = { FR: ['GF', 'GP', 'MQ', 'RE', 'YT'], NO: ['SJ'], NL: ['BQ'], NZ: ['TK'] };
// Same choices as the Brain Arena map: no ISO code of their own, drawn with a dashed line.
const MERGE = { Somaliland: 'SO', 'N. Cyprus': 'CY' };
const EXTRA = { CXR: 'CX', CCK: 'CC' };
const shapes = [];
const add = (code, f) =>
  shapes.push({ type: 'Feature', id: code, properties: {}, geometry: f.geometry });
const mapUnitCode = (p) =>
  EXTRA[p.GU_A3] ?? (p.GU_A3 === 'NSV' || p.GU_A3 === 'NJM' ? 'SJ' : p.ISO_A2_EH);
for (const f of countries50) {
  const p = f.properties;
  const code = MERGE[p.NAME] ?? p.ISO_A2_EH;
  if (SPLIT[code] || p.NAME === 'Indian Ocean Ter.') continue;
  add(codes.has(code) ? code : '', f);
}
for (const f of units50) {
  const p = f.properties;
  const code = mapUnitCode(p);
  const parent = { FRA: 'FR', NOR: 'NO', NLD: 'NL', NZL: 'NZ' }[p.ADM0_A3];
  if (parent && (code === parent || SPLIT[parent].includes(code))) add(code, f);
  else if (EXTRA[p.GU_A3]) add(code, f);
}
// Natural Earth draws who controls a place. Crimea is drawn as a disputed area, in no country.
const inCrimea = (poly) => poly[0].every(([x, y]) => x > 32 && x < 36.8 && y > 44.2 && y < 46.4);
for (const s of shapes)
  if (s.id === 'RU')
    s.geometry = { ...s.geometry, coordinates: s.geometry.coordinates.filter((p) => !inCrimea(p)) };
// Areas whose status is disputed today, in neutral words: who administers, who claims.
const AREAS = {
  B00: ['Arunachal Pradesh', 'Administered by India. Claimed by China.', ['IN', 'CN']],
  B03: ['Demchok', 'Administered by India. Claimed by China.', ['IN', 'CN']],
  B05: ['Jammu and Kashmir, Ladakh', 'Administered by India. Claimed by Pakistan.', ['IN', 'PK']],
  B06: ['Shaksgam Valley', 'Administered by China. Claimed by India.', ['CN', 'IN']],
  B07: ['Aksai Chin', 'Administered by China. Claimed by India.', ['CN', 'IN']],
  B08: ['Gilgit-Baltistan and Azad Kashmir', 'Administered by Pakistan. Claimed by India.', ['PK', 'IN']],
  B45: ['Siachen Glacier', 'Claimed by India and Pakistan. India has held it since 1984.', ['IN', 'PK']],
  B13: ['Abyei', 'Claimed by Sudan and South Sudan.', ['SD', 'SS']],
  B14: ['Lawa Headwaters', 'Administered by France. Claimed by Suriname.', ['GF', 'SR']],
  B15: ['Tigri Area', 'Administered by Guyana. Claimed by Suriname.', ['GY', 'SR']],
  B16: ['Golan Heights', 'Administered by Israel. Claimed by Syria.', ['IL', 'SY']],
  B17: ['Ilemi Triangle', 'Administered by Kenya. Claimed by South Sudan.', ['KE', 'SS']],
  B19: ['Western Sahara', 'Mostly administered by Morocco. The UN lists it as a non-self-governing territory.', ['EH', 'MA']],
  B20: ['Northern Cyprus', 'Self-administered and recognized only by Türkiye. Claimed by Cyprus.', ['CY']],
  B29: ['Kuril Islands (southern)', 'Administered by Russia. Claimed by Japan.', ['RU', 'JP']],
  B30: ['Somaliland', 'Self-administered. Claimed by Somalia.', ['SO']],
  B35: ['Abkhazia', 'Self-administered. Claimed by Georgia.', ['GE']],
  B36: ['Transnistria', 'Self-administered. Claimed by Moldova.', ['MD']],
  B37: ['South Ossetia', 'Self-administered. Claimed by Georgia.', ['GE']],
  B89: ['Crimea', 'Administered by Russia since 2014. The UN General Assembly recognizes it as part of Ukraine.', ['UA', 'RU']],
  C02: ['Donetsk (part)', 'Claimed by Ukraine and Russia. The UN General Assembly recognizes it as part of Ukraine.', ['UA', 'RU']],
  C03: ['Luhansk (part)', 'Claimed by Ukraine and Russia. The UN General Assembly recognizes it as part of Ukraine.', ['UA', 'RU']],
}; // prettier-ignore
let topo = topoServer.topology(
  {
    countries: { type: 'FeatureCollection', features: shapes },
    areas: {
      type: 'FeatureCollection',
      features: ne('ne_50m_admin_0_breakaway_disputed_areas')
        .filter((f) => AREAS[f.properties.BRK_A3])
        .map((f) => {
          const [n, d, of] = AREAS[f.properties.BRK_A3];
          return { type: 'Feature', properties: { n, d, of }, geometry: f.geometry };
        }),
    },
    disputed: {
      type: 'FeatureCollection',
      features: ne('ne_50m_admin_0_boundary_lines_disputed_areas').map((f) => ({
        type: 'Feature',
        properties: {},
        geometry: f.geometry,
      })),
    },
  },
  2e5,
);
topo = topoSimplify.presimplify(topo);
topo = topoSimplify.simplify(topo, topoSimplify.quantile(topo, 0.6));
// One geometry per code, so a country made of two shapes has no line inside it.
const geoms = [];
for (const code of new Set(topo.objects.countries.geometries.map((g) => g.id))) {
  const gs = topo.objects.countries.geometries.filter((g) => g.id === code);
  geoms.push({ ...topoClient.mergeArcs(topo, gs), id: code || undefined });
}
topo.objects.countries = { type: 'GeometryCollection', geometries: geoms };
topo = topoClient.quantize(topo, 72000);
save('geo/world.json', topo);
const onMap = new Set(geoms.map((g) => g.id).filter(Boolean));

// ─── natural features ───────────────────────────────────────────────────────

const line = (coords) => coords.map(([x, y]) => [round(x, 2), round(y, 2)]);
const thin = (coords, step = 0.12) => {
  const o = [coords[0]];
  for (const c of coords.slice(1, -1)) {
    const l = o[o.length - 1];
    if (Math.abs(c[0] - l[0]) + Math.abs(c[1] - l[1]) >= step) o.push(c);
  }
  o.push(coords[coords.length - 1]);
  return line(o);
};
const centre = (g) => {
  // The middle of the biggest ring's box is enough for a label.
  const rings = (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]).map((p) => p[0]);
  let best = null;
  for (const r of rings) {
    const xs = r.map((c) => c[0]);
    const ys = r.map((c) => c[1]);
    const b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const a = (b[2] - b[0]) * (b[3] - b[1]);
    if (!best || a > best.a) best = { a, b };
  }
  return [round((best.b[0] + best.b[2]) / 2, 2), round((best.b[1] + best.b[3]) / 2, 2)];
};
const title = (s) =>
  s === s.toUpperCase()
    ? s.toLowerCase().replace(/(^|[\s\-(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    : s;
const nice = (s) => title(s).replace(/ (Of|The|And|De|Del|La) /g, (m) => m.toLowerCase());
const KIND = {
  'Range/mtn': 'range',
  Desert: 'desert',
  Plateau: 'plateau',
  Plain: 'plain',
  Basin: 'basin',
};
const labels = [];
for (const f of ne('ne_50m_geography_regions_polys')) {
  const p = f.properties;
  const kind = KIND[p.FEATURECLA];
  if (!kind || p.SCALERANK > 5) continue;
  labels.push([nice(p.NAME_EN || p.NAME), ...centre(f.geometry), kind, p.SCALERANK]);
}
for (const f of ne('ne_50m_geography_marine_polys')) {
  const p = f.properties;
  if (!p.name || !['ocean', 'sea', 'bay', 'gulf'].includes(p.featurecla) || p.scalerank > 4)
    continue;
  labels.push([
    nice(p.name_en || p.name),
    ...centre(f.geometry),
    p.featurecla === 'ocean' ? 'ocean' : 'sea',
    p.scalerank,
  ]);
}
const peaks = ne('ne_10m_geography_regions_elevation_points')
  .map((f) => f.properties)
  .filter((p) => p.featurecla === 'mountain' && p.name && p.elevation > 0);
save('geo/physical.json', {
  rivers: ne('ne_50m_rivers_lake_centerlines')
    .filter((f) => f.properties.scalerank <= 6)
    .map((f) => ({
      n: f.properties.name_en || f.properties.name || '',
      r: f.properties.scalerank,
      l: (f.geometry.type === 'MultiLineString'
        ? f.geometry.coordinates
        : [f.geometry.coordinates]
      ).map((c) => thin(c)),
    })),
  lakes: ne('ne_50m_lakes').map((f) => ({
    n: f.properties.name_en || f.properties.name || '',
    r: f.properties.scalerank,
    p: (f.geometry.type === 'MultiPolygon'
      ? f.geometry.coordinates
      : [f.geometry.coordinates]
    ).flatMap((poly) => poly.map((r) => thin(r, 0.08))),
  })),
  labels,
  peaks: peaks
    .filter((p) => p.scalerank <= 4)
    .map((p) => [p.name, round(p.long_x, 2), round(p.lat_y, 2), p.elevation]),
});

// ─── cities ─────────────────────────────────────────────────────────────────

// The source counts a neighbouring city's people here.
const WRONG_POP = new Set(['Amaravati']);
const cityRows = [];
for (const f of ne('ne_10m_populated_places')) {
  const p = f.properties;
  const cc = p.ISO_A2 === '-99' ? { Kosovo: 'XK', Somaliland: 'SO' }[p.ADM0NAME] : p.ISO_A2;
  if (!cc || !codes.has(cc)) continue;
  const name = p.NAME_EN || p.NAME;
  const aka = [
    ...new Set([p.NAME, p.NAMEASCII, p.NAMEALT, p.NAMEPAR, p.MEGANAME].filter(Boolean)),
  ].filter((n) => n !== name);
  cityRows.push([
    name,
    cc,
    round(p.LATITUDE, 3),
    round(p.LONGITUDE, 3),
    p.POP_MAX > 0 && !WRONG_POP.has(name) ? p.POP_MAX : null,
    p.SCALERANK,
    /Admin-0 capital/.test(p.FEATURECLA) ? 2 : /Admin-1 capital/.test(p.FEATURECLA) ? 1 : 0,
    p.ADM1NAME || null,
    p.TIMEZONE || null,
    aka.slice(0, 3),
  ]);
}
cityRows.sort((a, b) => a[5] - b[5] || (b[4] ?? 0) - (a[4] ?? 0));
save('data/cities.json', cityRows);

// ─── countries ──────────────────────────────────────────────────────────────

const latest = (file) => {
  const m = new Map();
  for (const row of fs
    .readFileSync(path.join(deps, 'wb', file), 'utf8')
    .split('\n')
    .slice(1)) {
    const hit = /,([A-Z]{3}),(\d{4}),([\d.eE+]+)\s*$/.exec(row);
    if (!hit) continue;
    const [, a3, y, v] = hit;
    if (!m.has(a3) || m.get(a3)[1] < +y) m.set(a3, [Math.round(+v), +y]);
  }
  return m;
};
const wbPop = latest('population.csv');
const wbGdp = latest('gdp.csv');
const neBy = new Map();
// Some codes have several features (Australia and its reefs): the most populated one speaks for it.
const byPeople = (a, b) => a.properties.POP_EST - b.properties.POP_EST;
for (const f of [...units50.sort(byPeople), ...countries50.sort(byPeople)])
  neBy.set(f.properties.ISO_A2_EH, f.properties);
const reviewed = new Map(GEO_COUNTRIES.map((c) => [c.code, c]));
const a3to2 = new Map(list.map((c) => [c.cca3, c.cca2]));
const nameTo2 = new Map(list.map((c) => [c.name.common, c.cca2]));
nameTo2.set('United States of America', 'US');
const CONT = {
  Africa: 'AF',
  Asia: 'AS',
  Europe: 'EU',
  'North America': 'NA',
  'South America': 'SA',
  Oceania: 'OC',
  Antarctica: 'AN',
};
// Places no continent field covers (Natural Earth says "Seven seas") or that aren't on the map.
const CONT_FIX = {
  GS: 'AN', IO: 'AS', SH: 'AF', TF: 'AN', HM: 'AN', BV: 'AN', AQ: 'AN', BQ: 'NA', CC: 'AS',
  CX: 'AS', GI: 'EU', GP: 'NA', GF: 'SA', MQ: 'NA', YT: 'AF', RE: 'AF', SJ: 'EU', TK: 'OC',
  UM: 'OC',
}; // prettier-ignore
const OWNER = {
  GP: 'FR', GF: 'FR', MQ: 'FR', RE: 'FR', YT: 'FR', SJ: 'NO', BV: 'NO', BQ: 'NL', TK: 'NZ',
  CC: 'AU', CX: 'AU', GI: 'GB', UM: 'US',
}; // prettier-ignore
const NOTES = {
  TW: 'Its political status is disputed. It is listed separately because it has its own ISO code and statistics.',
  XK: 'It declared independence in 2008 and is recognized by some UN members and not by others.',
  EH: 'Its status is disputed. The United Nations lists it as a non-self-governing territory.',
  PS: 'A non-member observer state at the United Nations.',
  VA: 'A non-member observer state at the United Nations.',
  HK: 'A special administrative region of China.',
  MO: 'A special administrative region of China.',
  AQ: 'No country owns Antarctica. The Antarctic Treaty sets it aside for peace and science.',
};
// country-coder answers per part of these three; the parts that differ have their own record.
const CALL = { KZ: ['+7'], VA: ['+39'] };
const DRIVE = { CN: 'right', GB: 'left', US: 'right' };
const FIX_LANGS = {
  // CLDR counts these differently from the countries' own constitutions and language laws.
  // Eighth Schedule of the constitution, besides Hindi.
  IN: {
    regional: [
      'Assamese', 'Bengali', 'Bodo', 'Dogri', 'Gujarati', 'Kannada', 'Kashmiri', 'Konkani', 'Maithili',
      'Malayalam', 'Manipuri', 'Marathi', 'Nepali', 'Odia', 'Punjabi', 'Sanskrit', 'Santali', 'Sindhi',
      'Tamil', 'Telugu', 'Urdu',
    ],
    spoken: [],
  },
  UA: { official: ['Ukrainian'], spoken: ['Russian'] },
  DZ: { official: ['Arabic', 'Tamazight'], spoken: ['French'] },
  MA: { official: ['Arabic', 'Tamazight'], spoken: ['French'] },
  TN: { official: ['Arabic'], spoken: ['French'] },
  LI: { official: ['German'], spoken: ['Swiss German'] },
  CH: { official: ['German', 'French', 'Italian', 'Romansh'], spoken: ['Swiss German'] },
  IQ: { official: ['Arabic', 'Kurdish'] },
  IL: { official: ['Hebrew'], regional: ['Arabic'] },
  NG: { official: ['English'], spoken: ['Yoruba'] },
  ME: { official: ['Montenegrin'], regional: ['Serbian'] },
  RW: { official: ['Kinyarwanda', 'English', 'French', 'Swahili'] },
  SC: { official: ['English', 'French', 'Seychellois Creole'] },
  MG: { official: ['Malagasy', 'French'], spoken: [] },
  VA: { official: ['Italian', 'Latin'] },
  ZA: {
    official: [
      'Zulu', 'Xhosa', 'Afrikaans', 'English', 'Northern Sotho', 'Tswana', 'Southern Sotho',
      'Tsonga', 'Swati', 'Venda', 'Ndebele', 'South African Sign Language',
    ],
    regional: [],
  },
  ML: {
    official: [
      'Bambara', 'Bobo', 'Bozo', 'Dogon', 'Fula', 'Hassaniya Arabic', 'Kassonke', 'Maninke',
      'Minyanka', 'Senufo', 'Songhay', 'Soninke', 'Tamasheq',
    ],
    regional: ['French'],
    spoken: [],
  },
  BF: { official: ['Mooré', 'Bissa', 'Dyula', 'Fula'], regional: ['French'], spoken: [] },
}; // prettier-ignore
const LANG_NAME = {
  Bangla: 'Bengali', Persian: 'Persian (Dari)', Rundi: 'Kirundi', Nauru: 'Nauruan', Tuvalu: 'Tuvaluan',
}; // prettier-ignore
const languageOf = (tag, code) => {
  const base = tag.split('_')[0];
  if (['und', 'zxx', 'mul'].includes(base)) return null;
  const name = langNames[base];
  if (name === 'Persian' && code !== 'AF') return name;
  return LANG_NAME[name] ?? name;
};
const missing = {};
const gap = (k, c) => (missing[k] ??= []).push(c);

const records = list
  .map((c) => {
    const code = c.cca2;
    const r = reviewed.get(code);
    const n = neBy.get(code);
    const info = territoryInfo[code];
    const official = [];
    const regional = [];
    const spoken = [];
    const seen = new Set();
    for (const [tag, v] of Object.entries(info?.languagePopulation ?? {}).sort(
      (a, b) => b[1]._populationPercent - a[1]._populationPercent,
    )) {
      const name = languageOf(tag, code);
      if (!name || seen.has(name)) continue;
      const share = +v._populationPercent;
      const row = { name, share: share >= 1 ? Math.min(100, Math.round(share)) : undefined };
      const s = v._officialStatus;
      if (s === 'official' || s === 'de_facto_official') official.push(row);
      else if (s) regional.push(row);
      else if (share >= 5) spoken.push(row);
      else continue;
      seen.add(name);
    }
    const fix = FIX_LANGS[code];
    if (fix) {
      const share = new Map([...official, ...regional, ...spoken].map((l) => [l.name, l.share]));
      const moved = new Set(Object.values(fix).flat());
      for (const [k, listOf] of Object.entries({ official, regional, spoken })) {
        const keep =
          k === 'official' && fix.official ? [] : listOf.filter((l) => !moved.has(l.name));
        const names = fix[k] ?? [];
        listOf.splice(
          0,
          listOf.length,
          ...names.map((name) => ({ name, share: share.get(name) })),
          ...(names.length || !fix[k] ? keep : []),
        );
      }
    }
    const pop = wbPop.get(code === 'XK' ? 'XKX' : c.cca3);
    const gdp = wbGdp.get(code === 'XK' ? 'XKX' : c.cca3);
    const nePop = n && n.POP_EST > 0 ? [n.POP_EST, n.POP_YEAR] : null;
    const zones = tz.getCountry(code)?.timezones ?? (code === 'XK' ? ['Europe/Belgrade'] : []);
    const drive = DRIVE[code] ?? (coder.feature(code) ? coder.driveSide(code) : null);
    const calls =
      CALL[code] ??
      ((c.idd.suffixes ?? []).length
        ? c.idd.suffixes.length > 3
          ? [c.idd.root]
          : c.idd.suffixes.map((s) => c.idd.root + s)
        : []);
    // CLDR knows which money is in use today; Western Sahara keeps all three used there.
    const inUse = (tender[code] ?? [])
      .flatMap((x) => Object.entries(x))
      .filter(([, v]) => !v._to && v._tender !== 'false')
      .map(([k]) => k);
    const curCodes =
      r?.currencies ?? (inUse.length && code !== 'EH' ? inUse : Object.keys(c.currencies ?? {}));
    const status =
      c.unMember && code !== 'VA'
        ? 'un'
        : code === 'VA' || code === 'PS'
          ? 'observer'
          : ['TW', 'XK', 'EH'].includes(code)
            ? 'disputed'
            : code === 'AQ'
              ? 'none'
              : 'territory';
    const owner =
      status === 'territory'
        ? (OWNER[code] ??
          nameTo2.get(n?.SOVEREIGNT) ??
          (n?.SOV_A3 ? a3to2.get(n.SOV_A3) : undefined))
        : undefined;
    const top = cityRows
      .filter((x) => x[1] === code && x[4])
      .sort((a, b) => b[4] - a[4])
      .slice(0, 8)
      .map((x) => ({ name: x[0], at: [x[2], x[3]], pop: x[4] }));
    const capitals = r
      ? [{ name: r.capital, at: r.cap, note: r.capitalNote }]
      : (code === 'HK' ? [] : (c.capital ?? [])).map((name) => {
          const hit = cityRows.find((x) => x[1] === code && (x[0] === name || x[9].includes(name)));
          return { name, at: hit ? [hit[2], hit[3]] : undefined };
        });
    const names = new Set();
    for (const [k, v] of Object.entries(n ?? {}))
      if (/^NAME_(?!LEN|SORT|LONG|CIAWF|EN$|ALT)[A-Z]{2,3}$/.test(k) && v && v !== c.name.common)
        names.add(v);
    const aka = new Set(
      [...(r?.aliases ?? []), ...c.altSpellings, r?.name, n?.NAME_LONG].filter(
        (a) => a && a !== code && a !== c.name.common && a !== c.name.official,
      ),
    );
    const rec = {
      code,
      a3: c.cca3,
      num: c.ccn3 || undefined,
      name: c.name.common,
      official: c.name.official,
      native: Object.entries(c.name.native ?? {})
        .map(([l, v]) => ({ lang: c.languages?.[l] ?? l, name: v.common, official: v.official }))
        .filter((v) => v.lang !== 'English')
        .slice(0, 6),
      aka: [...aka],
      names: [...names].filter((x) => !aka.has(x)),
      status,
      owner,
      note: NOTES[code],
      continents: r ? r.continents : [CONT_FIX[code] ?? CONT[n?.CONTINENT]].filter(Boolean),
      sub: c.subregion || undefined,
      at: [round(n?.LABEL_Y ?? c.latlng[0], 2), round(n?.LABEL_X ?? c.latlng[1], 2)],
      map: onMap.has(code) || undefined,
      capitals,
      area: c.area > 0 ? c.area : undefined,
      pop: pop
        ? { v: pop[0], y: pop[1], src: 'worldbank' }
        : nePop
          ? { v: nePop[0], y: nePop[1], src: 'naturalearth' }
          : undefined,
      gdp: gdp ? { v: gdp[0], y: gdp[1], src: 'worldbank' } : undefined,
      call: calls,
      tld: c.tld?.[0],
      cur: curCodes.map((k) => ({
        code: k,
        name: currencies[k]?.displayName ?? c.currencies?.[k]?.name ?? k,
        symbol: currencies[k]?.['symbol-alt-narrow'] ?? c.currencies?.[k]?.symbol,
      })),
      langs: { official, regional, spoken },
      zones,
      drive: drive ?? undefined,
      borders: r ? r.neighbours : (c.borders ?? []).map((b) => a3to2.get(b)),
      landlocked: c.landlocked || undefined,
      cities: top,
    };
    for (const k of ['area', 'pop', 'gdp', 'drive', 'tld', 'map']) if (!rec[k]) gap(k, code);
    for (const k of ['capitals', 'call', 'cur', 'zones', 'cities', 'continents'])
      if (!rec[k].length) gap(k, code);
    if (!official.length) gap('official languages', code);
    if (status === 'territory' && !owner) gap('owner', code);
    return rec;
  })
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));
save('data/countries.json', records);
console.log(
  records.length,
  'places;',
  records.filter((r) => r.status === 'un').length,
  'UN members',
);
for (const [k, v] of Object.entries(missing)) console.log(`no ${k} (${v.length}):`, v.join(' '));
