/**
 * Learning Hub (docs/learning-hub.md): the shapes of its fact files, the sources behind every
 * field, its modules and the daily picks. The files are built by scripts/learning and served as
 * plain files by the web app, so browsing costs the API nothing.
 */
import type { GeoContinent } from './brain-geo-data.js';
import type { LearnTopo } from './learning-map.js';

/** Raise after every rebuild of apps/web/public/learn: browsers keep the files until it changes. */
export const LEARN_DATA_VERSION = 3;
export const LEARN_FILES = {
  world: '/learn/geo/world.json',
  physical: '/learn/geo/physical.json',
  countries: '/learn/data/countries.json',
  cities: '/learn/data/cities.json',
  regions: '/learn/data/regions.json',
  coverage: '/learn/data/coverage.json',
} as const;
/** One country's regions, their borders and its cities. */
export const learnRegionFile = (code: string) => `/learn/data/regions/${code}.json`;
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
  iso: {
    name: 'ISO 3166-2, from the iso-codes project',
    url: 'https://salsa.debian.org/iso-codes-team/iso-codes',
    licence: 'LGPL 2.1 or later',
    gives: 'The list of states, provinces and regions, and what each country calls them',
    checked: CHECKED,
  },
  geoboundaries: {
    name: 'geoBoundaries',
    url: 'https://www.geoboundaries.org',
    licence: 'Open licences that differ by country, shown with each map',
    gives: 'Borders of states, provinces and regions',
    checked: CHECKED,
  },
  geonames: {
    name: 'GeoNames',
    url: 'https://www.geonames.org',
    licence: 'CC BY 4.0',
    gives: 'Cities and towns with their population, and the capitals of regions',
    checked: CHECKED,
  },
  flags: {
    name: 'country-flag-icons',
    url: 'https://gitlab.com/catamphetamine/country-flag-icons',
    licence: 'MIT',
    gives: 'Flags',
    checked: CHECKED,
  },
  wikidata: {
    name: 'Wikidata',
    url: 'https://www.wikidata.org',
    licence: 'CC0',
    gives:
      'Heritage, food, traditions, past states, people, nature, inventions, space, elements, mottos and anthems',
    checked: CHECKED,
  },
  commons: {
    name: 'Wikimedia Commons',
    url: 'https://commons.wikimedia.org',
    licence: 'Public domain, CC0, CC BY or CC BY-SA, named on each picture',
    gives: 'Pictures',
    checked: CHECKED,
  },
  planets: {
    name: 'NASA Planetary Fact Sheet',
    url: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/',
    licence: 'Public domain',
    gives: 'Sizes, distances, days and years of the planets',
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

// ─── states, provinces and regions ──────────────────────────────────────────

/** A country's own first-level division, under its own kind of name: prefecture, state, canton… */
export interface LearnRegion {
  /** ISO 3166-2, when ISO lists it. */
  code?: string;
  id: string;
  name: string;
  /** The local name, or ISO's own spelling when it differs. */
  local?: string;
  type: string;
  /** This place has a page of its own (Hong Kong, Guadeloupe, Åland). */
  own?: string;
  /** [lat, lon] well inside it; missing when we have no border for it. */
  at?: [number, number];
  /** Capital or administrative centre. */
  seat?: string;
  seatAt?: [number, number];
  /** The level below, where ISO lists one: provinces of a region, counties of England. */
  parts?: string[];
  /** Set when its status is disputed, in neutral words. */
  note?: string;
}
/** name, lat, lon, people, place in `regions` (-1 = not known) */
export type LearnTownRow = [string, number, number, number, number];
export interface LearnRegionsFile {
  regions: LearnRegion[];
  cities: LearnTownRow[];
  topo: LearnTopo | null;
  borders: { name: string; from: string; licence: string; year: string } | null;
}
/** id, name, country, type, local name, capital (empty = not known) */
export type LearnRegionRow = [string, string, string, string, string, string];
/** What we have for one country (docs/learning-hub.md → Coverage). */
export interface LearnCoverage {
  code: string;
  regions: number;
  /** Regions with a border on the map. */
  drawn: number;
  /** Regions with a known capital, of `need` that have no page of their own. */
  seats: number;
  need: number;
  cities: number;
  from: string | null;
}

const PLURAL: [RegExp, string][] = [
  [/([^aeiou])y$/i, '$1ies'],
  [/(s|x|ch|sh)$/i, '$1es'],
  [/$/, 's'],
];
export const learnPlural = (word: string, n: number) => {
  if (n === 1) return word;
  const [from, to] = PLURAL.find(([r]) => r.test(word))!;
  return word.replace(from, to);
};
/** "43 prefectures, 2 urban prefectures and 2 more", in the country's own words. */
export function learnKinds(regions: { type: string }[]): string {
  const n = new Map<string, number>();
  for (const r of regions) n.set(r.type, (n.get(r.type) ?? 0) + 1);
  const sorted = [...n].sort((a, b) => b[1] - a[1]);
  const shown = sorted.length > 4 ? sorted.slice(0, 3) : sorted;
  const rest = sorted.slice(shown.length).reduce((sum, [, k]) => sum + k, 0);
  return learnList([
    ...shown.map(([type, k]) => `${k} ${learnPlural(type, k).toLowerCase()}`),
    ...(rest ? [`${rest} more`] : []),
  ]);
}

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

export type LearnGroup = 'reading' | 'subjects' | 'explore' | 'cultures' | 'knowledge' | 'practice';
/**
 * My Library has two sections (docs/learning-hub.md → Two hubs): one to read and stay informed, one
 * to explore. They share a person's own list, so nothing saved is lost by moving a category.
 */
export const LEARN_HUBS = {
  knowledge: { label: 'Knowledge Hub', text: 'Daily news and free e-books' },
  discovery: { label: 'Discovery Hub', text: 'The world, space and amazing facts' },
} as const;
export type LearnHubId = keyof typeof LEARN_HUBS;
export const LEARN_HUB_IDS = Object.keys(LEARN_HUBS) as [LearnHubId, ...LearnHubId[]];
export const LEARN_GROUPS: Record<LearnGroup, string> = {
  reading: 'Read and stay informed',
  subjects: 'The 18 subjects',
  explore: 'Explore the world',
  cultures: 'People and cultures',
  knowledge: 'Collections to look things up',
  practice: 'Learn and practise',
};
export interface LearnModule {
  id: string;
  label: string;
  text: string;
  group: LearnGroup;
}
/** What the Discovery Hub teaches (docs/learning-hub.md → Subjects), in the order it is shown. */
export const LEARN_SUBJECTS = [
  { id: 'sub-science', label: 'Science and Technology', text: 'Light, atoms, chips and the machines built on them', group: 'subjects' },
  { id: 'sub-space', label: 'Space and Astronomy', text: 'Dark matter, distant worlds and dust from an asteroid', group: 'subjects' },
  { id: 'sub-geography', label: 'World Geography', text: 'The deepest, driest, highest and youngest places', group: 'subjects' },
  { id: 'sub-history', label: 'History and Civilizations', text: 'Lost scripts, long roads and the first cities', group: 'subjects' },
  { id: 'sub-ai', label: 'AI and Innovation', text: 'How machines learn, and where they go wrong', group: 'subjects' },
  { id: 'sub-body', label: 'Human Body and Biology', text: 'What your heart, bones and cells do all day', group: 'subjects' },
  { id: 'sub-nature', label: 'Nature and Wildlife', text: 'Record breakers with feathers, fur and roots', group: 'subjects' },
  { id: 'sub-ocean', label: 'Ocean and Marine Life', text: 'From sunlit reefs to seven miles down', group: 'subjects' },
  { id: 'sub-mind', label: 'Psychology and Behaviour', text: 'Why we forget, follow and misjudge', group: 'subjects' },
  { id: 'sub-business', label: 'Business and Entrepreneurship', text: 'How ideas turn into companies that last', group: 'subjects' },
  { id: 'sub-finance', label: 'Finance and Economics', text: 'Interest, prices and where money came from', group: 'subjects' },
  { id: 'sub-maths', label: 'Mathematics and Logic', text: 'Puzzles, patterns and surprising proofs', group: 'subjects' },
  { id: 'sub-cultures', label: 'Countries and Cultures', text: 'Languages, feasts and customs people share', group: 'subjects' },
  { id: 'sub-inventions', label: 'Inventions and Discoveries', text: 'The accidents and hard work behind things', group: 'subjects' },
  { id: 'sub-general', label: 'General Knowledge', text: 'Good answers to questions that keep coming up', group: 'subjects' },
  { id: 'sub-future', label: 'Future Technologies', text: 'Fusion, quantum computers and life off Earth', group: 'subjects' },
  { id: 'sub-environment', label: 'Environmental Awareness', text: 'What is changing, and what already works', group: 'subjects' },
  { id: 'sub-growth', label: 'Communication and Growth', text: 'Listen, speak, learn and build habits', group: 'subjects' },
] as const satisfies readonly LearnModule[]; // prettier-ignore
export type LearnSubjectId = (typeof LEARN_SUBJECTS)[number]['id'];
export const isLearnSubject = (id: string): id is LearnSubjectId =>
  LEARN_SUBJECTS.some((s) => s.id === id);

export type LearnRef = [name: string, url: string];
/** One card: a headline, two or three sentences and where they were checked. */
export interface LearnSubjectFact {
  /** `sub-ocean:3` */
  id: string;
  title: string;
  text: string;
  src: LearnRef[];
}
export interface LearnRead {
  /** `sub-ocean:light` */
  id: string;
  title: string;
  min: number;
  lead: string;
  parts: [heading: string, text: string][];
  src: LearnRef[];
}
/** `/learn/data/subjects/<id>.json`, built by scripts/learning/build-subjects.mjs. */
export interface LearnSubject {
  id: LearnSubjectId;
  facts: LearnSubjectFact[];
  reads: LearnRead[];
  /** Knowledge cards: definitions in our own words. */
  terms: [word: string, meaning: string][];
  chart: { title: string; src: LearnRef[] } & (
    | { kind: 'bars'; unit?: string; rows: [string, number][] }
    | { kind: 'time'; rows: [string, string][] }
  );
  /** The interactive illustration (apps/web/components/learning/labs.tsx). */
  lab: string;
}
/** `/learn/data/subjects/index.json`: enough for the first page, search and suggestions. */
export interface LearnSubjectIndex {
  facts: (LearnSubjectFact & { subject: LearnSubjectId })[];
  reads: (Pick<LearnRead, 'id' | 'title' | 'lead' | 'min'> & { subject: LearnSubjectId })[];
}

export const LEARN_MODULES = [
  ...LEARN_SUBJECTS,
  { id: 'news', label: 'Daily Global News', text: 'New headlines every day, in your language', group: 'reading' },
  { id: 'books', label: 'Free E-Book Library', text: 'Classics to read here and open textbooks', group: 'reading' },
  { id: 'globe', label: 'World Explorer', text: 'Turn the whole world in 3D and open any country', group: 'explore' },
  { id: 'earth', label: 'Earth Explorer', text: 'The living planet in 3D: day and night, earthquakes, storms and satellite photos', group: 'explore' },
  { id: 'ocean', label: 'Ocean Explorer', text: 'The real sea floor in 3D, and a dive to the deepest point on Earth', group: 'explore' },
  { id: 'mountains', label: 'Mountain Explorer', text: 'Real mountains in 3D, a climb to the highest point and how mountains are made', group: 'explore' },
  { id: 'galaxy', label: 'Galaxy Explorer', text: 'Galaxies, nebulae, stars and black holes in 3D, from real pictures', group: 'explore' },
  { id: 'climate', label: 'Climate Explorer', text: 'A warming Earth, melting ice, rising seas and storms in 3D, from NASA data', group: 'explore' },
  { id: 'countries', label: 'Countries', text: 'Every country and territory, with sources', group: 'explore' },
  { id: 'flags', label: 'Flags of the World', text: 'All flags, by continent', group: 'explore' },
  { id: 'atlas', label: 'World Atlas', text: 'Relief, terrain, rivers and mountain ranges', group: 'explore' },
  { id: 'time', label: 'World Clock', text: 'Compare time zones and daylight saving', group: 'explore' },
  { id: 'heritage', label: 'Monuments & Heritage', text: 'Landmarks and World Heritage sites', group: 'explore' },
  { id: 'history', label: 'History Timeline', text: 'Events and empires on a timeline', group: 'cultures' },
  { id: 'culture', label: 'Traditions', text: 'Clothing, music, dance and customs', group: 'cultures' },
  { id: 'food', label: 'Food & Spices', text: 'Dishes, ingredients and where spices grow', group: 'cultures' },
  { id: 'languages', label: 'Languages', text: 'Where every language is spoken', group: 'cultures' },
  { id: 'people', label: 'Famous People', text: 'Scientists, artists, explorers and more', group: 'cultures' },
  { id: 'money', label: 'Currency', text: 'Every currency and where it is used', group: 'cultures' },
  { id: 'science', label: 'Elements & Big Ideas', text: 'The periodic table and topics in plain words', group: 'knowledge' },
  { id: 'solar', label: 'Solar Explorer', text: 'Fly from the Sun to the edge of the universe in 3D', group: 'knowledge' },
  { id: 'space', label: 'Space Library', text: 'Moons, stars, galaxies and probes to look up', group: 'knowledge' },
  { id: 'nature', label: 'Species & Places', text: 'Habitats, animals and conservation', group: 'knowledge' },
  { id: 'inventions', label: 'Inventions Timeline', text: 'Who made what, and when', group: 'knowledge' },
  { id: 'facts', label: 'Amazing Facts', text: 'Short facts with their source', group: 'knowledge' },
  { id: 'challenges', label: 'Geography Games', text: 'Maps, capitals and flags in Brain Arena', group: 'practice' },
  { id: 'daily', label: 'Quizzes & Challenges', text: 'Daily, weekly and by subject', group: 'practice' },
  { id: 'paths', label: 'Learning Journeys', text: 'Short courses that remember your place', group: 'practice' },
] as const satisfies readonly LearnModule[]; // prettier-ignore
export type LearnModuleId = (typeof LEARN_MODULES)[number]['id'];
