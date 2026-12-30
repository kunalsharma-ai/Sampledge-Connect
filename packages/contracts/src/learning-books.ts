import { z } from 'zod';
import { LEARN_LANGS, LearnLangSchema } from './learning-news.js';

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
  /** The rights holder let us show it, in writing, or it is our own. */
  owner: { name: 'With the rights holder’s permission', url: '' },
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
/** What may be kept in our library and read inside the app. Non-commercial licences may not. */
const KEEP: Readonly<Partial<Record<LearnLicence, Pick<LearnBookRules, 'copy' | 'print' | 'download' | 'why'>>>> = {
  pd: { copy: false, print: false, download: false, why: 'Nobody owns the rights to this text. Our edition is for reading here.' },
  cc0: { copy: false, print: false, download: false, why: 'Nobody owns the rights to this text. Our edition is for reading here.' },
  'cc-by': { copy: true, print: true, download: true, why: 'Free to read, copy and share, as long as its makers are named.' },
  'cc-by-sa': { copy: true, print: true, download: true, why: 'Free to read, copy and share under the same licence, as long as its makers are named.' },
  'cc-by-nd': { copy: true, print: true, download: true, why: 'Free to read and share unchanged, as long as its makers are named.' },
  owner: { copy: false, print: false, download: false, why: 'Shown here with the permission of the rights holder.' },
}; // prettier-ignore
export const learnMayKeep = (licence: LearnLicence) => !!KEEP[licence];
/**
 * Creative Commons licences forbid technical measures that stop people from doing what the licence
 * allows: such a book is read here with copying left open, or on its own site. `kept`: its text or
 * its pages are in our library.
 */
export function learnBookRules(licence: LearnLicence, kept = true): LearnBookRules {
  const here = KEEP[licence];
  if (here && kept) return { read: 'here', ...here };
  return {
    read: 'there',
    copy: true,
    print: true,
    download: true,
    why:
      licence === 'open' || licence === 'owner'
        ? 'Free to read on the source’s site, where its licence says what else you may do.'
        : licence === 'pd' || licence === 'cc0'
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
  folktales: 'Folk Tales & Fables',
  mythology: 'Epics & Mythology',
  comics: 'Comics & Graphic Stories',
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
/** One of the genres that come with the app. */
export type LearnBaseGenre = keyof typeof LEARN_GENRES;
export const LEARN_GENRE_IDS = Object.keys(LEARN_GENRES) as [LearnBaseGenre, ...LearnBaseGenre[]];
/** Admins add genres of their own (digital-library.ts), so a genre is any short id. */
export type LearnGenre = string;
export const LearnGenreSchema = z.string().regex(/^[a-z0-9-]{2,40}$/);
export const isLearnBaseGenre = (g: string): g is LearnBaseGenre => Object.hasOwn(LEARN_GENRES, g);
/** A genre's name; one an admin added is told by its id until the library has answered. */
export const learnGenreName = (g: string) =>
  isLearnBaseGenre(g) ? LEARN_GENRES[g] : g.charAt(0).toUpperCase() + g.slice(1).replace(/-/g, ' ');

// ─── languages of books ─────────────────────────────────────────────────────

/** The languages of the news and more. Admins add others. */
export const LEARN_BOOK_LANGS = {
  ...LEARN_LANGS,
  as: ['অসমীয়া', 'Assamese'],
  ml: ['മലയാളം', 'Malayalam'],
  kn: ['ಕನ್ನಡ', 'Kannada'],
  sa: ['संस्कृतम्', 'Sanskrit'],
  ks: ['کٲشُر', 'Kashmiri'],
  kok: ['कोंकणी', 'Konkani'],
  sd: ['سنڌي', 'Sindhi'],
  brx: ['बरʼ', 'Bodo'],
  doi: ['डोगरी', 'Dogri'],
  mai: ['मैथिली', 'Maithili'],
  mni: ['ꯃꯤꯇꯩ ꯂꯣꯟ', 'Manipuri'],
  sat: ['ᱥᱟᱱᱛᱟᱲᱤ', 'Santali'],
  th: ['ไทย', 'Thai'],
  vi: ['Tiếng Việt', 'Vietnamese'],
  ro: ['Română', 'Romanian'],
} as const satisfies Record<string, readonly [own: string, english: string]>;
export type LearnBaseBookLang = keyof typeof LEARN_BOOK_LANGS;
export type LearnBookLang = string;
export const LearnBookLangSchema = z.string().regex(/^[a-z]{2,3}(-[A-Za-z]{2,8})?$/);
/** The languages of India, in the order of the shelves. */
export const LEARN_INDIA_LANGS: readonly string[] = ['hi', 'bn', 'ta', 'te', 'mr', 'gu', 'pa', 'ml', 'kn', 'or', 'as', 'ur', 'sa', 'ks', 'kok', 'ne', 'sd', 'brx', 'doi', 'mai', 'mni', 'sat']; // prettier-ignore
export const learnBookLangName = (l: string): readonly [own: string, english: string] =>
  Object.hasOwn(LEARN_BOOK_LANGS, l) ? LEARN_BOOK_LANGS[l as LearnBaseBookLang] : [l, l];

// ─── readers ────────────────────────────────────────────────────────────────

/**
 * An age group is one of the three, or one inside it: `kids-6` counts as `kids` everywhere. Those
 * admins add are built the same way.
 */
export const LEARN_AGES = {
  kids: 'Children (up to 12)',
  'kids-3': 'Ages 3 to 5',
  'kids-6': 'Ages 6 to 8',
  'kids-9': 'Ages 9 to 12',
  young: 'Young readers (12 and up)',
  general: 'General readers',
} as const;
export type LearnAge = string;
export const LearnAgeSchema = z.string().regex(/^(kids|young|general)(-[a-z0-9-]{1,30})?$/);
export const learnAgeBase = (a: string) => a.split('-')[0] as 'kids' | 'young' | 'general';
export const learnAgeName = (a: string) =>
  Object.hasOwn(LEARN_AGES, a) ? LEARN_AGES[a as keyof typeof LEARN_AGES] : LEARN_AGES[learnAgeBase(a)]; // prettier-ignore
/** Who may see it without a second thought. Nothing for adults only comes into the library. */
export const LEARN_RATINGS = {
  all: 'Suitable for everybody',
  guide: 'Parents may want to look first',
  '12': 'From 12 years',
  '16': 'From 16 years',
} as const;
export type LearnRating = keyof typeof LEARN_RATINGS;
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
  draft: 'Draft',
  review: 'Waiting for approval',
  scheduled: 'Scheduled',
  published: 'Published',
  hidden: 'Unpublished',
  archived: 'Archived',
  removed: 'Removed',
  failed: 'Did not pass the checks',
} as const;
export type LearnBookState = keyof typeof LEARN_BOOK_STATES;

const Https = z.string().trim().max(500).regex(/^https:\/\/[^\s/]+\.[^\s]+$/, 'Give a full https:// address'); // prettier-ignore
const Year = z.number().int().min(-3000).max(2200);
/** ISBN-10 or ISBN-13 with a right check digit. */
export function learnIsbn(v: string): boolean {
  const s = v.replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{9}[\dX]$/.test(s))
    return [...s].reduce((n, c, i) => n + (c === 'X' ? 10 : +c) * (10 - i), 0) % 11 === 0;
  return /^97[89]\d{10}$/.test(s) && [...s].reduce((n, c, i) => n + +c * (i % 2 ? 3 : 1), 0) % 10 === 0; // prettier-ignore
}
export const LearnBookInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    authors: z.array(z.string().trim().min(1).max(160)).max(12).default([]),
    text: z.string().trim().max(600).default(''),
    genres: z.array(LearnGenreSchema).min(1).max(6),
    lang: LearnBookLangSchema,
    publisher: z.string().trim().max(160).default(''),
    year: Year.nullable().default(null),
    licence: z.enum(LEARN_LICENCE_IDS),
    /** Where the book comes from, and where a linked one is read. */
    source: z
      .object({ name: z.string().trim().min(2).max(160), url: z.union([z.literal(''), Https]).default('') })
      .strict(),
    age: LearnAgeSchema.default('general'),
    level: z
      .enum(Object.keys(LEARN_READING) as [LearnReading, ...LearnReading[]])
      .nullable()
      .default(null),
    /** The title in English, or the second line of the title page. */
    subtitle: z.string().trim().max(300).default(''),
    /** ISO code of the country it comes from. */
    country: z.union([z.literal(''), z.string().regex(/^[A-Z]{2}$/)]).default(''),
    edition: z.string().trim().max(120).default(''),
    isbn: z.string().trim().max(20).refine((v) => !v || learnIsbn(v), 'This is not a valid ISBN').default(''),
    rating: z.enum(Object.keys(LEARN_RATINGS) as [LearnRating, ...LearnRating[]]).default('all'),
    /** Translators, artists and whoever else the licence wants named. */
    credit: z.string().trim().max(600).default(''),
    /** Who owns the rights, and what their permission is: a letter, a contract, a date. */
    holder: z.string().trim().max(200).default(''),
    permission: z.string().trim().max(600).default(''),
  })
  .strict(); // prettier-ignore
export type LearnBookInput = z.infer<typeof LearnBookInputSchema>;

/** text: chapters to read, pages: pictures to turn (comics, PDF), link: read at its source. */
export type LearnForm = 'text' | 'pages' | 'link';
export const LEARN_FORMS: Record<LearnForm, string> = {
  text: 'E-book',
  pages: 'Comic, picture book or PDF',
  link: 'On its own site',
};
/** What everybody may see of a book. The rights holder's letter stays with the admins. */
export interface LearnBook extends Omit<LearnBookInput, 'permission'> {
  id: string;
  form: LearnForm;
  /** Its own cover, by id of the picture; else the app draws one. */
  cover: string | null;
  /** The genre of the app it is drawn like. */
  look: LearnBaseGenre;
  rtl: boolean;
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
  /** The pages of a comic, in order. */
  pages: LearnBookPic[];
}
export interface LearnBookPic {
  id: string;
  w: number;
  h: number;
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
  /** What the library's admins wrote for the end of this chapter; it is never in the text itself. */
  aid?: LearnAid | null;
  /** Pictures that belong between its paragraphs. Never in the text, so no note loses its place. */
  art?: LearnPicture[];
  /** Quotation and date cards may stand in this book. */
  cards?: boolean;
}

// ─── pictures between the paragraphs ────────────────────────────────────────

/** drawing: from the printed book itself. photo: a place, person or thing the paragraph names. */
export const LEARN_PICTURE_KINDS = {
  drawing: 'Drawing from the book',
  photo: 'Picture of what is named here',
  picture: 'Picture added by the team',
  diagram: 'Diagram added by the team',
} as const;
export type LearnPictureKind = keyof typeof LEARN_PICTURE_KINDS;
export interface LearnPicture {
  id: string;
  /** Id for /v1/learning/books/pictures. */
  pic: string;
  kind: LearnPictureKind;
  /** It stands after the paragraph with this number; -1: before the first one. */
  after: number;
  w: number;
  h: number;
  /** For people who can't see it. */
  alt: string;
  caption: string;
  /** Who made it and under which licence. */
  credit: string;
  licence: string;
  /** Page of the source. */
  link: string;
}
export const LEARN_PICTURES_MOST = 24;

// ─── after a chapter ────────────────────────────────────────────────────────

export const LEARN_AID_POINTS_MOST = 8;
export const LEARN_AID_WORDS_MOST = 8;
/** Key points, words worth knowing and one question: written by people, one chapter at a time. */
export const LearnAidSchema = z
  .object({
    points: z.array(z.string().trim().min(1).max(300)).max(LEARN_AID_POINTS_MOST).default([]),
    words: z
      .array(
        z
          .object({ word: z.string().trim().min(1).max(80), means: z.string().trim().min(1).max(300) })
          .strict(),
      )
      .max(LEARN_AID_WORDS_MOST)
      .default([]),
    question: z.string().trim().max(300).default(''),
  })
  .strict(); // prettier-ignore
export type LearnAid = z.infer<typeof LearnAidSchema>;
export const learnAidEmpty = (a: LearnAid) => !a.points.length && !a.words.length && !a.question;

// ─── pages ──────────────────────────────────────────────────────────────────

/** Words on a page. A page is counted, not cut, so it has the same number on every screen. */
export const LEARN_PAGE_WORDS = 250;
const pagesIn = (words: number) => Math.max(1, Math.ceil(words / LEARN_PAGE_WORDS));
export const learnPages = (contents: readonly { words: number }[]) =>
  contents.reduce((n, c) => n + pagesIn(c.words), 0);
/** The page somebody is on: the chapter, and how far into its letters. */
export function learnPageAt(contents: readonly { words: number }[], part: number, at: number) {
  const own = pagesIn(contents[part]?.words ?? 0);
  return learnPages(contents.slice(0, part)) + Math.min(own, Math.floor(at * own) + 1);
}
/** Minutes a chapter takes at a quiet pace. */
export const learnMinutes = (words: number) => Math.max(1, Math.round(words / 200));

export const LearnBookQuerySchema = z
  .object({
    q: z.string().trim().max(80).optional(),
    genre: LearnGenreSchema.optional(),
    lang: LearnBookLangSchema.optional(),
    region: z.enum(['india', 'world']).optional(),
    form: z.enum(['text', 'pages', 'link']).optional(),
    publisher: z.string().trim().max(160).optional(),
    subject: z.string().trim().max(80).optional(),
    author: z.string().trim().max(160).optional(),
    licence: z.enum(LEARN_LICENCE_IDS).optional(),
    read: z.enum(['here', 'there']).optional(),
    age: LearnAgeSchema.optional(),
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
  genres: { id: string; name: string; n: number; look: LearnBaseGenre; parent: string | null }[];
  langs: {
    id: string;
    own: string;
    name: string;
    rtl: boolean;
    region: 'india' | 'world';
    n: number;
  }[];
  ages: { id: string; name: string; n: number }[];
  /** Themes of the children's books. */
  kids: { id: string; n: number }[];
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
  /** Chapters read to their end. */
  read?: number[];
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
    hiddenGenres: z.array(LearnGenreSchema).max(300).default([]),
    /** Other names for genres. */
    names: z.record(LearnGenreSchema, z.string().trim().min(2).max(40)).default({}),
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
  permission: string;
  publishAt: string | null;
  createdAt: string;
  /** Who added it, for the admins only. */
  by: string;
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
    genre: LearnGenreSchema.optional(),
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
