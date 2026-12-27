/**
 * Builds the Learning Hub's knowledge files (docs/learning-hub.md → Science, space, nature, people):
 *   apps/web/public/learn/data/{people,nature,inventions,space,science}.json
 * All from Wikidata (CC0), by the same questions for the whole world. People are those who have
 * died, tied to the country where their birthplace lies today. Run like build-culture.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ask } from './wikidata.mjs';
import { readWorld, whatIsAt } from '../../packages/contracts/dist/index.js';

const out = path.join(process.cwd(), 'apps/web/public/learn/data');
const countries = JSON.parse(fs.readFileSync(path.join(out, 'countries.json'), 'utf8'));
const known = new Set(countries.map((c) => c.code));
const world = readWorld(JSON.parse(fs.readFileSync(path.join(out, '../geo/world.json'), 'utf8')));
const pointOf = (p) => /^Point\((-?[\d.]+(?:e-?\d+)?) (-?[\d.]+(?:e-?\d+)?)\)/i.exec(p ?? '');
const near = [0, 0.15, -0.15].flatMap((a) => [0, 0.15, -0.15].map((b) => [a, b]));
const countryAt = (p) => {
  const m = pointOf(p);
  return m && near.map(([a, b]) => whatIsAt(world, +m[2] + a, +m[1] + b).code).find((c) => c);
};
const year = (t) => {
  const m = /^-?\d+/.exec(t ?? '');
  return m ? +m[0] : undefined;
};

/** @type {Map<string, any>} */
const things = new Map();
const put = (kind, r, more = {}) => {
  const t = things.get(r.d) ?? { q: r.d, kind, s: +r.s, cc: new Set() };
  if (t.kind !== kind) return null;
  things.set(r.d, Object.assign(t, more));
  if (r.cc && known.has(r.cc)) t.cc.add(r.cc);
  return t;
};
const HEAD = 'WHERE { hint:Query hint:optimizer "None" .';
const LINKS = (n) => `?d wikibase:sitelinks ?s . FILTER(?s >= ${n})`;

// ─── people ─────────────────────────────────────────────────────────────────
const FIELDS = {
  science: ['Q169470', 'Q593644', 'Q864503', 'Q11063', 'Q901', 'Q2374149'],
  maths: ['Q170790', 'Q82594'],
  medicine: ['Q39631', 'Q186360'],
  invention: ['Q205375', 'Q81096'],
  exploration: ['Q11900058', 'Q11631', 'Q9149093'],
  writing: ['Q36180', 'Q49757', 'Q6625963', 'Q214917'],
  art: ['Q1028181', 'Q1281618', 'Q33231'],
  music: ['Q36834', 'Q639669', 'Q177220'],
  architecture: ['Q42973'],
  ideas: ['Q4964182', 'Q37226'],
  sport: ['Q2066131', 'Q937857', 'Q10843263'],
  business: ['Q131524'],
}; // prettier-ignore
const FIRST = Object.keys(FIELDS);
const jobs = [];
for (const [field, ids] of Object.entries(FIELDS))
  for (const id of ids)
    jobs.push(async () => {
      const rows = await ask(
        `w-${id}`,
        `SELECT ?d ?s (MIN(?b) AS ?from) (MAX(?e) AS ?to) (SAMPLE(?pt) AS ?at) ${HEAD}
          ?d wdt:P106 wd:${id} . ${LINKS(id === 'Q36180' || id === 'Q177220' ? 30 : 16)}
          ?d wdt:P570 ?e . OPTIONAL { ?d wdt:P569 ?b } OPTIONAL { ?d wdt:P19/wdt:P625 ?pt } }
          GROUP BY ?d ?s`,
      );
      return [field, rows];
    });
jobs.push(async () => [
  'peace',
  await ask(
    'w-peace',
    `SELECT ?d ?s (MIN(?b) AS ?from) (MAX(?e) AS ?to) (SAMPLE(?pt) AS ?at) ${HEAD}
      ?d wdt:P166 wd:Q35637 . ?d wdt:P31 wd:Q5 . ${LINKS(16)} ?d wdt:P570 ?e .
      OPTIONAL { ?d wdt:P569 ?b } OPTIONAL { ?d wdt:P19/wdt:P625 ?pt } } GROUP BY ?d ?s`,
  ),
]);
const answers = [];
let next = 0;
// Three at a time: as many as Wikidata asks people to keep to.
await Promise.all(
  [0, 1, 2].map(async () => {
    while (next < jobs.length) {
      const i = next++;
      answers[i] = await jobs[i]();
    }
  }),
);
const people = new Map();
for (const [field, rows] of answers)
  for (const r of rows) {
    const from = year(r.from);
    const to = year(r.to);
    // Somebody whose death isn't certain (a missing or a wrong date) stays out.
    if (to === undefined || to > 2025 || (from !== undefined && to - from > 115)) continue;
    const p = people.get(r.d) ?? { q: r.d, s: +r.s, from, to, at: r.at, fields: new Set() };
    p.fields.add(field);
    people.set(r.d, p);
  }

// ─── nature ─────────────────────────────────────────────────────────────────
const species = await ask(
  'n-species',
  `SELECT ?d ?s ?sci ?st ${HEAD} ?d wdt:P141 ?st . ?d wdt:P105 wd:Q7432 . ${LINKS(45)}
    ?d wdt:P225 ?sci . }`,
);
const GROUPS = {
  Q7377: 'mammal', Q5113: 'bird', Q10811: 'reptile', Q10908: 'amphibian', Q127282: 'fish',
  Q152: 'fish', Q1390: 'insect', Q756: 'plant', Q25371: 'fish',
}; // prettier-ignore
const speciesIds = [...new Set(species.map((r) => r.d))].sort();
const groupOf = new Map();
// Only where a species lives and nowhere else: other lists mix native and introduced places.
const rangeOf = new Map();
for (let i = 0; i < speciesIds.length; i += 250) {
  const ids = speciesIds.slice(i, i + 250);
  const v = `VALUES ?d { ${ids.map((x) => `wd:${x}`).join(' ')} }`;
  for (const r of await ask(
    `n-group-${i}-${ids.length}`,
    `SELECT DISTINCT ?d ?g ${HEAD} ${v} ?d wdt:P171* ?g .
      VALUES ?g { ${Object.keys(GROUPS).map((x) => `wd:${x}`).join(' ')} } }`, // prettier-ignore
  ))
    // Birds count as reptiles too in a family tree: the later, narrower group in the list wins.
    if (GROUPS[r.g] && (!groupOf.has(r.d) || groupOf.get(r.d) === 'reptile'))
      groupOf.set(r.d, GROUPS[r.g]);
  for (const r of await ask(
    `n-only-${i}-${ids.length}`,
    `SELECT DISTINCT ?d ?cc ${HEAD} ${v} ?d wdt:P183 ?c . ?c wdt:P297 ?cc . }`,
  ))
    if (known.has(r.cc)) rangeOf.set(r.d, (rangeOf.get(r.d) ?? new Set()).add(r.cc));
}
const IUCN = {
  Q211005: 'LC', Q719675: 'NT', Q278113: 'VU', Q96377276: 'EN', Q11394: 'EN', Q219127: 'CR',
  Q239509: 'EW', Q237350: 'EX', Q3245245: 'DD',
}; // prettier-ignore
for (const r of species) {
  const g = groupOf.get(r.d);
  const st = IUCN[r.st];
  if (!g || !st) continue;
  const t = put(g, r, { sci: r.sci, iucn: st });
  for (const c of rangeOf.get(r.d) ?? []) t?.cc.add(c);
}
const PLACES = {
  mountain: ['Q8502', 'P2044', 20],
  volcano: ['Q8072', 'P2044', 12],
  river: ['Q4022', 'P2043', 22],
  lake: ['Q23397', 'P2046', 15],
  desert: ['Q8514', 'P2046', 10],
  forest: ['Q4421', 'P2046', 8],
  park: ['Q46169', 'P2046', 10],
  island: ['Q23442', 'P2046', 40],
};
for (const [kind, [cls, prop, min]] of Object.entries(PLACES))
  for (const r of await ask(
    `n-${kind}`,
    `SELECT ?d ?s ?cc (MAX(?n) AS ?size) ${HEAD} ?d wdt:P31 wd:${cls} . ${LINKS(min)}
      ?d wdt:P17 ?c . ?c wdt:P297 ?cc .
      OPTIONAL { ?d p:${prop}/psn:${prop}/wikibase:quantityAmount ?n } } GROUP BY ?d ?s ?cc`,
  ))
    put(kind, r, r.size ? { size: +(+r.size).toPrecision(5) } : {});

// ─── inventions ─────────────────────────────────────────────────────────────
/**
 * Who and when, only where the two agree: everybody named was alive and grown up in that year.
 * Rows that mix an early idea with a later machine (or the other way round) are left out.
 */
function credited(rows) {
  const by = new Map();
  for (const r of rows) {
    const t = by.get(r.d) ?? { r, who: new Map(), when: new Set() };
    if (!/^Q\d+$/.test(r.w)) t.who.set(r.w, r);
    t.when.add(year(r.t));
    by.set(r.d, t);
  }
  for (const [d, t] of by) {
    const [when] = t.when;
    const ok =
      t.when.size === 1 &&
      t.who.size &&
      t.who.size < 4 &&
      [...t.who.values()].every((p) => {
        const born = year(p.b);
        const died = year(p.e);
        return born !== undefined && when >= born + 12 && (died === undefined || when <= died);
      });
    if (!ok) by.delete(d);
  }
  return by;
}
const WHO = `?p rdfs:label ?w . FILTER(LANG(?w) = "en") OPTIONAL { ?p wdt:P569 ?b } OPTIONAL { ?p wdt:P570 ?e }`;
for (const [, t] of credited(
  await ask(
    'i-made',
    `SELECT ?d ?s ?t ?w ?b ?e ?pt ${HEAD} ?d wdt:P61 ?p . ${LINKS(22)} ?d wdt:P575 ?t .
      FILTER NOT EXISTS { ?d wdt:P59|wdt:P397|wdt:P1086|wdt:P196|wdt:P225|wdt:P625|wdt:P189 ?x }
      ${WHO} OPTIONAL { ?p wdt:P19/wdt:P625 ?pt } }`,
  ),
)) {
  if (year(t.r.t) < 0) continue;
  const row = put('invention', t.r, { from: year(t.r.t), by: [...t.who.keys()] });
  const cc = t.who.size === 1 && countryAt(t.r.pt);
  if (row && cc) row.cc.add(cc);
}

// ─── space ──────────────────────────────────────────────────────────────────
const SKY = {
  constellation: ['Q8928', 30], probe: ['Q26529', 14], telescope: ['Q148578', 12],
  agency: ['Q17505024', 12], dwarf: ['Q2199', 20], comet: ['Q3559', 25], station: ['Q25956', 10],
}; // prettier-ignore
for (const [k, [cls, min]] of Object.entries(SKY))
  for (const r of await ask(
    `s-${k}`,
    `SELECT ?d ?s (MIN(?t) AS ?when) (SAMPLE(?cc1) AS ?cc) ${HEAD}
      ?d wdt:P31 wd:${cls} . ${LINKS(min)} OPTIONAL { ?d wdt:P619 ?t }
      OPTIONAL { ?d wdt:P17/wdt:P297 ?cc1 } } GROUP BY ?d ?s`,
  )) {
    const more = {};
    if (year(r.when) !== undefined) more.from = year(r.when);
    put(k, r, more);
  }
for (const r of await ask(
  's-moons',
  `SELECT ?d ?s (SAMPLE(?pn) AS ?of) ${HEAD} ?k wdt:P279* wd:Q2537 . ?d wdt:P31 ?k . ${LINKS(25)}
    ?d wdt:P397 ?p . ?p rdfs:label ?pn . FILTER(LANG(?pn) = "en") } GROUP BY ?d ?s`,
))
  put('moon', r, { of: r.of });
// What Charles Messier listed: galaxies, nebulae and clusters.
for (const r of await ask(
  's-messier',
  `SELECT ?d ?s (GROUP_CONCAT(DISTINCT ?k; separator="|") AS ?ks) ${HEAD}
    ?w pq:P972 wd:Q14530 . ?d p:P528 ?w . ?d wikibase:sitelinks ?s . ?d wdt:P31 ?t .
    ?t rdfs:label ?k . FILTER(LANG(?k) = "en") } GROUP BY ?d ?s`,
)) {
  const kind = /cluster/i.test(r.ks) ? 'cluster' : /galax/i.test(r.ks) ? 'galaxy' : /nebula|remnant|region/i.test(r.ks) ? 'nebula' : ''; // prettier-ignore
  if (kind) put(kind, r);
}

// The bright stars.
for (const r of await ask(
  's-stars',
  `SELECT DISTINCT ?d ?s ${HEAD} ?d wdt:P1215 ?m . hint:Prior hint:rangeSafe true . FILTER(?m < "3"^^xsd:decimal)
    ${LINKS(35)} ?d wdt:P59 ?c }`,
))
  put('star', r);

// ─── the elements ───────────────────────────────────────────────────────────
const elements = await ask(
  'e-elements',
  `SELECT ?d ?s ?no ?sym ?t ?w ?b ?e ${HEAD}
    ?d wdt:P31 wd:Q11344 . ?d wikibase:sitelinks ?s . ?d wdt:P1086 ?no . ?d wdt:P246 ?sym .
    OPTIONAL { ?d wdt:P575 ?t . ?d wdt:P61 ?p . ${WHO} } }`,
);
const found = credited(elements.filter((r) => r.t && r.w));
for (const r of elements)
  if (+r.no >= 1 && +r.no <= 118) {
    const f = found.get(r.d);
    put('element', r, {
      no: +r.no,
      sym: r.sym,
      ...(f ? { from: year(f.r.t), by: [...f.who.keys()] } : {}),
    });
  }

// ─── the best known, the same number for every country ──────────────────────
const best = (a, b) => b.s - a.s || (a.q < b.q ? -1 : 1);
const perPlace = new Map();
/** Kept for its country's first `most`, or for the world's first `top` of its kind. */
const take = (list, most, top) => {
  const seen = new Map();
  return list.sort(best).filter((t) => {
    const n = (seen.get(t.kind) ?? 0) + 1;
    seen.set(t.kind, n);
    const keys = [...t.cc].map((c) => `${t.kind} ${c}`);
    const room = keys.some((k) => (perPlace.get(k) ?? 0) < most);
    if (!room && n > top) return false;
    for (const k of keys) perPlace.set(k, (perPlace.get(k) ?? 0) + 1);
    return true;
  });
};
const peopleRows = [];
const perCountry = new Map();
const perField = new Map();
for (const p of [...people.values()].sort(best)) {
  const field = ['peace', ...FIRST].find((f) => p.fields.has(f) && (f !== 'peace' || p.fields.size < 2)) ?? [...p.fields][0]; // prettier-ignore
  const cc = countryAt(p.at);
  const a = perCountry.get(cc) ?? 0;
  const b = perField.get(field) ?? 0;
  if (!(cc && a < 14) && b >= 40) continue;
  perCountry.set(cc, a + 1);
  perField.set(field, b + 1);
  peopleRows.push({ q: p.q, kind: field, s: p.s, cc: new Set(cc ? [cc] : []), from: p.from, to: p.to }); // prettier-ignore
}
const all = [...things.values()];
const of = (...kinds) => all.filter((t) => kinds.includes(t.kind));
const FILES = {
  people: peopleRows,
  nature: [
    ...take(of('mammal', 'bird', 'reptile', 'amphibian', 'fish', 'insect', 'plant'), 6, 170),
    ...take(of(...Object.keys(PLACES)), 4, 60),
  ],
  inventions: take(of('invention'), 0, 700),
  space: take(of(...Object.keys(SKY), 'moon', 'star', 'galaxy', 'nebula', 'cluster'), 0, 130),
  science: of('element').sort((a, b) => a.no - b.no),
};

// ─── names and descriptions ─────────────────────────────────────────────────
const ids = [
  ...new Set(
    Object.values(FILES)
      .flat()
      .map((t) => t.q),
  ),
].sort();
const chunks = [];
for (let i = 0; i < ids.length; i += 300) chunks.push(ids.slice(i, i + 300));
const facts = new Map();
let c = 0;
await Promise.all(
  [0, 1, 2].map(async () => {
    while (c < chunks.length) {
      const list = chunks[c++];
      for (const r of await ask(
        `k-${list[0]}-${list.at(-1)}-${list.length}`,
        `SELECT ?d ?n ?t (SAMPLE(?p) AS ?at) (SAMPLE(?a) AS ?article) WHERE {
          VALUES ?d { ${list.map((x) => `wd:${x}`).join(' ')} }
          ?d rdfs:label ?n . FILTER(LANG(?n) = "en")
          OPTIONAL { ?d schema:description ?t . FILTER(LANG(?t) = "en") }
          OPTIONAL { ?d wdt:P625 ?p }
          OPTIONAL { ?a schema:about ?d ; schema:isPartOf <https://en.wikipedia.org/> } }
          GROUP BY ?d ?n ?t`,
      ))
        facts.set(r.d, r);
    }
  }),
);
const NOT = {
  people: /central figure|buddhis[mt]|prophet|messiah|\bsaint\b|apostle|caliph|\bpope\b|religious leader|guru\b|imam\b|cult leader|model\b|politician|dictator|nazi|criminal|murderer|serial killer|terroris|pornograph|emperor|king of|queen of|president|prime minister|minister of|chairman|communist party|\bempire\b|faith|religion|masculis|supremac|general\b|slave trader|occultist|porn/i,
  inventions: /asteroid|comet|galaxy|nebula|planet|moon|star\b|genus|species|taxon|archaeolog|manuscript|painting|weapon|bomb|gas chamber|chemical warfare|drug|narcotic|cave|island|tomb|disputed|hoax|fraud|constellation|lysergic|oedipus|guillotine|execution|cola\b|soft drink|virus|letter of|alphabet|king of|stele|rifle|pistol|gun\b|grenade|missile|conspiracy|pseudo|freud|penis|lobotomy|syndrome|disorder|disease|arteritis|phrase|\btrap\b|decline in|meme|chess|cocktail|trademark|restaurant|plot device|inscription|great wall|personality|tourist|criminolog|recession|swap|fiction|astrophotograph|boltzmann brain|cro-magnon|great american|vinland|death zone|islm|opioid|cultivar|mersenne|fallacy|kegel|helmet|fourth wall|neuro-linguistic|digital economy|chemical compound|group of stereo|worcestershire|sunflower oil|hyperreal/i,
  nature: /former|artificial|proposed/i,
  space: /fictional|proposed|planned/i,
}; // prettier-ignore
/** What somebody is known for first, in the words of the description. */
const ROLES = [
  ['exploration', /explorer|astronaut|cosmonaut|navigator|mountaineer|aviator|pilot|taikonaut/],
  ['humanity', /activist|abolitionist|humanitarian|suffrag|nurse|peace|reformer|civil rights/],
  ['medicine', /physician|surgeon|doctor|medical|pharmac|virolog|bacteriolog|psychiatr|neurolog|immunolog/],
  ['invention', /inventor|engineer|aviation pioneer/],
  ['maths', /mathematician|computer scientist|logician|statistician|geometer/],
  ['science', /physicist|chemist|biologist|astronomer|scientist|naturalist|botanist|zoolog|geolog|geograph|paleontolog|anthropolog|archaeolog|astrophys|genetic|econom|sociolog|polymath|scholar|egyptolog|linguist|psycholog|ornitholog|entomolog|meteorolog/],
  ['architecture', /architect/],
  ['ideas', /philosopher|educat|teacher|theologian|historian/],
  ['art', /painter|sculptor|artist|photographer|illustrator|engraver|cartoonist|animator|printmaker|ceramic|calligraph|fashion designer|designer/],
  ['music', /composer|singer|musician|pianist|violinist|conductor|guitarist|songwriter|rapper|soprano|tenor|jazz|music|drummer|cellist|vocalist/],
  ['writing', /writer|author|poet|novelist|playwright|dramatist|essayist|journalist|lexicograph|translator|literary/],
  ['sport', /football|cricket|athlete|boxer|runner|cyclist|tennis|swimmer|player|racing|driver|wrestler|gymnast|olympic|judoka|skier|skater|sport|champion/],
  ['business', /businessm|businessw|businessp|entrepreneur|industrialist|founder of|business/],
]; // prettier-ignore
const fieldOf = (text) => {
  const t = text.toLowerCase();
  let best = null;
  for (const [field, re] of ROLES) {
    const at = t.search(re);
    if (at >= 0 && (!best || at < best.at)) best = { field, at };
  }
  // People of the screen and of religion only have a place here when they did something else first.
  const other = t.search(
    /actor|actress|film|television|entertainer|model\b|comedian|dancer|wrestling/,
  );
  return best && (other < 0 || best.at < other) ? best.field : null;
};
const latin = all.filter((t) => t.sci && facts.get(t.q)?.n === t.sci).map((t) => t.q).sort(); // prettier-ignore
const common = new Map();
if (latin.length)
  for (const r of await ask(
    `n-common-${latin.length}`,
    `SELECT ?d (SAMPLE(?c) AS ?n) WHERE { VALUES ?d { ${latin.map((x) => `wd:${x}`).join(' ')} }
      ?d wdt:P1843 ?c . FILTER(LANG(?c) = "en") } GROUP BY ?d`,
  ))
    common.set(r.d, r.n);
const upper = (t) => t && t[0].toUpperCase() + t.slice(1);
for (const [name, list] of Object.entries(FILES)) {
  const rows = [];
  for (const t of list) {
    const f = facts.get(t.q);
    if (!f?.n || /^Q\d+$/.test(f.n) || NOT[name]?.test(`${f.n} ${f.t ?? ''}`)) continue;
    const at = pointOf(f.at);
    const text = f.t && !/^wiki[mp]edia/i.test(f.t) ? upper(f.t).replace(/\.$/, '') : '';
    const { s: _s, kind: group, cc, q, ...rest } = t;
    // An island or a peak is also in the territory it lies in (Guam, Réunion).
    const here = PLACES[group] && countryAt(f.at);
    if (here) cc.add(here);
    const kind = name === 'people' ? fieldOf(text) : group;
    if (!kind) continue;
    // Works dated only to a century, and rough ancient years, say more than is known.
    if (
      name === 'people' &&
      [rest.from, rest.to].some((y) => y !== undefined && y < 1500 && y % 100 === 0)
    ) {
      delete rest.from;
      delete rest.to;
    }
    // Wikidata describes most species only as "species of bird": the sign already says it.
    const plain = /\bQ\d+|^(plant |animal )?species( of \w+)?$/i.test(text) ? '' : text;
    rows.push({
      q,
      kind,
      name: upper(name === 'nature' && f.n === t.sci ? (common.get(q) ?? f.n) : f.n),
      text: plain.length > 140 ? `${plain.slice(0, 137).replace(/\s\S*$/, '')}…` : plain,
      cc: [...cc].sort(),
      ...(at && name === 'nature' ? { at: [+(+at[2]).toFixed(3), +(+at[1]).toFixed(3)] } : {}),
      ...(f.article ? { wiki: 1 } : {}),
      ...rest,
    });
  }
  const text = JSON.stringify(rows);
  fs.writeFileSync(path.join(out, `${name}.json`), text);
  const kinds = {};
  for (const r of rows) kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
  console.log(name, rows.length, Math.round(text.length / 1024), 'KB', new Set(rows.flatMap((r) => r.cc)).size, 'places', JSON.stringify(kinds)); // prettier-ignore
}
