import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  DEFAULT_LEARN_KNOWLEDGE_POLICY,
  LEARN_FOLLOW_NONE,
  LEARN_LISTS_MOST,
  LEARN_LIST_ITEMS_MOST,
  LEARN_NOTES_MOST,
  LEARN_NOTE_PAGE,
  LearnKnowledgePolicySchema,
  LearnListEditSchema,
  LearnListInputSchema,
  LearnListItemSchema,
  LearnNoteEditSchema,
  LearnNoteInputSchema,
  LearnNoteQuerySchema,
  learnHubBannerShown,
  learnLanding,
  learnLetters,
  learnPageAt,
  learnNorm,
  learnSlice,
  uuidv7,
  type LearnBlock,
  type LearnHomeRow,
  type LearnDesk,
  type LearnKnowledgePolicy,
  type LearnList,
  type LearnListPage,
  type LearnNewsRow,
  type LearnNote,
  type LearnNotePage,
  type LearnReadKind,
  type LearnShelves,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { LearnListDoc, LearnNewsMineDoc, LearnNoteDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { RateLimitService } from '../redis/redis.module.js';
import { LearnBooksService, bookView } from './books.service.js';
import { LearningService } from './learning.service.js';
import { LearnNewsService, newsMine } from './news.service.js';

const TTL_MS = 10_000;
const SHELVES_MS = 60_000;
const ROW = 12;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The page of a book a letter stands on. A picture book has a page for every part. */
export function learnNotePage(
  b: { parts: { words: number }[]; pages?: unknown[] },
  part: number,
  from: number,
  blocks: readonly LearnBlock[],
) {
  if (b.pages?.length) return part + 1;
  const all = blocks.reduce((k, x) => k + learnLetters(x), 0);
  return learnPageAt(b.parts, part, from / Math.max(1, all));
}
const noteView = (d: LearnNoteDoc): LearnNote => ({
  id: d._id,
  kind: d.kind,
  item: d.item,
  title: d.title,
  part: d.part,
  partTitle: d.partTitle,
  scope: d.scope,
  from: d.from,
  to: d.to,
  page: d.page ?? null,
  quote: d.quote,
  ink: d.ink,
  text: d.text,
  book: d.book,
  at: d.createdAt.toISOString(),
  changedAt: d.updatedAt.toISOString(),
});
const noteFind = (d: Pick<LearnNoteDoc, 'title' | 'quote' | 'text'>) =>
  learnNorm(`${d.title} ${d.quote} ${d.text}`);

/**
 * Knowledge Hub (docs/learning-hub.md → Knowledge Hub): highlights, notes, notebooks, reading lists
 * and the reading dashboard. Every question here is asked with the owner in it; nothing in this
 * file, and nothing in the console, reads another person's.
 */
@Injectable()
export class LearnReadService {
  private policyCache: { at: number; policy: LearnKnowledgePolicy } | null = null;
  private homeCache = new Map<string, { at: number; v: LearnHomeRow[] }>();
  private shelfCache: { at: number; v: LearnShelves['collections'] } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly learning: LearningService,
    private readonly news: LearnNewsService,
    private readonly books: LearnBooksService,
    private readonly limits: RateLimitService,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
  ) {}
  private get c() {
    return this.db.learning;
  }

  // ─── highlights and notes ─────────────────────────────────────────────────

  /** The text a note is about, as its reader sees it. */
  private async source(ctx: TenantContext, kind: LearnReadKind, item: string, part: number) {
    if (kind === 'news') {
      const d = await this.news.one(item, ctx);
      return { title: d.title, partTitle: '', blocks: await this.news.blocks(d), page: () => null };
    }
    const b = await this.books.one(item);
    const p = b.parts[part];
    const text = p && (await this.c.bookParts.findOne({ book: item, n: part }));
    const blocks = text?.blocks ?? ([] as LearnBlock[]);
    const page = (from: number) => (p ? learnNotePage(b, part, from, blocks) : null);
    return { title: b.title, partTitle: p?.title ?? '', blocks, page };
  }
  async addNote(ctx: TenantContext, body: unknown): Promise<LearnNote> {
    const n = parse(LearnNoteInputSchema, body);
    await this.limits.consume('learn_note', ctx.userId);
    const owner = (await this.learning.mine(ctx))._id;
    // The same words marked again: the highlight that is there takes the new colour or note.
    const same =
      n.scope === 'words'
        ? await this.c.notes.findOne({ owner, kind: n.kind, item: n.item, part: n.part, scope: 'words', from: n.from, to: n.to }) // prettier-ignore
        : null;
    if (same)
      return this.editNote(ctx, same._id, { ink: n.ink ?? same.ink, text: n.text || same.text, book: n.book ?? same.book }); // prettier-ignore
    if ((await this.c.notes.countDocuments({ owner })) >= LEARN_NOTES_MOST)
      throw new AppError('CONFLICT', `You can keep up to ${LEARN_NOTES_MOST} highlights and notes`);
    if (n.book) await this.list(owner, n.book, 'notebook');
    const src = await this.source(ctx, n.kind, n.item, n.part);
    const all = src.blocks.reduce((k, b) => k + learnLetters(b), 0);
    if (n.scope === 'words' && n.to > all) throw notFound('Text');
    // Taken from our own copy, so a note can't say the author wrote something they did not.
    const quote =
      n.scope === 'words'
        ? learnSlice(src.blocks, n.from, n.to)
        : n.scope === 'page'
          ? learnSlice(src.blocks, n.from, n.from + 160)
          : '';
    if (n.scope === 'words' && !quote) throw notFound('Text');
    const now = new Date();
    const doc: LearnNoteDoc = {
      _id: uuidv7(),
      owner,
      ...n,
      ink: n.scope === 'words' ? (n.ink ?? 'yellow') : n.ink,
      title: src.title,
      partTitle: src.partTitle,
      page: n.scope === 'all' ? null : src.page(n.from),
      quote,
      find: '',
      createdAt: now,
      updatedAt: now,
    };
    doc.find = noteFind(doc);
    await this.c.notes.insertOne(doc);
    return noteView(doc);
  }
  async notes(ctx: TenantContext, query: unknown): Promise<LearnNotePage> {
    const q = parse(LearnNoteQuerySchema, query);
    const match: Filter<LearnNoteDoc> = {
      owner: await this.learning.owner(ctx),
      ...(q.kind ? { kind: q.kind } : {}),
      ...(q.item ? { item: q.item } : {}),
      ...(q.ink ? { ink: q.ink } : {}),
      ...(q.book ? { book: q.book } : {}),
      ...(q.only === 'marks' ? { scope: 'words' } : q.only === 'notes' ? { text: { $ne: '' } } : {}), // prettier-ignore
    };
    const words = learnNorm(q.q ?? '').split(' ').filter(Boolean).slice(0, 8); // prettier-ignore
    const all = words.length
      ? { $and: [match, ...words.map((w) => ({ find: { $regex: escape(w) } }))] }
      : match;
    // One text's own are needed all at once, to paint them; everything else comes in pages.
    const whole = !!q.item && !words.length;
    const [rows, total] = await Promise.all([
      this.c.notes
        .find(all, {
          sort: whole ? { part: 1, from: 1, _id: 1 } : { updatedAt: -1, _id: -1 },
          skip: whole ? 0 : q.page * LEARN_NOTE_PAGE,
          limit: whole ? LEARN_NOTES_MOST : LEARN_NOTE_PAGE,
        })
        .toArray(),
      this.c.notes.countDocuments(all),
    ]);
    return { items: rows.map(noteView), total };
  }
  async editNote(ctx: TenantContext, id: string, body: unknown): Promise<LearnNote> {
    const p = parse(LearnNoteEditSchema, body);
    const owner = await this.learning.owner(ctx);
    const was = await this.c.notes.findOne({ _id: id, owner });
    if (!was) throw notFound('Note');
    if (p.book) await this.list(owner, p.book, 'notebook');
    const next = { ...was, ...p };
    if (next.scope !== 'words' && !next.text)
      throw new AppError('VALIDATION_FAILED', 'Write something, or delete the note');
    if (next.scope === 'words' && !next.ink) next.ink = was.ink ?? 'yellow';
    const set = { ink: next.ink, text: next.text, book: next.book, find: noteFind(next), updatedAt: new Date() }; // prettier-ignore
    await this.c.notes.updateOne({ _id: id, owner }, { $set: set });
    return noteView({ ...next, ...set });
  }
  async removeNote(ctx: TenantContext, id: string) {
    await this.c.notes.deleteOne({ _id: id, owner: await this.learning.owner(ctx) });
    return { ok: true };
  }

  // ─── notebooks and reading lists ──────────────────────────────────────────

  private async list(owner: string, id: string, kind: LearnListDoc['kind']) {
    const d = await this.c.lists.findOne({ _id: id, owner, kind });
    if (!d) throw notFound(kind === 'notebook' ? 'Notebook' : 'Reading list');
    return d;
  }
  private async counted(owner: string, rows: LearnListDoc[]): Promise<LearnList[]> {
    const notes = await this.c.notes
      .aggregate<{ _id: string; n: number }>([
        { $match: { owner, book: { $ne: null } } },
        { $group: { _id: '$book', n: { $sum: 1 } } },
      ])
      .toArray();
    const n = new Map(notes.map((x) => [x._id, x.n]));
    return rows.map((d) => ({
      id: d._id,
      kind: d.kind,
      name: d.name,
      ink: d.ink,
      items: d.items,
      n: d.kind === 'list' ? d.items.length : (n.get(d._id) ?? 0),
    }));
  }
  async lists(ctx: TenantContext): Promise<LearnList[]> {
    const owner = await this.learning.owner(ctx);
    const rows = await this.c.lists.find({ owner }, { sort: { createdAt: 1 } }).toArray();
    return this.counted(owner, rows);
  }
  async addList(ctx: TenantContext, body: unknown): Promise<LearnList> {
    const p = parse(LearnListInputSchema, body);
    const owner = (await this.learning.mine(ctx))._id;
    if ((await this.c.lists.countDocuments({ owner })) >= LEARN_LISTS_MOST)
      throw new AppError('CONFLICT', `You can have up to ${LEARN_LISTS_MOST} notebooks and lists`);
    const now = new Date();
    const doc: LearnListDoc = { _id: uuidv7(), owner, ...p, items: [], createdAt: now, updatedAt: now }; // prettier-ignore
    await this.c.lists.insertOne(doc);
    return (await this.counted(owner, [doc]))[0]!;
  }
  async editList(ctx: TenantContext, id: string, body: unknown) {
    const p = parse(LearnListEditSchema, body);
    const r = await this.c.lists.updateOne(
      { _id: id, owner: await this.learning.owner(ctx) },
      { $set: { ...p, updatedAt: new Date() } },
    );
    if (!r.matchedCount) throw notFound('List');
    return { ok: true };
  }
  /** The notes of a notebook stay; they are only no longer in one. */
  async removeList(ctx: TenantContext, id: string) {
    const owner = await this.learning.owner(ctx);
    await this.c.lists.deleteOne({ _id: id, owner });
    await this.c.notes.updateMany({ owner, book: id }, { $set: { book: null } });
    return { ok: true };
  }
  async setItem(ctx: TenantContext, id: string, body: unknown) {
    const { kind, item, on } = parse(LearnListItemSchema, body);
    const owner = await this.learning.owner(ctx);
    const d = await this.list(owner, id, 'list');
    if (on && !d.items.some((x) => x.kind === kind && x.item === item)) {
      if (kind === 'news') await this.news.one(item, ctx);
      else await this.books.one(item);
      const r = await this.c.lists.updateOne(
        { _id: id, owner, [`items.${LEARN_LIST_ITEMS_MOST - 1}`]: { $exists: false } },
        { $push: { items: { $each: [{ kind, item }], $position: 0 } }, $set: { updatedAt: new Date() } }, // prettier-ignore
      );
      if (!r.matchedCount)
        throw new AppError('CONFLICT', `A list can hold up to ${LEARN_LIST_ITEMS_MOST} things`);
    } else if (!on)
      await this.c.lists.updateOne({ _id: id, owner }, { $pull: { items: { kind, item } } });
    return { ok: true };
  }
  async listPage(ctx: TenantContext, id: string): Promise<LearnListPage> {
    const owner = await this.learning.owner(ctx);
    const d = await this.c.lists.findOne({ _id: id, owner });
    if (!d) throw notFound('List');
    const of = (k: LearnReadKind) => d.items.filter((x) => x.kind === k).map((x) => x.item);
    const [news, books] = await Promise.all([
      this.c.news.find({ _id: { $in: of('news') }, hidden: false, gone: false }).toArray(),
      this.c.books.find({ _id: { $in: of('book') }, state: 'published' }).toArray(),
    ]);
    const place = (id: string) => d.items.findIndex((x) => x.item === id);
    const sort = <T extends { _id: string }>(l: T[]) => l.sort((a, b) => place(a._id) - place(b._id)); // prettier-ignore
    return {
      ...(await this.counted(owner, [d]))[0]!,
      news: await this.news.views(ctx, sort(news)),
      books: sort(books).map(bookView),
    };
  }

  // ─── my reading dashboard ─────────────────────────────────────────────────

  private async newsRows(ctx: TenantContext, rows: LearnNewsMineDoc[]): Promise<LearnNewsRow[]> {
    const docs = await this.c.news
      .find({ _id: { $in: rows.map((r) => r.news) }, hidden: false, gone: false })
      .toArray();
    const items = new Map((await this.news.views(ctx, docs)).map((v) => [v.id, v]));
    return rows.flatMap((r) => (items.has(r.news) ? [{ item: items.get(r.news)!, ...newsMine(r) }] : [])); // prettier-ignore
  }
  async desk(ctx: TenantContext): Promise<LearnDesk> {
    const me = await this.learning.mine(ctx);
    const owner = me._id;
    const [library, news, marks, notes, nMarks, nNotes, lists] = await Promise.all([
      this.books.library(ctx),
      this.c.newsMine.find({ owner }, { sort: { updatedAt: -1 }, limit: 400 }).toArray(),
      this.c.notes.find({ owner, scope: 'words' }, { sort: { updatedAt: -1 }, limit: 6 }).toArray(),
      this.c.notes.find({ owner, text: { $ne: '' } }, { sort: { updatedAt: -1 }, limit: 6 }).toArray(), // prettier-ignore
      this.c.notes.countDocuments({ owner, scope: 'words' }),
      this.c.notes.countDocuments({ owner, text: { $ne: '' } }),
      this.lists(ctx),
    ]);
    const opened = news.filter((n) => n.openedAt);
    const read = library.filter((r) => r.openedAt);
    const going = read.filter((r) => !r.done && r.book.parts);
    const [goingNews, savedNews] = await Promise.all([
      this.newsRows(ctx, opened.filter((n) => !n.done && n.percent > 3 && n.words > 120).slice(0, 8)), // prettier-ignore
      this.newsRows(ctx, news.filter((n) => n.saved).slice(0, 200)),
    ]);
    const history = [
      ...opened.map((n) => ({ kind: 'news' as const, id: n.news, title: n.title, percent: n.percent, at: n.openedAt!.toISOString() })), // prettier-ignore
      ...read.map((r) => ({ kind: 'book' as const, id: r.book.id, title: r.book.title, percent: r.percent, at: r.openedAt! })), // prettier-ignore
    ].sort((a, b) => b.at.localeCompare(a.at));
    return {
      going: going.slice(0, 12),
      goingNews,
      savedNews,
      savedBooks: library.filter((r) => r.saved || r.favourite),
      history: history.slice(0, 200),
      marks: marks.map(noteView),
      notes: notes.map(noteView),
      lists,
      follow: { ...LEARN_FOLLOW_NONE, ...me.follow },
      tally: {
        booksDone: library.filter((r) => r.done).length,
        booksGoing: going.length,
        articles: opened.length,
        marks: nMarks,
        notes: nNotes,
        saved: news.filter((n) => n.saved).length + library.filter((r) => r.saved || r.favourite).length, // prettier-ignore
        words: Math.round(
          opened.reduce((n, x) => n + (x.words * x.percent) / 100, 0) +
            read.reduce((n, r) => n + (r.book.words * r.percent) / 100, 0),
        ),
      },
    };
  }
  /** Forgets what was opened in news and books; what is saved, marked or noted stays. */
  async clearHistory(ctx: TenantContext) {
    const owner = await this.learning.owner(ctx);
    await this.books.clearHistory(ctx);
    await this.c.newsMine.deleteMany({ owner, saved: false });
    await this.c.newsMine.updateMany({ owner }, { $set: { openedAt: null, at: 0, percent: 0, done: false } }); // prettier-ignore
    return { ok: true };
  }

  // ─── the shop window ──────────────────────────────────────────────────────

  /** An admin changed something. */
  forget() {
    this.policyCache = null;
    this.shelfCache = null;
    this.homeCache.clear();
  }
  async policy(): Promise<LearnKnowledgePolicy> {
    if (this.policyCache && Date.now() - this.policyCache.at < TTL_MS) return this.policyCache.policy; // prettier-ignore
    const d = await this.c.settings.findOne({ _id: 'knowledge' });
    const r = LearnKnowledgePolicySchema.safeParse(d?.policy ?? {});
    const policy = r.success ? r.data : DEFAULT_LEARN_KNOWLEDGE_POLICY;
    this.policyCache = { at: Date.now(), policy };
    return policy;
  }
  /** The rows of the home page, the languages somebody reads first. */
  private async home(p: LearnKnowledgePolicy, langs: readonly string[]): Promise<LearnHomeRow[]> {
    const key = langs.join(' ');
    const had = this.homeCache.get(key);
    if (had && Date.now() - had.at < SHELVES_MS) return had.v;
    const rows = await Promise.all(p.collections.filter((x) => x.on && x.home).map((x) => this.books.homeRow(x, langs, 18))); // prettier-ignore
    const v = rows.filter((r) => r.n);
    if (this.homeCache.size > 200) this.homeCache.clear();
    this.homeCache.set(key, { at: Date.now(), v });
    return v;
  }
  private async collections(p: LearnKnowledgePolicy): Promise<LearnShelves['collections']> {
    if (this.shelfCache && Date.now() - this.shelfCache.at < SHELVES_MS) return this.shelfCache.v;
    const all = await Promise.all(
      p.collections
        .filter((x) => x.on && !x.home)
        .map(async (x) => {
          const { n, books } = await this.books.shelf(x, ROW);
          return { id: x.id, name: x.name, text: x.text, art: x.art, n, books };
        }),
    );
    // A book that stands in front of one collection steps back in the next.
    const front = new Set<string>();
    const own = new Set(p.collections.filter((x) => x.books.length).map((x) => x.id));
    const v = all.filter((x) => x.n).map((x) => {
      const books = own.has(x.id) ? x.books : [...x.books].sort((a, b) => +front.has(a.id) - +front.has(b.id));
      for (const b of books.slice(0, 3)) front.add(b.id);
      return { ...x, books };
    }); // prettier-ignore
    this.shelfCache = { at: Date.now(), v };
    return v;
  }
  async shelves(ctx: TenantContext): Promise<LearnShelves> {
    const p = await this.policy();
    const me = await this.learning.mine(ctx);
    const today = new Date().toISOString().slice(0, 10);
    const { list, why } = await this.books.forYou(
      ctx,
      me.follow?.genres ?? [],
      18,
      me.follow?.langs ?? [],
    );
    return {
      rows: learnLanding(p).filter((r) => r.on).map((r) => r.id), // prettier-ignore
      banners: p.banners.filter((b) => learnHubBannerShown(b, today)),
      collections: await this.collections(p),
      home: await this.home(p, me.follow?.langs ?? []),
      langs: me.follow?.langs ?? [],
      forYou: list,
      why,
    };
  }
  /** All books of one collection. */
  async collection(id: string) {
    const x = (await this.policy()).collections.find((c) => c.id === id && c.on);
    if (!x) throw notFound('Collection');
    const { n, books } = await this.books.shelf(x, 200);
    return { id: x.id, name: x.name, text: x.text, art: x.art, n, books };
  }

  // ─── console ──────────────────────────────────────────────────────────────

  async knowledge(ctx: TenantContext): Promise<LearnKnowledgePolicy> {
    await this.admins.assert(ctx, 'content.manage');
    this.policyCache = null;
    return this.policy();
  }
  async setKnowledge(ctx: TenantContext, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'content.manage');
    const policy = parse(LearnKnowledgePolicySchema, body);
    for (const list of [policy.banners, policy.collections])
      if (new Set(list.map((x) => x.id)).size !== list.length)
        throw new AppError('VALIDATION_FAILED', 'Two of them can’t have the same id');
    const before = await this.policy();
    await this.c.settings.updateOne(
      { _id: 'knowledge' },
      { $set: { policy, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    await this.audit.record({
      ctx,
      action: 'platform.learning_books',
      metadata: { knowledge: true, before, after: policy },
      ip,
    });
    this.forget();
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.realtime.toEveryone('learning:changed', {});
    return policy;
  }
}
