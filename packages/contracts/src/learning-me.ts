import { z } from 'zod';
import { LEARN_MODULES, LEARN_SUBJECTS, isLearnSubject, type LearnSubjectId } from './learning.js';
import { SOLAR_QUIZZES, solarQuestion } from './learning-solar-quiz.js';

/**
 * What the Learning Hub keeps for one person (docs/learning-hub.md → Yours): saved things, what
 * they looked at, quiz results, paths and badges. Only that person reads it; everything counted
 * here comes from rounds the server marked itself.
 */

// ─── quizzes ────────────────────────────────────────────────────────────────

const CLASSIC = {
  mixed: { label: 'A bit of everything', text: 'Ten questions from every subject' },
  flags: { label: 'Flags', text: 'Whose flag is this?' },
  capitals: { label: 'Capitals', text: 'Which city is the capital?' },
  shapes: { label: 'Country shapes', text: 'Name the country from its outline' },
  money: { label: 'Currencies', text: 'Who pays with what?' },
  languages: { label: 'Languages', text: 'Where is it an official language?' },
  heritage: { label: 'Landmarks', text: 'In which country is it?' },
  food: { label: 'Food', text: 'Where does this dish come from?' },
  history: { label: 'Which came first?', text: 'Put inventions and discoveries in time' },
  makers: { label: 'Inventors', text: 'Who is it credited to?' },
  science: { label: 'Elements and planets', text: 'Symbols, numbers and worlds' },
  ...SOLAR_QUIZZES,
} as const;
/** The quizzes that make new questions each time and have four levels. */
export const LEARN_CLASSIC_QUIZZES = Object.keys(CLASSIC) as (keyof typeof CLASSIC)[];
export type LearnQuizId = keyof typeof CLASSIC | LearnSubjectId | 'weekly';
export const LEARN_QUIZZES = {
  ...CLASSIC,
  /** One question from each subject, the same for everybody, once a week. */
  weekly: { label: 'Weekly challenge', text: 'One question from each of the 18 subjects' },
  ...Object.fromEntries(LEARN_SUBJECTS.map((s) => [s.id, { label: s.label, text: s.text }])),
} as Record<LearnQuizId, { label: string; text: string }>;
export const LEARN_QUIZ_IDS = Object.keys(LEARN_QUIZZES) as LearnQuizId[];
export const LEARN_LEVELS = {
  beginner: { label: 'Beginner', points: 1 },
  intermediate: { label: 'Intermediate', points: 2 },
  advanced: { label: 'Advanced', points: 3 },
  expert: { label: 'Expert', points: 4 },
} as const;
export type LearnLevel = keyof typeof LEARN_LEVELS;
export const LEARN_LEVEL_IDS = Object.keys(LEARN_LEVELS) as LearnLevel[];
export const LEARN_ROUND = 10;
/** Subjects and the weekly challenge have one level. */
export const learnLevelOf = (quiz: LearnQuizId, level: LearnLevel): LearnLevel =>
  quiz === 'weekly' || isLearnSubject(quiz) ? 'intermediate' : level;
export const learnRoundSize = (quiz: LearnQuizId) =>
  quiz === 'weekly' ? LEARN_SUBJECTS.length : LEARN_ROUND;

export interface LearnQuestion {
  ask: string;
  options: string[];
  /** Shown above the question: a flag, an outline or a picture. */
  flag?: string;
  shape?: string;
  pic?: string;
  /** A body of the solar system, by its id. */
  body?: string;
}
/** With its answer: never sent to the browser before the person answered. */
export interface LearnMarkedQuestion extends LearnQuestion {
  right: number;
  /** One sentence that is true whatever was answered. */
  why: string;
}

/** What the questions are made of; built with the library (scripts/learning/build-bank.mjs). */
export interface LearnBank {
  /** code, name, capital, currency code and name, continent, people in thousands, has a shape */
  countries: [string, string, string, string, string, string, number, 0 | 1][];
  /** language name, countries where it is official */
  languages: [string, string[]][];
  /** Wikidata number, name, country; only things that belong to one country */
  heritage: [string, string, string][];
  food: [string, string, string][];
  /** Wikidata number, name, year, who */
  inventions: [string, string, number, string][];
  /** atomic number, symbol, name */
  elements: [number, string, string][];
  /** By subject: question, right answer, three wrong ones, why. */
  subjects: Record<string, [ask: string, right: string, wrong: string[], why: string][]>;
}

/** The same numbers for the same seed, on every machine. */
export function learnDice(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/** They fly another country's flag, or one that can't be told apart in a small picture. */
const SAME_FLAG = new Set('BV SJ HM UM GP MQ RE GF YT PM BL MF WF NC SH BQ'.split(' '));
const LIKE: Record<string, string> = { ID: 'MC PL', MC: 'ID PL', PL: 'ID MC', RO: 'TD MD AD', TD: 'RO MD AD', NL: 'LU', LU: 'NL', IE: 'CI', CI: 'IE', SN: 'ML', ML: 'SN GN', GN: 'ML', AU: 'NZ', NZ: 'AU', SI: 'SK RU', SK: 'SI RU', RU: 'SI SK' }; // prettier-ignore

const PLANET_ORDER = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'] as const; // prettier-ignore
/**
 * A round of questions. Harder levels draw from lesser-known places and offer closer answers.
 * Every question has one right answer: whatever would also fit is never among the choices.
 */
export function learnRound(
  bank: LearnBank,
  quiz: LearnQuizId,
  level: LearnLevel,
  seed: string,
  size: number = learnRoundSize(quiz),
): LearnMarkedQuestion[] {
  const dice = learnDice(`${seed}|${quiz}|${level}`);
  const any = <T>(l: readonly T[]) => l[Math.floor(dice() * l.length)]!;
  const step = LEARN_LEVEL_IDS.indexOf(level);
  /** The part of a list, best known first, that a level asks about. */
  const pool = <T>(l: readonly T[]) => {
    const share = [0.12, 0.3, 0.6, 1][step]!;
    return l.slice(0, Math.max(24, Math.ceil(l.length * share)));
  };
  // Names carry their "the": inside a sentence as they are, as a choice with a capital letter.
  const places = [...bank.countries].sort((a, b) => b[6] - a[6]);
  const by = new Map(places.map((c) => [c[0], c]));
  const nameOf = (code: string) => by.get(code)?.[1] ?? code;
  /** Three wrong answers, from the same continent on the harder levels. */
  const others = (c: (typeof places)[number], bad: (x: (typeof places)[number]) => boolean) => {
    const fit = places.filter((x) => x[0] !== c[0] && !bad(x));
    const near = fit.filter((x) => x[5] === c[5]);
    const from = step > 0 && near.length >= 3 ? near : pool(fit);
    const out: (typeof places)[number][] = [];
    for (let i = 0; out.length < 3 && i < 200; i++) {
      const x = any(from);
      if (!out.includes(x)) out.push(x);
    }
    return out;
  };
  const mix = (
    { ask, flag, shape, pic, body, why }: Omit<LearnMarkedQuestion, 'options' | 'right'>,
    right: string,
    wrong: string[],
  ): LearnMarkedQuestion | null => {
    const big = (t: string) => t[0]!.toUpperCase() + t.slice(1);
    const options = [...new Set([right, ...wrong.filter((w) => w && w !== right)])]
      .slice(0, 4)
      .map(big);
    if (options.length < 3) return null;
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(dice() * (i + 1));
      [options[i], options[j]] = [options[j]!, options[i]!];
    }
    const shown = { flag, shape, pic, body };
    return {
      ask,
      why,
      ...Object.fromEntries(Object.entries(shown).filter(([, v]) => v)),
      options,
      right: options.indexOf(big(right)),
    };
  };
  const names = (l: (typeof places)[number][]) => l.map((x) => x[1]);
  const ORIGIN = (list: LearnBank['heritage'], ask: (n: string) => string, why: (n: string, c: string) => string) => () => {
    const [q, name, cc] = any(pool(list));
    const c = by.get(cc);
    return c ? mix({ ask: ask(name), pic: q, why: why(name, c[1]) }, c[1], names(others(c, () => false))) : null;
  }; // prettier-ignore
  const make = {
    flags: () => {
      const c = any(pool(places.filter((x) => !SAME_FLAG.has(x[0]))));
      return mix({ ask: 'Whose flag is this?', flag: c[0], why: `This is the flag of ${c[1]}.` }, c[1], names(others(c, (x) => SAME_FLAG.has(x[0]) || (LIKE[c[0]] ?? '').includes(x[0])))); // prettier-ignore
    },
    shapes: () => {
      const c = any(pool(places.filter((x) => x[7])));
      return mix({ ask: 'Which country or territory has this shape?', shape: c[0], why: `This is ${c[1]}.` }, c[1], names(others(c, () => false))); // prettier-ignore
    },
    capitals: () => {
      const c = any(
        pool(places.filter((x) => x[2] && !x[1].includes(x[2]) && !x[2].includes(x[1]))),
      );
      return mix({ ask: `What is the capital of ${c[1]}?`, flag: c[0], why: `The capital of ${c[1]} is ${c[2]}.` }, c[2], others(c, (x) => !x[2] || x[2] === c[2]).map((x) => x[2])); // prettier-ignore
    },
    money: () => {
      const c = any(pool(places.filter((x) => x[3])));
      return mix({ ask: `Which currency is used in ${c[1]}?`, flag: c[0], why: `People in ${c[1]} pay with the ${c[4]} (${c[3]}).` }, c[4], others(c, (x) => !x[3] || x[3] === c[3]).map((x) => x[4])); // prettier-ignore
    },
    languages: () => {
      const [lang, where] = any(bank.languages);
      const c = by.get(any(where));
      return c ? mix({ ask: `In which of these is ${lang} an official language?`, why: `${lang} is official in ${where.length > 3 ? `${where.length} places, ${nameOf(c[0])} among them` : where.map(nameOf).join(', ')}.` }, c[1], names(others(c, (x) => where.includes(x[0])))) : null; // prettier-ignore
    },
    heritage: ORIGIN(bank.heritage, (n) => `In which country is ${n}?`, (n, c) => `${n} is in ${c}.`), // prettier-ignore
    food: ORIGIN(bank.food, (n) => `Which country is ${n} from?`, (n, c) => `${n}: Wikidata gives ${c} as its origin.`), // prettier-ignore
    history: () => {
      const first = any(pool(bank.inventions));
      const gap = [120, 60, 30, 12][step]!;
      const later = bank.inventions.filter((x) => x[2] - first[2] >= gap);
      if (later.length < 3) return null;
      const wrong = [any(later), any(later), any(later)];
      return mix({ ask: 'Which of these came first?', why: `${first[1]}: ${first[2]}. ${[...new Set(wrong)].map((w) => `${w[1]}: ${w[2]}`).join('. ')}.` }, first[1], wrong.map((w) => w[1])); // prettier-ignore
    },
    makers: () => {
      const x = any(pool(bank.inventions.filter((i) => i[3])));
      const wrong = Array.from({ length: 6 }, () => any(bank.inventions)[3]).filter((w) => w && w !== x[3]); // prettier-ignore
      return mix({ ask: `Who is credited with this: ${x[1]}?`, pic: x[0], why: `${x[1]} is credited to ${x[3]}, ${x[2]}.` }, x[3], wrong); // prettier-ignore
    },
    science: () => {
      if (dice() < 0.25) {
        const i = Math.floor(dice() * 7);
        return mix({ ask: `Which planet comes next after ${PLANET_ORDER[i]}, going away from the Sun?`, why: `The order is ${PLANET_ORDER.join(', ')}.` }, PLANET_ORDER[i + 1]!, [any(PLANET_ORDER), any(PLANET_ORDER), any(PLANET_ORDER), any(PLANET_ORDER)].filter((p) => p !== PLANET_ORDER[i])); // prettier-ignore
      }
      const list = bank.elements.slice(0, [20, 36, 86, 118][step]);
      const e = any(list);
      const wrong = [any(list), any(list), any(list), any(list)].filter((x) => x !== e);
      return dice() < 0.5
        ? mix({ ask: `Which element has the symbol ${e[1]}?`, why: `${e[1]} is ${e[2]}, number ${e[0]}.` }, e[2], wrong.map((x) => x[2])) // prettier-ignore
        : mix({ ask: `How many protons does an atom of ${e[2].toLowerCase()} have?`, why: `${e[2]} is element number ${e[0]}, so ${e[0]}.` }, String(e[0]), wrong.map((x) => String(x[0]))); // prettier-ignore
    },
  } as Record<Exclude<LearnQuizId, 'mixed' | 'weekly'>, () => LearnMarkedQuestion | null>;
  for (const id of Object.keys(SOLAR_QUIZZES) as (keyof typeof SOLAR_QUIZZES)[])
    make[id] = () => {
      const q = solarQuestion(id, step, dice);
      return mix(q, q.right, q.wrong);
    };
  const classic = Object.keys(make) as (keyof typeof make)[];
  for (const { id } of LEARN_SUBJECTS)
    make[id] = () => {
      const list = bank.subjects[id];
      if (!list?.length) return null;
      const [ask, right, wrong, why] = any(list);
      return mix({ ask, why }, right, wrong);
    };
  const from = (i: number): keyof typeof make =>
    quiz === 'weekly'
      ? LEARN_SUBJECTS[i % LEARN_SUBJECTS.length]!.id
      : quiz !== 'mixed'
        ? quiz
        : // Half from the 18 subjects, half from the quizzes about places and things.
          i % 2
          ? any(classic)
          : any(LEARN_SUBJECTS).id;
  const out: LearnMarkedQuestion[] = [];
  const asked = new Set<string>();
  for (let i = 0; out.length < size && i < size * 40; i++) {
    const q = make[from(out.length)]();
    const key = q && `${q.ask}${q.flag ?? ''}${q.shape ?? ''}${q.body ?? ''}${q.options[q.right]}`;
    if (!q || asked.has(key!)) continue;
    asked.add(key!);
    out.push(q);
  }
  return out;
}

// ─── what is kept ───────────────────────────────────────────────────────────

const Day = z.string().regex(/^\d{4}-\d\d-\d\d$/);
export const LEARN_SAVE_KINDS = [
  'thing',
  'country',
  'city',
  'topic',
  'fact',
  'article',
  'space',
  'ocean',
  'mountain',
  'galaxy',
  'climate',
  'subject',
  'read',
] as const;
export const LearnItemSchema = z
  .object({
    kind: z.enum(LEARN_SAVE_KINDS),
    /**
     * Wikidata number, country code, "city|country", topic or article id. `space`: a world, a place
     * or, with `mission:` and `fact:` in front, one of those. `ocean`: `place:` or `life:` and a
     * stop; `mountain`: `peak:`, `stop:` or `make:`; `galaxy` and `climate`: a thing. A fact, reading or illustration of a subject starts with the subject: `sub-ocean:light`.
     */
    id: z.string().min(1).max(120),
    name: z.string().trim().min(1).max(160),
    /** The shelf or category it is on. */
    shelf: z.string().max(40).optional(),
    cc: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
  })
  .strict();
export type LearnItem = z.infer<typeof LearnItemSchema>;
export const learnItemKey = (i: Pick<LearnItem, 'kind' | 'id'>) => `${i.kind}:${i.id}`;

export const LearnPrefsSchema = z
  .object({
    /** Categories somebody picked, for suggestions. */
    interests: z.array(z.string().max(40)).max(LEARN_MODULES.length + 20),
    /** Questions a day; 0 = no goal. */
    goal: z.number().int().min(0).max(100),
    /** Keep a list of what was opened. Off also empties it. */
    history: z.boolean(),
    /** Shown with their name on the knowledge leaderboard. Off until they say so. */
    board: z.boolean(),
  })
  .strict()
  .partial();
export type LearnPrefs = Required<z.infer<typeof LearnPrefsSchema>>;
export const DEFAULT_LEARN_PREFS: LearnPrefs = {
  interests: [],
  goal: 10,
  history: true,
  board: false,
};

export const StartLearnRoundSchema = z
  .object({
    quiz: z.enum(LEARN_QUIZ_IDS as [LearnQuizId, ...LearnQuizId[]]),
    level: z.enum(LEARN_LEVEL_IDS as [LearnLevel, ...LearnLevel[]]).default('beginner'),
    /** The daily challenge: the same questions for everybody on that date. */
    daily: z.boolean().default(false),
    /** The person's own date. */
    day: Day,
    /** A lesson's check at the end of a path's chapter. */
    path: z.string().max(40).optional(),
    lesson: z.string().max(40).optional(),
  })
  .strict();
export type StartLearnRound = z.input<typeof StartLearnRoundSchema>;
export interface LearnRoundView {
  id: string;
  quiz: LearnQuizId;
  level: LearnLevel;
  daily: boolean;
  questions: LearnQuestion[];
  /** Already answered: a challenge that was left goes on where it stopped. */
  done?: boolean[];
}
export const LearnAnswerSchema = z
  .object({ at: z.number().int().min(0).max(49), choice: z.number().int().min(0).max(3) })
  .strict();
export interface LearnMarked {
  ok: boolean;
  right: number;
  why: string;
  /** After the last question. */
  result?: { right: number; total: number; points: number; badges: string[]; lesson: boolean };
}
export interface LearnResult {
  at: string;
  quiz: LearnQuizId;
  level: LearnLevel;
  daily: boolean;
  right: number;
  total: number;
}

export interface LearnMe {
  saved: (LearnItem & { at: string })[];
  recent: (LearnItem & { at: string })[];
  prefs: LearnPrefs;
  points: number;
  /** Questions answered and right, by the person's own date; the last 60 days. */
  days: Record<string, [answered: number, right: number]>;
  streak: { now: number; best: number };
  results: LearnResult[];
  badges: { id: string; at: string }[];
  /** Lessons read, by path. */
  paths: Record<string, string[]>;
  /** Today's challenge is done. */
  dailyDone: string | null;
  /** The Monday of the last weekly challenge that was finished. */
  weeklyDone: string | null;
  /** When each journey was finished. */
  finished: Record<string, string>;
  countries: number;
}
export const EMPTY_LEARN_ME: LearnMe = {
  saved: [],
  recent: [],
  prefs: DEFAULT_LEARN_PREFS,
  points: 0,
  days: {},
  streak: { now: 0, best: 0 },
  results: [],
  badges: [],
  paths: {},
  dailyDone: null,
  weeklyDone: null,
  finished: {},
  countries: 0,
};

export const learnDayBefore = (d: string) =>
  new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
/** The Monday of a date's week. */
export function learnWeekOf(d: string): string {
  const at = Date.parse(`${d}T00:00:00Z`);
  return new Date(at - ((new Date(at).getUTCDay() + 6) % 7) * 86_400_000)
    .toISOString()
    .slice(0, 10);
}
/** Days in a row with at least one answered question, up to today or yesterday. */
export interface LearnStreakState {
  n: number;
  best: number;
  last: string | null;
}
export function learnStreakNext(s: LearnStreakState, day: string): LearnStreakState {
  // An earlier date can't add a day: somebody flew west, or a clock is wrong.
  if (s.last && day <= s.last) return s;
  const n = s.last === learnDayBefore(day) ? s.n + 1 : 1;
  return { n, best: Math.max(n, s.best), last: day };
}
export const learnStreakNow = (s: LearnStreakState, today: string) =>
  s.last && s.last >= learnDayBefore(today) ? s.n : 0;

// ─── knowledge leaderboard ──────────────────────────────────────────────────

/**
 * Only people who chose to be on it, and only right answers in the daily and weekly challenges,
 * which are the same for everybody and can be played once. Starts again every month.
 */
export const LEARN_CIRCLES = { mine: 'Connections and colleagues', everyone: 'Everyone' } as const;
export type LearnCircle = keyof typeof LEARN_CIRCLES;
export interface LearnBoardRow {
  userId: string;
  name: string;
  avatarUrl: string | null;
  handle: string | null;
  me: boolean;
  rank: number;
  score: number;
}
export interface LearnBoard {
  /** YYYY-MM */
  month: string;
  rows: LearnBoardRow[];
  joined: boolean;
  /** The person's own score, also when they aren't on the board. */
  score: number;
}

/** A journey walked to its end, with the name on the account: for the completion card. */
export interface LearnCertificate {
  name: string;
  label: string;
  at: string;
}

// ─── badges ─────────────────────────────────────────────────────────────────

/** What a badge looks at: all of it counted by the server. */
export interface LearnTally {
  answered: number;
  right: number;
  rounds: number;
  perfect: number;
  best: number;
  saved: number;
  countries: number;
  dailies: number;
  paths: number;
  quizzes: number;
  expert: number;
  /** Planets opened in the solar system. */
  worlds: number;
  /** Finished kinds of space quiz. */
  space: number;
  weeklies: number;
  /** Subjects whose quiz is finished. */
  subjects: number;
  /** Subject journeys walked to the end. */
  journeys: number;
}
export const LEARN_BADGES: readonly {
  id: string;
  label: string;
  text: string;
  of: keyof LearnTally;
  need: number;
}[] = [
  { id: 'first', label: 'First steps', text: 'Finish a round', of: 'rounds', need: 1 },
  { id: 'curious', label: 'Curious mind', text: 'Answer 100 questions', of: 'answered', need: 100 },
  { id: 'scholar', label: 'Scholar', text: 'Get 500 answers right', of: 'right', need: 500 },
  { id: 'master', label: 'Walking atlas', text: 'Get 2,000 answers right', of: 'right', need: 2000 },
  { id: 'perfect', label: 'Full marks', text: 'Get a whole round right', of: 'perfect', need: 1 },
  { id: 'perfect10', label: 'Ten out of ten, ten times', text: 'Get ten whole rounds right', of: 'perfect', need: 10 },
  { id: 'week', label: 'A week of learning', text: 'Learn 7 days in a row', of: 'best', need: 7 },
  { id: 'month', label: 'A month of learning', text: 'Learn 30 days in a row', of: 'best', need: 30 },
  { id: 'traveller', label: 'Traveller', text: 'Open 25 countries', of: 'countries', need: 25 },
  { id: 'explorer', label: 'World explorer', text: 'Open 100 countries', of: 'countries', need: 100 },
  { id: 'grand-tour', label: 'Grand tour', text: 'Open all eight planets', of: 'worlds', need: 8 },
  { id: 'astronomer', label: 'Astronomer', text: 'Finish every space quiz', of: 'space', need: Object.keys(SOLAR_QUIZZES).length },
  { id: 'collector', label: 'Collector', text: 'Save 20 things', of: 'saved', need: 20 },
  { id: 'daily', label: 'Daily regular', text: 'Finish 10 daily challenges', of: 'dailies', need: 10 },
  { id: 'allround', label: 'All-rounder', text: 'Finish every kind of quiz', of: 'quizzes', need: LEARN_CLASSIC_QUIZZES.length },
  { id: 'expert', label: 'Expert', text: 'Get 8 of 10 right on Expert', of: 'expert', need: 1 },
  { id: 'path', label: 'Path finder', text: 'Finish a learning journey', of: 'paths', need: 1 },
  { id: 'open-mind', label: 'Open mind', text: 'Finish the quiz of 3 subjects', of: 'subjects', need: 3 },
  { id: 'polymath', label: 'Polymath', text: 'Finish the quiz of all 18 subjects', of: 'subjects', need: LEARN_SUBJECTS.length },
  { id: 'journeys', label: 'Seasoned learner', text: 'Finish 5 subject journeys', of: 'journeys', need: 5 },
  { id: 'weekly', label: 'Weekender', text: 'Finish a weekly challenge', of: 'weeklies', need: 1 },
  { id: 'weekly10', label: 'Ten good weeks', text: 'Finish 10 weekly challenges', of: 'weeklies', need: 10 },
]; // prettier-ignore
