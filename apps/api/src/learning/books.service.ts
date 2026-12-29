import { Inject, Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  DEFAULT_LEARN_BOOK_POLICY,
  LEARN_BOOK_PAGE,
  LEARN_GENRES,
  LEARN_GENRE_IDS,
  LEARN_MARKS_MOST,
  LEARN_TREND_LEAST,
  LearnBookPolicySchema,
  LearnBookQuerySchema,
  LearnMarkSchema,
  LearnProgressSchema,
  LearnShelveSchema,
  learnBookRules,
  learnNorm,
  uuidv7,
  type LearnBook,
  type LearnBookList,
  type LearnBookPage,
  type LearnBookPart,
  type LearnBookPolicy,
  type LearnBookStart,
  type LearnCollection,
  type LearnFound,
  type LearnGenre,
  type LearnLang,
  type LearnMark,
  type LearnReadingRow,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { LearnBookDoc, LearnReadingDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { REDIS } from '../redis/redis.module.js';
import { countryOfIp } from '../panel-network/ip-country.js';
import { LearningService } from './learning.service.js';

const TTL_MS = 10_000;
const START_MS = 60_000;
const SHELF = 18;
const LIBRARY_MOST = 500;
const FOUND_MOST = 60;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PartNo = z.coerce.number().int().min(0).max(5000);

export const bookFind = (b: Pick<LearnBookDoc, 'title' | 'authors' | 'text' | 'publisher'>) =>
  learnNorm(`${b.title} ${b.authors.join(' ')} ${b.publisher} ${b.text}`).slice(0, 1200);

/** What everybody sees of a book. */
export const bookView = (d: LearnBookDoc): LearnBook => ({
  id: d._id,
  title: d.title,
  authors: d.authors,
  text: d.text,
  genres: d.genres,
  lang: d.lang,
  publisher: d.publisher,
  year: d.year,
  licence: d.licence,
  source: d.source,
  age: d.age,
  level: d.level,
  featured: d.featured,
  addedAt: d.addedAt.toISOString(),
  words: d.words,
  parts: d.parts.length,
});

/**
 * Free E-Book Library for its readers (docs/learning-hub.md → Books). A book's text leaves this
 * place one chapter at a time, to a signed-in person, as paragraphs and never as a file.
 */
@Injectable()
export class LearnBooksService {
  private policyCache: { at: number; policy: LearnBookPolicy; updatedAt: Date | null } | null =
    null;
  private startCache: { at: number; v: LearnBookStart } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly learning: LearningService,
    private readonly limits: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private get c() {
    return this.db.learning;
  }
  async settings() {
    if (this.policyCache && Date.now() - this.policyCache.at < TTL_MS) return this.policyCache;
    const d = await this.c.settings.findOne({ _id: 'books' });
    const r = LearnBookPolicySchema.safeParse(d?.policy ?? {});
    return (this.policyCache = {
      at: Date.now(),
      policy: r.success ? r.data : DEFAULT_LEARN_BOOK_POLICY,
      updatedAt: d?.updatedAt ?? null,
    });
  }
  /** The console changed something: the next question gets a fresh answer. */
  forget() {
    this.policyCache = null;
    this.startCache = null;
  }
  private visible(p: LearnBookPolicy): Filter<LearnBookDoc> {
    return {
      state: 'published',
      linkOk: true,
      ...(p.hiddenGenres.length
        ? { genres: { $in: LEARN_GENRE_IDS.filter((g) => !p.hiddenGenres.includes(g)) } }
        : {}),
    };
  }

  // ─── finding a book ───────────────────────────────────────────────────────

  /** Where rights stand in the way, the console closes the library by country. */
  async away(ip: string | null): Promise<boolean> {
    const { policy } = await this.settings();
    if (!policy.offCountries.length) return false;
    const c = await countryOfIp(ip);
    return !!c && policy.offCountries.includes(c);
  }
  async open(ip: string | null) {
    if (await this.away(ip)) throw notFound('Library');
  }
  async start(ip: string | null = null): Promise<LearnBookStart> {
    const v = await this.offer();
    return (await this.away(ip))
      ? { on: false, total: 0, here: 0, genres: [], langs: [], featured: [], fresh: [], mostRead: [] }
      : v;
  } // prettier-ignore
  private async offer(): Promise<LearnBookStart> {
    if (this.startCache && Date.now() - this.startCache.at < START_MS) return this.startCache.v;
    const { policy } = await this.settings();
    const match = this.visible(policy);
    const some = async (f: Filter<LearnBookDoc>, sort: Record<string, 1 | -1>) =>
      (await this.c.books.find({ $and: [match, f] }, { sort, limit: SHELF }).toArray()).map(bookView); // prettier-ignore
    const [total, here, genres, langs, featured, fresh, mostRead] = await Promise.all([
      this.c.books.countDocuments(match),
      this.c.books.countDocuments({ ...match, words: { $gt: 0 } }),
      this.c.books
        .aggregate<{ _id: LearnGenre; n: number }>([
          { $match: match },
          { $unwind: '$genres' },
          { $group: { _id: '$genres', n: { $sum: 1 } } },
          { $sort: { n: -1, _id: 1 } },
        ])
        .toArray(),
      this.c.books
        .aggregate<{ _id: LearnLang; n: number }>([
          { $match: match },
          { $group: { _id: '$lang', n: { $sum: 1 } } },
          { $sort: { n: -1, _id: 1 } },
        ])
        .toArray(),
      some({ featured: true }, { rank: 1, _id: 1 }),
      some({}, { addedAt: -1, _id: -1 }),
      some({ readers: { $gte: LEARN_TREND_LEAST } }, { readers: -1, _id: 1 }),
    ]);
    const v: LearnBookStart = {
      on: policy.on,
      total,
      here,
      genres: genres.filter((g) => !policy.hiddenGenres.includes(g._id)).map((g) => ({ id: g._id, name: policy.names[g._id] ?? LEARN_GENRES[g._id], n: g.n })), // prettier-ignore
      langs: langs.map((l) => ({ id: l._id, n: l.n })),
      featured,
      fresh,
      mostRead,
    };
    this.startCache = { at: Date.now(), v };
    return v;
  }

  /** A collection of the console: its own list in its own order, or a genre and words. */
  async shelf(x: Pick<LearnCollection, 'books' | 'genre' | 'words'>, most: number) {
    const { policy } = await this.settings();
    const and: Filter<LearnBookDoc>[] = [this.visible(policy)];
    if (!policy.on) return { n: 0, books: [] };
    if (x.books.length) and.push({ _id: { $in: x.books } });
    else {
      if (x.genre) and.push({ genres: x.genre });
      for (const w of learnNorm(x.words).split(' ').filter(Boolean)) and.push({ find: { $regex: escape(w) } }); // prettier-ignore
    }
    const [n, rows] = await Promise.all([
      this.c.books.countDocuments({ $and: and }),
      this.c.books.find({ $and: and }, { sort: { featured: -1, rank: 1, _id: 1 }, limit: x.books.length || most }).toArray(), // prettier-ignore
    ]);
    if (x.books.length) rows.sort((a, b) => x.books.indexOf(a._id) - x.books.indexOf(b._id));
    return { n, books: rows.slice(0, most).map(bookView) };
  }
  /** By the genres somebody follows, else those of the books in their library; never one they have. */
  async forYou(ctx: TenantContext, follow: readonly LearnGenre[], most: number) {
    const { policy } = await this.settings();
    const mine = await this.c.reading
      .find(
        { owner: await this.learning.owner(ctx) },
        { sort: { updatedAt: -1 }, limit: LIBRARY_MOST, projection: { book: 1 } },
      ) // prettier-ignore
      .toArray();
    let genres = [...follow];
    if (!genres.length && mine.length) {
      const read = await this.c.books.find({ _id: { $in: mine.slice(0, 40).map((m) => m.book) } }, { projection: { genres: 1 } }).toArray(); // prettier-ignore
      const n = new Map<LearnGenre, number>();
      for (const b of read) for (const g of b.genres) n.set(g, (n.get(g) ?? 0) + 1);
      genres = [...n].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => g); // prettier-ignore
    }
    if (!policy.on || !genres.length) return { list: [], why: null };
    const have = mine.map((m) => m.book);
    // A few of each, in turn, so one genre doesn't push the others out.
    const shelves = await Promise.all(
      genres.slice(0, 6).map((g) =>
        this.c.books
          .find(
            { $and: [this.visible(policy), { genres: g, _id: { $nin: have } }] },
            { sort: { featured: -1, rank: 1, _id: 1 }, limit: most },
          ) // prettier-ignore
          .toArray(),
      ),
    );
    const list: LearnBookDoc[] = [];
    for (let i = 0; i < most; i++)
      for (const s of shelves) if (s[i] && !list.some((b) => b._id === s[i]!._id)) list.push(s[i]!);
    return { list: list.slice(0, most).map(bookView), why: follow.length ? ('follow' as const) : ('read' as const) }; // prettier-ignore
  }

  async list(query: unknown): Promise<LearnBookList> {
    const q = parse(LearnBookQuerySchema, query);
    const { policy } = await this.settings();
    if (!policy.on) return { items: [], total: 0 };
    const and: Filter<LearnBookDoc>[] = [this.visible(policy)];
    if (q.genre) and.push({ genres: q.genre });
    if (q.lang) and.push({ lang: q.lang });
    if (q.author) and.push({ authors: q.author });
    if (q.licence) and.push({ licence: q.licence });
    if (q.age) and.push({ age: q.age });
    if (q.level) and.push({ level: q.level });
    if (q.read) and.push({ words: q.read === 'here' ? { $gt: 0 } : 0 });
    if (q.from !== undefined) and.push({ year: { $gte: q.from } });
    if (q.to !== undefined) and.push({ year: { $ne: null, $lte: q.to } });
    for (const w of learnNorm(`${q.q ?? ''} ${q.subject ?? ''}`)
      .split(' ')
      .filter(Boolean)
      .slice(0, 8))
      // prettier-ignore
      and.push({ find: { $regex: escape(w) } });
    const sort: Record<string, 1 | -1> = {
      best: { featured: -1, rank: 1, _id: 1 } as const,
      new: { addedAt: -1, _id: -1 } as const,
      read: { readers: -1, rank: 1, _id: 1 } as const,
      title: { title: 1, _id: 1 } as const,
    }[q.sort];
    const match = { $and: and };
    const [rows, total] = await Promise.all([
      this.c.books
        .find(match, { sort, skip: q.page * LEARN_BOOK_PAGE, limit: LEARN_BOOK_PAGE })
        .collation({ locale: 'en', strength: 1, numericOrdering: true })
        .toArray(),
      this.c.books.countDocuments(match),
    ]);
    return { items: rows.map(bookView), total };
  }

  async one(id: string): Promise<LearnBookDoc> {
    const { policy } = await this.settings();
    const d = policy.on && (await this.c.books.findOne({ ...this.visible(policy), _id: id }));
    if (!d) throw notFound('Book');
    return d;
  }
  async page(id: string): Promise<LearnBookPage> {
    const d = await this.one(id);
    return {
      ...bookView(d),
      rules: learnBookRules(d.licence, d.parts.length > 0),
      contents: d.parts.map((p) => ({ n: p.n, title: p.title, words: p.words })),
    };
  }

  // ─── reading ──────────────────────────────────────────────────────────────

  async part(ctx: TenantContext, id: string, no: unknown): Promise<LearnBookPart> {
    const n = parse(PartNo, no);
    const d = await this.one(id);
    if (learnBookRules(d.licence, d.parts.length > 0).read !== 'here') throw notFound('Chapter');
    await this.calm(ctx);
    const p = await this.c.bookParts.findOne({ book: id, n });
    if (!p) throw notFound('Chapter');
    return { n: p.n, title: p.title, blocks: p.blocks };
  }
  /** Nobody reads this fast; a program that copies the library does. */
  private async calm(ctx: TenantContext) {
    if (this.cfg.RATE_LIMIT_DISABLED) return;
    const { policy } = await this.settings();
    const hour = Math.floor(Date.now() / 3_600_000);
    const key = `learn:parts:${await this.learning.owner(ctx)}:${hour}`;
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, 3600);
    if (n > policy.partsAnHour)
      throw new AppError(
        'RATE_LIMITED',
        'You have opened very many chapters in a short time. Please go on in a while.',
        undefined,
        (hour + 1) * 3_600_000 - Date.now(),
      );
  }
  async search(ctx: TenantContext, id: string, query: unknown): Promise<LearnFound[]> {
    const q = parse(z.string().trim().min(2).max(60), query);
    await this.one(id);
    await this.limits.consume('learn_find', ctx.userId);
    const out: LearnFound[] = [];
    const want = q.toLocaleLowerCase();
    for await (const p of this.c.bookParts.find({ book: id }, { sort: { n: 1 } })) {
      const text = p.blocks.map((b) => b.s.join('')).join('\n');
      const low = text.toLocaleLowerCase();
      // Some letters get longer in lower case; then positions would not fit.
      const hay = low.length === text.length ? low : text;
      for (let at = hay.indexOf(want); at >= 0; at = hay.indexOf(want, at + want.length)) {
        out.push({
          part: p.n,
          title: p.title,
          at: at / Math.max(1, text.length),
          before: text
            .slice(Math.max(0, at - 50), at)
            .replace(/\s+/g, ' ')
            .replace(/^\S*\s/, ''),
          hit: text.slice(at, at + q.length),
          after: text.slice(at + q.length, at + q.length + 60).replace(/\s+/g, ' ').replace(/\s\S*$/, ''), // prettier-ignore
        });
        if (out.length >= FOUND_MOST) return out;
      }
    }
    return out;
  }

  // ─── my library ───────────────────────────────────────────────────────────

  private row(r: LearnReadingDoc, book: LearnBookDoc): LearnReadingRow {
    const { part, at, percent, done, saved, favourite, marks, openedAt } = r;
    return { book: bookView(book), part, at, percent, done, saved, favourite, marks, openedAt: openedAt?.toISOString() ?? null }; // prettier-ignore
  }
  async library(ctx: TenantContext): Promise<LearnReadingRow[]> {
    const owner = (await this.learning.mine(ctx))._id;
    const rows = await this.c.reading
      .find({ owner }, { sort: { updatedAt: -1 }, limit: LIBRARY_MOST })
      .toArray();
    // A book taken out of the library since then disappears here too.
    const books = await this.c.books
      .find({ _id: { $in: rows.map((r) => r.book) }, state: 'published' })
      .toArray();
    const byId = new Map(books.map((b) => [b._id, b]));
    return rows.flatMap((r) => (byId.has(r.book) ? [this.row(r, byId.get(r.book)!)] : []));
  }
  async mineOf(ctx: TenantContext, id: string): Promise<LearnReadingRow | null> {
    const book = await this.one(id);
    const r = await this.c.reading.findOne({ owner: await this.learning.owner(ctx), book: id });
    return r ? this.row(r, book) : null;
  }
  private async touch(ctx: TenantContext, d: LearnBookDoc, set: Partial<LearnReadingDoc>) {
    const owner = (await this.learning.mine(ctx))._id;
    const blank = { part: 0, at: 0, percent: 0, done: false, saved: false, favourite: false, openedAt: null }; // prettier-ignore
    const first = Object.fromEntries(Object.entries(blank).filter(([k]) => !(k in set)));
    const was = await this.c.reading.findOneAndUpdate(
      { owner, book: d._id },
      {
        $set: { ...set, updatedAt: new Date() },
        $setOnInsert: { _id: uuidv7(), marks: [], ...first },
      },
      { upsert: true, returnDocument: 'before' },
    );
    // One person is one reader, however often they come back.
    if (set.openedAt && !was?.openedAt)
      await this.c.books.updateOne({ _id: d._id }, { $inc: { readers: 1 } });
    return owner;
  }
  /** Where they are now. A linked book is only noted as opened. */
  async progress(ctx: TenantContext, id: string, body: unknown) {
    const { part, at } = parse(LearnProgressSchema, body);
    const d = await this.one(id);
    const now = new Date();
    if (!d.parts.length) {
      await this.touch(ctx, d, { openedAt: now });
      return { ok: true, percent: 0, done: false };
    }
    const here = d.parts[part];
    if (!here) throw notFound('Chapter');
    const before = d.parts.slice(0, part).reduce((n, p) => n + p.words, 0);
    const percent = Math.min(100, Math.round((100 * (before + at * here.words)) / Math.max(1, d.words))); // prettier-ignore
    const done = part === d.parts.length - 1 && at >= 0.98;
    await this.touch(ctx, d, { part, at, percent, openedAt: now, ...(done ? { done } : {}) });
    return { ok: true, percent, done };
  }
  async shelve(ctx: TenantContext, id: string, body: unknown) {
    await this.touch(ctx, await this.one(id), parse(LearnShelveSchema, body));
    return { ok: true };
  }
  async addMark(ctx: TenantContext, id: string, body: unknown): Promise<LearnMark> {
    const m = parse(LearnMarkSchema, body);
    const d = await this.one(id);
    if (!d.parts[m.part]) throw notFound('Chapter');
    const owner = await this.touch(ctx, d, {});
    const mark: LearnMark = { id: uuidv7(), ...m, on: new Date().toISOString() };
    const r = await this.c.reading.updateOne(
      { owner, book: id, [`marks.${LEARN_MARKS_MOST - 1}`]: { $exists: false } },
      { $push: { marks: mark } },
    );
    if (!r.matchedCount)
      throw new AppError('CONFLICT', `You can keep up to ${LEARN_MARKS_MOST} bookmarks in a book`);
    return mark;
  }
  async removeMark(ctx: TenantContext, id: string, mark: string) {
    await this.c.reading.updateOne(
      { owner: await this.learning.owner(ctx), book: id },
      { $pull: { marks: { id: mark } } },
    );
    return { ok: true };
  }
  /** Out of the person's library, with place and bookmarks. */
  async remove(ctx: TenantContext, id: string) {
    await this.c.reading.deleteOne({ owner: await this.learning.owner(ctx), book: id });
    return { ok: true };
  }
  /** Forgets what was opened; saved books, favourites and bookmarks stay. */
  async clearHistory(ctx: TenantContext) {
    const owner = await this.learning.owner(ctx);
    await this.c.reading.deleteMany({ owner, saved: false, favourite: false, 'marks.0': { $exists: false } }); // prettier-ignore
    await this.c.reading.updateMany({ owner }, { $set: { openedAt: null, part: 0, at: 0, percent: 0, done: false } }); // prettier-ignore
    return { ok: true };
  }
}
