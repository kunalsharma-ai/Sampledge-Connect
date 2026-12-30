import { z } from 'zod';

import {
  LEARN_INDIA_LANGS,
  LearnAgeSchema,
  LearnBookLangSchema,
  LearnGenreSchema,
  type LearnBlock,
  type LearnBook,
  type LearnBookQuery,
  type LearnReadingRow,
} from './learning-books.js';
import {
  LEARN_NEWS_CAT_IDS,
  type LearnLang,
  type LearnNewsItem,
  type LearnNewsPicture,
  type LearnNewsStart,
} from './learning-news.js';

/**
 * Knowledge Hub (docs/learning-hub.md → Knowledge Hub): what a person does while reading books. News
 * is never kept, so nothing here is about it. Highlights, notes, reading lists and history belong to one person; no other account and no console route can
 * read them.
 */

// ─── highlights and notes ───────────────────────────────────────────────────

export const LEARN_INKS = {
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  pink: 'Pink',
  violet: 'Violet',
} as const;
export type LearnInk = keyof typeof LEARN_INKS;
const INK_IDS = Object.keys(LEARN_INKS) as [LearnInk, ...LearnInk[]];

export const LEARN_READ_KINDS = ['book'] as const;
export type LearnReadKind = (typeof LEARN_READ_KINDS)[number];
const Kind = z.enum(LEARN_READ_KINDS);
const Id = z.string().trim().min(1).max(80);
const Letters = z.number().int().min(0).max(5_000_000);

/** What a note is about: marked words, the page one is on, the whole chapter, or all of it. */
export const LEARN_SCOPES = {
  words: 'Marked words',
  page: 'This page',
  part: 'This chapter',
  all: 'The whole text',
  own: 'General note',
} as const;
export type LearnScope = keyof typeof LEARN_SCOPES;
export const LEARN_QUOTE_MOST = 2000;
export const LEARN_NOTE_MOST = 20_000;
export const LEARN_NOTES_MOST = 5000;

export const LearnNoteInputSchema = z
  .object({
    kind: Kind,
    item: Id,
    part: z.number().int().min(0).max(5000).default(0),
    scope: z.enum(['words', 'page', 'part', 'all']),
    /** Letters of the chapter, as `learnLetters` counts them. */
    from: Letters.default(0),
    to: Letters.default(0),
    ink: z.enum(INK_IDS).nullable().default(null),
    text: z.string().trim().max(LEARN_NOTE_MOST).default(''),
    book: Id.nullable().default(null),
  })
  .strict()
  .refine((n) => n.scope !== 'words' || (n.to > n.from && n.to - n.from <= LEARN_QUOTE_MOST), {
    message: `Mark between 1 and ${LEARN_QUOTE_MOST} letters`,
  })
  .refine((n) => n.scope === 'words' || n.text, { message: 'Write something first' });
export type LearnNoteInput = z.input<typeof LearnNoteInputSchema>;
/** A general note, written in My Notes: it is about no book. */
export const LEARN_NOTE_TITLE_MOST = 120;
const Title = z.string().trim().max(LEARN_NOTE_TITLE_MOST);
export const LearnOwnNoteSchema = z
  .object({
    title: Title.default(''),
    text: z.string().trim().max(LEARN_NOTE_MOST).default(''),
    ink: z.enum(INK_IDS).default('yellow'),
    book: Id.nullable().default(null),
  })
  .strict()
  .refine((n) => n.title || n.text, { message: 'Write something first' });
export type LearnOwnNote = z.input<typeof LearnOwnNoteSchema>;
export const LearnNoteEditSchema = z
  .object({
    ink: z.enum(INK_IDS).nullable(),
    text: z.string().trim().max(LEARN_NOTE_MOST),
    /** Of a general note; the others are called like their book. */
    title: Title,
    /** The notebook it is in; null = none. */
    book: Id.nullable(),
  })
  .partial()
  .strict();
export type LearnNoteEdit = z.infer<typeof LearnNoteEditSchema>;

export interface LearnNote {
  id: string;
  /** 'own': a general note; its item is 'own' too. */
  kind: LearnReadKind | 'own';
  item: string;
  /** The book's title, kept so a note still says what it was about. */
  title: string;
  part: number;
  partTitle: string;
  scope: LearnScope;
  from: number;
  to: number;
  /** Page of the book, from 1; null for an article or the whole book. Older notes have none. */
  page?: number | null;
  /** The marked words, or the first words of the page. */
  quote: string;
  ink: LearnInk | null;
  text: string;
  book: string | null;
  at: string;
  changedAt: string;
}
export const LearnNoteQuerySchema = z
  .object({
    kind: Kind.optional(),
    item: Id.optional(),
    ink: z.enum(INK_IDS).optional(),
    /** Only highlights, or only what has words of one's own. */
    only: z.enum(['marks', 'notes']).optional(),
    book: Id.optional(),
    q: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(0).max(1000).default(0),
  })
  .strict();
export const LEARN_NOTE_PAGE = 40;
export interface LearnNotePage {
  items: LearnNote[];
  total: number;
}

// ─── My Notes ───────────────────────────────────────────────────────────────

/** What My Notes holds. A highlight with a note written on it is a highlight. */
export const LEARN_KEPT = {
  own: 'General notes',
  notes: 'Book notes',
  marks: 'Highlights',
  bookmarks: 'Bookmarks',
} as const;
export type LearnKeptKind = keyof typeof LEARN_KEPT;
const KEPT_IDS = Object.keys(LEARN_KEPT) as [LearnKeptKind, ...LearnKeptKind[]];
export const LEARN_KEPT_PAGE = 24;
export const LearnKeptQuerySchema = z
  .object({
    only: z.enum(KEPT_IDS).optional(),
    /** One book. */
    item: Id.optional(),
    ink: z.enum(INK_IDS).optional(),
    /** One notebook. */
    book: Id.optional(),
    q: z.string().trim().max(80).optional(),
    sort: z.enum(['new', 'old']).default('new'),
    page: z.coerce.number().int().min(0).max(1000).default(0),
  })
  .strict();
export interface LearnKeptMark {
  id: string;
  item: string;
  title: string;
  part: number;
  partTitle: string;
  /** 0 to 1 within the part. */
  at: number;
  /** Page of the book, from 1. */
  page: number;
  text: string;
  on: string;
}
export type LearnKeptItem =
  | { is: Exclude<LearnKeptKind, 'bookmarks'>; note: LearnNote }
  | { is: 'bookmarks'; mark: LearnKeptMark };
/** GET /v1/learning/kept: everything somebody kept or wrote, in one order. */
export interface LearnKept {
  items: LearnKeptItem[];
  total: number;
  /** Of everything, whatever is searched for. */
  counts: Record<LearnKeptKind, number>;
  /** Their books, the one with the most first. */
  books: { book: LearnBook; n: number }[];
  /** A highlight from an earlier day, another one each day. */
  past: LearnNote | null;
}

/** Letters of a paragraph; one more between two of them, so places are the same for everybody. */
export const learnBlockText = (b: LearnBlock) => b.s.join('');
export const learnLetters = (b: LearnBlock) => learnBlockText(b).length + 1;
/** The words from one letter to another, paragraphs apart by a line end. */
export const learnSlice = (blocks: readonly LearnBlock[], from: number, to: number) =>
  blocks.map(learnBlockText).join('\n').slice(from, to).trim();

// ─── notebooks and reading lists ────────────────────────────────────────────

export const LEARN_LISTS_MOST = 60;
export const LEARN_LIST_ITEMS_MOST = 500;
export const LearnListInputSchema = z
  .object({
    /** A notebook holds notes, a reading list holds books. */
    kind: z.enum(['notebook', 'list']),
    name: z.string().trim().min(1).max(60),
    ink: z.enum(INK_IDS).default('blue'),
  })
  .strict();
export const LearnListEditSchema = LearnListInputSchema.pick({ name: true, ink: true })
  .partial()
  .strict();
export const LearnListItemSchema = z.object({ kind: Kind, item: Id, on: z.boolean() }).strict();
export interface LearnList {
  id: string;
  kind: 'notebook' | 'list';
  name: string;
  ink: LearnInk;
  /** What a reading list holds; empty for a notebook. */
  items: { kind: LearnReadKind; item: string }[];
  /** Notes in the notebook, or things in the list. */
  n: number;
}
export interface LearnListPage extends LearnList {
  books: LearnBook[];
}

// ─── what somebody follows ──────────────────────────────────────────────────

export const LearnFollowSchema = z
  .object({
    cats: z.array(z.enum(LEARN_NEWS_CAT_IDS)).max(LEARN_NEWS_CAT_IDS.length),
    countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(20),
    /** Words of their own: "solar power". */
    topics: z.array(z.string().trim().min(2).max(40)).max(30),
    genres: z.array(LearnGenreSchema).max(100),
    /** Languages they like to read books in, first one first. */
    langs: z.array(LearnBookLangSchema).max(20),
  })
  .partial()
  .strict();
export type LearnFollow = Required<z.infer<typeof LearnFollowSchema>>;
export const LEARN_FOLLOW_NONE: LearnFollow = {
  cats: [],
  countries: [],
  topics: [],
  genres: [],
  langs: [],
};

// ─── news ───────────────────────────────────────────────────────────────────

/** GET /v1/learning/news/:id */
export interface LearnNewsArticle {
  item: LearnNewsItem;
  /** The whole text where its licence allows that, else the first lines. */
  blocks: LearnBlock[];
  /** False: only the first lines are here; the rest is on the publisher's page. */
  whole: boolean;
  /** Pictures of the text, each after the paragraph with this number. */
  pictures: { after: number; picture: LearnNewsPicture }[];
  related: LearnNewsItem[];
  prev: LearnNewsItem | null;
  next: LearnNewsItem | null;
}

/** GET /v1/learning/news/home: what the first page of the hub shows, in the reader's own country. */
export interface LearnNewsHome {
  top: LearnNewsItem[];
  /** Breaking and just in. */
  breaking: LearnNewsItem[];
  /** From what they follow; empty until they follow something. */
  forYou: LearnNewsItem[];
  start: LearnNewsStart;
  /** Their own country has nothing now, so this is from all countries. */
  everywhere: boolean;
  instead?: LearnLang | 'any';
}

// ─── my reading dashboard ───────────────────────────────────────────────────

/** GET /v1/learning/desk */
export interface LearnDesk {
  going: LearnReadingRow[];
  savedBooks: LearnReadingRow[];
  /** Newest first, at most a year of them. */
  history: { kind: LearnReadKind; id: string; title: string; percent: number; at: string }[];
  marks: LearnNote[];
  notes: LearnNote[];
  lists: LearnList[];
  follow: LearnFollow;
  tally: {
    booksDone: number;
    booksGoing: number;
    marks: number;
    notes: number;
    saved: number;
    /** Words read so far, from how far each text was read. */
    words: number;
  };
}

// ─── the landing page and what the console decides about it ─────────────────

/** Rows of the landing page, in their standard order. */
export const LEARN_LANDING = {
  going: 'Continue reading',
  top: 'Today’s top stories',
  picks: 'Editor’s picks',
  forYou: 'Recommended for you',
  cats: 'News by category',
  breaking: 'Just in',
  collections: 'Book collections',
  fresh: 'Recently added books',
  read: 'Most read books',
  genres: 'Books by genre',
} as const;
export type LearnLandingId = keyof typeof LEARN_LANDING;
const LANDING_IDS = Object.keys(LEARN_LANDING) as [LearnLandingId, ...LearnLandingId[]];

const Day = z.string().regex(/^\d{4}-\d\d-\d\d$/);
const Art = z.string().regex(/^[a-z0-9]{2,20}$/);
export const LearnHubBannerSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{2,40}$/),
    title: z.string().trim().min(2).max(80),
    text: z.string().trim().max(200).default(''),
    /** One of our own 3D pictures (learning-covers.ts). */
    art: Art.default('books'),
    /** Where its button goes. */
    to: z.enum(['news', 'books', 'cat', 'genre', 'collection', 'book', 'none']),
    target: z.string().trim().max(80).default(''),
    from: Day.nullable().default(null),
    until: Day.nullable().default(null),
    on: z.boolean().default(true),
  })
  .strict();
export type LearnHubBanner = z.infer<typeof LearnHubBannerSchema>;
export const learnHubBannerShown = (b: LearnHubBanner, today: string) =>
  b.on && (!b.from || today >= b.from) && (!b.until || today <= b.until);

export const LEARN_SHELF_LOOKS = {
  shelf: 'A row of covers',
  langs: 'A shelf for every language',
  comics: 'Comic panels',
  kids: 'Colourful story world',
  heritage: 'Gold and lotus',
} as const;
export type LearnShelfLook = keyof typeof LEARN_SHELF_LOOKS;
export const LearnCollectionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{2,40}$/),
    name: z.string().trim().min(2).max(60),
    text: z.string().trim().max(160).default(''),
    art: Art.default('books'),
    /** Chosen one by one, in this order; or, when empty, by genre and words. */
    books: z.array(Id).max(60).default([]),
    genre: LearnGenreSchema.nullable().default(null),
    /** More genres; a book of any of them is in. */
    genres: z.array(LearnGenreSchema).max(20).default([]),
    words: z.string().trim().max(80).default(''),
    langs: z.array(LearnBookLangSchema).max(60).default([]),
    region: z.enum(['', 'india', 'world']).default(''),
    ages: z.array(LearnAgeSchema).max(20).default([]),
    form: z.enum(['', 'text', 'pages']).default(''),
    /** How its row looks on the home page of the library. */
    look: z
      .enum(Object.keys(LEARN_SHELF_LOOKS) as [LearnShelfLook, ...LearnShelfLook[]])
      .default('shelf'),
    /** A row of its own on the home page, not only a card among the collections. */
    home: z.boolean().default(false),
    on: z.boolean().default(true),
  })
  .strict();
export type LearnCollection = z.infer<typeof LearnCollectionSchema>;
const col = (id: string, name: string, text: string, art: string, genre: string | null, words = '', more: Partial<LearnCollection> = {}): LearnCollection => ({ id, name, text, art, books: [], genre, genres: [], words, langs: [], region: '', ages: [], form: '', look: 'shelf', home: false, on: true, ...more }); // prettier-ignore
/** The great books of India, Hindi and English side by side. */
export const LEARN_GREAT_BOOKS: LearnCollection = col('mahan-granth', 'Bharat ke Mahan Granth', 'गीता, रामायण, महाभारत, अष्टावक्र गीता और चाणक्य नीति, in Hindi and English', 'rath', null, '', {
  books: ['mg-hi-gita', 'pg-2388', 'mg-hi-ramcharitmanas', 'pg-24869', 'mg-hi-mahabharat', 'pg-19630', 'mg-hi-ashtavakra', 'mg-en-ashtavakra', 'mg-hi-chanakya', 'mg-en-chanakya', 'pg-15474', 'pg-15475', 'pg-15476', 'pg-15477'],
  look: 'heritage',
  home: true,
}); // prettier-ignore
export const LEARN_COLLECTIONS: readonly LearnCollection[] = [
  LEARN_GREAT_BOOKS,
  col('hindi', 'Hindi Collection', 'Premchand, Prasad, Devaki Nandan Khatri and more, whole books in Hindi', 'lotus', null, '', { langs: ['hi'], home: true }),
  col('regional', 'Regional Literature', 'Every language of India has its own shelf', 'temple', null, '', { langs: LEARN_INDIA_LANGS.filter((l) => l !== 'hi'), look: 'langs', home: true }),
  col('international', 'International Books', 'Literature of the world in its own words', 'globe', null, '', { region: 'world', look: 'langs', home: true }),
  col('comics', 'Comics & Graphic Stories', 'Turn the page, panel by panel', 'bubbles', null, '', { form: 'pages', genres: ['comics'], look: 'comics', home: true }),
  col('kids', 'Kids’ Story World', 'Bedtime, moral, animal and fairy tales to read together', 'teddy', null, '', { ages: ['kids'], look: 'kids', home: true }),
  col('heritage', 'Mythology & Indian Heritage', 'Ramayana, Mahabharata, Gita, Panchatantra and the tales behind them', 'lotus', null, '', { genres: ['mythology'], look: 'heritage', home: true }),
  col('great-novels', 'Great novels of the world', 'Stories that never went out of print', 'rose', 'classics'),
  col('detectives', 'Detectives and secrets', 'Clues, foggy streets and clever minds', 'magnifier', null, 'detective'),
  col('voyages', 'Voyages and adventures', 'Across seas, deserts and ice', 'ship', 'adventure'),
  col('for-children', 'For young readers', 'Fairy tales and friends to grow up with', 'carousel', 'children'),
  col('great-lives', 'Great lives', 'Biographies and memoirs', 'crown', 'biography'),
  col('wisdom', 'Wisdom of the ages', 'Philosophy from East and West', 'column', 'philosophy'),
  col('india', 'India in books', 'Its stories, thought and history', 'tajdome', null, 'india'),
  col('climate', 'Our planet', 'Climate, nature and what we can do', 'turbine', 'environment'),
]; // prettier-ignore

export const LearnKnowledgePolicySchema = z
  .object({
    banners: z.array(LearnHubBannerSchema).max(12).default([]),
    /** Rows of the landing page that are switched off, and their order. */
    rows: z.array(z.object({ id: z.enum(LANDING_IDS), on: z.boolean() }).strict()).max(LANDING_IDS.length).default([]),
    collections: z.array(LearnCollectionSchema).max(40).default(() => [...LEARN_COLLECTIONS]),
  })
  .strict(); // prettier-ignore
export type LearnKnowledgePolicy = z.infer<typeof LearnKnowledgePolicySchema>;
export const DEFAULT_LEARN_KNOWLEDGE_POLICY = LearnKnowledgePolicySchema.parse({});
/** Every row, a newer one after the row it normally follows. */
export function learnLanding(p: Pick<LearnKnowledgePolicy, 'rows'>) {
  const list = p.rows.filter((r, i) => p.rows.findIndex((x) => x.id === r.id) === i);
  for (const [i, id] of LANDING_IDS.entries())
    if (!list.some((r) => r.id === id))
      list.splice(list.findIndex((r) => r.id === LANDING_IDS[i - 1]) + 1, 0, { id, on: true });
  return list;
}

/** GET /v1/learning/books/shelves: the shop window of the library. */
export interface LearnShelves {
  rows: LearnLandingId[];
  banners: LearnHubBanner[];
  collections: (Pick<LearnCollection, 'id' | 'name' | 'text' | 'art'> & {
    n: number;
    /** The first few. */
    books: LearnBook[];
  })[];
  /** Rows of the home page with their first books; `langs` for one with a shelf for each. */
  home: LearnHomeRow[];
  /** The languages this person reads books in, first one first. */
  langs: string[];
  forYou: LearnBook[];
  why: 'follow' | 'read' | null;
}
export interface LearnHomeRow {
  id: string;
  name: string;
  text: string;
  art: string;
  look: LearnShelfLook;
  /** The same books as a search of the library; null for a list picked by hand. */
  find: Partial<Pick<LearnBookQuery, 'genre' | 'lang' | 'region' | 'age' | 'form'>> | null;
  n: number;
  books: LearnBook[];
  langs: { id: string; n: number; books: LearnBook[] }[];
}
