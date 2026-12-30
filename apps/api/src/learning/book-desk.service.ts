import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  LearnBookDeskQuerySchema,
  LearnBookEditSchema,
  LearnBookInputSchema,
  LearnBookMoveSchema,
  LearnBookPolicySchema,
  LEARN_LICENCES,
  learnMayKeep,
  learnNorm,
  uuidv7,
  type LearnBookDesk,
  type LearnBookPart,
  type LearnBookRow,
  type LearnBookState,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { LearnBookDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { LearnBookImport } from './book-import.service.js';
import { LearnBooksService, bookFind, bookView } from './books.service.js';

const PAGE = 50;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Console → Learning Hub → Books: approval, licences, genres and what the library shows. */
@Injectable()
export class LearnBookDeskService {
  constructor(
    private readonly db: TenantDb,
    private readonly books: LearnBooksService,
    private readonly importer: LearnBookImport,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
  ) {}

  private get c() {
    return this.db.learning;
  }
  private assert(ctx: TenantContext) {
    return this.admins.assert(ctx, 'content.manage');
  }
  private write(ctx: TenantContext, ip: string | null, metadata: Record<string, unknown>) {
    return this.audit.record({ ctx, action: 'platform.learning_books', metadata, ip });
  }

  async desk(ctx: TenantContext): Promise<LearnBookDesk> {
    await this.assert(ctx);
    const [{ policy, updatedAt }, d, states] = await Promise.all([
      this.books.settings(),
      this.c.settings.findOne({ _id: 'books' }),
      this.c.books
        .aggregate<{ _id: LearnBookState; n: number }>([
          { $group: { _id: '$state', n: { $sum: 1 } } },
        ]) // prettier-ignore
        .toArray(),
    ]);
    return {
      policy,
      updatedAt: updatedAt?.toISOString() ?? null,
      counts: Object.fromEntries(states.map((s) => [s._id, s.n])),
      lastSearchAt: d?.lastRunAt?.toISOString() ?? null,
      lastFetchAt: d?.lastFetchAt?.toISOString() ?? null,
      error: d?.error ?? '',
    };
  }
  async setPolicy(ctx: TenantContext, body: unknown, ip: string | null): Promise<LearnBookDesk> {
    await this.assert(ctx);
    const policy = parse(LearnBookPolicySchema, body);
    this.books.forget();
    const before = (await this.books.settings()).policy;
    await this.c.settings.updateOne(
      { _id: 'books' },
      { $set: { policy, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    await this.write(ctx, ip, { before, after: policy });
    this.importer.changed();
    return this.desk(ctx);
  }

  async rows(
    ctx: TenantContext,
    query: unknown,
  ): Promise<{ items: LearnBookRow[]; total: number }> {
    await this.assert(ctx);
    const q = parse(LearnBookDeskQuerySchema, query);
    const match: Filter<LearnBookDoc> = {
      state: q.state,
      ...(q.genre ? { genres: q.genre } : {}),
      $and: [
        {},
        ...learnNorm(q.q ?? '').split(' ').filter(Boolean).slice(0, 6).map((w) => ({ find: { $regex: escape(w) } })), // prettier-ignore
      ],
    };
    const [rows, total] = await Promise.all([
      this.c.books
        .find(match, {
          sort: { featured: -1, rank: 1, createdAt: -1, _id: 1 },
          skip: q.page * PAGE,
          limit: PAGE,
        }) // prettier-ignore
        .toArray(),
      this.c.books.countDocuments(match),
    ]);
    return { items: await this.withReports(rows), total };
  }
  /** One book, by its id: the console shows what a collection is made of. */
  async row(ctx: TenantContext, id: string): Promise<LearnBookRow> {
    await this.assert(ctx);
    const row = await this.c.books.findOne({ _id: id });
    if (!row) throw notFound('Book');
    return (await this.withReports([row]))[0]!;
  }
  private async withReports(rows: LearnBookDoc[]): Promise<LearnBookRow[]> {
    const open = await this.c.reports
      .aggregate<{ _id: string; n: number }>([
        { $match: { open: true, item: { $in: rows.map((r) => `book:${r._id}`) } } },
        { $group: { _id: '$item', n: { $sum: 1 } } },
      ])
      .toArray();
    const n = new Map(open.map((o) => [o._id, o.n]));
    return rows.map((d) => ({
      ...bookView(d),
      state: d.state,
      note: d.note,
      readers: d.readers,
      linkOk: d.linkOk,
      openReports: n.get(`book:${d._id}`) ?? 0,
      permission: d.permission ?? '',
      publishAt: d.publishAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
      by: d.by?.startsWith('madp:') ? 'MADP' : '',
    }));
  }
  /** Reading a book before it is approved. */
  async part(ctx: TenantContext, id: string, n: unknown): Promise<LearnBookPart> {
    await this.assert(ctx);
    const p = await this.c.bookParts.findOne({ book: id, n: Number(n) });
    if (!p) throw notFound('Chapter');
    return { n: p.n, title: p.title, blocks: p.blocks };
  }

  async move(ctx: TenantContext, body: unknown, ip: string | null) {
    await this.assert(ctx);
    const { ids, to, note } = parse(LearnBookMoveSchema, body);
    const now = new Date();
    // A book whose text never came can't be published; it has nothing to read.
    const from: LearnBookState[] = to === 'published' ? ['review', 'hidden'] : ['review', 'published', 'waiting', 'failed']; // prettier-ignore
    const match: Filter<LearnBookDoc> = {
      _id: { $in: ids },
      state: { $in: from },
      ...(to === 'published' ? { $or: [{ words: { $gt: 0 } }, { _id: { $not: /^pg-/ } }] } : {}),
    };
    const r = await this.c.books.updateMany(match, {
      $set: { state: to, note, ...(to === 'published' ? { addedAt: now, linkOk: true } : {}) },
    });
    await this.write(ctx, ip, { ids, to, note, changed: r.modifiedCount });
    this.importer.changed();
    return { ok: true, changed: r.modifiedCount };
  }
  async edit(ctx: TenantContext, id: string, body: unknown, ip: string | null) {
    await this.assert(ctx);
    const p = parse(LearnBookEditSchema, body);
    const was = await this.c.books.findOne({ _id: id });
    if (!was) throw notFound('Book');
    if (was.parts.length && p.licence && !learnMayKeep(p.licence))
      throw new AppError(
        'VALIDATION_FAILED',
        'We keep this text ourselves, and this licence only allows a link. Hide the book if the licence is wrong.',
      );
    const set = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined));
    const next = { ...was, ...set } as LearnBookDoc;
    await this.c.books.updateOne({ _id: id }, { $set: { ...set, find: bookFind(next) } });
    await this.write(ctx, ip, {
      id,
      title: was.title,
      before: Object.fromEntries(Object.keys(set).map((k) => [k, was[k as keyof LearnBookDoc]])),
      after: set,
    });
    this.importer.changed();
    return (await this.withReports([next]))[0]!;
  }
  /** A link to a free book, or a book of Project Gutenberg whose text is then fetched. */
  async add(ctx: TenantContext, body: unknown, ip: string | null) {
    await this.assert(ctx);
    const book = parse(LearnBookInputSchema, body);
    const pg = /^https:\/\/(?:www\.)?gutenberg\.org\/(?:ebooks|files|cache\/epub)\/(\d{1,7})\b/.exec(book.source.url)?.[1]; // prettier-ignore
    if (pg && book.licence !== 'pd')
      throw new AppError(
        'VALIDATION_FAILED',
        `Books from Project Gutenberg are kept here only as “${LEARN_LICENCES.pd.name}”`,
      );
    const id = pg ? `pg-${pg}` : `own-${uuidv7()}`;
    if (
      await this.c.books.countDocuments({ $or: [{ _id: id }, { 'source.url': book.source.url }] })
    )
      throw new AppError('CONFLICT', 'This book is already in the library');
    const doc = this.importer.doc({ id, book });
    await this.c.books.insertOne(doc);
    await this.write(ctx, ip, { id, title: book.title, added: true });
    this.importer.changed();
    return (await this.withReports([doc]))[0]!;
  }
  /** Looks for new books now instead of next week; what is found waits for approval. */
  async search(ctx: TenantContext, ip: string | null) {
    await this.assert(ctx);
    await this.write(ctx, ip, { search: true });
    const d = await this.c.settings.findOne({ _id: 'books' }, { projection: { lastRunAt: 1 } });
    const { policy } = await this.books.settings();
    void runJob('learning.books', () => this.importer.discover(policy, d?.lastRunAt ?? null));
    return { ok: true };
  }
  /** Books whose text did not come get another chance. */
  async retry(ctx: TenantContext, ip: string | null) {
    await this.assert(ctx);
    const r = await this.c.books.updateMany(
      { state: 'failed', _id: /^pg-/ },
      { $set: { state: 'waiting', tries: 0, triedAt: null, note: '' } },
    );
    await this.write(ctx, ip, { retry: r.modifiedCount });
    this.importer.changed();
    return { ok: true, changed: r.modifiedCount };
  }
}
