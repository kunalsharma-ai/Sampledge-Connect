import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Binary, type Filter } from 'mongodb';
import {
  LEARN_BOOK_STATES,
  LIBRARY_FILE_BYTES,
  LIBRARY_FROM,
  LIBRARY_MOVES,
  LIBRARY_PAGES_MOST,
  LIBRARY_PIC_BYTES,
  LIBRARY_SHELF_KINDS,
  LearnAidSchema,
  LearnCollectionSchema,
  LibraryAddSchema,
  LibraryAgeSchema,
  LibraryBookEditSchema,
  LibraryBookSchema,
  LibraryBulkSchema,
  LibraryGenreSchema,
  LibraryLangSchema,
  LibraryMoveSchema,
  LibraryQuerySchema,
  LibraryReportAnswerSchema,
  LibraryTemplateSchema,
  isLearnBaseGenre,
  learnAidEmpty,
  learnBookBarred,
  learnMayKeep,
  learnNorm,
  libraryAges,
  libraryGenres,
  libraryLangs,
  libraryLook,
  libraryMissing,
  uuidv7,
  type LearnAid,
  type LearnBlock,
  type LearnBookState,
  type LibraryBookInput,
  type LibraryBookPage,
  type LibraryBulkRow,
  type LibraryDesk,
  type LibraryList,
  type LibraryLogRow,
  type LibraryMoved,
  type LibraryReport,
  type LibraryPart,
  type LibraryRow,
  type LibraryShelfKind,
  type LibraryShelves,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, notFound, parse } from '../common/errors.js';
import type { LearnBookDoc, LearnLibraryLogDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { LearnBookArtService } from './book-art.service.js';
import type { PartArt } from './book-art.js';
import { LearnBookImport } from './book-import.service.js';
import { BookTextError } from './book-text.js';
import { bookFind, bookForm, bookView, LearnBooksService, PIECE } from './books.service.js';
import { LIBRARY_FORMATS, pictureOf, readEpub, readHtml } from './library-file.js';
import { LearnReadService, learnNotePage } from './read.service.js';

const DAY = 86_400_000;
const LOG_PAGE = 50;
const PIECES_MOST = 200;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wrong = (m: string) => new AppError('VALIDATION_FAILED', m);
const Id = z.string().min(1).max(80);
const textOf = (blocks: readonly LearnBlock[]) => blocks.map((b) => b.s.join('')).join('\n');
const count = (s: string) => s.split(/\s+/).filter(Boolean).length;
const list = (a: readonly string[]) => a.join(', ');

const pieceSet = (v: unknown) => `file:${parse(z.string().regex(/^[\w-]{6,60}$/), v)}`;

const PageWords = z.array(z.string().max(20_000)).max(LIBRARY_PAGES_MOST);
const PagesDoneSchema = z
  .object({
    set: Id,
    count: z.number().int().min(1).max(LIBRARY_PAGES_MOST),
    /** The words on every page, for search and for people who listen. */
    texts: PageWords.default([]),
    /** Or: in how many pieces they were sent before, as the set `<set>-words`. A long book has many words. */
    pieces: z.number().int().min(0).max(PIECES_MOST).default(0),
  })
  .strict();
const LogQuery = z
  .object({
    book: Id.optional(),
    q: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(0).max(1000).default(0),
  })
  .strict();

function pageWords(b: Buffer): string[] {
  let v: unknown;
  try {
    v = JSON.parse(b.toString('utf8'));
  } catch {
    throw wrong('The words of the pages did not arrive whole. Please upload them again.');
  }
  return parse(PageWords, v);
}

const CELLS: Record<string, string> = {
  title: 'Book title', authors: 'Author', text: 'Description', genres: 'Genre', lang: 'Language', publisher: 'Publisher',
  year: 'Publication date', licence: 'Licence', source: 'Source', age: 'Reading age', level: 'Reading level', subtitle: 'Subtitle',
  country: 'Country', edition: 'Edition', isbn: 'ISBN', rating: 'Content rating', credit: 'Credit line', holder: 'Rights holder',
  permission: 'Publication permission', featured: 'Featured book',
}; // prettier-ignore
/** What is wrong with a cell of a spreadsheet, for the person who filled it in. */
function inWords(
  i: { code?: string; path: PropertyKey[]; message: string },
  raw: Record<string, unknown>,
) {
  const field = String(i.path[0] ?? '');
  const name =
    i.path.join('.') === 'source.url' ? 'Source address' : (CELLS[field] ?? (field || 'Row'));
  const v = i.path.reduce<unknown>(
    (o, k) => (o as Record<PropertyKey, unknown> | undefined)?.[k],
    raw,
  );
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return `${name} is missing`; // prettier-ignore
  if (i.code === 'too_big') return `${name} is too long`;
  if (i.code === 'custom') return i.message;
  if (typeof v === 'object') return `${name} is not filled in correctly`;
  return `${name}: “${String(v).slice(0, 60)}” is not known`;
}

/**
 * Digital Library Management (docs/learning-hub.md → Digital library): MADP's admins add, publish and
 * look after books. MADP has already checked who they are and what they may do; `by` is their name,
 * for the log only. No reader ever sees it.
 */
@Injectable()
export class DigitalLibraryService {
  constructor(
    private readonly db: TenantDb,
    private readonly books: LearnBooksService,
    private readonly reads: LearnReadService,
    private readonly importer: LearnBookImport,
    private readonly art: LearnBookArtService,
  ) {}
  private get c() {
    return this.db.learning;
  }

  // ─── the log ──────────────────────────────────────────────────────────────

  async note(by: string, action: string, d: { _id: string; title: string } | null, detail = '') {
    const row: LearnLibraryLogDoc = { _id: uuidv7(), at: new Date(), by, action, book: d?._id ?? null, title: d?.title ?? '', detail: detail.slice(0, 1000) }; // prettier-ignore
    await this.c.libraryLog.insertOne(row);
  }
  async log(query: unknown): Promise<{ items: LibraryLogRow[]; total: number }> {
    const q = parse(LogQuery, query);
    const words = q.q ? new RegExp(escape(q.q), 'i') : null;
    const match: Filter<LearnLibraryLogDoc> = {
      ...(q.book ? { book: q.book } : {}),
      ...(words ? { $or: [{ title: words }, { by: words }, { action: words }, { detail: words }] } : {}), // prettier-ignore
    };
    const [rows, total] = await Promise.all([
      this.c.libraryLog.find(match, { sort: { at: -1, _id: -1 }, skip: q.page * LOG_PAGE, limit: LOG_PAGE }).toArray(), // prettier-ignore
      this.c.libraryLog.countDocuments(match),
    ]);
    return { items: rows.map(logView), total };
  }
  private changed() {
    this.books.forget();
    this.reads.forget();
    this.importer.changed();
  }

  // ─── dashboard and lists ──────────────────────────────────────────────────

  async desk(): Promise<LibraryDesk> {
    const [own, { policy }, knowledge] = await Promise.all([this.books.own(), this.books.settings(), this.reads.policy()]); // prettier-ignore
    const alive = { state: { $nin: ['removed' as const] } };
    const by = (key: string, arr = false) =>
      this.c.books
        .aggregate<{ _id: string; n: number }>([
          { $match: alive },
          ...(arr ? [{ $unwind: `$${key}` }] : []),
          { $group: { _id: `$${key}`, n: { $sum: 1 } } },
        ])
        .toArray();
    const [states, langs, genres, ages, pages, links, recent, mostRead, openReports, broken] =
      await Promise.all([
        this.c.books.aggregate<{ _id: LearnBookState; n: number }>([{ $group: { _id: '$state', n: { $sum: 1 } } }]).toArray(), // prettier-ignore
        by('lang'),
        by('genres', true),
        by('age'),
        this.c.books.countDocuments({ ...alive, 'pages.0': { $exists: true } }),
        this.c.books.countDocuments({ ...alive, 'parts.0': { $exists: false } }),
        this.c.books.find(alive, { sort: { createdAt: -1, _id: -1 }, limit: 8 }).toArray(),
        this.c.books.find({ state: 'published', readers: { $gt: 0 } }, { sort: { readers: -1 }, limit: 8 }).toArray(), // prettier-ignore
        this.c.reports.countDocuments({ open: true, item: /^book:/ }),
        this.c.books.countDocuments({ state: 'published', linkOk: false }),
      ]);
    const n = (l: { _id: string; n: number }[], id: string) => l.find((x) => x._id === id)?.n ?? 0;
    const total = states.reduce((k, s) => k + (s._id === 'removed' ? 0 : s.n), 0);
    return {
      total,
      states: Object.fromEntries(states.map((s) => [s._id, s.n])),
      langs: libraryLangs(own).map((l) => ({ ...l, n: n(langs, l.id) })),
      genres: libraryGenres(own, policy).map((g) => ({ ...g, n: n(genres, g.id) })),
      ages: libraryAges(own).map((a) => ({ ...a, n: n(ages, a.id) })),
      collections: knowledge.collections,
      template: own.template,
      forms: { pages, link: links, text: total - pages - links },
      recent: await this.rows(recent, own),
      mostRead: await this.rows(mostRead, own),
      openReports,
      broken,
    };
  }
  async list(query: unknown): Promise<LibraryList> {
    const q = parse(LibraryQuerySchema, query);
    const and: Filter<LearnBookDoc>[] = [{ state: q.state ?? { $ne: 'removed' } }];
    if (q.lang) and.push({ lang: q.lang });
    if (q.genre) and.push({ genres: q.genre });
    if (q.age) and.push({ age: new RegExp(`^${escape(q.age)}(-|$)`) });
    if (q.licence) and.push({ licence: q.licence as LearnBookDoc['licence'] });
    if (q.featured) and.push({ featured: true });
    if (q.form === 'pages') and.push({ 'pages.0': { $exists: true } });
    if (q.form === 'link') and.push({ 'parts.0': { $exists: false } });
    if (q.form === 'text')
      and.push({ 'parts.0': { $exists: true }, 'pages.0': { $exists: false } });
    if (q.reported) {
      const items = await this.c.reports.distinct('item', { open: true, item: /^book:/ });
      and.push({ _id: { $in: items.map((i) => i.slice(5)) } });
    }
    for (const w of learnNorm(q.q ?? '').split(' ').filter(Boolean).slice(0, 8)) and.push({ find: { $regex: escape(w) } }); // prettier-ignore
    const sort: Record<string, 1 | -1> = {
      new: { createdAt: -1, _id: -1 } as const,
      read: { readers: -1, _id: 1 } as const,
      title: { title: 1, _id: 1 } as const,
      changed: { changedAt: -1, _id: -1 } as const,
    }[q.sort];
    const [rows, total] = await Promise.all([
      this.c.books.find({ $and: and }, { sort, skip: q.page * q.size, limit: q.size }).toArray(),
      this.c.books.countDocuments({ $and: and }),
    ]);
    return { items: await this.rows(rows, await this.books.own()), total };
  }
  private missing(d: Partial<LearnBookDoc>, own: LibraryShelves) {
    return libraryMissing(d, { has: !!d.parts?.length, cover: !!d.cover, template: own.template });
  }
  private async rows(docs: LearnBookDoc[], own: LibraryShelves): Promise<LibraryRow[]> {
    const open = await this.c.reports
      .aggregate<{ _id: string; n: number }>([
        { $match: { open: true, item: { $in: docs.map((d) => `book:${d._id}`) } } },
        { $group: { _id: '$item', n: { $sum: 1 } } },
      ])
      .toArray();
    return docs.map((d) => ({
      ...bookView(d),
      state: d.state,
      note: d.note,
      readers: d.readers,
      linkOk: d.linkOk,
      openReports: open.find((o) => o._id === `book:${d._id}`)?.n ?? 0,
      permission: d.permission ?? '',
      publishAt: d.publishAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
      by: d.by ?? '',
      changedAt: (d.changedAt ?? d.createdAt).toISOString(),
      coverOwn: !!d.cover,
      missing: this.missing(d, own),
    }));
  }
  private async doc(id: string): Promise<LearnBookDoc> {
    const d = await this.c.books.findOne({ _id: id });
    if (!d) throw notFound('Book');
    return d;
  }
  async one(id: string): Promise<LibraryBookPage> {
    const d = await this.doc(id);
    const [[row], reports, log, extras] = await Promise.all([
      this.books.own().then((own) => this.rows([d], own)),
      this.c.reports.find({ item: `book:${id}` }, { sort: { open: -1, createdAt: -1 }, limit: 50 }).toArray(), // prettier-ignore
      this.c.libraryLog.find({ book: id }, { sort: { at: -1 }, limit: 50 }).toArray(),
      this.c.bookParts.find({ book: id, $or: [{ aid: { $exists: true } }, { 'art.0': { $exists: true } }] }, { projection: { n: 1, aid: 1, 'art.state': 1 } }).toArray(), // prettier-ignore
    ]);
    const more = new Map(extras.map((p) => [p.n, p]));
    const having = (n: number, state: string) => more.get(n)?.art?.filter((a) => a.state === state).length ?? 0; // prettier-ignore
    return {
      ...row!,
      contents: d.parts.map((p) => ({ n: p.n, title: p.title, words: p.words, aid: !!more.get(p.n)?.aid, pictures: having(p.n, 'on'), waiting: having(p.n, 'wait') })), // prettier-ignore
      cards: d.cards !== false,
      pages: d.pages ?? [],
      reports: reports.map((r) => ({ id: r._id, book: id, title: d.title, text: r.text, open: r.open, note: r.note, createdAt: r.createdAt.toISOString() })), // prettier-ignore
      log: log.map(logView),
    };
  }
  /** Reading a chapter before it is published. */
  part(id: string, n: unknown): Promise<LibraryPart> {
    return this.art.part(id, n);
  }
  /** A picture or a diagram for a chapter, or a better one `instead` of another. */
  async addPicture(id: string, n: unknown, body: unknown, by: string): Promise<LibraryPart> {
    const d = await this.doc(id);
    const p = await this.art.add(id, n, body);
    const old = !!(body as { instead?: string }).instead;
    return this.pictured(d, n, by, old ? 'picture replaced' : `${p.kind} added`, p.alt);
  }
  async keepPicture(id: string, bytes: Buffer) {
    await this.doc(id);
    if (bytes.length > LIBRARY_PIC_BYTES) throw wrong('This picture is too large');
    return this.art.keep(id, bytes);
  }
  async editPicture(id: string, n: unknown, pic: string, body: unknown, by: string): Promise<LibraryPart> {
    const d = await this.doc(id);
    const p = await this.art.edit(id, n, pic, body);
    const s = (body as { state?: string }).state;
    return this.pictured(d, n, by, s === 'on' ? 'picture shown' : s === 'off' ? 'picture hidden' : 'picture changed', p.alt);
  } // prettier-ignore
  async dropPicture(id: string, n: unknown, pic: string, by: string): Promise<LibraryPart> {
    const d = await this.doc(id);
    await this.art.remove(id, n, pic);
    return this.pictured(d, n, by, 'picture taken away', '');
  }
  private async pictured(d: LearnBookDoc, n: unknown, by: string, did: string, what: string) {
    await this.c.books.updateOne({ _id: d._id }, { $set: { changedAt: new Date() } });
    await this.note(by, did, d, [d.parts[Number(n)]?.title || `Chapter ${Number(n) + 1}`, what].filter(Boolean).join('; ')); // prettier-ignore
    this.changed();
    return this.part(d._id, n);
  }
  /** Quotation and date cards of one book, on or off. */
  async cards(id: string, body: unknown, by: string): Promise<LibraryBookPage> {
    const { on } = parse(z.object({ on: z.boolean() }).strict(), body);
    const d = await this.doc(id);
    await this.c.books.updateOne({ _id: id }, { $set: { cards: on, changedAt: new Date() } });
    await this.note(by, on ? 'cards in the text switched on' : 'cards in the text switched off', d);
    this.changed();
    return this.one(id);
  }
  /** Key points, words and a question after a chapter; the text stays as its author wrote it. */
  async aid(id: string, n: unknown, body: unknown, by: string): Promise<LibraryBookPage> {
    const aid = parse(LearnAidSchema, body);
    const d = await this.doc(id);
    const part = d.pages?.length ? undefined : d.parts[Number(n)];
    if (!part) throw notFound('Chapter');
    const none = learnAidEmpty(aid);
    await this.c.bookParts.updateOne({ book: id, n: part.n }, none ? { $unset: { aid: '' } } : { $set: { aid } }); // prettier-ignore
    await this.c.books.updateOne({ _id: id }, { $set: { changedAt: new Date() } });
    await this.note(by, none ? 'key points removed' : 'key points saved', d, part.title || `Chapter ${part.n + 1}`); // prettier-ignore
    this.changed();
    return this.one(id);
  }

  // ─── the form ─────────────────────────────────────────────────────────────

  /** Languages, genres and ages must be on the shelves; a subgenre brings its genre along. */
  private async fits<T extends Partial<LibraryBookInput>>(b: T): Promise<T> {
    const [own, { policy }] = await Promise.all([this.books.own(), this.books.settings()]);
    if (b.lang && !libraryLangs(own).some((l) => l.id === b.lang))
      throw wrong(`There is no language “${b.lang}” in the library yet. Add it first.`);
    if (b.age && !libraryAges(own).some((a) => a.id === b.age))
      throw wrong(`There is no age group “${b.age}” in the library yet. Add it first.`);
    if (b.genres) {
      const all = libraryGenres(own, policy);
      const out: string[] = [];
      for (const g of b.genres) {
        const x = all.find((y) => y.id === g);
        if (!x) throw wrong(`There is no genre “${g}” in the library yet. Add it first.`);
        for (const y of [x.parent, x.id]) if (y && !out.includes(y)) out.push(y);
      }
      b = { ...b, genres: out.slice(0, 6) };
    }
    if (learnBookBarred({ title: `${b.title ?? ''} ${b.subtitle ?? ''}`, authors: b.authors ?? [] }))
      throw wrong('This book is not suitable for the library'); // prettier-ignore
    return b;
  }
  private async drawn(b: Pick<LearnBookDoc, 'genres' | 'lang'>) {
    const own = await this.books.own();
    return {
      look: libraryLook(b.genres, own.genres),
      rtl: libraryLangs(own).find((l) => l.id === b.lang)?.rtl ?? false,
    };
  }
  /** The same book, by ISBN, or by title, language and author. */
  private async twin(b: Partial<LibraryBookInput>, except = ''): Promise<{ id: string; title: string } | null> {
    const show = (d: LearnBookDoc) => ({ id: d._id, title: d.title });
    const alive = { state: { $ne: 'removed' as const }, _id: { $ne: except } };
    const isbn = b.isbn?.replace(/[\s-]/g, '');
    if (isbn) {
      const d = await this.c.books.findOne({ ...alive, isbn: { $in: [isbn, b.isbn!] } });
      if (d) return show(d);
    }
    if (!b.title) return null;
    const same = await this.c.books.find({ ...alive, title: b.title, ...(b.lang ? { lang: b.lang } : {}) }).collation({ locale: 'en', strength: 2 }).limit(20).toArray();
    const who = learnNorm(b.authors?.[0] ?? '');
    const hit = same.find((d) => {
      const a = learnNorm(d.authors[0] ?? '');
      return !who || !a || a.includes(who) || who.includes(a);
    });
    return hit ? show(hit) : null;
  } // prettier-ignore

  private async insert(b: LibraryBookInput, by: string): Promise<LearnBookDoc> {
    const isbn = b.isbn.replace(/[\s-]/g, '');
    const d: LearnBookDoc = {
      ...this.importer.doc({ id: `lib-${uuidv7()}`, book: { ...b, isbn } }),
      ...(await this.drawn(b)),
      state: 'draft',
      featured: b.featured,
      // Before the open-access links, after the classics we chose.
      rank: 2000,
      by,
      changedAt: new Date(),
    };
    await this.c.books.insertOne(d);
    await this.note(by, 'added', d, `${d.lang}, ${list(d.genres)}`);
    return d;
  }
  async add(body: unknown, by: string): Promise<LibraryBookPage> {
    const { book, again } = parse(LibraryAddSchema, body);
    const b = await this.fits(book);
    const twin = again ? null : await this.twin(b);
    if (twin) throw new AppError('CONFLICT', `“${twin.title}” is already in the library`, { twin });
    const d = await this.insert(b, by);
    this.changed();
    return this.one(d._id);
  }
  /** Many books at once, from a spreadsheet or a pile of files. `dry`: only what would happen. */
  async bulk(body: unknown, by: string): Promise<{ rows: LibraryBulkRow[]; added: number }> {
    const { books, dry } = parse(LibraryBulkSchema, body);
    const own = await this.books.own();
    const rows: LibraryBulkRow[] = [];
    const seen = new Map<string, number>();
    for (const [row, raw] of books.entries()) {
      const title = String(raw['title'] ?? '').slice(0, 300);
      const out: LibraryBulkRow = { row, title, errors: [], missing: [], twin: null, id: null };
      rows.push(out);
      const r = LibraryBookSchema.safeParse(raw);
      if (!r.success) {
        out.errors = [...new Set(r.error.issues.map((i) => inWords(i, raw)))].slice(0, 12);
        continue;
      }
      let b = r.data;
      try {
        b = await this.fits(b);
      } catch (e) {
        out.errors = [e instanceof Error ? e.message : String(e)];
        continue;
      }
      out.missing = libraryMissing(b, { has: false, cover: false, template: own.template });
      out.twin = await this.twin(b);
      const key = `${b.lang} ${learnNorm(b.title)} ${learnNorm(b.authors[0] ?? '')}`;
      if (out.twin) out.errors = ['Already in the library'];
      else if (seen.has(key)) out.errors = [`The same book as row ${seen.get(key)! + 1}`];
      seen.set(key, seen.get(key) ?? row);
      if (!out.errors.length && !dry) out.id = (await this.insert(b, by))._id;
    }
    const added = rows.filter((r) => r.id).length;
    if (added) this.changed();
    return { rows, added };
  }
  async edit(id: string, body: unknown, by: string): Promise<LibraryBookPage> {
    const was = await this.doc(id);
    const p = await this.fits(parse(LibraryBookEditSchema, body));
    const set = Object.fromEntries(Object.entries(p).filter(([k, v]) => v !== undefined && k in (body as object))); // prettier-ignore
    if (typeof set['isbn'] === 'string') set['isbn'] = set['isbn'].replace(/[\s-]/g, '');
    const next = { ...was, ...set } as LearnBookDoc;
    if (was.parts.length && !learnMayKeep(next.licence))
      throw wrong('The file is in our library, and this licence only allows a link. Choose another licence, or remove the book.'); // prettier-ignore
    // A published book must stay complete.
    if (was.state === 'published' || was.state === 'scheduled') {
      const own = await this.books.own();
      const before = this.missing(was, own);
      const gone = this.missing(next, own).filter((m) => !before.includes(m));
      if (gone.length) throw wrong(`This book is published, so it needs: ${list(gone)}`);
    }
    await this.c.books.updateOne(
      { _id: id },
      {
        $set: { ...set, ...(await this.drawn(next)), find: bookFind(next), changedAt: new Date() },
      },
    );
    const keys = Object.keys(set).filter((k) => JSON.stringify(was[k as keyof LearnBookDoc] ?? '') !== JSON.stringify(set[k])); // prettier-ignore
    if (keys.length)
      await this.note(by, 'edited', was, keys.map((k) => `${k}: ${short(was[k as keyof LearnBookDoc])} → ${short(set[k])}`).join('; ')); // prettier-ignore
    this.changed();
    return this.one(id);
  }

  // ─── files ────────────────────────────────────────────────────────────────

  private mayHold(d: LearnBookDoc) {
    if (!learnMayKeep(d.licence))
      throw wrong('This licence does not let us keep the file. Such a book is read on its own site: save its link instead.'); // prettier-ignore
    if (d.state === 'removed') throw wrong('Bring the book back first');
  }
  private async onceOnly(d: LearnBookDoc, bytes: Buffer): Promise<string> {
    const hash = createHash('sha256').update(bytes).digest('hex');
    const twin = await this.c.books.findOne({ hash, _id: { $ne: d._id }, state: { $ne: 'removed' } }); // prettier-ignore
    if (twin) throw new AppError('CONFLICT', `This file is already in the library: “${twin.title}”`, { twin: { id: twin._id, title: twin.title } }); // prettier-ignore
    return hash;
  }
  /** An EPUB or HTML file becomes chapters. A new file of a book keeps everybody's notes and places. */
  async file(id: string, format: unknown, bytes: Buffer, by: string) {
    const kind = parse(z.enum(LIBRARY_FORMATS), format);
    const d = await this.doc(id);
    this.mayHold(d);
    const hash = await this.onceOnly(d, bytes);
    let f;
    try {
      f = (kind === 'epub' ? readEpub : readHtml)(bytes, d.lang, d.title);
    } catch (e) {
      if (e instanceof BookTextError) throw wrong(e.message);
      throw e;
    }
    const moved = await this.write(d, f.parts);
    const cover = !d.cover && f.cover ? await this.keepCover(d._id, f.cover) : null;
    await this.c.books.updateOne(
      { _id: id },
      {
        $set: {
          parts: f.parts.map((p, n) => ({ n, title: p.title, words: p.words })),
          pages: [],
          words: f.words,
          level: d.level ?? f.level,
          hash,
          note: f.doubt,
          changedAt: new Date(),
          ...(cover ? { cover } : {}),
        },
      },
    );
    await this.c.bookPics.deleteMany({ book: id, set: { $nin: ['cover', 'art'] } });
    // A new text is looked through for pictures again.
    await this.c.books.updateOne({ _id: id }, { $unset: { art: '' } });
    await this.note(by, d.parts.length ? 'file replaced' : 'file added', d, `${kind.toUpperCase()}, ${f.parts.length} ${f.parts.length === 1 ? "chapter" : "chapters"}, ${f.words} words${moved ? `; ${moved} notes and places kept` : ''}`); // prettier-ignore
    this.changed();
    return { book: await this.one(id), about: f.about, pictures: f.pictures };
  }
  /** One page of a comic or a PDF, as a picture. Nobody sees it before `pagesDone`. */
  async piece(id: string, n: unknown, set: unknown, bytes: Buffer) {
    this.mayHold(await this.doc(id));
    const no = parse(z.coerce.number().int().min(0).max(PIECES_MOST - 1), n); // prettier-ignore
    const s = pieceSet(set);
    if (!bytes.length) throw wrong('This piece is empty');
    // Whatever an upload before this one left behind goes first.
    await this.c.bookPics.deleteMany({ book: id, $or: [{ set: s, n: no }, { set: { $regex: '^file:', $ne: s } }] }); // prettier-ignore
    await this.c.bookPics.insertOne({ _id: uuidv7(), book: id, set: s, n: no, type: PIECE, w: 0, h: 0, data: new Binary(bytes), url: null, tries: 0, triedAt: null, createdAt: new Date() }); // prettier-ignore
    return { n: no, size: bytes.length };
  }
  /** Puts the pieces together and forgets them. */
  async pieces(id: string, set: unknown, of: unknown): Promise<Buffer> {
    const many = parse(z.coerce.number().int().min(1).max(PIECES_MOST), of);
    const q = { book: id, set: pieceSet(set) };
    const got = await this.c.bookPics.find(q, { sort: { n: 1 } }).toArray();
    if (got.length !== many || got.some((p, i) => p.n !== i))
      throw wrong(`Only ${got.length} of ${many} parts of the file have arrived. Please upload it again.`); // prettier-ignore
    await this.c.bookPics.deleteMany(q);
    const whole = Buffer.concat(got.map((p) => Buffer.from(p.data!.buffer)));
    if (whole.length > LIBRARY_FILE_BYTES) throw wrong('This file is larger than 40 MB');
    return whole;
  }
  async page(id: string, n: unknown, set: unknown, bytes: Buffer) {
    const d = await this.doc(id);
    this.mayHold(d);
    const no = parse(z.coerce.number().int().min(0).max(LIBRARY_PAGES_MOST - 1), n); // prettier-ignore
    const p = this.picture(bytes);
    const s = parse(
      Id.refine((v) => v !== 'cover'),
      set,
    );
    await this.c.bookPics.deleteMany({ book: id, set: s, n: no });
    const pic = { _id: uuidv7(), book: id, set: s, n: no, ...p, data: new Binary(bytes), url: null, tries: 0, triedAt: null, createdAt: new Date() }; // prettier-ignore
    await this.c.bookPics.insertOne(pic);
    return { id: pic._id, w: p.w, h: p.h };
  }
  private picture(bytes: Buffer) {
    const p = pictureOf(bytes);
    if (!p || !p.w || !p.h) throw wrong('Use a JPG, PNG or WebP picture');
    if (bytes.length > LIBRARY_PIC_BYTES) throw wrong('This picture is too large');
    if (p.w > 12_000 || p.h > 12_000) throw wrong('This picture is too large: at most 12,000 dots a side'); // prettier-ignore
    return p;
  }
  async pagesDone(id: string, body: unknown, by: string): Promise<LibraryBookPage> {
    const { set, count: many, pieces, ...sent } = parse(PagesDoneSchema, body);
    const d = await this.doc(id);
    this.mayHold(d);
    const texts = pieces ? pageWords(await this.pieces(id, `${set}-words`, pieces)) : sent.texts;
    const pics = await this.c.bookPics.find({ book: id, set }, { sort: { n: 1 }, projection: { data: 0 } }).toArray(); // prettier-ignore
    if (pics.length !== many || pics.some((p, i) => p.n !== i))
      throw wrong(`Only ${pics.length} of ${many} pages have arrived. Please upload them again.`);
    const parts = pics.map((_, n) => {
      const text = (texts[n] ?? '').replace(/\r/g, '').trim();
      const blocks: LearnBlock[] = text.split(/\n{2,}/).filter((t) => t.trim()).map((t) => ({ t: 'p', s: [t.replace(/\s+/g, ' ').trim()] })); // prettier-ignore
      return { title: `Page ${n + 1}`, words: count(text), blocks };
    });
    const moved = await this.write(d, parts, true);
    const old = d.pages?.length ? 'pages replaced' : 'pages added';
    const first = pics[0]!._id;
    // Without a cover of its own, the first page is the cover.
    const ownCover = d.cover && !d.pages?.some((p) => p.id === d.cover);
    await this.c.books.updateOne(
      { _id: id },
      {
        $set: {
          parts: parts.map((p, n) => ({ n, title: p.title, words: p.words })),
          pages: pics.map((p) => ({ id: p._id, w: p.w, h: p.h })),
          words: parts.reduce((n, p) => n + p.words, 0),
          changedAt: new Date(),
          ...(ownCover ? {} : { cover: first }),
        },
        $unset: { hash: '' },
      },
    );
    await this.c.bookPics.deleteMany({ book: id, set: { $nin: [set, 'cover', 'art'] } });
    await this.note(by, old, d, `${many} pages${moved ? `; ${moved} notes and places kept` : ''}`);
    this.changed();
    return this.one(id);
  }
  private async keepCover(book: string, bytes: Buffer): Promise<string | null> {
    const p = pictureOf(bytes);
    if (!p || bytes.length > LIBRARY_PIC_BYTES) return null;
    await this.c.bookPics.deleteMany({ book, set: 'cover' });
    const _id = uuidv7();
    await this.c.bookPics.insertOne({ _id, book, set: 'cover', n: 0, ...p, data: new Binary(bytes), url: null, tries: 0, triedAt: null, createdAt: new Date() }); // prettier-ignore
    return _id;
  }
  async cover(id: string, bytes: Buffer | null, by: string): Promise<LibraryBookPage> {
    const d = await this.doc(id);
    let cover: string | null = null;
    if (bytes) {
      this.picture(bytes);
      cover = await this.keepCover(id, bytes);
    } else {
      await this.c.bookPics.deleteMany({ book: id, set: 'cover' });
      cover = d.pages?.[0]?.id ?? null;
    }
    await this.c.books.updateOne({ _id: id }, { $set: { cover, changedAt: new Date() } });
    await this.note(by, bytes ? (d.cover ? 'cover replaced' : 'cover added') : 'cover removed', d);
    this.changed();
    return this.one(id);
  }

  /**
   * Puts a text in place of the one before it. Highlights are looked up by their words, bookmarks by
   * theirs, and a reading place by its chapter; whatever is not found again stays with the person,
   * at the same share of the book.
   */
  private async write(d: LearnBookDoc, parts: { title: string; words: number; blocks: LearnBlock[] }[], paged = false): Promise<number> {
    const texts = parts.map((p) => textOf(p.blocks));
    const last = parts.length - 1;
    const near = (part: number, title: string): number => {
      const old = title || (d.parts[part]?.title ?? '');
      if (old && learnNorm(parts[part]?.title ?? '') === learnNorm(old)) return part;
      const at = parts.findIndex((p) => old && learnNorm(p.title) === learnNorm(old));
      if (at >= 0) return at;
      return Math.min(last, Math.round((part / Math.max(1, d.parts.length - 1)) * last));
    };
    const find = (quote: string, part: number): { part: number; from: number } | null => {
      if (!quote.trim()) return null;
      const order = [part, ...texts.keys()].filter((x, i, a) => x >= 0 && x <= last && a.indexOf(x) === i);
      for (const n of order) {
        const from = texts[n]!.indexOf(quote);
        if (from >= 0) return { part: n, from };
      }
      // Other spaces or line ends between the same words.
      const loose = new RegExp(quote.trim().split(/\s+/).slice(0, 60).map(escape).join('\\s+'), 'u');
      for (const n of order) {
        const from = texts[n]!.search(loose);
        if (from >= 0) return { part: n, from };
      }
      return null;
    };
    let kept = 0;
    if (d.parts.length) {
      for await (const n of this.c.notes.find({ kind: 'book', item: d._id })) {
        const to = near(n.part, n.partTitle);
        const hit = n.scope === 'words' || n.scope === 'page' ? find(n.quote, to) : null;
        const part = hit?.part ?? to;
        const place =
          n.scope === 'words'
            ? hit ? { from: hit.from, to: hit.from + n.quote.length } : { scope: 'part' as const, from: 0, to: 0 }
            : n.scope === 'page' ? { from: hit?.from ?? 0, to: hit?.from ?? 0 } : {};
        const from = 'from' in place ? (place.from ?? 0) : 0;
        const page = n.scope === 'all' ? null : learnNotePage({ parts, pages: paged ? parts : [] }, part, from, parts[part]?.blocks ?? []);
        await this.c.notes.updateOne({ _id: n._id }, { $set: { part, partTitle: parts[part]?.title ?? '', page, ...place } });
        kept++;
      }
      for await (const r of this.c.reading.find({ book: d._id })) {
        const marks = r.marks.map((m) => {
          const to = near(m.part, '');
          const hit = m.text ? find(m.text, to) : null;
          return hit ? { ...m, part: hit.part, at: hit.from / Math.max(1, texts[hit.part]!.length) } : { ...m, part: to };
        });
        const read = [...new Set((r.read ?? []).map((n) => near(n, '')))];
        await this.c.reading.updateOne({ _id: r._id }, { $set: { marks, read, part: near(r.part, '') } });
        kept++;
      }
    }
    // What was written for a chapter goes with the chapter of that name; the pages of a comic have none.
    const aids = new Map<number, LearnAid>();
    const arts = new Map<number, PartArt[]>();
    for await (const p of this.c.bookParts.find({ book: d._id, $or: [{ aid: { $exists: true } }, { 'art.hand': true }] }, { projection: { blocks: 0 } })) {
      const same = parts.findIndex((x) => p.title && learnNorm(x.title) === learnNorm(p.title));
      const to = parts[p.n] && learnNorm(parts[p.n]!.title) === learnNorm(p.title) ? p.n : same;
      if (to >= 0 && p.aid && !aids.has(to)) aids.set(to, p.aid);
      // Pictures the team put in go along; drawings and photographs belong to the old text.
      const own = (p.art ?? []).filter((a) => a.kind === 'picture' || a.kind === 'diagram');
      if (to >= 0 && own.length && !arts.has(to))
        arts.set(to, own.map((a) => ({ ...a, after: Math.min(a.after, parts[to]!.blocks.length - 1) })));
    }
    await this.c.bookParts.deleteMany({ book: d._id });
    for (let i = 0; i < parts.length; i += 50)
      await this.c.bookParts.insertMany(parts.slice(i, i + 50).map((p, k) => ({ _id: `${d._id}:${i + k}`, book: d._id, n: i + k, title: p.title, blocks: p.blocks, ...(aids.has(i + k) ? { aid: aids.get(i + k)! } : {}), ...(arts.has(i + k) ? { art: arts.get(i + k)! } : {}) })));
    return kept;
  } // prettier-ignore

  // ─── publishing ───────────────────────────────────────────────────────────

  async move(body: unknown, by: string): Promise<LibraryMoved> {
    const { ids, to, at, note } = parse(LibraryMoveSchema, body);
    const when = at ? new Date(at) : null;
    if (to === 'scheduled' && (!when || when.getTime() < Date.now() - 60_000))
      throw wrong('Choose a time that is still to come');
    const own = await this.books.own();
    const docs = await this.c.books.find({ _id: { $in: ids } }).toArray();
    const out: LibraryMoved = { moved: [], stayed: [] };
    for (const id of ids) {
      const d = docs.find((x) => x._id === id);
      if (!d) {
        out.stayed.push({ id, title: '', why: ['Not in the library'] });
        continue;
      }
      const why: string[] = [];
      if (!LIBRARY_FROM[to].includes(d.state)) why.push(`It is “${LEARN_BOOK_STATES[d.state]}”`);
      else if (to === 'published' || to === 'scheduled') why.push(...this.missing(d, own));
      if (why.length) {
        out.stayed.push({ id, title: d.title, why });
        continue;
      }
      const now = new Date();
      await this.c.books.updateOne(
        { _id: id },
        {
          $set: {
            state: to,
            note,
            changedAt: now,
            publishAt: to === 'scheduled' ? when : null,
            ...(to === 'published' ? { addedAt: now, linkOk: true } : {}),
          },
        },
      );
      await this.note(by, LIBRARY_MOVES[to].toLowerCase(), d, [`${LEARN_BOOK_STATES[d.state]} → ${LEARN_BOOK_STATES[to]}`, when && to === 'scheduled' ? when.toISOString() : '', note].filter(Boolean).join('; ')); // prettier-ignore
      out.moved.push(id);
    }
    if (out.moved.length) this.changed();
    return out;
  }

  // ─── languages, genres, ages, collections, template ───────────────────────

  private async saveOwn(own: LibraryShelves, by: string) {
    await this.c.settings.updateOne(
      { _id: 'library' },
      { $set: { policy: own, updatedAt: new Date(), updatedBy: by } },
      { upsert: true },
    );
    this.changed();
  }
  async putShelf(kindRaw: string, id: string, body: unknown, by: string): Promise<LibraryDesk> {
    const kind = parse(z.enum(LIBRARY_SHELF_KINDS), kindRaw) as LibraryShelfKind;
    const own = structuredClone(await this.books.own());
    const input = { ...(body as object), id };
    let name: string;
    if (kind === 'langs') {
      const x = parse(LibraryLangSchema, input);
      own.langs = [...own.langs.filter((l) => l.id !== id), x];
      name = x.name;
      await this.c.books.updateMany({ lang: id }, { $set: { rtl: x.rtl } });
    } else if (kind === 'ages') {
      const x = parse(LibraryAgeSchema, input);
      own.ages = [...own.ages.filter((a) => a.id !== id), x];
      name = x.name;
    } else {
      const { on, ...x } = parse(LibraryGenreSchema, input);
      const { policy } = await this.books.settings();
      const all = libraryGenres(own, policy);
      if (x.parent === id) throw wrong('A genre can’t be a part of itself');
      if (x.parent && all.find((g) => g.id === x.parent)?.parent !== null)
        throw wrong('Choose one of the main genres for it to stand in');
      if (isLearnBaseGenre(id) && x.parent) throw wrong('A genre of the app stays a main genre');
      if (all.some((g) => g.id !== id && learnNorm(g.name) === learnNorm(x.name)))
        throw new AppError('CONFLICT', `There is already a genre called “${x.name}”`);
      if (!isLearnBaseGenre(id)) own.genres = [...own.genres.filter((g) => g.id !== id), x];
      const names = { ...policy.names };
      if (isLearnBaseGenre(id)) names[id] = x.name;
      else delete names[id];
      const hiddenGenres = policy.hiddenGenres.filter((g) => g !== id);
      if (!on) hiddenGenres.push(id);
      await this.c.settings.updateOne(
        { _id: 'books' },
        {
          $set: {
            policy: { ...policy, names, hiddenGenres },
            updatedAt: new Date(),
            updatedBy: by,
          },
        },
        { upsert: true },
      );
      name = x.name;
      if (!isLearnBaseGenre(id))
        await this.c.books.updateMany({ 'genres.0': id }, { $set: { look: x.look } });
    }
    await this.saveOwn(own, by);
    await this.note(by, `${ONE[kind]} saved`, null, `${name} (${id})`);
    return this.desk();
  }
  /** Only what an admin added, and only while no book stands on it. */
  async dropShelf(kindRaw: string, id: string, by: string): Promise<LibraryDesk> {
    const kind = parse(z.enum(LIBRARY_SHELF_KINDS), kindRaw) as LibraryShelfKind;
    const own = structuredClone(await this.books.own());
    const field = { langs: 'lang', genres: 'genres', ages: 'age' }[kind];
    const n = await this.c.books.countDocuments({ [field]: id, state: { $ne: 'removed' } });
    const rows = own[kind] as { id: string }[];
    if (!rows.some((x) => x.id === id)) throw notFound('Shelf');
    if (kind === 'genres' && own.genres.some((g) => g.parent === id))
      throw new AppError('CONFLICT', 'Other genres stand in this one. Move them first.');
    if (n) throw new AppError('CONFLICT', `${n} books stand here. Move them first, or switch it off.`); // prettier-ignore
    (own as unknown as Record<string, unknown>)[kind] = rows.filter((x) => x.id !== id);
    await this.saveOwn(own, by);
    await this.note(by, `${ONE[kind]} deleted`, null, id);
    return this.desk();
  }
  async putTemplate(body: unknown, by: string): Promise<LibraryDesk> {
    const template = parse(LibraryTemplateSchema, body);
    await this.saveOwn({ ...(await this.books.own()), template }, by);
    await this.note(by, 'template saved', null, `Mandatory: ${list(template.must)}`);
    return this.desk();
  }
  /** All collections in their order; the ones for the home page are its rows. */
  async putCollections(body: unknown, by: string): Promise<LibraryDesk> {
    const { collections } = parse(z.object({ collections: z.array(LearnCollectionSchema).max(40) }).strict(), body); // prettier-ignore
    if (new Set(collections.map((x) => x.id)).size !== collections.length)
      throw wrong('Two collections can’t have the same id');
    const policy = await this.reads.policy();
    const was = new Map(policy.collections.map((x) => [x.id, JSON.stringify(x)]));
    await this.c.settings.updateOne(
      { _id: 'knowledge' },
      { $set: { policy: { ...policy, collections }, updatedAt: new Date(), updatedBy: by } },
      { upsert: true },
    );
    const names = collections.filter((x) => was.get(x.id) !== JSON.stringify(x)).map((x) => x.name);
    const gone = [...was.keys()].filter((id) => !collections.some((x) => x.id === id));
    await this.note(by, 'collections saved', null, [names.length ? `Changed: ${list(names)}` : '', gone.length ? `Deleted: ${list(gone)}` : ''].filter(Boolean).join('; ') || 'New order'); // prettier-ignore
    this.changed();
    return this.desk();
  }

  // ─── reports ──────────────────────────────────────────────────────────────

  async reports(open: boolean): Promise<LibraryReport[]> {
    const rows = await this.c.reports
      .find(
        { item: /^book:/, open },
        { sort: { createdAt: -1 }, limit: 300, projection: { userId: 0 } },
      ) // prettier-ignore
      .toArray();
    const docs = await this.c.books.find({ _id: { $in: rows.map((r) => r.item.slice(5)) } }, { projection: { title: 1 } }).toArray(); // prettier-ignore
    const names = new Map(docs.map((d) => [d._id, d.title]));
    return rows.map((r) => ({ id: r._id, book: r.item.slice(5), title: names.get(r.item.slice(5)) ?? r.about, text: r.text, open: r.open, note: r.note, createdAt: r.createdAt.toISOString() })); // prettier-ignore
  }
  async answer(id: string, body: unknown, by: string) {
    const a = parse(LibraryReportAnswerSchema, body);
    const r = await this.c.reports.findOneAndUpdate({ _id: id, item: /^book:/ }, { $set: a });
    if (!r) throw notFound('Report');
    await this.note(by, a.open ? 'report opened again' : 'report settled', { _id: r.item.slice(5), title: r.about }, a.note); // prettier-ignore
    this.changed();
    return { ok: true };
  }
}
const ONE: Record<LibraryShelfKind, string> = { langs: 'language', genres: 'genre', ages: 'age group' }; // prettier-ignore
const logView = (l: LearnLibraryLogDoc): LibraryLogRow => ({ id: l._id, at: l.at.toISOString(), by: l.by.replace(/^madp:/, ''), action: l.action, book: l.book, title: l.title, detail: l.detail }); // prettier-ignore
const short = (v: unknown) => {
  const s = typeof v === 'string' ? v : v === undefined || v === null ? '' : JSON.stringify(v);
  return s ? (s.length > 80 ? `${s.slice(0, 80)}…` : s) : '(empty)';
};
