/**
 * Geography & Flags arenas of the Brain & Skills Arena (docs/brain-geography.md).
 *
 * Every game here is one pure, seeded state machine with the same contract as the Games hub solo
 * games (games-solo.ts): `create(seed, difficulty)` deals the same questions every time, `apply()`
 * takes one action stamped with `t` (ms of play), `status()` scores it. The device plays it; the
 * server replays the action log with these same rules before it records a score, so answers,
 * timings, lives and points can't be made up. Nothing here needs the network or a database.
 *
 * The six levels change the rules, not just the clock: more and closer look-alike choices, typed
 * answers from Expert, lives, and on Impossible a twist (part of a flag, a turned outline, a map
 * without borders).
 */
import {
  GEO_BY_CODE,
  GEO_CONTINENT_NAMES,
  GEO_COUNTRIES,
  GEO_CURRENCY_NAMES,
  GEO_FACTS,
  GEO_FLAG_LOOKALIKES,
  GEO_OCEANS,
  GEO_TINY,
  type GeoContinent,
  type GeoCountry,
} from './brain-geo-data.js';
import type { BrainGame, BrainRules } from './brain-arena.js';
import { GEO_LANDMARKS } from './brain-geo-landmarks.js';
import { seededRandom, shuffle } from './games-rules.js';
import { SCENE, type Scene, type SceneButton } from './games-scene.js';
import {
  byLevel,
  clone,
  difficultyRank,
  fail,
  tOf,
  type Difficulty,
  type SoloStatus,
} from './games-solo.js';

// ------------------------------------------------------------------------------------ levels

export interface GeoLevel {
  /** Questions in a game. */
  n: number;
  /** Choices shown (multiple choice). */
  opts: number;
  /** Time for one question in ms; null = no clock. */
  limitMs: number | null;
  /** Countries asked about: tier <= maxTier. */
  maxTier: 1 | 2 | 3;
  /** Answers are typed where the game allows it. */
  typed: boolean;
  /** Wrong answers allowed before the game ends; null = no lives. */
  lives: number | null;
  /** Points taken off for a wrong answer (never for running out of time). */
  penalty: number;
  /** Points multiplier. */
  mult: number;
  /** Wrong choices look alike (same region, look-alike flags). */
  close: boolean;
  /** Impossible twist: part of the flag, turned outline, no borders on the map. */
  twist: boolean;
}

export const GEO_LEVELS: Record<Difficulty, GeoLevel> = {
  beginner: {
    n: 8,
    opts: 3,
    limitMs: null,
    maxTier: 1,
    typed: false,
    lives: null,
    penalty: 0,
    mult: 1,
    close: false,
    twist: false,
  },
  easy: {
    n: 10,
    opts: 4,
    limitMs: null,
    maxTier: 2,
    typed: false,
    lives: null,
    penalty: 0,
    mult: 1.2,
    close: false,
    twist: false,
  },
  medium: {
    n: 12,
    opts: 4,
    limitMs: 20_000,
    maxTier: 3,
    typed: false,
    lives: null,
    penalty: 0,
    mult: 1.5,
    close: false,
    twist: false,
  },
  hard: {
    n: 15,
    opts: 6,
    limitMs: 15_000,
    maxTier: 3,
    typed: false,
    lives: null,
    penalty: 25,
    mult: 2,
    close: true,
    twist: false,
  },
  expert: {
    n: 15,
    opts: 6,
    limitMs: 12_000,
    maxTier: 3,
    typed: true,
    lives: 5,
    penalty: 25,
    mult: 3,
    close: true,
    twist: false,
  },
  impossible: {
    n: 20,
    opts: 8,
    limitMs: 8_000,
    maxTier: 3,
    typed: true,
    lives: 3,
    penalty: 50,
    mult: 5,
    close: true,
    twist: true,
  },
};

/** An answer faster than this can't be a person reading the question. */
export const GEO_MIN_ANSWER_MS = 150;
/** Network and rendering slack on a question's clock. */
const SLACK_MS = 1_500;

// ------------------------------------------------------------------------------------ helpers

export const geoFlagEmoji = (code: string) =>
  String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

/** Lower case, no accents, no punctuation, "st" = "saint", no leading "the". */
export function geoNorm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[’'`ʻ.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bst\b/g, 'saint')
    .replace(/^the /, '')
    .trim();
}

function lev(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(
        prev[j]! + 1,
        cur[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      cur.push(v);
      best = Math.min(best, v);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** Typos allowed: none for short words, one from 5 letters, two from 10 (one on Impossible). */
const typos = (len: number, strict: boolean) => (len < 5 ? 0 : len < 10 || strict ? 1 : 2);

/**
 * Finds the one answer a typed text means. An exact name always wins (so "Niger" is never read
 * as "Nigeria"); otherwise the single closest name within the typo allowance, or null.
 */
function matchName(
  text: string,
  names: { key: string; names: string[] }[],
  strict: boolean,
): string | null {
  const t = geoNorm(text);
  if (!t) return null;
  for (const n of names) if (n.names.some((x) => geoNorm(x) === t)) return n.key;
  let best: string | null = null;
  let bestD = 99;
  let tie = false;
  for (const n of names)
    for (const x of n.names) {
      const k = geoNorm(x);
      const d = lev(t, k, typos(k.length, strict));
      if (d > typos(k.length, strict)) continue;
      if (d < bestD) {
        bestD = d;
        best = n.key;
        tie = false;
      } else if (d === bestD && best !== n.key) tie = true;
    }
  return tie ? null : best;
}

const COUNTRY_NAMES = GEO_COUNTRIES.map((c) => ({
  key: c.code,
  names: [c.name, ...(c.aliases ?? [])],
}));
const CAPITAL_NAMES = GEO_COUNTRIES.filter((c) => !c.capitalDisputed).map((c) => ({
  key: c.code,
  names: [c.capital, ...(c.capitalAlts ?? [])],
}));

/** The country a typed name means, or null. */
export const geoMatchCountry = (text: string, strict = false) =>
  matchName(text, COUNTRY_NAMES, strict);
/** The country whose capital a typed name means, or null. */
export const geoMatchCapital = (text: string, strict = false) =>
  matchName(text, CAPITAL_NAMES, strict);

const currencyUsers: Record<string, string[]> = {};
for (const c of GEO_COUNTRIES) for (const k of c.currencies) (currencyUsers[k] ??= []).push(c.code);

/**
 * The name a currency is shown with in a question. A currency only one country uses loses its
 * country word ("Japanese Yen" → "Yen") so the answer isn't given away; shared ones keep the full
 * name ("Euro", "US Dollar", "East Caribbean Dollar").
 */
export function geoCurrencyLabel(code: string): string {
  const full = GEO_CURRENCY_NAMES[code] ?? code;
  if ((currencyUsers[code]?.length ?? 0) > 1) return full;
  const special: Record<string, string> = {
    ILS: 'New Shekel',
    BAM: 'Convertible Mark',
    STN: 'Dobra',
    ZWG: 'Zimbabwe Gold (ZiG)',
    TOP: 'Paʻanga',
  };
  return special[code] ?? full.split(' ').slice(-1)[0]!;
}

/** Country names for codes, in alphabetical order. */
const namesOf = (codes: readonly string[]) =>
  codes.map((x) => GEO_BY_CODE[x]!.name).sort((a, b) => a.localeCompare(b));

/**
 * A country's currency named so the name doesn't give the country away: its own currency
 * (CHF for Switzerland, AUD for Australia) loses the country word even when others share it.
 */
const currencyFor = (c: GeoCountry) => {
  const cur = c.currencies[0]!;
  return cur.startsWith(c.code)
    ? (GEO_CURRENCY_NAMES[cur] ?? cur).split(' ').slice(-1)[0]!
    : geoCurrencyLabel(cur);
};

const popText = (m: number) =>
  m >= 1000
    ? `about ${(m / 1000).toFixed(1)} billion`
    : m >= 10
      ? `about ${Math.round(m)} million`
      : m >= 1
        ? `about ${m.toFixed(1)} million`
        : m >= 0.01
          ? `about ${Math.round(m * 1000).toLocaleString('en-US')} thousand`
          : 'under 10 thousand';

const listText = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

// ------------------------------------------------------------------------------------ questions

export type GeoInput = 'choice' | 'text' | 'map' | 'multi' | 'pairs';
export type GeoTextKind = 'country' | 'capital';

export interface GeoOption {
  label: string;
  /** Draw this country's flag instead of / with the label (Flag match). */
  flag?: string;
}

export interface GeoTwist {
  /** Only this quarter of the flag shows (0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right). */
  crop?: 0 | 1 | 2 | 3;
  gray?: boolean;
  /** Degrees the outline is turned. */
  rotate?: number;
  /** World map without borders. */
  noBorders?: boolean;
}

export interface GeoShow {
  flag?: string;
  outline?: string;
  landmark?: string;
  /** World map: highlight a country, drop a pin at [lat, lon], show only one continent. */
  map?: { highlight?: string; pin?: [number, number]; focus?: GeoContinent | null };
  /** Guess the Country clue list (strings, or '#outline' / '#flag' for a picture clue). */
  clues?: string[];
  twist?: GeoTwist;
}

export interface GeoQuestion {
  /** The question line. */
  ask: string;
  /** Small label above it ("Capital city", "Europe"). */
  label: string;
  show: GeoShow;
  input: GeoInput;
  options?: GeoOption[];
  /** choice: option index; text/map: country code; multi: codes; pairs: codes. */
  answer: number | string | string[];
  /** For typed answers: what kind of name is typed. */
  textKind?: GeoTextKind;
  /** The answer in words, for the result line. */
  answerText: string;
  /** Learning note shown after answering. */
  explain: string;
  /** The country the question is about (no country is asked twice in one game). */
  subject: string;
}

export interface GeoAnswerLog {
  ok: boolean;
  /** What was answered, in words ("Timed out" when the clock ran out). */
  given: string;
  ms: number;
  points: number;
  clues?: number;
}

export interface GeoState {
  game: GeoGameId;
  variant: string;
  d: Difficulty;
  qs: GeoQuestion[];
  i: number;
  /** When the current question started (ms of play). */
  qStart: number;
  correct: number;
  right: number;
  wrong: number;
  score: number;
  streak: number;
  bestStreak: number;
  lives: number | null;
  /** Clues shown on the current question (Guess the Country). */
  clues: number;
  /** Picks made so far on a multi (map neighbours) or pairs question. */
  picks: string[];
  /** Pairs: flags already matched on this board, and mistakes on it. */
  matched: string[];
  /** Sprint: when the game ends (ms of play). */
  endT: number | null;
  hist: GeoAnswerLog[];
  /**
   * Showing the answer and its explanation; the next question (and its clock) starts with
   * `{ next: true }`. Flag Sprint and Flag Pairs never stop for this.
   */
  review: boolean;
  /** Result of the last answer, for the feedback card. */
  last: (GeoAnswerLog & { q: number }) | null;
  over: boolean;
}

// ------------------------------------------------------------------------------------ games

export const GEO_GAME_IDS = [
  'brain-geo-country',
  'brain-geo-map',
  'brain-geo-capital',
  'brain-geo-landmark',
  'brain-geo-outline',
  'brain-geo-currency',
  'brain-geo-language',
  'brain-geo-continent',
  'brain-geo-neighbours',
  'brain-geo-world',
  'brain-flag-guess',
  'brain-flag-match',
  'brain-flag-sprint',
  'brain-flag-pairs',
] as const;
export type GeoGameId = (typeof GEO_GAME_IDS)[number];

type Rand = () => number;
/** Every country that fits has been asked: the game is shorter. */
class NoMore extends Error {}
type Ctx = { r: Rand; L: GeoLevel; d: Difficulty; variant: string; used: Set<string> };

const ALL = GEO_COUNTRIES;
const pickOne = <T>(xs: readonly T[], r: Rand): T => xs[Math.floor(r() * xs.length)]!;
const inRegion = (c: GeoCountry, region: string) =>
  region === 'world' || region === 'all' || region === 'type' || region === 'streak'
    ? true
    : region === 'americas'
      ? c.continents[0] === 'NA' || c.continents[0] === 'SA'
      : c.continents[0] === region.toUpperCase();

/** Countries to ask about: by level tier, never one already asked; widens if too few are left. */
function subjects(ctx: Ctx, filter: (c: GeoCountry) => boolean, region = 'world'): GeoCountry[] {
  const base = ALL.filter((c) => !ctx.used.has(c.code) && inRegion(c, region) && filter(c));
  for (let tier = ctx.L.maxTier; tier <= 3; tier++) {
    const p = base.filter((c) => c.tier <= tier);
    if (p.length >= 4 || tier === 3) return p.length ? p : base;
  }
  return base;
}

function subject(ctx: Ctx, filter: (c: GeoCountry) => boolean = () => true, region = 'world') {
  const pool = subjects(ctx, filter, region);
  if (!pool.length) throw new NoMore();
  const c = pickOne(pool, ctx.r);
  ctx.used.add(c.code);
  return c;
}

function lookalikes(code: string): string[] {
  const out = new Set<string>();
  for (const g of GEO_FLAG_LOOKALIKES)
    if (g.includes(code)) for (const x of g) if (x !== code && GEO_BY_CODE[x]) out.add(x);
  return [...out];
}

/**
 * Wrong choices for a country answer: look-alike flags and same-continent countries first on the
 * close levels, any country otherwise. Never the answer, never an excluded code.
 */
function decoys(
  ctx: Ctx,
  answer: GeoCountry,
  k: number,
  opts: { flags?: boolean; exclude?: Set<string>; ok?: (c: GeoCountry) => boolean } = {},
): GeoCountry[] {
  const ok = (c: GeoCountry) =>
    c.code !== answer.code && !opts.exclude?.has(c.code) && (opts.ok?.(c) ?? true);
  const out: GeoCountry[] = [];
  const add = (xs: GeoCountry[]) => {
    for (const c of shuffle(xs, ctx.r))
      if (out.length < k && ok(c) && !out.includes(c)) out.push(c);
  };
  if (ctx.L.close) {
    if (opts.flags) add(lookalikes(answer.code).map((x) => GEO_BY_CODE[x]!));
    add(ALL.filter((c) => c.continents[0] === answer.continents[0]));
  } else if (ctx.d === 'medium') {
    add(ALL.filter((c) => c.continents[0] === answer.continents[0]).slice(0, Math.ceil(k / 2)));
  }
  add(ALL.filter((c) => c.tier <= Math.max(ctx.L.maxTier, 2)));
  add([...ALL]);
  return out.slice(0, k);
}

/** A multiple-choice question whose answer is a country (shown by name, or by flag). */
function countryChoice(
  ctx: Ctx,
  c: GeoCountry,
  base: Omit<GeoQuestion, 'input' | 'options' | 'answer' | 'answerText' | 'subject'>,
  o: {
    flags?: boolean;
    asFlags?: boolean;
    exclude?: Set<string>;
    ok?: (c: GeoCountry) => boolean;
    text?: boolean;
  } = {},
): GeoQuestion {
  if (o.text && ctx.L.typed)
    return {
      ...base,
      input: 'text',
      textKind: 'country',
      answer: c.code,
      answerText: c.name,
      subject: c.code,
    };
  const list = shuffle([c, ...decoys(ctx, c, ctx.L.opts - 1, o)], ctx.r);
  return {
    ...base,
    input: 'choice',
    options: list.map((x) => (o.asFlags ? { label: x.name, flag: x.code } : { label: x.name })),
    answer: list.indexOf(c),
    answerText: c.name,
    subject: c.code,
  };
}

/** A multiple-choice question over plain words (capitals, currencies, languages, continents). */
function wordChoice(
  ctx: Ctx,
  right: string,
  wrongs: string[],
  base: Omit<GeoQuestion, 'input' | 'options' | 'answer' | 'answerText'>,
  k = ctx.L.opts,
): GeoQuestion {
  const seen = new Set([right]);
  const ws: string[] = [];
  for (const w of shuffle(wrongs, ctx.r))
    if (!seen.has(w) && ws.length < k - 1) (seen.add(w), ws.push(w));
  const list = shuffle([right, ...ws], ctx.r);
  return {
    ...base,
    input: 'choice',
    options: list.map((label) => ({ label })),
    answer: list.indexOf(right),
    answerText: right,
  };
}

const capitalExplain = (c: GeoCountry) =>
  `${c.capital} is the capital of ${c.name}.${c.capitalNote ? ` ${c.capitalNote}` : ''}`;

const twistFlag = (ctx: Ctx): GeoTwist | undefined =>
  ctx.L.twist ? { crop: Math.floor(ctx.r() * 4) as 0 | 1 | 2 | 3, gray: ctx.r() < 0.5 } : undefined;
const twistOutline = (ctx: Ctx): GeoTwist | undefined =>
  ctx.L.twist ? { rotate: 60 + Math.floor(ctx.r() * 5) * 45 } : undefined;

// One maker per game (and variant). Each returns one question, or null when nothing fits.
type Maker = (ctx: Ctx) => GeoQuestion | null;

const regionLabel = (v: string) =>
  v === 'world' || v === 'type' || v === 'streak'
    ? 'Whole world'
    : v === 'americas'
      ? 'The Americas'
      : (GEO_CONTINENT_NAMES[v.toUpperCase() as GeoContinent] ?? v);

function countryClues(c: GeoCountry): string[] {
  const clues: string[] = [];
  clues.push(`Population: ${popText(c.pop)}.`);
  clues.push(
    `Official language${c.languages.length > 1 ? 's' : ''}: ${listText(c.languages.slice(0, 4))}${c.languages.length > 4 ? ' and more' : ''}.`,
  );
  clues.push(`Currency: ${currencyFor(c)}.`);
  clues.push(
    c.landlocked
      ? `It is landlocked and borders ${c.neighbours.length} countries.`
      : c.neighbours.length
        ? `It has a coastline and borders ${c.neighbours.length} ${c.neighbours.length === 1 ? 'country' : 'countries'}.`
        : 'It has no land border with another country.',
  );
  clues.push(`Continent: ${listText(c.continents.map((x) => GEO_CONTINENT_NAMES[x]))}.`);
  if (GEO_FACTS[c.code]) clues.push(GEO_FACTS[c.code]!);
  clues.push('#outline');
  if (!c.capitalDisputed) clues.push(`Its capital is ${c.capital}.`);
  clues.push('#flag');
  return clues;
}

const MAKERS: Record<string, Maker> = {
  'brain-geo-country': (ctx) => {
    const c = subject(ctx);
    const typed = ctx.variant === 'type' ? { ...ctx, L: { ...ctx.L, typed: true } } : ctx;
    return countryChoice(
      typed,
      c,
      {
        ask: 'Which country is this?',
        label: 'Guess the country',
        show: { clues: countryClues(c) },
        explain: `${c.name}: capital ${c.capital}, ${GEO_CONTINENT_NAMES[c.continents[0]!]}.`,
      },
      { text: true },
    );
  },

  'brain-geo-capital': (ctx) => {
    const v = ctx.variant;
    const c = subject(ctx, (x) => !x.capitalDisputed);
    if (v === 'to-country') {
      return countryChoice(
        ctx,
        c,
        {
          ask: `${c.capital} is the capital of which country?`,
          label: 'Capital → country',
          show: {},
          explain: capitalExplain(c),
        },
        { text: true, ok: (x) => !(c.capitalAlts ?? []).includes(x.capital) },
      );
    }
    const base = {
      ask: `What is the capital of ${c.name}?`,
      label: 'Country → capital',
      show: { flag: c.code },
      explain: capitalExplain(c),
      subject: c.code,
    };
    if (ctx.L.typed)
      return { ...base, input: 'text', textKind: 'capital', answer: c.code, answerText: c.capital };
    const near = decoys(ctx, c, 12)
      .filter((x) => !x.capitalDisputed)
      .map((x) => x.capital);
    return wordChoice(
      ctx,
      c.capital,
      near.filter((x) => !(c.capitalAlts ?? []).includes(x)),
      base,
    );
  },

  'brain-geo-outline': (ctx) => {
    const c = subject(ctx, (x) => !GEO_TINY.includes(x.code));
    return countryChoice(
      ctx,
      c,
      {
        ask: 'Which country has this shape?',
        label: 'Country outline',
        show: { outline: c.code, twist: twistOutline(ctx) },
        explain: `That outline is ${c.name}${c.neighbours.length ? `, which borders ${listText(namesOf(c.neighbours).slice(0, 4))}${c.neighbours.length > 4 ? ' and more' : ''}` : ''}.`,
      },
      { text: true },
    );
  },

  'brain-geo-landmark': (ctx) => {
    const free = GEO_LANDMARKS.filter(
      (l) => !ctx.used.has(`lm:${l.id}`) && (ctx.d !== 'beginner' || l.tier === 1),
    );
    if (!free.length) return null;
    const lm = pickOne(free, ctx.r);
    ctx.used.add(`lm:${lm.id}`);
    const c = GEO_BY_CODE[lm.country]!;
    if (ctx.variant === 'name') {
      return wordChoice(
        ctx,
        lm.name,
        GEO_LANDMARKS.filter((x) => x.id !== lm.id).map((x) => x.name),
        {
          ask: 'What is this landmark called?',
          label: 'Name the landmark',
          show: { landmark: lm.id },
          explain: `${lm.name}, ${lm.place}, ${c.name}. ${lm.fact}`,
          subject: lm.id,
        },
      );
    }
    const q = countryChoice(
      ctx,
      c,
      {
        ask: 'In which country is this landmark?',
        label: 'Landmark finder',
        show: { landmark: lm.id },
        explain: `${lm.name}, ${lm.place}, ${c.name}. ${lm.fact}`,
      },
      { text: true },
    );
    return { ...q, subject: lm.id };
  },

  'brain-geo-currency': (ctx) => {
    if (ctx.variant === 'to-country') {
      // Only currencies one country uses (or the Euro/US Dollar, asked as "which of these uses").
      const c = subject(ctx, (x) => x.code !== 'ZW');
      const cur = c.currencies[0]!;
      const users = new Set(currencyUsers[cur]);
      const label = geoCurrencyLabel(cur);
      return countryChoice(
        ctx,
        c,
        {
          ask:
            users.size > 1
              ? `Which of these countries uses the ${label}?`
              : `Which country's currency is the ${label} (${cur})?`,
          label: 'Currency → country',
          show: {},
          explain: `${c.name} uses the ${GEO_CURRENCY_NAMES[cur]} (${cur}).${users.size > 1 ? ` ${users.size} of the countries here use it.` : ''}`,
        },
        { exclude: users, ok: (x) => !x.currencies.includes(cur) },
      );
    }
    const c = subject(ctx, (x) => x.code !== 'ZW');
    const right = currencyFor(c);
    const mine = new Set([right, ...c.currencies.map(geoCurrencyLabel)]);
    const wrong = Object.keys(GEO_CURRENCY_NAMES)
      .map(geoCurrencyLabel)
      .filter((x) => !mine.has(x));
    const near = decoys(ctx, c, 10)
      .map((x) => geoCurrencyLabel(x.currencies[0]!))
      .filter((x) => !mine.has(x));
    return wordChoice(ctx, right, [...near, ...shuffle(wrong, ctx.r)], {
      ask: `What currency does ${c.name} use?`,
      label: 'Country → currency',
      show: { flag: c.code },
      explain: `${c.name} uses the ${listText(c.currencies.map((k) => `${GEO_CURRENCY_NAMES[k]} (${k})`))}.`,
      subject: c.code,
    });
  },

  'brain-geo-language': (ctx) => {
    if (ctx.variant === 'to-language') {
      const c = subject(ctx);
      const right = c.languages[0]!;
      const mine = new Set(c.languages);
      const near = decoys(ctx, c, 12)
        .flatMap((x) => x.languages)
        .filter((x) => !mine.has(x));
      const all = [...new Set(ALL.flatMap((x) => x.languages))].filter((x) => !mine.has(x));
      return wordChoice(ctx, right, [...near, ...shuffle(all, ctx.r)], {
        ask: `Which of these is an official language of ${c.name}?`,
        label: 'Country → language',
        show: { flag: c.code },
        explain: `${c.name}'s official language${c.languages.length > 1 ? 's are' : ' is'} ${listText(c.languages)}.`,
        subject: c.code,
      });
    }
    const c = subject(ctx);
    const lang = pickOne(c.languages.slice(0, 2), ctx.r);
    const speakers = new Set(ALL.filter((x) => x.languages.includes(lang)).map((x) => x.code));
    return countryChoice(
      ctx,
      c,
      {
        ask: `In which of these countries is ${lang} an official language?`,
        label: 'Language → country',
        show: {},
        explain: `${lang} is official in ${c.name}${speakers.size > 1 ? ` and ${speakers.size - 1} other ${speakers.size === 2 ? 'country' : 'countries'}` : ''}. ${c.name}: ${listText(c.languages)}.`,
      },
      { exclude: speakers },
    );
  },

  'brain-geo-continent': (ctx) => {
    const c = subject(ctx, (x) => x.continents.length === 1);
    const right = GEO_CONTINENT_NAMES[c.continents[0]!];
    const showFlag = difficultyRank(ctx.d) >= 3;
    return wordChoice(
      ctx,
      right,
      Object.values(GEO_CONTINENT_NAMES),
      {
        ask: showFlag
          ? 'This flag belongs to a country on which continent?'
          : `Which continent is ${c.name} in?`,
        label: 'Continent challenge',
        show: showFlag
          ? { flag: c.code, twist: twistFlag(ctx) }
          : { map: ctx.d === 'beginner' ? { highlight: c.code } : undefined },
        explain: `${c.name} is in ${right}.`,
        subject: c.code,
      },
      6,
    );
  },

  'brain-geo-neighbours': (ctx) => {
    const not = ctx.variant === 'not';
    const c = subject(ctx, (x) => x.neighbours.length >= (not ? ctx.L.opts - 1 : 1));
    if (!c.neighbours.length) return null;
    const nb = new Set(c.neighbours);
    if (not) {
      const odd =
        decoys(ctx, c, 1, { exclude: nb, ok: (x) => x.continents[0] === c.continents[0] })[0] ??
        decoys(ctx, c, 1, { exclude: nb })[0]!;
      const shown = shuffle([...nb], ctx.r)
        .slice(0, ctx.L.opts - 1)
        .map((x) => GEO_BY_CODE[x]!);
      const list = shuffle([odd, ...shown], ctx.r);
      return {
        ask: `Which of these does NOT border ${c.name}?`,
        label: 'Neighbours challenge',
        show: { map: { highlight: c.code, focus: c.continents[0] } },
        input: 'choice',
        options: list.map((x) => ({ label: x.name })),
        answer: list.indexOf(odd),
        answerText: odd.name,
        explain: `${c.name} borders ${listText(namesOf(c.neighbours))}. ${odd.name} doesn't.`,
        subject: c.code,
      };
    }
    const right = GEO_BY_CODE[pickOne(c.neighbours, ctx.r)]!;
    const q = countryChoice(
      ctx,
      right,
      {
        ask: `Which of these countries borders ${c.name}?`,
        label: 'Neighbours challenge',
        show: { map: { highlight: c.code, focus: c.continents[0] } },
        explain: `${c.name} borders ${listText(namesOf(c.neighbours))}.`,
      },
      {
        exclude: new Set([...nb, c.code]),
        ok: (x) => x.continents[0] === c.continents[0] || !ctx.L.close,
      },
    );
    return { ...q, subject: c.code };
  },

  'brain-geo-map': (ctx) => {
    const v = ctx.variant;
    const noBorders = ctx.L.twist;
    if (v === 'ocean') {
      const left = GEO_OCEANS.flatMap((o) =>
        o.points.map((p, i) => ({ o, p, key: `oc:${o.id}:${i}` })),
      ).filter((x) => !ctx.used.has(x.key));
      if (!left.length) return null;
      const x = pickOne(left, ctx.r);
      ctx.used.add(x.key);
      return wordChoice(
        ctx,
        x.o.name,
        GEO_OCEANS.map((o) => o.name),
        {
          ask: 'Which ocean is the pin in?',
          label: 'Oceans',
          show: { map: { pin: [x.p[0], x.p[1]] }, twist: noBorders ? { noBorders } : undefined },
          explain: `The pin is in the ${x.o.name}.`,
          subject: x.key,
        },
        5,
      );
    }
    if (v === 'continent') {
      const c = subject(ctx, (x) => x.continents.length === 1);
      const right = GEO_CONTINENT_NAMES[c.continents[0]!];
      return wordChoice(
        ctx,
        right,
        Object.values(GEO_CONTINENT_NAMES),
        {
          ask: 'Which continent is the highlighted country in?',
          label: 'Continents',
          show: { map: { highlight: c.code }, twist: noBorders ? { noBorders } : undefined },
          explain: `That is ${c.name}, in ${right}.`,
          subject: c.code,
        },
        6,
      );
    }
    if (v === 'neighbours') {
      const c = subject(ctx, (x) => x.neighbours.length >= 2 && x.neighbours.length <= 8);
      return {
        ask: `Select every country that borders ${c.name}, then press Done.`,
        label: 'Neighbours on the map',
        show: {
          map: {
            highlight: c.code,
            focus: ctx.d === 'beginner' || ctx.d === 'easy' ? c.continents[0] : null,
          },
          twist: noBorders ? { noBorders } : undefined,
        },
        input: 'multi',
        answer: [...c.neighbours].sort(),
        answerText: listText(namesOf(c.neighbours)),
        explain: `${c.name} borders ${c.neighbours.length} countries: ${listText(namesOf(c.neighbours))}.`,
        subject: c.code,
      };
    }
    const byCapital = v === 'capital';
    const c = subject(ctx, (x) => !byCapital || !x.capitalDisputed);
    return {
      ask: byCapital
        ? `Tap the country whose capital is ${c.capital}.`
        : `Find ${c.name} on the map.`,
      label: byCapital ? 'Capitals on the map' : 'Find the country',
      show: {
        map: { focus: ctx.d === 'beginner' ? c.continents[0] : null },
        twist: noBorders ? { noBorders } : undefined,
      },
      input: 'map',
      answer: c.code,
      answerText: c.name,
      explain: byCapital
        ? capitalExplain(c)
        : `${c.name} is in ${GEO_CONTINENT_NAMES[c.continents[0]!]}${c.neighbours.length ? `, next to ${listText(namesOf(c.neighbours).slice(0, 3))}` : ''}.`,
      subject: c.code,
    };
  },

  'brain-geo-world': (ctx) => {
    const kinds = [
      'capital',
      'currency',
      'language',
      'continent',
      'neighbour',
      'population',
      'landlocked',
      'fact',
      'flag',
    ];
    for (let k = 0; k < 6; k++) {
      const kind = pickOne(kinds, ctx.r);
      const q = worldQuestion(ctx, kind);
      if (q) return q;
    }
    return MAKERS['brain-flag-guess']!(ctx);
  },

  'brain-flag-guess': (ctx) => {
    const c = subject(ctx, () => true, ctx.variant);
    return countryChoice(
      ctx.variant === 'type' ? { ...ctx, L: { ...ctx.L, typed: true } } : ctx,
      c,
      {
        ask: 'Which country does this flag belong to?',
        label: regionLabel(ctx.variant),
        show: { flag: c.code, twist: twistFlag(ctx) },
        explain: `That is the flag of ${c.name}.${
          lookalikes(c.code).length
            ? ` Easy to mix up with ${listText(
                lookalikes(c.code)
                  .slice(0, 2)
                  .map((x) => GEO_BY_CODE[x]!.name),
              )}.`
            : ''
        }`,
      },
      { flags: true, text: true, ok: (x) => inRegion(x, ctx.variant) },
    );
  },

  'brain-flag-match': (ctx) => {
    const c = subject(ctx, () => true, ctx.variant);
    return countryChoice(
      ctx,
      c,
      {
        ask: `Which is the flag of ${c.name}?`,
        label: regionLabel(ctx.variant),
        show: {},
        explain: `That is the flag of ${c.name}.`,
      },
      {
        flags: true,
        asFlags: true,
        ok: (x) => inRegion(x, ctx.variant) || ctx.variant === 'world',
      },
    );
  },
};
MAKERS['brain-flag-sprint'] = (ctx) => {
  const c = subject(ctx);
  return countryChoice(
    ctx,
    c,
    {
      ask: 'Whose flag?',
      label: 'Flag sprint',
      show: { flag: c.code, twist: twistFlag(ctx) },
      explain: `That is the flag of ${c.name}.`,
    },
    { flags: true },
  );
};
MAKERS['brain-flag-pairs'] = (ctx) => {
  const k = byLevel(ctx.d, 4, 5, 6, 6, 8, 8);
  const cs: GeoCountry[] = [];
  const first = subject(ctx);
  cs.push(first);
  // Hard and up: the board is full of flags that look alike.
  if (ctx.L.close)
    for (const x of shuffle(lookalikes(first.code), ctx.r))
      if (cs.length < k / 2 && !ctx.used.has(x)) (ctx.used.add(x), cs.push(GEO_BY_CODE[x]!));
  while (cs.length < k) cs.push(subject(ctx));
  const codes = cs.map((c) => c.code);
  return {
    ask: 'Match every flag to its country.',
    label: 'Flag pairs',
    show: {},
    input: 'pairs',
    answer: codes,
    answerText: listText(cs.map((c) => c.name)),
    explain: cs.map((c) => `${geoFlagEmoji(c.code)} ${c.name}`).join(' · '),
    subject: codes.join(','),
  };
};

function worldQuestion(ctx: Ctx, kind: string): GeoQuestion | null {
  const r = ctx.r;
  switch (kind) {
    case 'capital':
      return MAKERS['brain-geo-capital']!({
        ...ctx,
        variant: r() < 0.5 ? 'to-capital' : 'to-country',
        L: { ...ctx.L, typed: false },
      });
    case 'currency':
      return MAKERS['brain-geo-currency']!({ ...ctx, variant: 'to-currency' });
    case 'language':
      return MAKERS['brain-geo-language']!({ ...ctx, variant: 'to-country' });
    case 'continent':
      return MAKERS['brain-geo-continent']!({ ...ctx, d: 'easy' });
    case 'neighbour':
      return MAKERS['brain-geo-neighbours']!({ ...ctx, variant: 'borders' });
    case 'flag':
      return MAKERS['brain-flag-guess']!({
        ...ctx,
        variant: 'world',
        L: { ...ctx.L, typed: false },
      });
    case 'fact': {
      const c = subject(ctx, (x) => !!GEO_FACTS[x.code]);
      if (!GEO_FACTS[c.code]) return null;
      return countryChoice(
        { ...ctx, L: { ...ctx.L, typed: false } },
        c,
        {
          ask: `Which country is this? ${GEO_FACTS[c.code]}`,
          label: 'World knowledge',
          show: {},
          explain: `${c.name}: ${GEO_FACTS[c.code]}`,
        },
        { ok: (x) => !GEO_FACTS[x.code] || x.continents[0] !== c.continents[0] },
      );
    }
    case 'landlocked': {
      const c = subject(ctx, (x) => !!x.landlocked);
      const q = countryChoice(
        { ...ctx, L: { ...ctx.L, typed: false } },
        c,
        {
          ask: 'Which of these countries is landlocked (no coastline)?',
          label: 'World knowledge',
          show: {},
          explain: `${c.name} is one of the world's 44 landlocked countries.`,
        },
        { ok: (x) => !x.landlocked },
      );
      return q;
    }
    case 'population': {
      const a = subject(ctx, (x) => x.pop >= 1);
      const others = ALL.filter(
        (x) => x.code !== a.code && (x.pop >= a.pop * 2.5 || x.pop * 2.5 <= a.pop) && x.tier <= 2,
      );
      if (!others.length) return null;
      const b = pickOne(others, r);
      const big = a.pop > b.pop ? a : b;
      const list = shuffle([a, b], r);
      return {
        ask: 'Which of these has more people?',
        label: 'World knowledge',
        show: {},
        input: 'choice',
        options: list.map((x) => ({ label: x.name })),
        answer: list.indexOf(big),
        answerText: big.name,
        explain: `${a.name}: ${popText(a.pop)} people. ${b.name}: ${popText(b.pop)}.`,
        subject: a.code,
      };
    }
  }
  return null;
}

// ------------------------------------------------------------------------------------ rules

const SPRINT_MS = (d: Difficulty) => byLevel(d, 90_000, 75_000, 60_000, 60_000, 45_000, 40_000);
/** Flags to get right for a win in Flag Sprint. */
export const SPRINT_TARGET = (d: Difficulty) => byLevel(d, 8, 12, 15, 18, 20, 25);
const SPRINT_WRONG_MS = 3_000;

/** Flags in a row for a win in the Streak run. */
export const STREAK_TARGET = (d: Difficulty) => byLevel(d, 5, 8, 10, 12, 14, 16);
const STREAK_MAX = 60;
const isStreak = (s: { game: string; variant: string }) =>
  s.game === 'brain-flag-guess' && s.variant === 'streak';

/** Questions in one game: the level's count, fewer for boards and landmarks. */
const countFor = (game: GeoGameId, d: Difficulty) =>
  game === 'brain-flag-pairs'
    ? byLevel(d, 2, 3, 3, 4, 4, 5)
    : game === 'brain-flag-sprint'
      ? 60
      : game === 'brain-geo-landmark'
        ? Math.min(GEO_LEVELS[d].n, 12)
        : game === 'brain-geo-map' && d !== 'beginner'
          ? Math.min(GEO_LEVELS[d].n, 12)
          : GEO_LEVELS[d].n;

export function geoDeal(
  game: GeoGameId,
  variant: string,
  seed: number,
  d: Difficulty,
): GeoQuestion[] {
  const ctx: Ctx = { r: seededRandom(seed), L: GEO_LEVELS[d], d, variant, used: new Set() };
  const make = MAKERS[game]!;
  const qs: GeoQuestion[] = [];
  const n = isStreak({ game, variant }) ? STREAK_MAX : countFor(game, d);
  for (let k = 0; k < n * 3 && qs.length < n; k++) {
    let q: GeoQuestion | null;
    try {
      q = make(ctx);
    } catch (e) {
      if (e instanceof NoMore) break;
      throw e;
    }
    if (q) qs.push(q);
    else if (game === 'brain-geo-landmark' || variant === 'ocean') break;
  }
  return qs;
}

/** Points for a right answer: level, clues used, speed and streak all count. */
function pointsFor(s: GeoState, q: GeoQuestion, ms: number): number {
  const L = GEO_LEVELS[s.d];
  let base = 100;
  if (q.show.clues) base = Math.max(30, 100 - 12 * Math.max(0, s.clues - startClues(s.d)));
  const speed = L.limitMs ? Math.round(40 * Math.max(0, 1 - ms / L.limitMs)) : ms < 4_000 ? 15 : 0;
  const streak = Math.min(s.streak, 10) * 4;
  return Math.round((base + speed + streak) * L.mult);
}
const startClues = (d: Difficulty) => byLevel(d, 3, 2, 2, 1, 1, 1);

function check(
  q: GeoQuestion,
  s: GeoState,
  a: Record<string, unknown>,
): { ok: boolean; given: string } {
  const strict = s.d === 'impossible';
  if (q.input === 'choice') {
    const i = a.pick;
    if (typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= (q.options?.length ?? 0))
      fail('Pick an answer');
    return { ok: i === q.answer, given: q.options![i as number]!.label };
  }
  if (q.input === 'text') {
    const text = typeof a.text === 'string' ? a.text.slice(0, 80) : fail('Type an answer');
    if (!(text as string).trim()) fail('Type an answer');
    const code =
      q.textKind === 'capital'
        ? geoMatchCapital(text as string, strict)
        : geoMatchCountry(text as string, strict);
    return { ok: code === q.answer, given: text as string };
  }
  if (q.input === 'map') {
    const code = typeof a.map === 'string' && GEO_BY_CODE[a.map] ? a.map : fail('Tap a country');
    return { ok: code === q.answer, given: GEO_BY_CODE[code as string]!.name };
  }
  if (q.input === 'multi') {
    const want = (q.answer as string[]).join(',');
    const got = [...s.picks].sort().join(',');
    return {
      ok: want === got,
      given: s.picks.length
        ? listText(s.picks.map((x) => GEO_BY_CODE[x]?.name ?? x))
        : 'Nothing selected',
    };
  }
  return fail('Not a question you answer at once');
}

/** Ends the game. A sprint or streak run keeps only the questions it reached, so accuracy = right / answered. */
function endGame(s: GeoState): GeoState {
  s.over = true;
  if (s.endT !== null || isStreak(s)) s.qs = s.qs.slice(0, s.i);
  return s;
}

function finishQuestion(
  s: GeoState,
  t: number,
  ok: boolean,
  given: string,
  timedOut: boolean,
): GeoState {
  const q = s.qs[s.i]!;
  const L = GEO_LEVELS[s.d];
  const ms = Math.max(0, t - s.qStart);
  let points = 0;
  if (ok) {
    s.streak += 1;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    points = pointsFor(s, q, ms);
    s.correct += 1;
    s.right += 1;
  } else {
    s.streak = 0;
    s.wrong += 1;
    if (!timedOut) points = -L.penalty;
    if (s.lives !== null) s.lives = Math.max(0, s.lives - 1);
    if (s.endT !== null && !timedOut) s.endT -= SPRINT_WRONG_MS;
  }
  s.score = Math.max(0, s.score + points);
  const log: GeoAnswerLog = {
    ok,
    given: timedOut ? 'Timed out' : given,
    ms,
    points,
    ...(q.show.clues ? { clues: s.clues } : {}),
  };
  s.hist.push(log);
  s.last = { ...log, q: s.i };
  s.i += 1;
  s.qStart = t;
  s.clues = startClues(s.d);
  s.picks = [];
  s.matched = [];
  if (s.i >= s.qs.length || s.lives === 0 || (s.endT !== null && t >= s.endT)) return endGame(s);
  if (s.endT === null) s.review = true;
  return s;
}

export function geoRules(
  game: GeoGameId,
  variant: string,
): BrainRules<GeoState> & { stats(s: GeoState): GeoStats } {
  return {
    create(seed, d) {
      const L = GEO_LEVELS[d];
      return {
        game,
        variant,
        d,
        qs: geoDeal(game, variant, seed, d),
        i: 0,
        qStart: 0,
        correct: 0,
        right: 0,
        wrong: 0,
        score: 0,
        streak: 0,
        bestStreak: 0,
        lives: game === 'brain-flag-sprint' ? null : isStreak({ game, variant }) ? 1 : L.lives,
        clues: startClues(d),
        picks: [],
        matched: [],
        endT: game === 'brain-flag-sprint' ? SPRINT_MS(d) : null,
        hist: [],
        review: false,
        last: null,
        over: false,
      };
    },

    apply(s0, action) {
      if (s0.over) fail('The game is over');
      const a = (action ?? {}) as Record<string, unknown>;
      const t = tOf(a);
      const s = clone(s0);
      const q = s.qs[s.i]!;
      const L = GEO_LEVELS[s.d];
      // The sprint clock: anything after the end only ends the game.
      if (s.endT !== null && t >= s.endT) return endGame(s);
      if (s.review) {
        if (!a.next) fail('Press Next for the next question');
        s.review = false;
        s.qStart = t;
        return s;
      }
      if (a.timeout) {
        if (s.endT !== null) {
          if (t + SLACK_MS < s.endT) fail('Too early');
          return endGame(s);
        }
        if (!L.limitMs || t - s.qStart + 500 < L.limitMs) fail('Too early');
        return finishQuestion(s, t, false, '', true);
      }
      if (a.clue) {
        const max = q.show.clues?.length ?? 0;
        if (!max || s.clues >= max) fail('No more clues');
        s.clues += 1;
        return s;
      }
      if (a.toggle !== undefined) {
        if (q.input !== 'multi') fail('Not a map selection');
        const code =
          typeof a.toggle === 'string' && GEO_BY_CODE[a.toggle] ? a.toggle : fail('Tap a country');
        if (code === q.subject) fail('That is the country itself');
        s.picks = s.picks.includes(code as string)
          ? s.picks.filter((x) => x !== code)
          : [...s.picks, code as string].slice(0, 20);
        return s;
      }
      if (a.pair !== undefined) {
        if (q.input !== 'pairs') fail('Not a pairs board');
        const p = a.pair as unknown[];
        const codes = q.answer as string[];
        if (
          !Array.isArray(p) ||
          p.length !== 2 ||
          !codes.includes(p[0] as string) ||
          !codes.includes(p[1] as string)
        )
          fail('Pick a flag and a name');
        const [f, n] = p as [string, string];
        if (s.matched.includes(f) || s.matched.includes(n)) fail('Already matched');
        if (t - s.qStart < GEO_MIN_ANSWER_MS) fail('Too fast');
        if (f === n) {
          s.matched.push(f);
          const first = !s.picks.includes(f);
          if (first) {
            s.right += 1;
            s.streak += 1;
            s.bestStreak = Math.max(s.bestStreak, s.streak);
            s.score += Math.round((60 + Math.min(s.streak, 10) * 4) * L.mult);
          }
        } else {
          // A wrong match marks the flag as missed (it still has to be matched).
          if (!s.picks.includes(f)) s.picks.push(f);
          s.wrong += 1;
          s.streak = 0;
          s.score = Math.max(0, s.score - L.penalty);
          if (s.lives !== null) {
            s.lives = Math.max(0, s.lives - 1);
            if (s.lives === 0) s.over = true;
          }
        }
        if (s.matched.length === codes.length) {
          const missed = s.picks.length;
          // `correct` counts rounds (a fraction for a round with mistakes) so accuracy = correct / rounds.
          s.correct += (codes.length - missed) / codes.length;
          const log: GeoAnswerLog = {
            ok: missed === 0,
            given: missed ? `${missed} mismatched` : 'All right first time',
            ms: t - s.qStart,
            points: 0,
          };
          s.hist.push(log);
          s.last = { ...log, q: s.i };
          s.i += 1;
          s.qStart = t;
          s.picks = [];
          s.matched = [];
          if (s.i >= s.qs.length) s.over = true;
        }
        return s;
      }
      if (t - s.qStart < GEO_MIN_ANSWER_MS) fail('Too fast');
      const late = L.limitMs !== null && s.endT === null && t - s.qStart > L.limitMs + SLACK_MS;
      const { ok, given } = check(q, s, a);
      return finishQuestion(s, t, ok && !late, given, late);
    },

    status(s): SoloStatus {
      const answered = s.right + s.wrong;
      const sprint = s.endT !== null;
      const pairs = s.game === 'brain-flag-pairs';
      const total = pairs
        ? s.qs.reduce((n, q) => n + (q.answer as string[]).length, 0)
        : s.qs.length;
      const acc = s.correct / Math.max(1, s.qs.length);
      const streak = isStreak(s);
      const won =
        s.over &&
        (streak
          ? s.correct >= STREAK_TARGET(s.d)
          : sprint
            ? s.correct >= SPRINT_TARGET(s.d)
            : s.lives !== 0 && acc >= 0.6);
      return {
        done: s.over,
        won,
        score: s.score,
        summary: sprint
          ? `${s.correct} flags · ${answered ? Math.round((100 * s.correct) / answered) : 0}% right`
          : streak
            ? `${s.correct} flags in a row`
            : s.lives === 0
              ? `Out of lives · ${s.correct} right`
              : `${pairs ? s.right : s.correct} of ${pairs ? total : s.qs.length} right · ${s.score} points`,
      };
    },

    stats: geoStats,

    scene(s, t) {
      return geoScene(s, t);
    },
  };
}

export type GeoStats = {
  correct: number;
  wrong: number;
  accuracy: number;
  avgMs: number;
  bestStreak: number;
  score: number;
};

export function geoStats(s: GeoState): GeoStats {
  const answered = s.right + s.wrong;
  const ms = s.hist.filter((h) => h.given !== 'Timed out').map((h) => h.ms);
  return {
    correct: s.correct,
    wrong: s.wrong,
    accuracy: answered ? s.right / answered : 0,
    avgMs: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : 0,
    bestStreak: s.bestStreak,
    score: s.score,
  };
}

/**
 * A plain scene for apps that don't have the geography board yet: flags as emoji, choices as
 * buttons, typed answers in a box. The web and phone boards draw the real flags, maps and art.
 */
function geoScene(s: GeoState, t: number): Scene {
  const L = GEO_LEVELS[s.d];
  const stats = [
    { label: 'Score', value: String(s.score) },
    { label: 'Question', value: `${Math.min(s.i + 1, s.qs.length)}/${s.qs.length}` },
    ...(s.lives !== null ? [{ label: 'Lives', value: '❤️'.repeat(s.lives) || '0' }] : []),
  ];
  if (s.over)
    return { status: 'Finished', statusTone: 'good', stats, prompt: `${s.correct} right` };
  const q = s.qs[s.i]!;
  const lines = s.last
    ? [
        {
          text: `${s.last.ok ? '✅' : '❌'} ${s.qs[s.last.q]!.explain}`,
          tone: (s.last.ok ? 'good' : 'bad') as 'good' | 'bad',
        },
      ]
    : [];
  const clues = q.show.clues
    ?.slice(0, s.clues)
    .map((c) =>
      c === '#flag'
        ? `Flag: ${geoFlagEmoji(q.subject)}`
        : c === '#outline'
          ? '(Shape shown in the full app)'
          : c,
    );
  const buttons: SceneButton[] | undefined =
    q.input === 'choice'
      ? q.options!.map((o, i) => ({
          label: o.flag ? geoFlagEmoji(o.flag) : o.label,
          action: { pick: i },
        }))
      : undefined;
  const left = s.review
    ? null
    : s.endT !== null
      ? s.endT - t
      : L.limitMs
        ? L.limitMs - (t - s.qStart)
        : null;
  return {
    stats,
    promptLabel: q.label,
    prompt: [q.ask, ...(clues ?? [])].join('\n'),
    hero: q.show.flag ? { text: geoFlagEmoji(q.show.flag) } : undefined,
    buttons,
    buttonLayout: 'list',
    input:
      q.input === 'text'
        ? {
            placeholder: q.textKind === 'capital' ? 'Type the capital' : 'Type the country',
            key: 'text',
            maxLength: 60,
          }
        : undefined,
    controls:
      q.show.clues && s.clues < q.show.clues.length
        ? [{ label: 'Another clue', action: { clue: true }, tone: 'plain' }]
        : undefined,
    lines,
    tickMs: left !== null ? Math.max(0, left) : undefined,
    tickAction: left !== null ? { timeout: true } : undefined,
    clock: left !== null,
    status:
      q.input === 'map' || q.input === 'multi' || q.input === 'pairs'
        ? 'Open this game in the latest app to play on the map.'
        : undefined,
  };
}

// ------------------------------------------------------------------------------------ catalogue

export type GeoArena = 'geography' | 'flags';

const REGION_VARIANTS = [
  { id: 'world', title: 'Whole world', emoji: '🌍', blurb: 'Every country.' },
  { id: 'eu', title: 'Europe', emoji: '🏰', blurb: 'European countries only.' },
  { id: 'as', title: 'Asia', emoji: '🏯', blurb: 'Asian countries only.' },
  { id: 'af', title: 'Africa', emoji: '🦁', blurb: 'African countries only.' },
  {
    id: 'americas',
    title: 'The Americas',
    emoji: '🗽',
    blurb: 'North, Central and South America and the Caribbean.',
  },
  {
    id: 'na',
    title: 'North America',
    emoji: '🍁',
    blurb: 'With Central America and the Caribbean.',
  },
  { id: 'sa', title: 'South America', emoji: '🦙', blurb: 'From Colombia to Argentina.' },
  { id: 'oc', title: 'Oceania', emoji: '🏝️', blurb: 'Australia and the Pacific islands.' },
] as const;

export interface GeoGameInfo {
  id: GeoGameId;
  arena: GeoArena;
  title: string;
  emoji: string;
  blurb: string;
  colors: [string, string];
  minutes: string;
  howTo: string[];
  tags: string[];
  skills: string[];
  variants?: readonly { id: string; title: string; emoji: string; blurb: string }[];
  featured?: boolean;
  daily?: boolean;
}

const LEVEL_HOWTO =
  'Levels: Beginner has famous countries and three choices; Hard picks look-alike answers; Expert and Impossible make you type, give you lives, and Impossible adds a twist.';

export const GEO_GAMES: readonly GeoGameInfo[] = [
  {
    id: 'brain-geo-country',
    arena: 'geography',
    title: 'Guess the Country',
    emoji: '🕵️',
    colors: ['#0F766E', '#0EA5E9'],
    minutes: '5',
    featured: true,
    daily: true,
    blurb: 'Clue by clue — population, languages, currency, shape, flag — name the country.',
    howTo: [
      'Read the clues. Ask for another clue when you need it, but each extra clue costs points.',
      'Choose the country, or type it in the Type it way to play.',
      LEVEL_HOWTO,
    ],
    tags: ['country', 'guess', 'clues', 'geography'],
    skills: ['Geography', 'Deduction'],
    variants: [
      { id: 'choose', title: 'Choose', emoji: '🔘', blurb: 'Pick from the choices.' },
      { id: 'type', title: 'Type it', emoji: '⌨️', blurb: 'Type the country name.' },
    ],
  },
  {
    id: 'brain-geo-map',
    arena: 'geography',
    title: 'World Map Explorer',
    emoji: '🗺️',
    colors: ['#1D4ED8', '#059669'],
    minutes: '5',
    featured: true,
    blurb: 'Find countries, capitals, neighbours, continents and oceans on a real world map.',
    howTo: [
      'Drag to move the map, scroll or pinch (or use + and −) to zoom.',
      'Tap the country the question asks for. Tiny countries have a dot you can tap.',
      'Neighbours: select every bordering country, then press Done.',
      'Impossible hides the borders.',
    ],
    tags: ['map', 'world', 'find', 'locate', 'neighbours', 'oceans', 'continents'],
    skills: ['Map reading', 'Spatial sense'],
    variants: [
      { id: 'find', title: 'Find the country', emoji: '📍', blurb: 'Tap the country named.' },
      {
        id: 'capital',
        title: 'Capitals',
        emoji: '🏛️',
        blurb: 'Tap the country of a capital city.',
      },
      {
        id: 'neighbours',
        title: 'Neighbours',
        emoji: '🤝',
        blurb: 'Select every bordering country.',
      },
      { id: 'continent', title: 'Continents', emoji: '🌐', blurb: 'Which continent is it in?' },
      { id: 'ocean', title: 'Oceans', emoji: '🌊', blurb: 'Which ocean is the pin in?' },
    ],
  },
  {
    id: 'brain-geo-capital',
    arena: 'geography',
    title: 'Capital City Challenge',
    emoji: '🏛️',
    colors: ['#7C3AED', '#DB2777'],
    minutes: '4',
    daily: true,
    blurb: 'Country to capital or capital to country — against the clock from Medium.',
    howTo: [
      'Pick (or from Expert, type) the right answer before the clock runs out.',
      'Where a country has more than one capital, the note after the answer explains it.',
      LEVEL_HOWTO,
    ],
    tags: ['capital', 'city', 'cities'],
    skills: ['Capitals', 'Recall'],
    variants: [
      { id: 'to-capital', title: 'Country → capital', emoji: '➡️', blurb: 'Name the capital.' },
      { id: 'to-country', title: 'Capital → country', emoji: '⬅️', blurb: 'Name the country.' },
    ],
  },
  {
    id: 'brain-geo-landmark',
    arena: 'geography',
    title: 'Landmark Finder',
    emoji: '🗼',
    colors: ['#B45309', '#DC2626'],
    minutes: '4',
    blurb: 'Famous monuments and natural wonders, drawn for SampConnect — where are they?',
    howTo: [
      'Look at the picture and choose the country it is in, or name the landmark.',
      'Each answer tells you a fact about the place.',
    ],
    tags: ['landmark', 'monument', 'wonder', 'travel'],
    skills: ['Landmarks', 'Culture'],
    variants: [
      { id: 'country', title: 'Which country?', emoji: '🌍', blurb: 'Choose the country.' },
      { id: 'name', title: 'Name it', emoji: '🏷️', blurb: 'Choose the landmark’s name.' },
    ],
  },
  {
    id: 'brain-geo-outline',
    arena: 'geography',
    title: 'Country Outline',
    emoji: '✏️',
    colors: ['#334155', '#0EA5E9'],
    minutes: '4',
    blurb: 'Just the shape. Can you tell Chile from Norway? Impossible turns it round.',
    howTo: [
      'Name the country from its outline.',
      'Islands far away (overseas territories) are left out of the shape.',
      LEVEL_HOWTO,
    ],
    tags: ['outline', 'shape', 'silhouette'],
    skills: ['Shapes', 'Visual memory'],
  },
  {
    id: 'brain-geo-currency',
    arena: 'geography',
    title: 'Currency Finder',
    emoji: '💱',
    colors: ['#15803D', '#CA8A04'],
    minutes: '3',
    blurb: 'Yen, Rand, Zloty, Baht — match money to countries.',
    howTo: [
      'Choose the currency a country uses, or the country that uses a currency.',
      'Currencies one country uses are shown without the country’s name so it isn’t given away.',
    ],
    tags: ['currency', 'money'],
    skills: ['World knowledge'],
    variants: [
      { id: 'to-currency', title: 'Country → currency', emoji: '💵', blurb: 'Name the currency.' },
      { id: 'to-country', title: 'Currency → country', emoji: '🏦', blurb: 'Name the country.' },
    ],
  },
  {
    id: 'brain-geo-language',
    arena: 'geography',
    title: 'Language Finder',
    emoji: '🗣️',
    colors: ['#9333EA', '#0891B2'],
    minutes: '3',
    blurb: 'Where is Swahili official? Which language does Brazil speak?',
    howTo: [
      'Choose the country where a language is official, or an official language of a country.',
    ],
    tags: ['language', 'languages'],
    skills: ['Languages', 'World knowledge'],
    variants: [
      { id: 'to-country', title: 'Language → country', emoji: '🌍', blurb: 'Where is it spoken?' },
      { id: 'to-language', title: 'Country → language', emoji: '💬', blurb: 'What do they speak?' },
    ],
  },
  {
    id: 'brain-geo-continent',
    arena: 'geography',
    title: 'Continent Challenge',
    emoji: '🌐',
    colors: ['#0369A1', '#16A34A'],
    minutes: '3',
    blurb: 'Six continents, 195 countries. From Hard you only get the flag.',
    howTo: [
      'Choose the continent the country is in.',
      'Countries on two continents (Russia, Türkiye, Egypt…) are left out.',
      'Hard and up show only the flag; Impossible shows only part of it.',
    ],
    tags: ['continent'],
    skills: ['Continents'],
  },
  {
    id: 'brain-geo-neighbours',
    arena: 'geography',
    title: 'Neighbours Challenge',
    emoji: '🤝',
    colors: ['#EA580C', '#0D9488'],
    minutes: '4',
    blurb: 'Who shares a land border with whom?',
    howTo: [
      'Choose the country that borders the highlighted one — or, in Odd one out, the one that doesn’t.',
      'Only land borders count.',
    ],
    tags: ['neighbours', 'borders'],
    skills: ['Map reading', 'Spatial sense'],
    variants: [
      { id: 'borders', title: 'Who borders it?', emoji: '🧭', blurb: 'Find a neighbour.' },
      { id: 'not', title: 'Odd one out', emoji: '🚫', blurb: 'Which one doesn’t border it?' },
    ],
  },
  {
    id: 'brain-geo-world',
    arena: 'geography',
    title: 'World Knowledge',
    emoji: '🌏',
    colors: ['#4F46E5', '#0EA5E9'],
    minutes: '5',
    daily: true,
    blurb: 'A mix of everything: capitals, money, languages, people, borders and flags.',
    howTo: [
      'Every question is a different kind.',
      'Population questions only compare countries where one has at least twice the people.',
    ],
    tags: ['mixed', 'world', 'knowledge', 'trivia'],
    skills: ['World knowledge'],
  },
  {
    id: 'brain-flag-guess',
    arena: 'flags',
    title: 'Guess the Flag',
    emoji: '🏳️',
    colors: ['#DC2626', '#2563EB'],
    minutes: '4',
    featured: true,
    daily: true,
    blurb: 'Every country’s flag, from the famous to the fiendish. Play the world or one region.',
    howTo: [
      'Choose (from Expert, type) the country the flag belongs to.',
      'Hard and up put look-alike flags side by side.',
      'Impossible shows only a corner of the flag, sometimes in grey.',
    ],
    tags: ['flag', 'flags', 'guess'],
    skills: ['Flags', 'Visual recognition'],
    variants: [
      ...REGION_VARIANTS,
      { id: 'type', title: 'Type the name', emoji: '⌨️', blurb: 'No choices, on every level.' },
      {
        id: 'streak',
        title: 'Streak run',
        emoji: '🔥',
        blurb: 'One mistake ends it. How far can you go?',
      },
    ],
  },
  {
    id: 'brain-flag-match',
    arena: 'flags',
    title: 'Find the Flag',
    emoji: '🎌',
    colors: ['#0EA5E9', '#F59E0B'],
    minutes: '4',
    blurb: 'We name the country, you find its flag among look-alikes.',
    howTo: ['Tap the right flag for the country named.', 'Hard and up use flags that look alike.'],
    tags: ['flag', 'match'],
    skills: ['Flags', 'Visual recognition'],
    variants: REGION_VARIANTS,
  },
  {
    id: 'brain-flag-sprint',
    arena: 'flags',
    title: 'Flag Sprint',
    emoji: '⚡',
    colors: ['#F97316', '#E11D48'],
    minutes: '1',
    blurb: 'As many flags as you can before the clock runs out. Wrong answers cost 3 seconds.',
    howTo: [
      'Answer as fast as you can. The clock is for the whole game.',
      'A wrong answer takes 3 seconds off the clock.',
      'Reach the level’s target to win.',
    ],
    tags: ['flag', 'speed', 'timed', 'sprint'],
    skills: ['Flags', 'Speed'],
  },
  {
    id: 'brain-flag-pairs',
    arena: 'flags',
    title: 'Flag Pairs',
    emoji: '🧷',
    colors: ['#16A34A', '#7C3AED'],
    minutes: '4',
    blurb: 'A board of flags and a board of names — match them all.',
    howTo: [
      'Tap a flag, then the country it belongs to.',
      'A wrong match is a mistake; you still have to match that flag.',
      'Hard and up fill the board with look-alike flags.',
    ],
    tags: ['flag', 'pairs', 'match', 'memory'],
    skills: ['Flags', 'Matching'],
  },
];

/** Rules by id; a game with ways to play is `<id>/<variant>` (the first variant without one). */
export const GEO_BRAIN_RULES: Readonly<Record<string, BrainRules>> = (() => {
  const out: Record<string, BrainRules> = {};
  for (const g of GEO_GAMES) {
    const vs = g.variants?.map((v) => v.id) ?? ['world'];
    out[g.id] = geoRules(g.id, vs[0]!);
    for (const v of vs) out[`${g.id}/${v}`] = geoRules(g.id, v);
  }
  return out;
})();

export const GEO_GAME_BY_ID: Readonly<Record<string, GeoGameInfo>> = Object.fromEntries(
  GEO_GAMES.map((g) => [g.id, g]),
);

/** The Geography and Flags games as arena games (brain-registry.ts). */
export const GEO_BRAIN_GAMES: BrainGame[] = GEO_GAMES.map((g) => ({
  id: g.id,
  title: g.title,
  emoji: g.emoji,
  blurb: g.blurb,
  category: g.arena === 'flags' || g.id === 'brain-geo-world' ? 'trivia' : 'brain',
  arena: g.arena,
  ...(g.id === 'brain-geo-world' ? { also: ['knowledge' as const, 'flags' as const] } : {}),
  skills: g.skills,
  modes: ['solo'],
  players: { min: 1, max: 1 },
  minutes: g.minutes,
  difficulty: true,
  colors: g.colors,
  howTo: g.howTo,
  tags: g.tags,
  solo: g.id,
  ...(g.variants ? { variants: g.variants } : {}),
  resumable: false,
  ...(g.featured ? { featured: true } : {}),
  ...(g.daily ? { daily: true } : {}),
  addedAt: '2026-12-18',
}));
