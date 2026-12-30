import { z } from 'zod';
import { LearnLangSchema, type LearnLang } from './learning-news.js';

/**
 * Free E-Book Library (docs/learning-hub.md → Books). What may be done with a book follows from its
 * licence and from nothing else: `learnBookRules` is the one place that decides it, for the API,
 * the reader and the console alike.
 */

// ─── licences ───────────────────────────────────────────────────────────────

export const LEARN_LICENCES = {
  pd: { name: 'Public domain', url: 'https://creativecommons.org/publicdomain/mark/1.0/' },
  cc0: { name: 'CC0 (public domain)', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  'cc-by': { name: 'CC BY', url: 'https://creativecommons.org/licenses/by/4.0/' },
  'cc-by-sa': { name: 'CC BY-SA', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  'cc-by-nd': { name: 'CC BY-ND', url: 'https://creativecommons.org/licenses/by-nd/4.0/' },
  'cc-by-nc': { name: 'CC BY-NC', url: 'https://creativecommons.org/licenses/by-nc/4.0/' },
  'cc-by-nc-sa': { name: 'CC BY-NC-SA', url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' },
  'cc-by-nc-nd': { name: 'CC BY-NC-ND', url: 'https://creativecommons.org/licenses/by-nc-nd/4.0/' },
  /** Listed as open access; the exact licence is on the publisher's page. */
  open: { name: 'Open access', url: '' },
} as const satisfies Record<string, { name: string; url: string }>;
export type LearnLicence = keyof typeof LEARN_LICENCES;
export const LEARN_LICENCE_IDS = Object.keys(LEARN_LICENCES) as [LearnLicence, ...LearnLicence[]];

export interface LearnBookRules {
  /** Read here, or on the source's own site. */
  read: 'here' | 'there';
  copy: boolean;
  print: boolean;
  download: boolean;
  why: string;
}
/**
 * Only a work nobody owns may be kept here with copying switched off. Creative Commons licences
 * forbid technical measures that stop people from doing what the licence allows, so those books
 * open on their own site, where all of it stays possible. `kept`: its text is in our library.
 */
export function learnBookRules(licence: LearnLicence, kept = true): LearnBookRules {
  const free = licence === 'pd' || licence === 'cc0';
  if (free && kept)
    return {
      read: 'here',
      copy: false,
      print: false,
      download: false,
      why: 'Nobody owns the rights to this text. Our edition is for reading here.',
    };
  return {
    read: 'there',
    copy: true,
    print: true,
    download: true,
    why:
      licence === 'open'
        ? 'Free to read on the source’s site, where its licence says what else you may do.'
        : free
          ? 'Nobody owns the rights to this book. It opens on the source’s own site.'
          : 'The licence lets you download and share this book, so it opens on the source’s own site.',
  };
}

// ─── genres ─────────────────────────────────────────────────────────────────

export const LEARN_GENRES = {
  classics: 'Classic Novels',
  fiction: 'Stories & Fiction',
  mystery: 'Mystery & Detective',
  adventure: 'Adventure',
  fantasy: 'Fantasy & Science Fiction',
  poetry: 'Poetry & Drama',
  children: 'Children & Young Readers',
  biography: 'Biographies',
  history: 'History',
  geography: 'Geography & Travel',
  culture: 'Society & Culture',
  philosophy: 'Philosophy & Spirituality',
  psychology: 'Psychology',
  growth: 'Personal Development',
  business: 'Business & Management',
  marketing: 'Marketing & Sales',
  finance: 'Finance & Economics',
  technology: 'IT & Programming',
  ai: 'AI & Data Science',
  engineering: 'Engineering',
  science: 'Science',
  maths: 'Mathematics & Statistics',
  health: 'Medicine & Health',
  environment: 'Environment & Nature',
  politics: 'Politics & Law',
  education: 'Education & Learning',
  language: 'Language Learning',
  reference: 'Reference & Knowledge',
  arts: 'Arts & Music',
  hobbies: 'Cooking, Craft & Hobbies',
} as const;
export type LearnGenre = keyof typeof LEARN_GENRES;
export const LEARN_GENRE_IDS = Object.keys(LEARN_GENRES) as [LearnGenre, ...LearnGenre[]];

export const LEARN_AGES = {
  kids: 'Children (up to 12)',
  young: 'Young readers (12 and up)',
  general: 'General readers',
} as const;
export type LearnAge = keyof typeof LEARN_AGES;
export const LEARN_READING = { easy: 'Easy', medium: 'Medium', hard: 'Advanced' } as const;
export type LearnReading = keyof typeof LEARN_READING;

/** Never in the library: by subject, title or author. Medical and academic books are not caught. */
const NEVER_BOOKS =
  /\b(erotic\w*|pornograph\w*|sexual behavior|sex instruction|sadomasochis\w*|prostitut\w*|seduction|kama ?sutra|ananga|priape\w*|decameron|d[eé]cam[eé]ron|heptameron|satyricon|droll stories|contes drolatiques|casanova|ars amatoria|art of love|flagellation|fanny hill|ku klux|mein kampf|protocols of the (learned )?elders|antisemit\w*|anti-semit\w*|white supremacy|eugenics|racial purity|explosives|poisons?\b.*\bhow to)\b/i;
const NEVER_AUTHORS =
  /\b(hitler|rosenberg, alfred|sade, marquis|sacher-masoch|cleland, john|grant, madison|stoddard, (t\. )?lothrop|dixon, thomas)\b/i;
export const learnBookBarred = (b: {
  title: string;
  authors: readonly string[];
  subjects?: readonly string[];
}): boolean =>
  NEVER_BOOKS.test([b.title, ...(b.subjects ?? [])].join(' | ')) ||
  b.authors.some((a) => NEVER_AUTHORS.test(a));

/**
 * Free in (nearly) every country, not only in the United States: everybody who wrote, translated
 * or drew it has been dead for at least this many years. Life and 70 years is the usual term; 80
 * also covers Spain and Colombia.
 */
export const LEARN_PD_YEARS = 80;
export const learnPublicDomain = (died: readonly (number | null)[], year: number): boolean =>
  died.length > 0 && died.every((d) => d !== null && d + LEARN_PD_YEARS < year);

// ─── the book ───────────────────────────────────────────────────────────────

export const LEARN_BOOK_STATES = {
  waiting: 'Being fetched',
  review: 'Waiting for approval',
  published: 'Published',
  hidden: 'Hidden',
  failed: 'Did not pass the checks',
} as const;
export type LearnBookState = keyof typeof LEARN_BOOK_STATES;

const Https = z.string().trim().max(500).regex(/^https:\/\/[^\s/]+\.[^\s]+$/, 'Give a full https:// address'); // prettier-ignore
const Year = z.number().int().min(-3000).max(2200);
export const LearnBookInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    authors: z.array(z.string().trim().min(1).max(160)).max(12).default([]),
    text: z.string().trim().max(600).default(''),
    genres: z.array(z.enum(LEARN_GENRE_IDS)).min(1).max(4),
    lang: LearnLangSchema,
    publisher: z.string().trim().max(160).default(''),
    year: Year.nullable().default(null),
    licence: z.enum(LEARN_LICENCE_IDS),
    /** Where the book comes from, and where a linked one is read. */
    source: z.object({ name: z.string().trim().min(2).max(120), url: Https }).strict(),
    age: z.enum(Object.keys(LEARN_AGES) as [LearnAge, ...LearnAge[]]).default('general'),
    level: z
      .enum(Object.keys(LEARN_READING) as [LearnReading, ...LearnReading[]])
      .nullable()
      .default(null),
  })
  .strict(); // prettier-ignore
export type LearnBookInput = z.infer<typeof LearnBookInputSchema>;

export interface LearnBook extends LearnBookInput {
  id: string;
  featured: boolean;
  addedAt: string;
  /** Read here only: how long it is. */
  words: number;
  parts: number;
}
export interface LearnBookPage extends LearnBook {
  rules: LearnBookRules;
  /** Table of contents; empty for a linked book. */
  contents: { n: number; title: string; words: number }[];
}
/**
 * A paragraph as it is drawn. Every second string of `s` is in italics. h: heading, p: paragraph,
 * q: quotation, v: verse with its own line ends, r: a rule.
 */
export interface LearnBlock {
  t: 'h' | 'p' | 'q' | 'v' | 'r';
  s: string[];
}
export interface LearnBookPart {
  n: number;
  title: string;
  blocks: LearnBlock[];
}

export const LearnBookQuerySchema = z
  .object({
    q: z.string().trim().max(80).optional(),
    genre: z.enum(LEARN_GENRE_IDS).optional(),
    lang: LearnLangSchema.optional(),
    subject: z.string().trim().max(80).optional(),
    author: z.string().trim().max(160).optional(),
    licence: z.enum(LEARN_LICENCE_IDS).optional(),
    read: z.enum(['here', 'there']).optional(),
    age: z.enum(['kids', 'young', 'general']).optional(),
    level: z.enum(['easy', 'medium', 'hard']).optional(),
    from: z.coerce.number().pipe(Year).optional(),
    to: z.coerce.number().pipe(Year).optional(),
    sort: z.enum(['best', 'new', 'read', 'title']).default('best'),
    page: z.coerce.number().int().min(0).max(1000).default(0),
  })
  .strict();
export type LearnBookQuery = z.infer<typeof LearnBookQuerySchema>;
export const LEARN_BOOK_PAGE = 24;
export interface LearnBookList {
  items: LearnBook[];
  total: number;
}
/** GET /v1/learning/books/start */
export interface LearnBookStart {
  on: boolean;
  total: number;
  here: number;
  genres: { id: LearnGenre; name: string; n: number }[];
  langs: { id: LearnLang; n: number }[];
  featured: LearnBook[];
  fresh: LearnBook[];
  /** Opened by at least LEARN_TREND_LEAST different people; empty until then. */
  mostRead: LearnBook[];
}

// ─── my library ─────────────────────────────────────────────────────────────

export interface LearnMark {
  id: string;
  part: number;
  /** 0 to 1 within the part. */
  at: number;
  /** The first words there, to find it again. */
  text: string;
  on: string;
}
export interface LearnReadingRow {
  book: LearnBook;
  part: number;
  at: number;
  /** 0 to 100 of the whole book. */
  percent: number;
  done: boolean;
  saved: boolean;
  favourite: boolean;
  marks: LearnMark[];
  /** Null: saved, never opened. */
  openedAt: string | null;
}
const Place = { part: z.number().int().min(0).max(5000), at: z.number().min(0).max(1) };
export const LearnProgressSchema = z.object(Place).strict();
export const LearnShelveSchema = z
  .object({ saved: z.boolean(), favourite: z.boolean(), done: z.boolean() })
  .partial()
  .strict();
export const LearnMarkSchema = z
  .object({ ...Place, text: z.string().trim().max(160).default('') })
  .strict();
export const LEARN_MARKS_MOST = 100;
export interface LearnFound {
  part: number;
  title: string;
  /** 0 to 1 within the part. */
  at: number;
  before: string;
  hit: string;
  after: string;
}

// ─── the console ────────────────────────────────────────────────────────────

export const LearnBookPolicySchema = z
  .object({
    on: z.boolean().default(true),
    hiddenGenres: z.array(z.enum(LEARN_GENRE_IDS)).max(LEARN_GENRE_IDS.length).default([]),
    /** Other names for genres. */
    names: z.partialRecord(z.enum(LEARN_GENRE_IDS), z.string().trim().min(2).max(40)).default({}),
    /** Countries (from the connection) where the library is not offered. */
    offCountries: z
      .array(z.string().regex(/^[A-Z]{2}$/))
      .max(250)
      .default([]),
    /** New classics and new open-access books looked up every week; they wait for approval. */
    classicsAWeek: z.number().int().min(0).max(200).default(40),
    linksAWeek: z.number().int().min(0).max(500).default(100),
    /** Languages the weekly search looks for. */
    langs: z
      .array(LearnLangSchema)
      .min(1)
      .max(40)
      .default(['en', 'hi', 'fr', 'de', 'es', 'pt', 'it']),
    /** Book chapters one person may open in an hour; stops programs that copy whole books. */
    partsAnHour: z.number().int().min(20).max(2000).default(150),
  })
  .strict();
export type LearnBookPolicy = z.infer<typeof LearnBookPolicySchema>;
export const DEFAULT_LEARN_BOOK_POLICY: LearnBookPolicy = LearnBookPolicySchema.parse({});

export interface LearnBookRow extends LearnBook {
  state: LearnBookState;
  /** Why it did not pass, or what the last person wrote. */
  note: string;
  readers: number;
  openReports: number;
  linkOk: boolean;
}
export interface LearnBookDesk {
  policy: LearnBookPolicy;
  updatedAt: string | null;
  counts: Partial<Record<LearnBookState, number>>;
  lastSearchAt: string | null;
  lastFetchAt: string | null;
  /** Why the last lookup did not work; empty when it did. */
  error: string;
}
export const LearnBookDeskQuerySchema = z
  .object({
    state: z.enum(Object.keys(LEARN_BOOK_STATES) as [LearnBookState, ...LearnBookState[]]),
    q: z.string().trim().max(80).optional(),
    genre: z.enum(LEARN_GENRE_IDS).optional(),
    page: z.coerce.number().int().min(0).max(1000).default(0),
  })
  .strict();
export const LearnBookMoveSchema = z
  .object({
    ids: z.array(z.string().max(80)).min(1).max(100),
    to: z.enum(['published', 'hidden']),
    note: z.string().trim().max(300).default(''),
  })
  .strict();
export const LearnBookEditSchema = LearnBookInputSchema.partial()
  .extend({ featured: z.boolean().optional() })
  .strict();
