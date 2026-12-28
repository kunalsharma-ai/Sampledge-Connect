import type { LearnModuleId } from './learning.js';

/**
 * The Learning Hub's library (docs/learning-hub.md → Library): dishes, sights, traditions, past
 * states, people, animals, inventions, the sky and the elements. Built by scripts/learning from
 * Wikidata by the same questions for every country; each row's `q` is its Wikidata number.
 */
export interface LearnThing {
  /** Wikidata number, or the id of an article made in the console. */
  q: string;
  kind: string;
  name: string;
  text: string;
  /** Countries it belongs to today. */
  cc: string[];
  /** [lat, lon] */
  at?: [number, number];
  /** There is an English Wikipedia article. */
  wiki?: 1;
  /** World Heritage: the year it was listed, and its number there. */
  year?: number;
  id?: number;
  /** The date a holiday falls on, when it is the same every year. */
  day?: string;
  /** First and last year: a state, a life, a launch, a discovery. Before year 1 it is 0 or less. */
  from?: number;
  to?: number;
  /** Scientific name and IUCN status. */
  sci?: string;
  iucn?: LearnIucn;
  /** Metres for a mountain or a river, square metres for a lake, desert, park or island. */
  size?: number;
  by?: string[];
  /** What a moon goes round. */
  of?: string;
  /** Element: atomic number and symbol. */
  no?: number;
  sym?: string;
}

export const LEARN_LIBRARY = {
  heritage: 'heritage',
  food: 'food',
  culture: 'culture',
  history: 'history',
  people: 'people',
  nature: 'nature',
  inventions: 'inventions',
  space: 'space',
  science: 'science',
} as const satisfies Partial<Record<LearnModuleId, string>>;
export type LearnShelf = keyof typeof LEARN_LIBRARY;
export const LEARN_SHELVES = Object.keys(LEARN_LIBRARY) as LearnShelf[];

/** One of each and many of each, in words, by shelf and in the order filters show them. */
export const LEARN_KINDS: Record<LearnShelf, Record<string, [one: string, many: string]>> = {
  heritage: {
    heritage: ['World Heritage site', 'World Heritage'],
    landmark: ['Landmark', 'Landmarks'],
  },
  food: { food: ['Dish', 'Dishes'], spice: ['Spice or herb', 'Spices and herbs'] },
  culture: {
    festival: ['Festival', 'Festivals'],
    holiday: ['Public holiday', 'Public holidays'],
    dance: ['Dance', 'Dances'],
    music: ['Music style', 'Music'],
    instrument: ['Instrument', 'Instruments'],
    dress: ['Clothing', 'Clothing'],
    craft: ['Craft', 'Crafts'],
  },
  history: { state: ['Past state', 'Past states'] },
  people: {
    science: ['Science', 'Science'],
    maths: ['Mathematics and computing', 'Mathematics and computing'],
    medicine: ['Medicine', 'Medicine'],
    invention: ['Invention and engineering', 'Invention and engineering'],
    exploration: ['Exploration and space', 'Exploration and space'],
    writing: ['Writing', 'Writing'],
    art: ['Art', 'Art'],
    music: ['Music', 'Music'],
    architecture: ['Architecture', 'Architecture'],
    ideas: ['Philosophy and teaching', 'Philosophy and teaching'],
    sport: ['Sport', 'Sport'],
    business: ['Business', 'Business'],
    humanity: ['Peace and rights', 'Peace and rights'],
  },
  nature: {
    mammal: ['Mammal', 'Mammals'],
    bird: ['Bird', 'Birds'],
    reptile: ['Reptile', 'Reptiles'],
    amphibian: ['Amphibian', 'Amphibians'],
    fish: ['Fish', 'Fish'],
    insect: ['Insect', 'Insects'],
    plant: ['Plant', 'Plants'],
    mountain: ['Mountain', 'Mountains'],
    volcano: ['Volcano', 'Volcanoes'],
    river: ['River', 'Rivers'],
    lake: ['Lake', 'Lakes'],
    desert: ['Desert', 'Deserts'],
    forest: ['Forest', 'Forests'],
    park: ['National park', 'National parks'],
    island: ['Island', 'Islands'],
  },
  inventions: { invention: ['Invention or discovery', 'Inventions and discoveries'] },
  space: {
    moon: ['Moon', 'Moons'],
    dwarf: ['Dwarf planet', 'Dwarf planets'],
    star: ['Star', 'Stars'],
    constellation: ['Constellation', 'Constellations'],
    galaxy: ['Galaxy', 'Galaxies'],
    nebula: ['Nebula', 'Nebulae'],
    cluster: ['Star cluster', 'Star clusters'],
    comet: ['Comet', 'Comets'],
    probe: ['Space probe', 'Space probes'],
    telescope: ['Space telescope', 'Space telescopes'],
    station: ['Space station', 'Space stations'],
    agency: ['Space agency', 'Space agencies'],
  },
  science: { element: ['Element', 'Elements'] },
};

export type LearnIucn = 'LC' | 'NT' | 'VU' | 'EN' | 'CR' | 'EW' | 'EX' | 'DD';
export const LEARN_IUCN: Record<LearnIucn, string> = {
  LC: 'Least concern',
  NT: 'Near threatened',
  VU: 'Vulnerable',
  EN: 'Endangered',
  CR: 'Critically endangered',
  EW: 'Extinct in the wild',
  EX: 'Extinct',
  DD: 'Not enough data',
};

/** What a country says of itself. */
export interface LearnSymbols {
  anthem: string[];
  motto: string[];
  government: string[];
  /** Joined the United Nations. */
  un?: number;
}
/** Maker, licence and file name on Wikimedia Commons, by Wikidata number. */
export interface LearnPictures {
  credits: Record<string, [by: string, licence: string, file: string]>;
  capitals: Record<string, string>;
}
export const learnPicture = (q: string) => `/learn/pics/${q}.webp`;

/** Science, explained in our own words (docs/learning-hub.md → Science topics). */
export const LEARN_FIELDS = {
  physics: 'Physics',
  chemistry: 'Chemistry',
  biology: 'Biology',
  maths: 'Mathematics',
  earth: 'Earth science',
  body: 'Human body',
  engineering: 'Engineering',
  computing: 'Computing and AI',
  energy: 'Renewable energy',
} as const;
export interface LearnTopic {
  id: string;
  field: keyof typeof LEARN_FIELDS;
  name: string;
  simple: string;
  more: string;
  uses: string[];
  history: string;
  see: string[];
}

/** Wikidata counts year 0 as 1 BC. */
export const learnYear = (y: number) => {
  if (y > 0) return String(y);
  // A round "2000 BC" in the source is kept as the year -2000, which counts from zero.
  const bc = 1 - y;
  return `${bc > 1000 && bc % 500 === 1 ? bc - 1 : bc} BC`;
};
/** "1526 to 1857", "618 to 907", "from 1902". */
export const learnYears = (t: Pick<LearnThing, 'from' | 'to'>) =>
  t.from !== undefined && t.to !== undefined
    ? t.from === t.to
      ? learnYear(t.from)
      : `${learnYear(t.from)} to ${learnYear(t.to)}`
    : t.from !== undefined
      ? `From ${learnYear(t.from)}`
      : t.to !== undefined
        ? `Until ${learnYear(t.to)}`
        : '';
/** The size in the unit people use for it. */
export function learnSize(t: Pick<LearnThing, 'kind' | 'size'>): string {
  if (!t.size) return '';
  const n = (x: number) => new Intl.NumberFormat('en', { maximumFractionDigits: x < 10 ? 1 : 0 }).format(x); // prettier-ignore
  if (t.kind === 'mountain' || t.kind === 'volcano') return `${n(t.size)} m high`;
  if (t.kind === 'river') return `${n(t.size / 1000)} km long`;
  return `${n(t.size / 1e6)} km²`;
}

/** Where to read more; both open the page in the reader's browser. */
export const learnWiki = (q: string) =>
  `https://www.wikidata.org/wiki/Special:GoToLinkedPage/enwiki/${q}`;
export const learnWikidata = (q: string) => `https://www.wikidata.org/wiki/${q}`;
export const learnWhc = (id: number) => `https://whc.unesco.org/en/list/${id}`;
export const learnPictureSource = (file: string) =>
  `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(' ', '_'))}`;

// ─── the sun and its planets ────────────────────────────────────────────────

export interface LearnPlanet {
  id: string;
  name: string;
  colour: string;
  /** km across at the equator */
  size: number;
  /** million km from the Sun, on average */
  far: number;
  /** Earth days for one trip round the Sun */
  year: number;
  /** hours from noon to noon */
  day: number;
  moons: number;
  /** °C, on average */
  temp: number;
  /** Compared with Earth = 1 */
  gravity: number;
  rings?: true;
  text: string;
}
/**
 * NASA's Planetary Fact Sheet, a work of the US government in the public domain. Counts of moons
 * are NASA's of August 2026 (SOLAR_MOON_COUNTS) and grow as small ones are found.
 */
export const LEARN_PLANETS: readonly LearnPlanet[] = [
  { id: 'mercury', name: 'Mercury', colour: '#a8a29e', size: 4879, far: 57.9, year: 88, day: 4222.6, moons: 0, temp: 167, gravity: 0.378, text: 'The smallest planet and the closest to the Sun. With almost no air to hold the heat, its nights are far below freezing.' },
  { id: 'venus', name: 'Venus', colour: '#e8c07a', size: 12104, far: 108.2, year: 224.7, day: 2802, moons: 0, temp: 464, gravity: 0.907, text: 'Almost the size of Earth, and the hottest planet: its thick air of carbon dioxide traps heat. It turns the other way from most planets.' },
  { id: 'earth', name: 'Earth', colour: '#3b82f6', size: 12756, far: 149.6, year: 365.2, day: 24, moons: 1, temp: 15, gravity: 1, text: 'Our home, and the only place where we know of life. Water covers about 71% of its surface.' },
  { id: 'mars', name: 'Mars', colour: '#dc6b3f', size: 6792, far: 228, year: 687, day: 24.7, moons: 2, temp: -65, gravity: 0.377, text: 'Its red comes from iron in the dust, which has rusted. A day there is only a little longer than ours.' },
  { id: 'jupiter', name: 'Jupiter', colour: '#d9a066', size: 142984, far: 778.5, year: 4331, day: 9.9, moons: 115, temp: -110, gravity: 2.36, text: 'The largest planet, made mostly of hydrogen and helium. Its Great Red Spot is a storm wider than Earth.' },
  { id: 'saturn', name: 'Saturn', colour: '#e6cf8f', size: 120536, far: 1432, year: 10747, day: 10.7, moons: 293, temp: -140, gravity: 0.916, rings: true, text: 'Known for its bright rings of ice and rock. It is less dense than water.' },
  { id: 'uranus', name: 'Uranus', colour: '#8fd8dc', size: 51118, far: 2867, year: 30589, day: 17.2, moons: 29, temp: -195, gravity: 0.889, text: 'It lies on its side, so each pole has about 42 years of light and then 42 years of dark.' },
  { id: 'neptune', name: 'Neptune', colour: '#4169e1', size: 49528, far: 4515, year: 59800, day: 16.1, moons: 16, temp: -200, gravity: 1.12, text: 'The farthest planet, with the fastest winds measured on any of them. It was found in 1846 with the help of mathematics.' },
]; // prettier-ignore
