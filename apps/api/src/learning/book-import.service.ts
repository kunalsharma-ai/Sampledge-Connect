import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common'; // prettier-ignore
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { brotliDecompress, gunzipSync } from 'node:zlib';
import type { Redis } from 'ioredis';
import {
  LearnBookInputSchema,
  uuidv7,
  type LearnBlock,
  type LearnBookInput,
  type LearnBookPolicy,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { LearnBookDoc, LearnBookPicDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { assertFetchableUrl, getOnce, safeFetch } from '../link-previews/safe-fetch.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { GUTENBERG_CATALOG, csvRows, doabUrl, gutenbergText, readCatalogRow, readDoab, type FoundBook } from './book-sources.js'; // prettier-ignore
import { LearnBookArtService } from './book-art.service.js';
import { BookTextError, readBook } from './book-text.js';
import { LearnBooksService, bookFind } from './books.service.js';

const DAY = 86_400_000;
const TICK_MS = 5000;
const REST_MS = 60_000;
const ILLUSTRATE_MS = 2000;
const LOCK = 'learn:books:lock';
const LOCK_MS = 5 * 60_000;
const TRIES = 4;
const BOOK_BYTES = 9_000_000;
/** No new books are looked for while this many wait for an answer. */
const QUEUE_MOST = 400;
const LINK_DAYS = 30;
const SHIPPED = 'Text of our own: ';
const STARTER = new URL('../../assets/learning/books.json.gz', import.meta.url);
/** Books in many languages, comics and children's stories, and the texts of the books among them. */
const WORLD = new URL('../../assets/learning/library.json.gz', import.meta.url);
const textsOf = (lang: string) => new URL(`../../assets/learning/texts/${lang}.json.br`, import.meta.url); // prettier-ignore
type ShippedText = Record<string, { title: string; words: number; blocks: LearnBlock[] }[]>;
export interface WorldBooks {
  version: number;
  books: {
    id: string;
    book: Partial<LearnBookInput> & Pick<LearnBookInput, 'title' | 'genres' | 'lang' | 'licence' | 'source'>; // prettier-ignore
    featured?: boolean;
    rank: number;
    /** Language whose file holds the text. */
    text?: string;
    /** Pages of a comic, at their source. */
    pages?: string[];
  }[];
}

export interface StarterBooks {
  version: number;
  books: (FoundBook & { featured?: boolean })[];
}

/**
 * Fills the library (docs/learning-hub.md → Books): first the list that comes with the app, one
 * book every few seconds, then a few new ones each week that wait for a person's approval.
 */
@Injectable()
export class LearnBookImport implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('LearnBooks');
  private timer?: NodeJS.Timeout;
  private busy = false;
  private restUntil = 0;

  /** Replaced in tests: nothing on the internet is opened there. */
  fetchBytes = async (url: string, maxBytes: number): Promise<Buffer> => {
    const r = await safeFetch(url, { maxBytes, timeoutMs: 60_000 });
    if (r.status !== 200) throw new Error(`The source answered ${r.status}`);
    if (r.body.length >= maxBytes) throw new BookTextError('Too long for the reader');
    return r.body;
  };
  fetchStatus = async (url: string): Promise<number> =>
    (await getOnce(assertFetchableUrl(url), 1, 15_000, 'text/html')).status;

  constructor(
    private readonly db: TenantDb,
    private readonly books: LearnBooksService,
    private readonly realtime: RealtimePublisher,
    private readonly art: LearnBookArtService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call the steps directly
    this.restUntil = Date.now() + 20_000;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }
  private get c() {
    return this.db.learning;
  }

  private async tick() {
    if (this.busy || Date.now() < this.restUntil) return;
    this.busy = true;
    try {
      await runJob('learning.books', async () => {
        const token = randomUUID();
        // One server at a time, so the source never sees more than one reader.
        if ((await this.redis.set(LOCK, token, 'PX', LOCK_MS, 'NX')) !== 'OK') {
          this.restUntil = Date.now() + REST_MS;
          return;
        }
        try {
          if (!(await this.step())) this.restUntil = Date.now() + REST_MS;
        } finally {
          if ((await this.redis.get(LOCK).catch(() => null)) === token) await this.redis.del(LOCK);
        }
      });
    } finally {
      this.busy = false;
    }
  }
  /** One small piece of work. False: nothing to do for now. */
  async step(): Promise<boolean> {
    const { policy } = await this.books.settings();
    if (!policy.on) return false;
    if (await this.publishDue()) return true;
    if (await this.seedWorld()) return true;
    if (await this.shipped()) return true;
    if (await this.seed()) return true;
    await this.illustrate();
    // Texts and drawings take turns: with a thousand texts to come, or a source that can't be
    // reached, the books that are here already would wait for hours, or days, for theirs.
    this.drawingsTurn = !this.drawingsTurn;
    if (this.drawingsTurn && (await this.drawings())) return true;
    if (await this.fetchNext()) return true;
    if (!this.drawingsTurn && (await this.drawings())) return true;
    const d = await this.c.settings.findOne({ _id: 'books' }, { projection: { lastRunAt: 1 } });
    if (!d?.lastRunAt || Date.now() - d.lastRunAt.getTime() > 7 * DAY) {
      await this.tidy();
      await this.discover(policy, d?.lastRunAt ?? null);
      return true;
    }
    await this.tryLink();
    return false;
  }

  /** Pages whose upload was never finished. */
  async tidy() {
    const old = await this.c.bookPics.aggregate<{ _id: { book: string; set: string } }>([{ $match: { set: { $nin: ['cover', 'art', 'photo'] }, url: null, createdAt: { $lt: new Date(Date.now() - DAY) } } }, { $group: { _id: { book: '$book', set: '$set' } } }]).toArray(); // prettier-ignore
    for (const { _id } of old) {
      const used = await this.c.bookPics.findOne({ ..._id }, { projection: { _id: 1 } });
      if (used && !(await this.c.books.countDocuments({ _id: _id.book, 'pages.id': used._id })))
        await this.c.bookPics.deleteMany({ ..._id });
    }
    // Pictures for a text that were sent and never put in.
    const art = await this.c.bookPics.find({ set: 'art', createdAt: { $lt: new Date(Date.now() - DAY) } }, { projection: { book: 1 } }).toArray(); // prettier-ignore
    for (const p of art)
      if (!(await this.c.bookParts.countDocuments({ book: p.book, 'art.pic': p._id })))
        await this.c.bookPics.deleteOne({ _id: p._id });
  }

  // ─── the list that comes with the app ─────────────────────────────────────

  readStarter = (): StarterBooks | null =>
    existsSync(STARTER)
      ? (JSON.parse(gunzipSync(readFileSync(STARTER)).toString('utf8')) as StarterBooks)
      : null;
  private starterVersion: number | null = null;
  async seed(): Promise<boolean> {
    const d = await this.c.settings.findOne({ _id: 'books' }, { projection: { starter: 1 } });
    if (this.starterVersion !== null && d?.starter === this.starterVersion) return false;
    const list = this.readStarter();
    if (!list) return false;
    this.starterVersion = list.version;
    if (d?.starter === list.version) return false;
    // Somebody may have hidden or changed a book: what is there already stays as it is.
    for (let i = 0; i < list.books.length; i += 500)
      await this.c.books.bulkWrite(
        list.books.slice(i, i + 500).map((f, k) => {
          const doc = this.doc(f, { starter: true, rank: i + k, featured: !!f.featured });
          return {
            updateOne: { filter: { _id: f.id }, update: { $setOnInsert: doc }, upsert: true },
          };
        }),
        { ordered: false },
      );
    await this.c.settings.updateOne(
      { _id: 'books' },
      {
        $set: { starter: list.version, lastRunAt: new Date() },
        $setOnInsert: { policy: {}, updatedAt: null, updatedBy: null },
      },
      { upsert: true },
    );
    this.changed();
    this.log.log(`${list.books.length} books on the first list`);
    return true;
  }
  // ─── books of many languages, comics, children's stories ─────────────────

  readWorld = (): WorldBooks | null =>
    existsSync(WORLD)
      ? (JSON.parse(gunzipSync(readFileSync(WORLD)).toString('utf8')) as WorldBooks)
      : null;
  readTexts = async (lang: string): Promise<ShippedText> =>
    JSON.parse(
      (await promisify(brotliDecompress)(readFileSync(textsOf(lang)))).toString('utf8'),
    ) as ShippedText;
  private worldVersion: number | null = null;
  async seedWorld(): Promise<boolean> {
    const d = await this.c.settings.findOne({ _id: 'books' }, { projection: { world: 1 } });
    if (this.worldVersion !== null && d?.world === this.worldVersion) return false;
    const list = this.readWorld();
    if (!list) return false;
    this.worldVersion = list.version;
    if (d?.world === list.version) return false;
    const have = new Set(await this.c.books.distinct('_id', { _id: { $in: list.books.map((b) => b.id) } })); // prettier-ignore
    const fresh = list.books.filter((b) => !have.has(b.id));
    for (let i = 0; i < fresh.length; i += 200) {
      const pics: LearnBookPicDoc[] = [];
      const docs = fresh.slice(i, i + 200).map((b) => {
        const book = LearnBookInputSchema.parse(b.book);
        const doc = this.doc({ id: b.id, book }, { starter: true, rank: b.rank, featured: !!b.featured }); // prettier-ignore
        // Its text lies in our own files: `shipped` brings it in.
        if (b.text) return { ...doc, state: 'waiting' as const, note: SHIPPED + b.text };
        if (!b.pages) return doc;
        const now = new Date();
        const own = b.pages.map((url, n) => ({ _id: uuidv7(), book: b.id, set: 'source', n, type: '', w: 0, h: 0, data: null, url, tries: 0, triedAt: null, createdAt: now })); // prettier-ignore
        pics.push(...own);
        return {
          ...doc,
          cover: own[0]!._id,
          pages: own.map((p) => ({ id: p._id, w: 0, h: 0 })),
          parts: own.map((_, n) => ({ n, title: `Page ${n + 1}`, words: 0 })),
        };
      });
      if (pics.length) {
        await this.c.bookPics.deleteMany({ book: { $in: docs.map((d) => d._id) } });
        await this.c.bookPics.insertMany(pics);
        // So that search, bookmarks and notes find every page.
        await this.c.bookParts.deleteMany({ book: { $in: docs.map((d) => d._id) } });
        await this.c.bookParts.insertMany(pics.map((p) => ({ _id: `${p.book}:${p.n}`, book: p.book, n: p.n, title: `Page ${p.n + 1}`, blocks: [] }))); // prettier-ignore
      }
      await this.c.books.insertMany(docs);
    }
    await this.c.settings.updateOne(
      { _id: 'books' },
      {
        $set: { world: list.version },
        $setOnInsert: { policy: {}, updatedAt: null, updatedBy: null },
      },
      { upsert: true },
    );
    this.changed();
    this.log.log(`${fresh.length} books of many languages added`);
    return true;
  }
  /** Brings in the texts that come with the app, one language at a time. */
  async shipped(): Promise<boolean> {
    const next = await this.c.books.findOne({ state: 'waiting', note: { $regex: `^${SHIPPED}` } }, { sort: { rank: 1 } }); // prettier-ignore
    if (!next) return false;
    const lang = next.note.slice(SHIPPED.length);
    const texts = await this.readTexts(lang);
    const waiting = await this.c.books.find({ state: 'waiting', note: SHIPPED + lang }).toArray();
    for (const d of waiting) {
      const parts = texts[d._id];
      if (!parts?.length) {
        await this.c.books.updateOne({ _id: d._id }, { $set: { state: 'failed', note: 'Its text is missing' } }); // prettier-ignore
        continue;
      }
      await this.c.bookParts.deleteMany({ book: d._id });
      for (let i = 0; i < parts.length; i += 50)
        await this.c.bookParts.insertMany(parts.slice(i, i + 50).map((p, k) => ({ _id: `${d._id}:${i + k}`, book: d._id, n: i + k, title: p.title, blocks: p.blocks }))); // prettier-ignore
      await this.c.books.updateOne(
        { _id: d._id, state: 'waiting' },
        {
          $set: {
            state: 'published',
            note: '',
            parts: parts.map((p, n) => ({ n, title: p.title, words: p.words })),
            words: parts.reduce((n, p) => n + p.words, 0),
            triedAt: new Date(),
            addedAt: new Date(),
          },
        },
      );
    }
    this.changed();
    return true;
  }
  /** Books whose hour has come. */
  async publishDue(): Promise<boolean> {
    const now = new Date();
    const due = await this.c.books.find({ state: 'scheduled', publishAt: { $lte: now } }, { limit: 100 }).toArray(); // prettier-ignore
    for (const d of due) {
      const r = await this.c.books.updateOne(
        { _id: d._id, state: 'scheduled' },
        { $set: { state: 'published', addedAt: now, publishAt: null, changedAt: now } },
      );
      if (r.modifiedCount)
        await this.c.libraryLog.insertOne({ _id: uuidv7(), at: now, by: 'schedule', action: 'published', book: d._id, title: d.title, detail: 'Its time had come' }); // prettier-ignore
    }
    if (due.length) this.changed();
    return due.length > 0;
  }

  doc(f: FoundBook, o: Partial<LearnBookDoc> = {}): LearnBookDoc {
    const now = new Date();
    const kept = f.id.startsWith('pg-');
    return {
      ...f.book,
      _id: f.id,
      state: kept ? 'waiting' : o.starter ? 'published' : 'review',
      starter: false,
      featured: false,
      rank: 100_000,
      words: 0,
      parts: [],
      note: '',
      tries: 0,
      readers: 0,
      linkOk: true,
      triedAt: kept ? null : now,
      find: bookFind(f.book),
      createdAt: now,
      addedAt: now,
      ...o,
    };
  }

  // ─── fetching a text ──────────────────────────────────────────────────────

  async fetchNext(): Promise<boolean> {
    const now = Date.now();
    const d = await this.c.books.findOne(
      {
        state: 'waiting',
        _id: /^pg-/,
        $or: [{ triedAt: null }, { triedAt: { $lt: new Date(now - 3 * 3_600_000) } }],
      },
      { sort: { featured: -1, rank: 1, _id: 1 } },
    );
    if (!d) return false;
    try {
      const html = (await this.fetchBytes(gutenbergText(d._id), BOOK_BYTES)).toString('utf8');
      const t = readBook(html, d.lang, d.title);
      const parts = await this.art.parts(d, t, gutenbergText(d._id));
      await this.c.bookParts.deleteMany({ book: d._id });
      // In pieces: a very long book is too much for one message to the database.
      for (let i = 0; i < parts.length; i += 50)
        await this.c.bookParts.insertMany(parts.slice(i, i + 50));
      await this.art.want(d._id);
      const free = d.starter && !t.doubt;
      await this.c.books.updateOne(
        { _id: d._id, state: 'waiting' },
        {
          $set: {
            state: free ? 'published' : 'review',
            parts: t.parts.map((p, n) => ({ n, title: p.title, words: p.words })),
            words: t.words,
            level: d.level ?? t.level,
            year: d.year ?? t.year,
            note: t.doubt,
            drawn: true,
            triedAt: new Date(),
            ...(free ? { addedAt: new Date() } : {}),
          },
        },
      );
      await this.ran('');
    } catch (e) {
      const why = (e instanceof Error ? e.message : String(e)).slice(0, 200);
      const over = e instanceof BookTextError || d.tries + 1 >= TRIES;
      await this.c.books.updateOne(
        { _id: d._id },
        {
          $set: { triedAt: new Date(), note: why, ...(over ? { state: 'failed' as const } : {}) },
          $inc: { tries: 1 },
        },
      );
      if (!(e instanceof BookTextError)) {
        await this.ran(why);
        // The source is busy or can't be reached: not again at once.
        this.restUntil = Date.now() + REST_MS;
      }
    }
    return true;
  }
  private drawingsTurn = false;
  /** Our own photographs need no source, so many books get theirs in one step. */
  async illustrate(): Promise<void> {
    for (const until = Date.now() + ILLUSTRATE_MS; Date.now() < until;)
      if (!(await this.art.illustrate())) return;
  }
  /** The drawings of the printed books: one small step, and the source is asked for one thing. */
  async drawings(): Promise<boolean> {
    if (await this.art.fetchOne()) return true;
    return this.redrawNext();
  }
  /** Books that came in before their drawings were kept are read once more. */
  async redrawNext(): Promise<boolean> {
    const d = await this.c.books.findOne(
      { _id: /^pg-/, 'parts.0': { $exists: true }, drawn: { $ne: true }, hash: { $exists: false }, state: { $nin: ['removed', 'failed'] } }, // prettier-ignore
      { sort: { readers: -1, featured: -1, rank: 1 } },
    );
    if (!d) return false;
    try {
      const html = (await this.fetchBytes(gutenbergText(d._id), BOOK_BYTES)).toString('utf8');
      const n = await this.art.redraw(d, readBook(html, d.lang, d.title), gutenbergText(d._id));
      // Drawings take the places first; the list fills what is left.
      await this.c.books.updateOne({ _id: d._id }, { $set: { drawn: true }, ...(n ? { $unset: { art: '' } } : {}) }); // prettier-ignore
      if (n) await this.art.want(d._id);
    } catch (e) {
      if (e instanceof BookTextError) {
        await this.c.books.updateOne({ _id: d._id }, { $set: { drawn: true } });
        return true;
      }
      this.restUntil = Date.now() + REST_MS;
      this.log.warn(`No drawings for ${d._id}: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
    return true;
  }
  private async ran(error: string) {
    await this.c.settings.updateOne(
      { _id: 'books' },
      {
        $set: { lastFetchAt: new Date(), error },
        $setOnInsert: { policy: {}, updatedAt: null, updatedBy: null },
      },
      { upsert: true },
    );
  }

  // ─── new books, every week ────────────────────────────────────────────────

  async discover(policy: LearnBookPolicy, since: Date | null): Promise<number> {
    const now = new Date();
    await this.c.settings.updateOne(
      { _id: 'books' },
      { $set: { lastRunAt: now }, $setOnInsert: { policy: {}, updatedAt: null, updatedBy: null } },
      { upsert: true },
    );
    let added = 0;
    let error = '';
    if ((await this.c.books.countDocuments({ state: 'review' })) < QUEUE_MOST) {
      const jobs = [
        policy.classicsAWeek && (() => this.newClassics(policy)),
        policy.linksAWeek && (() => this.newLinks(policy, since ?? new Date(now.getTime() - 14 * DAY))), // prettier-ignore
      ];
      for (const job of jobs)
        if (job)
          try {
            added += await job();
          } catch (e) {
            error = (e instanceof Error ? e.message : String(e)).slice(0, 200);
          }
    }
    await this.c.settings.updateOne({ _id: 'books' }, { $set: { error } });
    if (added) this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.log.log(`${added} new books found${error ? `; ${error}` : ''}`);
    return added;
  }
  private async newClassics(policy: LearnBookPolicy): Promise<number> {
    const csv = gunzipSync(await this.fetchBytes(GUTENBERG_CATALOG, 40_000_000)).toString('utf8');
    const have = new Set(await this.c.books.distinct('_id', { _id: /^pg-/ }));
    const year = new Date().getFullYear();
    const found: { f: FoundBook; score: number }[] = [];
    let n = 0;
    for (const r of csvRows(csv)) {
      // Seventy thousand rows: other requests get their turn in between.
      if (++n % 1000 === 0) await new Promise((ok) => setImmediate(ok));
      if (have.has(`pg-${r[0]}`)) continue;
      const f = readCatalogRow(r, year);
      if (!f || !(policy.langs as string[]).includes(f.book.lang)) continue;
      // Known works first; low numbers are the ones volunteers chose first.
      const known = f.book.genres.includes('classics') ? 0 : 40_000;
      found.push({ f, score: known + Number(r[0]) });
    }
    // Every language gets a share, or the small ones would never come.
    const out: FoundBook[] = [];
    const lines = policy.langs.map((l) =>
      found.filter((x) => x.f.book.lang === l).sort((a, b) => a.score - b.score),
    );
    for (let i = 0; out.length < policy.classicsAWeek && lines.some((l) => i < l.length); i++)
      for (const l of lines) if (l[i] && out.length < policy.classicsAWeek) out.push(l[i]!.f);
    return this.add(out);
  }
  private async newLinks(policy: LearnBookPolicy, since: Date): Promise<number> {
    let url: string | null = doabUrl(since);
    let added = 0;
    for (let page = 0; url && page < 12 && added < policy.linksAWeek; page++) {
      const { books, next } = readDoab((await this.fetchBytes(url, 5_000_000)).toString('utf8'));
      const wanted = books.filter(
        (b) => (policy.langs as string[]).includes(b.book.lang) && b.book.text,
      );
      added += await this.add(wanted.slice(0, policy.linksAWeek - added));
      url = next ? doabUrl(since, next) : null;
      if (url && this.cfg.NODE_ENV !== 'test') await new Promise((ok) => setTimeout(ok, 3000));
    }
    return added;
  }
  private async add(list: FoundBook[]): Promise<number> {
    if (!list.length) return 0;
    const r = await this.c.books.bulkWrite(
      list.map((f) => ({
        updateOne: { filter: { _id: f.id }, update: { $setOnInsert: this.doc(f) }, upsert: true },
      })),
      { ordered: false },
    );
    return r.upsertedCount;
  }

  /** One link a minute at most: each is looked at about once a month. */
  async tryLink() {
    const d = await this.c.books.findOne(
      {
        state: 'published',
        'parts.0': { $exists: false },
        triedAt: { $lt: new Date(Date.now() - LINK_DAYS * DAY) },
      },
      { sort: { triedAt: 1 }, projection: { source: 1, linkOk: 1 } },
    );
    if (!d) return;
    const status = await this.fetchStatus(d.source.url).catch(() => 0);
    const linkOk = status !== 404 && status !== 410;
    await this.c.books.updateOne({ _id: d._id }, { $set: { triedAt: new Date(), linkOk } });
    if (linkOk !== d.linkOk) this.changed();
  }
  changed() {
    this.books.forget();
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.realtime.toEveryone('learning:changed', {});
  }
}
