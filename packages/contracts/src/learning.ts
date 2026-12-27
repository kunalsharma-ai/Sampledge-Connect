/**
 * Learning Hub (docs/learning-hub.md): the shapes of its fact files, the sources behind every
 * field, its modules and the daily picks. The files are built by scripts/learning and served as
 * plain files by the web app, so browsing costs the API nothing.
 */
import type { GeoContinent } from './brain-geo-data.js';

/** Raise after every rebuild of apps/web/public/learn: browsers keep the files until it changes. */
export const LEARN_DATA_VERSION = 1;
export const LEARN_FILES = {
  world: '/learn/geo/world.json',
  physical: '/learn/geo/physical.json',
  countries: '/learn/data/countries.json',
  cities: '/learn/data/cities.json',
} as const;
export const learnFile = (path: string) => `${path}?v=${LEARN_DATA_VERSION}`;

/** Shown wherever a record has no verified value. Nothing is ever filled in by guessing. */
export const LEARN_MISSING = 'Information not yet available';

// ─── sources ────────────────────────────────────────────────────────────────

export interface LearnSource {
  name: string;
  url: string;
  licence: string;
  /** What we take from it. */
  gives: string;
  /** When we last took it and checked it. */
  checked: string;
}
const CHECKED = '2026-12-27';
export const LEARN_SOURCES = {
  naturalearth: {
    name: 'Natural Earth 5.2',
    url: 'https://www.naturalearthdata.com',
    licence: 'Public domain',
    gives:
      'Borders, rivers, lakes, names of natural features, cities and their estimated population',
    checked: CHECKED,
  },
  countries: {
    name: 'world-countries',
    url: 'https://github.com/mledoze/countries',
    licence: 'Open Database License (ODbL)',
    gives: 'Official and native names, ISO codes, calling codes, internet domains and area',
    checked: CHECKED,
  },
  worldbank: {
    name: 'World Bank, World Development Indicators',
    url: 'https://data.worldbank.org',
    licence: 'CC BY 4.0',
    gives: 'Population and GDP, each with its year',
    checked: CHECKED,
  },
  cldr: {
    name: 'Unicode CLDR 49',
    url: 'https://cldr.unicode.org',
    licence: 'Unicode License',
    gives: 'Languages with the share of people who use them, currency names and symbols',
    checked: CHECKED,
  },
  tzdb: {
    name: 'IANA Time Zone Database',
    url: 'https://www.iana.org/time-zones',
    licence: 'Public domain',
    gives: 'Time zones and daylight saving rules',
    checked: CHECKED,
  },
  countrycoder: {
    name: 'country-coder',
    url: 'https://github.com/rapideditor/country-coder',
    licence: 'ISC',
    gives: 'Side of the road people drive on',
    checked: CHECKED,
  },
  constitution: {
    name: 'Constitutions and language laws',
    url: 'https://www.constituteproject.org',
    licence: 'Facts reviewed by hand',
    gives: 'Official languages where the list above counts them differently',
    checked: CHECKED,
  },
  sampconnect: {
    name: 'SampConnect geography data',
    url: '',
    licence: 'Reviewed by hand, from countries-list (MIT)',
    gives: 'Capitals and their notes, neighbours, continents, currencies and landmarks',
    checked: CHECKED,
  },
  nasa: {
    name: 'NASA Blue Marble and Black Marble',
    url: 'https://visibleearth.nasa.gov',
    licence: 'Public domain',
    gives: 'Satellite and night pictures, and heights for the relief',
    checked: CHECKED,
  },
  flags: {
    name: 'country-flag-icons',
    url: 'https://gitlab.com/catamphetamine/country-flag-icons',
    licence: 'MIT',
    gives: 'Flags',
    checked: CHECKED,
  },
} satisfies Record<string, LearnSource>;
export type LearnSourceId = keyof typeof LEARN_SOURCES;

// ─── records ────────────────────────────────────────────────────────────────

export type LearnContinent = GeoContinent | 'AN';
export const LEARN_CONTINENTS: Record<LearnContinent, { name: string; at: [number, number] }> = {
  AF: { name: 'Africa', at: [3, 19] },
  AN: { name: 'Antarctica', at: [-80, 20] },
  AS: { name: 'Asia', at: [38, 90] },
  EU: { name: 'Europe', at: [52, 18] },
  NA: { name: 'North America', at: [43, -100] },
  OC: { name: 'Oceania', at: [-22, 142] },
  SA: { name: 'South America', at: [-17, -59] },
};

/** `disputed` and `none` (Antarctica) come with a note in neutral words. */
export type LearnStatus = 'un' | 'observer' | 'territory' | 'disputed' | 'none';

export interface LearnFigure {
  v: number;
  /** The year the figure is about. */
  y: number;
  src: 'worldbank' | 'naturalearth';
}
export interface LearnLanguage {
  name: string;
  /** About how many people in 100 use it. */
  share?: number;
}
export interface LearnCountry {
  /** ISO 3166-1 alpha-2. */
  code: string;
  a3: string;
  num?: string;
  name: string;
  official: string;
  native: { lang: string; name: string; official: string }[];
  /** Other English names and spellings, for search. */
  aka: string[];
  /** The name in other languages, for search. */
  names: string[];
  status: LearnStatus;
  /** The country a territory belongs to. */
  owner?: string;
  note?: string;
  continents: LearnContinent[];
  sub?: string;
  /** Where its label goes, [lat, lon]. */
  at: [number, number];
  /** Has a shape on the map; without one it gets a marker. */
  map?: true;
  capitals: { name: string; at?: [number, number]; note?: string }[];
  /** Square kilometres. */
  area?: number;
  pop?: LearnFigure;
  /** Current US dollars. */
  gdp?: LearnFigure;
  call: string[];
  tld?: string;
  cur: { code: string; name: string; symbol?: string }[];
  langs: {
    official: LearnLanguage[];
    regional: LearnLanguage[];
    spoken: LearnLanguage[];
  };
  zones: string[];
  drive?: 'left' | 'right';
  borders: string[];
  landlocked?: true;
  /** The largest, by the estimated population of the urban area. */
  cities: { name: string; at: [number, number]; pop: number }[];
}

/** One row of cities.json, kept as an array to stay small. */
export type LearnCityRow = [
  name: string,
  country: string,
  lat: number,
  lon: number,
  /** Estimated people in the urban area; the source states no year. */
  pop: number | null,
  /** 0 = shown first. */
  rank: number,
  /** 2 = national capital, 1 = capital of a region. */
  capital: 0 | 1 | 2,
  region: string | null,
  zone: string | null,
  aka: string[],
];
export interface LearnCity {
  name: string;
  country: string;
  at: [number, number];
  pop: number | null;
  rank: number;
  capital: 0 | 1 | 2;
  region: string | null;
  zone: string | null;
  aka: string[];
}
export const learnCity = (r: LearnCityRow): LearnCity => ({
  name: r[0],
  country: r[1],
  at: [r[2], r[3]],
  pop: r[4],
  rank: r[5],
  capital: r[6],
  region: r[7],
  zone: r[8],
  aka: r[9],
});

// ─── words and numbers ──────────────────────────────────────────────────────

const WHOLE = new Intl.NumberFormat('en');
export const learnNumber = (n: number) => WHOLE.format(Math.round(n));
/** 1463865525 → "1.46 billion"; small numbers in full. */
export function learnShort(n: number): string {
  for (const [size, word] of [
    [1e12, 'trillion'],
    [1e9, 'billion'],
    [1e6, 'million'],
  ] as const)
    if (n >= size) return `${+(n / size).toPrecision(3)} ${word}`;
  return learnNumber(n);
}

const STATUS_WORDS: Record<LearnStatus, string> = {
  un: 'UN member state',
  observer: 'UN observer state',
  territory: 'Territory',
  disputed: 'Status disputed',
  none: 'International treaty area',
};
export function learnStatus(c: LearnCountry, nameOf: (code: string) => string | undefined): string {
  if (c.status !== 'territory') return STATUS_WORDS[c.status];
  if (c.code === 'HK' || c.code === 'MO') return 'Special administrative region of China';
  const owner = c.owner ? nameOf(c.owner) : undefined;
  return owner ? `Territory of ${learnThe(owner)}` : STATUS_WORDS.territory;
}

const WITH_THE =
  /^(United |Netherlands|Philippines|Bahamas|Gambia|Maldives|Comoros|Czech Republic|Dominican Republic|Central African|Republic of|DR Congo|.* Islands$|Vatican City$)/;
/** "the United States", "Japan": for use inside a sentence. */
export const learnThe = (name: string) => (WITH_THE.test(name) ? `the ${name}` : name);

export const learnList = (items: string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/** A short introduction put together only from the facts in the record. */
export function learnIntro(c: LearnCountry, nameOf: (code: string) => string | undefined): string {
  const where = c.sub && c.sub !== 'Antarctic' ? c.sub : null;
  const kind =
    c.status === 'un' || c.status === 'observer'
      ? 'a country'
      : c.status === 'territory'
        ? learnStatus(c, nameOf).replace(/^[A-Z]/, (x) => `a ${x.toLowerCase()}`)
        : 'a place';
  const subject = learnThe(c.name).replace(/^t/, 'T');
  const out: string[] = [
    c.status === 'none' || c.status === 'disputed'
      ? (c.note ?? '')
      : `${subject} is ${kind}${where ? ` in ${where}` : ''}${c.landlocked ? ', with no coast' : ''}.`,
  ];
  if (c.capitals.length)
    out.push(
      c.capitals.length > 1
        ? `Its capitals are ${learnList(c.capitals.map((x) => x.name))}.`
        : `Its capital is ${c.capitals[0]!.name}.`,
    );
  if (c.pop && c.area)
    out.push(
      `About ${learnShort(c.pop.v)} people live on ${learnShort(c.area)} square kilometres.`,
    );
  const near = c.borders.map(nameOf).filter((x): x is string => !!x);
  if (near.length)
    out.push(
      near.length > 6
        ? `It shares land borders with ${near.length} neighbours.`
        : `It shares a land border with ${learnList(near.map(learnThe))}.`,
    );
  return out.filter(Boolean).join(' ');
}

/** Place in a ranking of the countries that have the figure (1 = largest); none for territories. */
export function learnRank(all: LearnCountry[], c: LearnCountry, by: 'area' | 'pop'): number | null {
  const val = (x: LearnCountry) =>
    x.status === 'territory' || x.status === 'none' ? undefined : by === 'area' ? x.area : x.pop?.v;
  const mine = val(c);
  return mine == null ? null : 1 + all.filter((x) => (val(x) ?? -1) > mine).length;
}

// ─── daily picks and Surprise me ────────────────────────────────────────────

/** The same pick for everyone on a date, spread over the list with no early repeats. */
export function learnOfDay<T>(list: readonly T[], date: string, salt = 0): T | undefined {
  if (!list.length) return undefined;
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000) + salt * 97;
  // A step that shares no factor with the length visits every item once before repeating.
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  let step = Math.floor(list.length * 0.618) || 1;
  while (gcd(step, list.length) !== 1) step++;
  return list[(((day * step) % list.length) + list.length) % list.length];
}

// ─── modules ────────────────────────────────────────────────────────────────

export type LearnGroup = 'explore' | 'cultures' | 'knowledge' | 'practice';
export const LEARN_GROUPS: Record<LearnGroup, string> = {
  explore: 'Explore the world',
  cultures: 'People and cultures',
  knowledge: 'Science and knowledge',
  practice: 'Learn and practise',
};
export interface LearnModule {
  id: string;
  label: string;
  text: string;
  group: LearnGroup;
  /** Listed under "Coming next" until it works. */
  ready?: true;
}
export const LEARN_MODULES = [
  { id: 'globe', label: 'World Explorer', text: 'Turn the globe and open any country', group: 'explore', ready: true },
  { id: 'countries', label: 'Countries', text: 'Every country and territory, with sources', group: 'explore', ready: true },
  { id: 'flags', label: 'Flags of the World', text: 'All flags, by continent', group: 'explore', ready: true },
  { id: 'atlas', label: 'World Atlas', text: 'Relief, terrain, rivers and mountain ranges', group: 'explore', ready: true },
  { id: 'time', label: 'World Clock', text: 'Compare time zones and daylight saving', group: 'explore' },
  { id: 'heritage', label: 'Monuments & Heritage', text: 'Landmarks and World Heritage sites', group: 'explore' },
  { id: 'history', label: 'History & Civilizations', text: 'Events and empires on a timeline', group: 'cultures' },
  { id: 'culture', label: 'Culture & Traditions', text: 'Clothing, music, dance and customs', group: 'cultures' },
  { id: 'food', label: 'Food & Spices', text: 'Dishes, ingredients and where spices grow', group: 'cultures' },
  { id: 'languages', label: 'Languages', text: 'Families, scripts and first words', group: 'cultures' },
  { id: 'people', label: 'Famous People', text: 'Scientists, artists, explorers and more', group: 'cultures' },
  { id: 'money', label: 'Currency & Economy', text: 'Money, trade and industries', group: 'cultures' },
  { id: 'science', label: 'Science & Technology', text: 'From atoms to artificial intelligence', group: 'knowledge' },
  { id: 'space', label: 'Space & Astronomy', text: 'A solar system you can explore', group: 'knowledge' },
  { id: 'nature', label: 'Nature & Wildlife', text: 'Habitats, animals and conservation', group: 'knowledge' },
  { id: 'inventions', label: 'Inventions', text: 'Who made what, and when', group: 'knowledge' },
  { id: 'facts', label: 'Amazing Facts', text: 'Short facts with their source', group: 'knowledge' },
  { id: 'challenges', label: 'Geography Games', text: 'Maps, capitals and flags in Brain Arena', group: 'practice', ready: true },
  { id: 'daily', label: 'Daily Challenges', text: 'A new question every day', group: 'practice' },
  { id: 'paths', label: 'Learning Paths', text: 'Short courses that remember your place', group: 'practice' },
] as const satisfies readonly LearnModule[]; // prettier-ignore
export type LearnModuleId = (typeof LEARN_MODULES)[number]['id'];
