/**
 * Builds the Learning Hub's culture files (docs/learning-hub.md → Culture and history):
 *   apps/web/public/learn/data/{heritage,food,culture,history}.json   things, by the countries they belong to
 *   apps/web/public/learn/data/symbols.json    motto, anthem, government and national days per country
 * Everything comes from Wikidata (CC0) by the same questions for every country, and each row keeps
 * its Wikidata id, so anybody can check it. UNESCO's own list may not be copied without written
 * permission: which sites are World Heritage comes from Wikidata too, and rows link to UNESCO.
 * Not part of the build. To run it again (answers are kept in LEARN_DEPS/wd; delete it to refresh):
 *   LEARN_DEPS=/tmp/lh node scripts/learning/build-culture.mjs   (from the repo root)
 * Then raise LEARN_DATA_VERSION in packages/contracts/src/learning.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ask } from './wikidata.mjs';
import { readWorld, whatIsAt } from '../../packages/contracts/dist/index.js';

const out = path.join(process.cwd(), 'apps/web/public/learn/data');
const countries = JSON.parse(fs.readFileSync(path.join(out, 'countries.json'), 'utf8'));
const known = new Set(countries.map((c) => c.code));

/** Things of a class (and its subclasses) tied to a country, known in at least `min` languages. */
const things = (name, classes, how, link, min) =>
  ask(
    name,
    `SELECT DISTINCT ?cc ?d ?s WHERE { hint:Query hint:optimizer "None" .
      VALUES ?root { ${classes.map((c) => `wd:${c}`).join(' ')} }
      ?t wdt:P279* ?root . ?d ${how} ?t . ?d ${link} ?c .
      ?d wikibase:sitelinks ?s . FILTER(?s >= ${min}) ?c wdt:P297 ?cc . }`,
  );
const direct = (name, cls, min) =>
  ask(
    name,
    `SELECT DISTINCT ?cc ?d ?s WHERE { hint:Query hint:optimizer "None" . ?d wdt:P31 wd:${cls} .
      ?d wikibase:sitelinks ?s . FILTER(?s >= ${min}) ?d wdt:P17 ?c . ?c wdt:P297 ?cc . }`,
  );
const IS = 'wdt:P31';
const IS_OR_KIND = 'wdt:P31|wdt:P279';
const FROM = 'wdt:P495';
const FROM_OR_IN = 'wdt:P495|wdt:P17';

// kind: [questions, most per country]
const LANDMARKS = {
  castle: 'Q23413', palace: 'Q16560', museum: 'Q33506', tower: 'Q12518', monument: 'Q4989906',
  bridge: 'Q12280', mosque: 'Q32815', cathedral: 'Q2977', church: 'Q16970', hindu: 'Q842402',
  buddhist: 'Q5393308', synagogue: 'Q34627', temple: 'Q44539', ruins: 'Q109607', site: 'Q839954',
  statue: 'Q179700', fort: 'Q57831', square: 'Q174782', lighthouse: 'Q39715', skyscraper: 'Q11303',
  mausoleum: 'Q162875', memorial: 'Q5003624', attraction: 'Q570116', nationalpark: 'Q46169',
  waterfall: 'Q34038', monastery: 'Q44613', market: 'Q132510', opera: 'Q153562', theatre: 'Q24354',
  parliament: 'Q7138926', arch: 'Q143912', pagoda: 'Q199451', shrine: 'Q845945', garden: 'Q167346',
  building: 'Q41176', city_gate: 'Q82117', basilica: 'Q163687', beach: 'Q40080', cave: 'Q35509',
}; // prettier-ignore

const raw = [];
const add = (kind, rows) => rows.forEach((r) => raw.push({ kind, ...r, s: +r.s }));
add('food', await things('t-dish', ['Q746549'], IS_OR_KIND, FROM, 3));
add('food', await things('t-food', ['Q2095'], IS, FROM, 5));
add('spice', await things('t-spice', ['Q42527', 'Q207123'], IS_OR_KIND, FROM_OR_IN, 3));
add('festival', await things('t-festival', ['Q132241'], IS, FROM_OR_IN, 4));
add('holiday', await things('t-holiday', ['Q1197685', 'Q57598'], IS, 'wdt:P17|wdt:P1001', 1));
add('dance', await things('t-dance', ['Q11639'], IS_OR_KIND, FROM_OR_IN, 3));
add('music', await things('t-genre', ['Q188451'], IS, FROM, 6));
add('instrument', await things('t-instrument', ['Q34379'], IS_OR_KIND, FROM_OR_IN, 3));
add('dress', await things('t-dress', ['Q3172759', 'Q9053464'], IS_OR_KIND, FROM_OR_IN, 1));
add('dress', await things('t-clothes', ['Q11460'], IS_OR_KIND, FROM, 4));
add('craft', await things('t-craft', ['Q2207288', 'Q877729'], IS_OR_KIND, FROM_OR_IN, 3));
for (const [k, cls] of Object.entries(LANDMARKS))
  add(
    'landmark',
    await direct(`l-${k}`, cls, ['church', 'museum', 'building'].includes(k) ? 12 : 6),
  );
const heritage = await ask(
  'heritage',
  `SELECT ?cc ?d ?s ?y ?id WHERE { hint:Query hint:optimizer "None" . ?d wdt:P757 ?id .
    ?d wdt:P17 ?c . ?c wdt:P297 ?cc . ?d wikibase:sitelinks ?s .
    OPTIONAL { ?d p:P1435 ?w . ?w ps:P1435 wd:Q9259 . ?w pq:P580 ?y } }`,
);
const states = await ask(
  'states2',
  `SELECT ?d ?s ?from ?to WHERE { hint:Query hint:optimizer "None" .
    VALUES ?root { wd:Q3024240 wd:Q28171280 wd:Q48349 wd:Q8432 }
    ?d wdt:P31 ?root . ?d wikibase:sitelinks ?s . FILTER(?s >= 15)
    OPTIONAL { ?d wdt:P571 ?from } OPTIONAL { ?d wdt:P576 ?to } }`,
);
/** Where a past state had its capitals: the country there today, from our own neutral map. */
const seats = await ask(
  'seats',
  `SELECT ?d ?p WHERE { hint:Query hint:optimizer "None" .
    VALUES ?root { wd:Q3024240 wd:Q28171280 wd:Q48349 wd:Q8432 }
    ?d wdt:P31 ?root . ?d wikibase:sitelinks ?s . FILTER(?s >= 15)
    { ?d p:P36/ps:P36/wdt:P625 ?p } UNION { ?d wdt:P625 ?p } }`,
);

// ─── the best known of each kind, the same number for every country ─────────
const MOST = {
  food: 24, spice: 8, festival: 14, holiday: 16, dance: 10, music: 8, instrument: 8, dress: 10,
  craft: 8, landmark: 18,
}; // prettier-ignore
const byPlace = new Map();
for (const r of raw) {
  if (!known.has(r.cc)) continue;
  const k = `${r.kind} ${r.cc}`;
  if (!byPlace.has(k)) byPlace.set(k, new Map());
  byPlace.get(k).set(r.d, r.s);
}
// Twice as many as shown, because the check below drops some.
const items = new Map();
for (const [k, list] of byPlace) {
  const [kind, cc] = k.split(' ');
  for (const [d, s] of [...list].sort((a, b) => b[1] - a[1]).slice(0, MOST[kind] * 2)) {
    const it = items.get(d) ?? { d, kind, s, cc: new Set() };
    it.cc.add(cc);
    items.set(d, it);
  }
}
const sites = new Map();
for (const r of heritage) {
  if (!known.has(r.cc) || !r.y) continue;
  const it = sites.get(r.d) ?? { d: r.d, kind: 'heritage', s: +r.s, cc: new Set(), ids: new Set() };
  it.cc.add(r.cc);
  it.ids.add(r.id);
  it.y = Math.min(it.y ?? 9999, +r.y.slice(0, 4));
  sites.set(r.d, it);
}
const past = new Map();
for (const r of states) {
  const it = past.get(r.d) ?? { d: r.d, kind: 'state', s: +r.s, cc: new Set() };
  const year = (t) => {
    const m = /^-?\d+/.exec(t ?? '');
    return m ? +m[0] : undefined;
  };
  const a = year(r.from);
  const b = year(r.to);
  if (a !== undefined) it.from = Math.min(it.from ?? a, a);
  if (b !== undefined) it.to = Math.max(it.to ?? b, b);
  past.set(r.d, it);
}
const world = readWorld(JSON.parse(fs.readFileSync(path.join(out, '../geo/world.json'), 'utf8')));
const pointOf = (p) => /^Point\((-?[\d.]+(?:e-?\d+)?) (-?[\d.]+(?:e-?\d+)?)\)/i.exec(p ?? '');
for (const r of seats) {
  const m = pointOf(r.p);
  // Capitals on a coast can fall just outside our simplified borders.
  const near = [0, 0.15, -0.15].flatMap((a) => [0, 0.15, -0.15].map((b) => [a, b]));
  const code = m && near.map(([a, b]) => whatIsAt(world, +m[2] + a, +m[1] + b).code).find((c) => c);
  if (code) past.get(r.d)?.cc.add(code);
}
console.log(items.size, sites.size, past.size);

/** Names, short descriptions, places and kinds, 300 things a question. */
const facts = new Map();
const wanted = [...new Set([...items.keys(), ...sites.keys(), ...past.keys()])].sort();
const chunks = [];
for (let i = 0; i < wanted.length; i += 300) chunks.push(wanted.slice(i, i + 300));
const detail = async (ids, i) => {
  const rows = await ask(
    `d-${i}-${ids[0]}-${ids.length}`,
    `SELECT ?d ?n ?t (SAMPLE(?p) AS ?at) (GROUP_CONCAT(DISTINCT ?k; separator=" ") AS ?ks)
      (SAMPLE(?a) AS ?article) (SAMPLE(?ln) AS ?local) WHERE {
      VALUES ?d { ${ids.map((x) => `wd:${x}`).join(' ')} }
      ?d rdfs:label ?n . FILTER(LANG(?n) = "en")
      OPTIONAL { ?d schema:description ?t . FILTER(LANG(?t) = "en") }
      OPTIONAL { ?d wdt:P625 ?p } OPTIONAL { ?d wdt:P31 ?k } OPTIONAL { ?d wdt:P1705 ?ln }
      OPTIONAL { ?a schema:about ?d ; schema:isPartOf <https://en.wikipedia.org/> } }
      GROUP BY ?d ?n ?t`,
  );
  for (const r of rows) facts.set(r.d, r);
};
// Three at a time: as many as Wikidata asks people to keep to.
let next = 0;
await Promise.all(
  [0, 1, 2].map(async () => {
    while (next < chunks.length) {
      const i = next++;
      await detail(chunks[i], i);
    }
  }),
);
console.log(facts.size, 'of', wanted.length);

// ─── what a country says of itself ──────────────────────────────────────────
const said = await ask(
  'symbols3',
  `SELECT ?cc ?p ?v ?vLabel (LANG(?v) AS ?lang) ?since WHERE { ?c wdt:P297 ?cc .
    { VALUES ?p { wdt:P85 wdt:P122 wdt:P1546 wdt:P1451 } ?c ?p ?v }
    UNION { ?c p:P463 ?m . ?m ps:P463 wd:Q1065 ; pq:P580 ?since }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`,
);
const days = await ask(
  'days',
  `SELECT ?d ?dayLabel WHERE { hint:Query hint:optimizer "None" .
    VALUES ?root { wd:Q1197685 wd:Q57598 } ?t wdt:P279* ?root . ?d wdt:P31 ?t . ?d wdt:P837 ?day .
    ?day rdfs:label ?dayLabel . FILTER(LANG(?dayLabel) = "en") }`,
);
// Wikidata gives a tourism slogan here: the country has no motto.
const NO_MOTTO = new Set(['JP']);
const tongue = new Intl.DisplayNames('en', { type: 'language' });
const isId = (x) => /^Q\d+$/.test(x);
const symbols = {};
for (const c of countries) symbols[c.code] = { anthem: [], motto: [], government: [] };
for (const r of said) {
  const o = symbols[r.cc];
  if (!o) continue;
  if (r.since) {
    o.un = Math.min(o.un ?? 9999, +r.since.slice(0, 4));
    continue;
  }
  const key = { P85: 'anthem', P122: 'government', P1546: 'motto' }[r.p.split('/').pop()];
  // A motto as text: in English, or in a language of the country (not Wikidata's translations).
  const own = countries
    .find((c) => c.code === r.cc)
    ?.native.some((n) => r.lang && n.lang === tongue.of(r.lang));
  if (!key && r.lang !== 'en' && r.lang !== 'la' && !own) continue;
  if ((key ?? 'motto') === 'motto' && NO_MOTTO.has(r.cc)) continue;
  const v = key ? r.vLabel : r.v;
  const list = o[key ?? 'motto'];
  if (v && !isId(v) && !list.some((x) => x.toLowerCase() === v.toLowerCase())) list.push(v);
}
const dayOf = new Map();
for (const r of days)
  if (/^[A-Z][a-z]+ \d+$/.test(r.dayLabel)) dayOf.set(r.d, dayOf.has(r.d) ? null : r.dayLabel);

// ─── the files ──────────────────────────────────────────────────────────────
/** Not a tradition, a dish or a sight: brands, trade shows, prizes and the like. */
const NOT = {
  spice: /\btea$|monosperma/i,
  food: /brand|compan|restaurant|chain|trademark|\bdog meat|whale|human/i,
  festival: /film|cinema|biennial|triennial|\bcon\b|convention|comic|anime|award|prix|rock|metal|jazz|techno|electronic|theat|music festival|song contest|literary|book fair|game|expo\b|\bshow\b/i,
  instrument: /software|toy|alert|virtual|company|bell in/i,
  dress: /tattoo|brand|compan|uniform|mask|fashion in|attire of|armou?r|crown of|gun|football|medal/i,
  holiday: /world day|international|awareness|election|transition|state funeral|inauguration|week\b/i,
  music: /metal|noise|core\b|wave\b/i,
  craft: /compan/i,
  landmark: /former airport|proposed|planned|football|shopping|prison camp/i,
}; // prettier-ignore
const upper = (t) => t && t[0].toUpperCase() + t.slice(1);
const tidy = (x) => {
  const f = facts.get(x.d);
  if (!f?.n || isId(f.n) || (!f.article && x.s < 5) || NOT[x.kind]?.test(`${f.n} ${f.t ?? ''}`))
    return null;
  const at = pointOf(f.at);
  const t = f.t && !/^wiki[mp]edia/i.test(f.t) ? upper(f.t).replace(/\.$/, '') : '';
  return {
    q: x.d,
    kind: x.kind,
    name: upper(f.n),
    text: t.length > 140 ? `${t.slice(0, 137).replace(/\s\S*$/, '')}…` : t,
    cc: [...x.cc].sort(),
    ...(at ? { at: [+(+at[2]).toFixed(3), +(+at[1]).toFixed(3)] } : {}),
    ...(f.article ? { wiki: 1 } : {}),
    s: x.s,
  };
};
const rows = [];
const shown = new Map();
const best = (a, b) => b.s - a.s || (a.q < b.q ? -1 : 1);
const take = (list, most) => {
  for (const r of list.filter(Boolean).sort(best)) {
    // Kept while one of its countries still has room for this kind.
    const count = (c) => shown.get(`${r.kind} ${c}`) ?? 0;
    if (r.cc.length && !r.cc.some((c) => count(c) < most)) continue;
    for (const c of r.cc) shown.set(`${r.kind} ${c}`, count(c) + 1);
    rows.push(r);
  }
};

// One row per World Heritage number; a part of a site ("1133-042") only when the whole has no row.
const byNumber = new Map();
for (const x of sites.values())
  for (const id of x.ids) {
    const [no, part] = id.split('-');
    const row = tidy(x);
    const rank = (part ? 0 : 1000) + x.s;
    if (row && rank > (byNumber.get(no)?.rank ?? -1))
      byNumber.set(no, { rank, row: { ...row, year: x.y, id: parseInt(no, 10) } });
  }
const heritageRows = [...new Map([...byNumber.values()].map((x) => [x.row.q, x.row])).values()];
take(heritageRows, 999);
const inHeritage = new Set(heritageRows.map((r) => r.q));
for (const kind of Object.keys(MOST))
  take(
    [...items.values()]
      .filter((x) => x.kind === kind && !inHeritage.has(x.d))
      .map(tidy)
      .map(
        (r) =>
          r && {
            ...r,
            ...(dayOf.get(r.q) ? { day: dayOf.get(r.q) } : {}),
          },
      ),
    MOST[kind],
  );
take(
  [...past.values()]
    .filter((x) => x.from !== undefined && (x.to === undefined || x.to >= x.from))
    .map((x) => {
      const r = tidy(x);
      return r && { ...r, from: x.from, ...(x.to === undefined ? {} : { to: x.to }) };
    }),
  14,
);
const FILES = {
  heritage: ['heritage', 'landmark'],
  food: ['food', 'spice'],
  culture: ['festival', 'holiday', 'dance', 'music', 'instrument', 'dress', 'craft'],
  history: ['state'],
};
for (const [name, kinds] of Object.entries(FILES)) {
  const list = rows.filter((r) => kinds.includes(r.kind)).sort(best);
  const text = JSON.stringify(list.map(({ s: _s, ...r }) => r));
  fs.writeFileSync(path.join(out, `${name}.json`), text);
  const places = new Set(list.flatMap((r) => r.cc)).size;
  console.log(name, list.length, 'rows', Math.round(text.length / 1024), 'KB', places, 'places');
}
fs.writeFileSync(path.join(out, 'symbols.json'), JSON.stringify(symbols));
for (const k of ['anthem', 'motto', 'government', 'un'])
  console.log(
    k,
    Object.values(symbols).filter((x) => (Array.isArray(x[k]) ? x[k].length : x[k])).length,
  );
