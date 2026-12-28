import { LEARN_CONTINENTS, learnList, learnNumber, learnRank, learnShort, learnThe, type LearnContinent, type LearnCountry, type LearnSourceId } from './learning.js'; // prettier-ignore
import { LEARN_PLANETS, learnYear, type LearnThing } from './learning-library.js';

/**
 * Amazing Facts (docs/learning-hub.md → Facts): sentences worked out from the hub's own records, so
 * each is as true as its source and changes when the source does. Nothing is written by hand here.
 */
export const LEARN_FACT_KINDS = {
  countries: 'Countries',
  money: 'Money',
  languages: 'Languages',
  heritage: 'Heritage',
  history: 'History',
  nature: 'Nature',
  space: 'Space',
  inventions: 'Inventions',
  science: 'Science',
  people: 'People',
} as const;
export type LearnFactKind = keyof typeof LEARN_FACT_KINDS;
export interface LearnFact {
  id: string;
  kind: LearnFactKind;
  title: string;
  text: string;
  /** Where it opens, and whose picture it shows. */
  cc?: string;
  q?: string;
  source: LearnSourceId;
}

export interface FactInput {
  countries: LearnCountry[];
  heritage?: LearnThing[];
  history?: LearnThing[];
  nature?: LearnThing[];
  inventions?: LearnThing[];
  people?: LearnThing[];
  science?: LearnThing[];
}
const times = (n: number) => (n >= 10 ? learnNumber(n) : String(Math.round(n * 10) / 10));

export function learnFacts(d: FactInput): LearnFact[] {
  const out: LearnFact[] = [];
  const add = (kind: LearnFactKind, id: string, title: string, text: string, source: LearnFact['source'], more: { cc?: string; q?: string } = {}) =>
    out.push({ id: `${kind}-${id}`, kind, title, text, source, ...more }); // prettier-ignore
  const un = d.countries.filter((c) => c.status === 'un' || c.status === 'observer');
  const by = new Map(d.countries.map((c) => [c.code, c]));
  const the = (c: LearnCountry) => learnThe(c.name);
  const The = (c: LearnCountry) => the(c).replace(/^t/, 'T');
  const top = <T>(l: T[], f: (x: T) => number) => [...l].sort((a, b) => f(b) - f(a));

  // Countries
  const area = top(un.filter((c) => c.area), (c) => c.area!); // prettier-ignore
  const people = top(un.filter((c) => c.pop), (c) => c.pop!.v); // prettier-ignore
  area.slice(0, 12).forEach((c, i) => {
    const small = area.filter((x) => x.area! * 20 < c.area!)[0];
    if (small)
      add('countries', `area-${c.code}`, `How big is ${the(c)}?`, `${The(c)} is number ${i + 1} in the world by area. ${The(small)} would fit into it about ${times(Math.floor(c.area! / small.area!))} times.`, 'countries', { cc: c.code }); // prettier-ignore
  });
  top(un.filter((c) => c.pop && c.area), (c) => c.pop!.v / c.area!).slice(0, 8).forEach((c) =>
    add('countries', `dense-${c.code}`, `Close together`, `${The(c)} has about ${learnNumber(c.pop!.v / c.area!)} people on every square kilometre.`, 'worldbank', { cc: c.code }),
  ); // prettier-ignore
  top(un.filter((c) => c.pop && c.area), (c) => -(c.pop!.v / c.area!)).slice(0, 6).forEach((c) =>
    add('countries', `wide-${c.code}`, `Room to breathe`, `In ${the(c)} there are only about ${times(c.pop!.v / c.area!)} people for every square kilometre.`, 'worldbank', { cc: c.code }),
  ); // prettier-ignore
  top(un, (c) => c.borders.length).slice(0, 6).forEach((c) =>
    add('countries', `borders-${c.code}`, `So many neighbours`, `${The(c)} shares land borders with ${c.borders.length} countries and territories.`, 'sampconnect', { cc: c.code }),
  ); // prettier-ignore
  for (const c of un) {
    const near = c.borders.map((b) => by.get(b)).filter((x): x is LearnCountry => !!x);
    if (c.landlocked && near.length && near.every((n) => n.landlocked))
      add('countries', `inland-${c.code}`, 'Two borders from the sea', `${The(c)} has no coast, and neither has any of its neighbours. That is called doubly landlocked.`, 'countries', { cc: c.code }); // prettier-ignore
    if (near.length === 1 && !c.landlocked)
      add('countries', `one-${c.code}`, 'Just one neighbour', `${The(c)} has a land border with only one other: ${the(near[0]!)}.`, 'sampconnect', { cc: c.code }); // prettier-ignore
    if (near.length === 1 && c.landlocked)
      add('countries', `within-${c.code}`, 'A country inside a country', `${The(c)} lies completely inside ${the(near[0]!)}.`, 'countries', { cc: c.code }); // prettier-ignore
    if (c.capitals.length > 1)
      add('countries', `capitals-${c.code}`, 'More than one capital', `${The(c)} has ${c.capitals.length} capitals: ${learnList(c.capitals.map((x) => x.name))}.`, 'countries', { cc: c.code }); // prettier-ignore
    if (c.langs.official.length >= 4)
      add('languages', `many-${c.code}`, 'One country, many languages', `${The(c)} has ${c.langs.official.length} official languages: ${learnList(c.langs.official.slice(0, 12).map((x) => x.name))}${c.langs.official.length > 12 ? ' among them' : ''}.`, 'cldr', { cc: c.code }); // prettier-ignore
  }
  const left = d.countries.filter((c) => c.drive === 'left').length;
  if (left)
    add('countries', 'left', 'Left or right?', `People drive on the left in ${left} countries and territories.`, 'countrycoder'); // prettier-ignore
  if (people.length > 3) {
    const all = people.reduce((n, c) => n + c.pop!.v, 0);
    let half = 0;
    const n = people.findIndex((c) => (half += c.pop!.v) > all / 2) + 1;
    add('countries', 'half', 'Half of humanity', `More than half of all people live in just ${n} countries: ${learnList(people.slice(0, n).map(the))}.`, 'worldbank'); // prettier-ignore
  }
  for (const k of Object.keys(LEARN_CONTINENTS) as LearnContinent[]) {
    const here = un.filter((c) => c.continents[0] === k && c.pop);
    const big = top(here, (c) => c.pop!.v)[0];
    if (big)
      add('countries', `home-${k}`, `Most people in ${LEARN_CONTINENTS[k].name}`, `${The(big)} has more people than any other country in ${LEARN_CONTINENTS[k].name}: about ${learnShort(big.pop!.v)} in ${big.pop!.y}.`, 'worldbank', { cc: big.code }); // prettier-ignore
  }

  // Money and languages
  const count = <T>(f: (c: LearnCountry) => T[]) => {
    const n = new Map<T, LearnCountry[]>();
    for (const c of d.countries) for (const x of f(c)) n.set(x, [...(n.get(x) ?? []), c]);
    return top([...n], ([, l]) => l.length);
  };
  for (const [name, l] of count((c) => c.cur.map((x) => x.name)).slice(0, 10))
    if (l.length > 2)
      add('money', name, 'Shared money', `The ${name} is used in ${l.length} countries and territories.`, 'cldr', { cc: l[0]!.code }); // prettier-ignore
  for (const [name, l] of count((c) => c.langs.official.map((x) => x.name)).slice(0, 14))
    if (l.length > 2)
      add('languages', name, 'A language that travels', `${name} is an official language in ${l.length} countries and territories.`, 'cldr'); // prettier-ignore

  // Heritage and history
  const sites = (d.heritage ?? []).filter((t) => t.year);
  const per = top([...new Set(sites.flatMap((t) => t.cc))], (c) => sites.filter((t) => t.cc.includes(c)).length); // prettier-ignore
  per.slice(0, 8).forEach((code) => {
    const c = by.get(code);
    if (c)
      add('heritage', `count-${code}`, 'World Heritage', `Wikidata lists ${sites.filter((t) => t.cc.includes(code)).length} World Heritage sites in ${the(c)}. One of them is ${sites.find((t) => t.cc.includes(code))!.name}.`, 'wikidata', { cc: code, q: sites.find((t) => t.cc.includes(code))!.q }); // prettier-ignore
  });
  const first = Math.min(...sites.map((t) => t.year!));
  for (const t of sites.filter((x) => x.year === first).slice(0, 12))
    add('heritage', t.q, 'Among the very first', `${t.name} was among the first places on the World Heritage List, in ${first}.`, 'wikidata', { q: t.q, cc: t.cc[0] }); // prettier-ignore
  for (const t of top((d.history ?? []).filter((x) => x.from !== undefined && x.to !== undefined && x.from > 0 && x.to - x.from > 300), (x) => x.to! - x.from!).slice(0, 16))
    add('history', t.q, 'It lasted for centuries', `${t.name} existed for about ${learnNumber(Math.round((t.to! - t.from!) / 10) * 10)} years, from ${learnYear(t.from!)} to ${learnYear(t.to!)}.`, 'wikidata', { q: t.q, cc: t.cc[0] }); // prettier-ignore

  // Nature
  const peaks = (d.nature ?? []).filter((t) => t.kind === 'mountain' && t.size && t.size < 8900);
  const high = top(peaks, (t) => t.size!);
  if (high[0])
    for (const t of peaks.slice(0, 14))
      if (t !== high[0] && t.size! > 1500)
        add('nature', t.q, 'How high?', `${t.name} is ${learnNumber(t.size!)} metres high. That is ${Math.round((t.size! / high[0].size!) * 100)}% of the height of ${high[0].name}.`, 'wikidata', { q: t.q, cc: t.cc[0] }); // prettier-ignore
  for (const t of top((d.nature ?? []).filter((x) => x.kind === 'river' && x.size), (x) => x.size!).slice(0, 10))
    if (t.cc.length > 1)
      add('nature', t.q, 'A river without borders', `The ${t.name} is about ${learnNumber(t.size! / 1000)} km long and touches ${t.cc.length} countries.`, 'wikidata', { q: t.q }); // prettier-ignore
  for (const t of (d.nature ?? []).filter((x) => x.iucn && x.cc.length === 1).slice(0, 40)) {
    const c = by.get(t.cc[0]!);
    if (c)
      add('nature', t.q, 'Found in one country only', `${t.name}${t.sci && t.sci !== t.name ? ` (${t.sci})` : ''}: in the wild it lives only in ${the(c)}.`, 'wikidata', { q: t.q, cc: c.code }); // prettier-ignore
  }

  // Space and science
  const earth = LEARN_PLANETS.find((p) => p.id === 'earth')!;
  for (const p of LEARN_PLANETS) {
    if (p === earth) continue;
    add('space', `wide-${p.id}`, `${p.name} beside Earth`, p.size > earth.size ? `About ${times(p.size / earth.size)} Earths would fit side by side across ${p.name}.` : `${p.name} is ${Math.round((p.size / earth.size) * 100)}% as wide as Earth.`, 'planets'); // prettier-ignore
    add('space', `year-${p.id}`, `A year on ${p.name}`, `${p.name} needs ${p.year > 700 ? `${times(p.year / 365.25)} Earth years` : `${learnNumber(p.year)} Earth days`} for one trip round the Sun.`, 'planets'); // prettier-ignore
    add('space', `light-${p.id}`, `Sunlight on ${p.name}`, `Light from the Sun takes about ${times((p.far * 1e6) / 299792.458 / 60)} minutes to reach ${p.name}. To Earth it takes about ${times((earth.far * 1e6) / 299792.458 / 60)}.`, 'planets'); // prettier-ignore
  }
  for (const e of (d.science ?? []).filter((x) => x.kind === 'element' && x.by && x.from).slice(0, 40))
    add('science', e.q, `Element number ${e.no}`, `${e.name} (${e.sym}) has ${e.no} ${e.no === 1 ? 'proton' : 'protons'} in every atom. As an element it is credited to ${learnList(e.by!)}, ${e.from}.`, 'wikidata', { q: e.q }); // prettier-ignore

  // Inventions and people
  const made = (d.inventions ?? []).filter((t) => t.from && t.from >= 1500 && t.name.length < 34).slice(0, 90); // prettier-ignore
  made.forEach((a, i) => {
    const b = made[(i * 7 + 3) % made.length]!;
    if (b.from! - a.from! > 25)
      add('inventions', `${a.q}`, 'Older than you think?', `${a.name} (${a.from}) came ${b.from! - a.from!} years before ${b.name} (${b.from}).`, 'wikidata', { q: a.q }); // prettier-ignore
  });
  const lives = (d.people ?? []).filter((p) => p.from && p.to && p.from > 1400).slice(0, 120);
  lives.forEach((a, i) => {
    const b = lives[(i * 11 + 5) % lives.length]!;
    const both = Math.min(a.to!, b.to!) - Math.max(a.from!, b.from!);
    if (a !== b && a.kind !== b.kind && both > 15)
      add('people', a.q, 'They shared the world', `${a.name} and ${b.name} were alive at the same time for about ${both} years.`, 'wikidata', { q: a.q, cc: a.cc[0] }); // prettier-ignore
  });
  return out;
}

/**
 * What World Explorer tells about any place (docs/learning-hub.md → World Explorer). One set of
 * rules for all countries and territories, worked out from the records; a figure that is missing
 * leaves its sentence out.
 */
export function learnAbout(c: LearnCountry, all: LearnCountry[]): LearnFact[] {
  const out: LearnFact[] = [];
  const add = (id: string, title: string, text: string, source: LearnSourceId) =>
    out.push({ id: `about-${id}-${c.code}`, kind: 'countries', title, text, source, cc: c.code });
  const The = learnThe(c.name).replace(/^t/, 'T');
  const nameOf = new Map(all.map((x) => [x.code, x.name]));
  const world = all.reduce((n, x) => n + (x.pop?.v ?? 0), 0);

  if (c.area) {
    const at = learnRank(all, c, 'area');
    add('area', 'Size', `${The} covers ${learnShort(c.area)} km².${at ? ` That is number ${at} in the world by area.` : ''}`, 'countries'); // prettier-ignore
  }
  if (c.pop) {
    const at = learnRank(all, c, 'pop');
    add('people', 'People', `About ${learnShort(c.pop.v)} people lived here in ${c.pop.y}.${at ? ` That is number ${at} in the world.` : ''}`, c.pop.src); // prettier-ignore
    const share = (c.pop.v / world) * 1000;
    if (share >= 1.5)
      add('share', 'Out of a thousand', `Of every 1,000 people on Earth, about ${learnNumber(share)} live in ${learnThe(c.name)}.`, c.pop.src); // prettier-ignore
  }
  if (c.pop && c.area) {
    const n = c.pop.v / c.area;
    add('dense', 'Room to live', n >= 1 ? `On average ${times(n)} people share every square kilometre.` : 'There is less than one person for every square kilometre.', c.pop.src); // prettier-ignore
  }
  const near = c.borders.map((b) => nameOf.get(b)).filter((x): x is string => !!x);
  if (near.length)
    add('near', 'Neighbours', near.length > 6 ? `${The} shares land borders with ${near.length} neighbours.` : `${The} shares a land border with ${learnList(near.map(learnThe))}.`, 'sampconnect'); // prettier-ignore
  const langs = c.langs.official.map((x) => x.name);
  if (langs.length)
    add('langs', langs.length > 1 ? 'Official languages' : 'Official language', langs.length > 6 ? `${The} has ${langs.length} official languages.` : `Official here: ${learnList(langs)}.`, 'cldr'); // prettier-ignore
  const cur = c.cur[0];
  if (cur) {
    const n = all.filter((x) => x !== c && x.cur.some((y) => y.code === cur.code)).length;
    add('money', 'Money', `People pay with the ${cur.name} (${cur.code})${n ? `, which is also used in ${n} other ${n === 1 ? 'place' : 'places'}` : ', which no other place in our list uses'}.`, 'cldr'); // prettier-ignore
  }
  if (c.drive)
    add(
      'drive',
      'On the road',
      `Traffic keeps to the ${c.drive} side of the road.`,
      'countrycoder',
    );
  return out;
}
