import { z } from 'zod';
import {
  LEARN_AGES,
  LEARN_BOOK_LANGS,
  LEARN_BOOK_STATES,
  LEARN_GENRES,
  LEARN_GENRE_IDS,
  LEARN_INDIA_LANGS,
  LearnAgeSchema,
  LearnBookInputSchema,
  LearnBookLangSchema,
  LearnGenreSchema,
  isLearnBaseGenre,
  learnMayKeep,
  type LearnBookPart,
  type LearnPicture,
  type LearnBaseGenre,
  type LearnBookInput,
  type LearnBookPolicy,
  type LearnBookRow,
  type LearnBookState,
  type LearnForm,
  type LearnLicence,
} from './learning-books.js';
import type { LearnCollection } from './learning-read.js';
import { learnRtl } from './learning-news.js';

/**
 * Digital Library Management (docs/learning-hub.md → Digital library): what MADP's admins do with
 * the library. MADP decides who may do it; this is what they send and what they get back.
 */

// ─── languages, genres and age groups ───────────────────────────────────────

const Name = z.string().trim().min(2).max(60);
export const LibraryLangSchema = z
  .object({
    id: LearnBookLangSchema,
    own: z.string().trim().min(1).max(60),
    name: Name,
    rtl: z.boolean().default(false),
    region: z.enum(['india', 'world']).default('world'),
    on: z.boolean().default(true),
  })
  .strict();
export type LibraryLang = z.infer<typeof LibraryLangSchema>;
export const LibraryGenreSchema = z
  .object({
    id: LearnGenreSchema,
    name: Name,
    /** The genre it is a part of; null for a genre of its own. */
    parent: LearnGenreSchema.nullable().default(null),
    /** Covers and tiles are drawn like this genre of the app. */
    look: z.enum(LEARN_GENRE_IDS).default('fiction'),
    on: z.boolean().default(true),
  })
  .strict();
export type LibraryGenre = z.infer<typeof LibraryGenreSchema>;
export const LibraryAgeSchema = z
  .object({ id: LearnAgeSchema, name: Name, on: z.boolean().default(true) })
  .strict();
export type LibraryAge = z.infer<typeof LibraryAgeSchema>;

// ─── the one template ───────────────────────────────────────────────────────

/** Every field of the upload form, in its order. The same form serves every language and genre. */
export const LIBRARY_FIELDS = {
  title: 'Book Title',
  subtitle: 'Subtitle',
  authors: 'Author',
  publisher: 'Publisher',
  lang: 'Language',
  country: 'Country of Origin',
  genre: 'Genre',
  sub: 'Subcategory',
  text: 'Description',
  cover: 'Cover Image',
  file: 'Book File',
  year: 'Publication Date',
  edition: 'Edition',
  isbn: 'ISBN',
  age: 'Reading Age',
  rating: 'Content Rating',
  licence: 'Copyright/Licensing Status',
  source: 'Source/Rights Holder',
  permission: 'Publication Permission',
  featured: 'Featured Book',
  state: 'Publication Status',
} as const;
export type LibraryField = keyof typeof LIBRARY_FIELDS;
export const LIBRARY_FIELD_IDS = Object.keys(LIBRARY_FIELDS) as [LibraryField, ...LibraryField[]];
/** Without these nothing can be published, whatever the template says. */
export const LIBRARY_ALWAYS: readonly LibraryField[] = ['title', 'lang', 'genre', 'file', 'licence', 'source', 'state']; // prettier-ignore
export const LibraryTemplateSchema = z
  .object({
    must: z.array(z.enum(LIBRARY_FIELD_IDS)).max(LIBRARY_FIELD_IDS.length).default(['authors', 'text', 'age', 'rating']), // prettier-ignore
    /** Fields the form leaves out. */
    off: z.array(z.enum(LIBRARY_FIELD_IDS)).max(LIBRARY_FIELD_IDS.length).default([]),
    /** What a new form is filled with. */
    start: z
      .object({
        lang: LearnBookLangSchema,
        genre: LearnGenreSchema,
        publisher: z.string().trim().max(160),
        country: z.string().regex(/^[A-Z]{2}$/),
        age: LearnAgeSchema,
      })
      .partial()
      .strict()
      .default({}),
  })
  .strict();
export type LibraryTemplate = z.infer<typeof LibraryTemplateSchema>;
export const libraryMust = (t: LibraryTemplate): LibraryField[] =>
  LIBRARY_FIELD_IDS.filter((f) => LIBRARY_ALWAYS.includes(f) || (t.must.includes(f) && !t.off.includes(f))); // prettier-ignore

/** What admins added or changed; the rest comes with the app. Names and switches of genres are in the policy. */
/** Themes of the children's shelf that the library starts with; admins rename, add and remove them like any other. */
export const LIBRARY_KIDS_GENRES: { id: string; name: string; parent: string; look: LearnBaseGenre }[] = [
  { id: 'bedtime-stories', name: 'Bedtime Stories', parent: 'children', look: 'children' },
  { id: 'moral-stories', name: 'Moral Stories', parent: 'children', look: 'folktales' },
  { id: 'animal-stories', name: 'Animal Stories', parent: 'children', look: 'children' },
  { id: 'fairy-tales', name: 'Fairy Tales', parent: 'children', look: 'fantasy' },
  { id: 'science-nature', name: 'Science & Nature', parent: 'children', look: 'environment' },
]; // prettier-ignore
export const LibraryShelvesSchema = z
  .object({
    langs: z.array(LibraryLangSchema).max(200).default([]),
    genres: z.array(LibraryGenreSchema.omit({ on: true })).max(300).default(() => LIBRARY_KIDS_GENRES.map((g) => ({ ...g }))), // prettier-ignore
    ages: z.array(LibraryAgeSchema).max(60).default([]),
    template: LibraryTemplateSchema.default(LibraryTemplateSchema.parse({})),
  })
  .strict();
export type LibraryShelves = z.infer<typeof LibraryShelvesSchema>;

const REGION = new Set(LEARN_INDIA_LANGS);
export function libraryLangs(s: Pick<LibraryShelves, 'langs'>): LibraryLang[] {
  const own = new Map(s.langs.map((l) => [l.id, l]));
  const base = Object.entries(LEARN_BOOK_LANGS).map(([id, [o, name]]) =>
    own.get(id) ?? { id, own: o, name, rtl: learnRtl(id), region: REGION.has(id) ? ('india' as const) : ('world' as const), on: true }); // prettier-ignore
  const place = (id: string) => (REGION.has(id) ? LEARN_INDIA_LANGS.indexOf(id) : 100);
  return [...base, ...s.langs.filter((l) => !Object.hasOwn(LEARN_BOOK_LANGS, l.id))].sort(
    (a, b) => place(a.id) - place(b.id),
  );
}
export function libraryGenres(
  s: Pick<LibraryShelves, 'genres'>,
  p: Pick<LearnBookPolicy, 'names' | 'hiddenGenres'>,
): LibraryGenre[] {
  const on = (id: string) => !p.hiddenGenres.includes(id);
  return [
    ...LEARN_GENRE_IDS.map((id) => ({ id, name: p.names[id] ?? LEARN_GENRES[id], parent: null, look: id, on: on(id) })), // prettier-ignore
    ...s.genres.map((g) => ({ ...g, name: p.names[g.id] ?? g.name, on: on(g.id) })),
  ];
}
export function libraryAges(s: Pick<LibraryShelves, 'ages'>): LibraryAge[] {
  const own = new Map(s.ages.map((a) => [a.id, a]));
  const base = Object.entries(LEARN_AGES).map(
    ([id, name]) => own.get(id) ?? { id, name, on: true },
  );
  return [...base, ...s.ages.filter((a) => !Object.hasOwn(LEARN_AGES, a.id))].sort((a, b) =>
    ORDER.indexOf(a.id.split('-')[0]!) - ORDER.indexOf(b.id.split('-')[0]!)); // prettier-ignore
}
const ORDER = ['kids', 'young', 'general'];
/** The first genre of a book that has a look of its own. */
export function libraryLook(genres: readonly string[], own: readonly { id: string; look: LearnBaseGenre }[]): LearnBaseGenre {
  for (const g of genres) {
    if (isLearnBaseGenre(g)) return g;
    const x = own.find((o) => o.id === g);
    if (x) return x.look;
  }
  return 'reference';
} // prettier-ignore

// ─── books ──────────────────────────────────────────────────────────────────

export const LIBRARY_FILE_BYTES = 40_000_000;
/** One piece of a file that is sent in several requests. */
export const LIBRARY_PIECE_BYTES = 1_000_000;
export const LIBRARY_PIC_BYTES = 6_000_000;
export const LIBRARY_PAGES_MOST = 600;
export const LIBRARY_BULK_MOST = 200;

export const LibraryBookSchema = LearnBookInputSchema.extend({
  featured: z.boolean().default(false),
}).strict();
export type LibraryBookInput = z.infer<typeof LibraryBookSchema>;
/** A draft may be unfinished, so an edit carries only what it changes. */
export const LibraryBookEditSchema = LibraryBookSchema.partial().strict();
export const LibraryAddSchema = z
  .object({
    book: LibraryBookSchema,
    /** Add it although a book with this name or ISBN is there. */
    again: z.boolean().default(false),
  })
  .strict();
export const LibraryBulkSchema = z
  .object({
    books: z.array(z.record(z.string(), z.unknown())).min(1).max(LIBRARY_BULK_MOST),
    /** Only look, change nothing. */
    dry: z.boolean().default(true),
  })
  .strict();
export interface LibraryBulkRow {
  /** Place in the list that was sent. */
  row: number;
  title: string;
  /** What is wrong; the book is not added. */
  errors: string[];
  /** What is still missing before it can be published. */
  missing: string[];
  /** The book that is there already. */
  twin: { id: string; title: string } | null;
  id: string | null;
}

export const LIBRARY_MOVES = {
  published: 'Publish now',
  scheduled: 'Publish later',
  review: 'Send for approval',
  draft: 'Back to draft',
  hidden: 'Unpublish',
  archived: 'Archive',
  removed: 'Remove',
} as const;
export type LibraryMove = keyof typeof LIBRARY_MOVES;
/** From where each step can be taken. */
export const LIBRARY_FROM: Record<LibraryMove, readonly LearnBookState[]> = {
  published: ['draft', 'review', 'scheduled', 'hidden', 'archived'],
  scheduled: ['draft', 'review', 'scheduled', 'hidden'],
  review: ['draft', 'hidden', 'failed'],
  draft: ['review', 'scheduled', 'hidden', 'archived', 'removed', 'failed'],
  hidden: ['published', 'scheduled'],
  archived: ['draft', 'review', 'published', 'hidden', 'failed'],
  removed: ['draft', 'review', 'scheduled', 'published', 'hidden', 'archived', 'failed'],
};
export const LibraryMoveSchema = z
  .object({
    ids: z.array(z.string().max(80)).min(1).max(LIBRARY_BULK_MOST),
    to: z.enum(Object.keys(LIBRARY_MOVES) as [LibraryMove, ...LibraryMove[]]),
    at: z.iso.datetime({ offset: true }).optional(),
    note: z.string().trim().max(300).default(''),
  })
  .strict()
  .refine((m) => m.to !== 'scheduled' || m.at, { message: 'Choose a day and a time' });
export interface LibraryMoved {
  moved: string[];
  /** Why the others stayed where they are. */
  stayed: { id: string; title: string; why: string[] }[];
}

const States = Object.keys(LEARN_BOOK_STATES) as [LearnBookState, ...LearnBookState[]];
export const LibraryQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    state: z.enum(States).optional(),
    lang: LearnBookLangSchema.optional(),
    genre: LearnGenreSchema.optional(),
    age: LearnAgeSchema.optional(),
    form: z.enum(['text', 'pages', 'link']).optional(),
    licence: z.string().max(20).optional(),
    featured: z.enum(['yes']).optional(),
    reported: z.enum(['yes']).optional(),
    sort: z.enum(['new', 'read', 'title', 'changed']).default('new'),
    page: z.coerce.number().int().min(0).max(5000).default(0),
    size: z.coerce.number().int().min(10).max(100).default(25),
  })
  .strict();
export type LibraryQuery = z.infer<typeof LibraryQuerySchema>;

export interface LibraryRow extends LearnBookRow {
  /** What a publisher would still ask for. */
  missing: string[];
  changedAt: string;
  coverOwn: boolean;
}
export interface LibraryList {
  items: LibraryRow[];
  total: number;
}
export interface LibraryReport {
  id: string;
  book: string;
  title: string;
  text: string;
  open: boolean;
  note: string;
  createdAt: string;
}
export const LibraryReportAnswerSchema = z
  .object({ open: z.boolean(), note: z.string().trim().max(500).default('') })
  .strict();
export interface LibraryLogRow {
  id: string;
  at: string;
  by: string;
  action: string;
  book: string | null;
  title: string;
  detail: string;
}
export interface LibraryBookPage extends LibraryRow {
  /** `aid`: key points, words or a question were written for this chapter. */
  contents: {
    n: number;
    title: string;
    words: number;
    aid?: boolean;
    pictures?: number;
    waiting?: number;
  }[];
  /** Quotation and date cards may stand in this book. */
  cards: boolean;
  pages: { id: string; w: number; h: number }[];
  reports: LibraryReport[];
  log: LibraryLogRow[];
}

// ─── pictures in the text ───────────────────────────────────────────────────

/** on: readers see it. off: hidden by the team. wait: the team should look at it first. */
export const LIBRARY_PICTURE_STATES = { on: 'Shown', off: 'Hidden', wait: 'Please check' } as const;
export type LibraryPictureState = keyof typeof LIBRARY_PICTURE_STATES;
export interface LibraryPicture extends LearnPicture {
  state: LibraryPictureState;
  /** The words it was chosen by, or why somebody should look at it. */
  why: string;
}
/** GET …/library/books/:id/parts/:n */
export interface LibraryPart extends Omit<LearnBookPart, 'art'> {
  art: LibraryPicture[];
}
/** What may stand in a book of ours: free for any use, or our own. */
export const LIBRARY_PICTURE_LICENCES = ['pd', 'cc0', 'cc-by', 'cc-by-sa', 'owner'] as const satisfies readonly LearnLicence[]; // prettier-ignore
const PictureWords = {
  after: z.coerce.number().int().min(-1).max(20_000),
  alt: z.string().trim().min(3, 'Say in a few words what it shows').max(300),
  caption: z.string().trim().max(300).default(''),
  credit: z.string().trim().min(2, 'Say who made it').max(200),
  licence: z.enum(LIBRARY_PICTURE_LICENCES),
  link: z.union([z.literal(''), z.url({ protocol: /^https$/ })]).default(''),
};
/** What stands with a picture the team puts in; they answer for the right to use it. */
export const LibraryPictureInputSchema = z
  .object({
    /** What came back when the picture itself was sent. */
    pic: z.uuid(),
    kind: z.enum(['picture', 'diagram']),
    ...PictureWords,
    /** Id of the picture it takes the place of. */
    instead: z.string().min(1).max(80).optional(),
  })
  .strict();
export type LibraryPictureInput = z.infer<typeof LibraryPictureInputSchema>;
export const LibraryPictureEditSchema = z
  .object({
    state: z.enum(['on', 'off']),
    after: PictureWords.after,
    alt: PictureWords.alt,
    caption: z.string().trim().max(300),
  })
  .partial()
  .strict();
export type LibraryPictureEdit = z.infer<typeof LibraryPictureEditSchema>;

/** GET …/library: the dashboard and everything the forms need. */
export interface LibraryDesk {
  total: number;
  states: Partial<Record<LearnBookState, number>>;
  langs: (LibraryLang & { n: number })[];
  genres: (LibraryGenre & { n: number })[];
  ages: (LibraryAge & { n: number })[];
  collections: LearnCollection[];
  template: LibraryTemplate;
  forms: Partial<Record<LearnForm, number>>;
  recent: LibraryRow[];
  mostRead: LibraryRow[];
  openReports: number;
  /** Books whose own site no longer answers. */
  broken: number;
}

export const LIBRARY_SHELF_KINDS = ['langs', 'genres', 'ages'] as const;
export type LibraryShelfKind = (typeof LIBRARY_SHELF_KINDS)[number];

/**
 * What stands between a book and its readers. `has`: its text or its pages are in the library.
 * The same list is shown in the form, in a bulk upload and when somebody presses Publish.
 */
export function libraryMissing(
  b: Partial<LearnBookInput>,
  o: { has: boolean; cover: boolean; template: LibraryTemplate },
): string[] {
  const out: string[] = [];
  const licence = b.licence as LearnLicence | undefined;
  const given: Record<LibraryField, boolean> = {
    title: !!b.title?.trim(),
    subtitle: !!b.subtitle,
    authors: !!b.authors?.length,
    publisher: !!b.publisher,
    lang: !!b.lang,
    country: !!b.country,
    genre: !!b.genres?.length,
    sub: (b.genres?.length ?? 0) > 1,
    text: !!b.text,
    cover: o.cover,
    // A licence we may not keep is read at its source, so it needs no file.
    file: o.has || (!!licence && !learnMayKeep(licence)),
    year: b.year !== null && b.year !== undefined,
    edition: !!b.edition,
    isbn: !!b.isbn,
    age: !!b.age,
    rating: !!b.rating,
    licence: !!licence,
    source: !!b.source?.name && (!!b.source.url || licence === 'owner' || licence === 'pd' || licence === 'cc0'), // prettier-ignore
    permission: !!b.permission,
    featured: true,
    state: true,
  };
  for (const f of libraryMust(o.template)) if (!given[f]) out.push(LIBRARY_FIELDS[f]);
  if (b.age?.startsWith('kids') && (b.rating === '12' || b.rating === '16'))
    out.push('A content rating that suits children, or another reading age');
  if (licence === 'owner' && !(b.holder && b.permission))
    out.push('Rights holder and their permission');
  if (licence && !learnMayKeep(licence) && o.has)
    out.push('A licence that lets us keep the file (this one only allows a link)');
  if (licence?.startsWith('cc-') && !b.authors?.length && !b.credit)
    out.push('Author or credit line (the licence asks for it)');
  return [...new Set(out)];
}
