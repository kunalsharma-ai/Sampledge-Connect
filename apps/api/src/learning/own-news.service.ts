import { Injectable } from '@nestjs/common';
import {
  LEARN_NEWS_WINDOW_MS,
  LEARN_OWN_MOST,
  LEARN_OWN_PAGE,
  LEARN_OWN_STATES,
  LearnOwnNewsChangeSchema,
  LearnOwnNewsInputSchema,
  LearnOwnNewsQuerySchema,
  learnNorm,
  learnOwnState,
  type LearnOwnNews,
  type LearnOwnNewsPage,
  type LearnOwnState,
} from '@sampledge/contracts';
import { Binary, type Filter } from 'mongodb';
import { AppError, notFound, parse } from '../common/errors.js';
import type { LearnOwnNewsDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { LearnNewsService } from './news.service.js';
import type { NewsPictureBytes, NewsStory } from './news-store.js';
import { pictureType } from './news-picture.js';

const DAY_MS = 86_400_000;
const ID = /^[a-f0-9]{24}$/;

/**
 * News our own team writes in MADP (docs/learning-hub.md → News → From our team): the only news
 * that is saved. It comes out by the clock alone, so a planned story needs no job. Its words are
 * plain text and are shown as text.
 */
@Injectable()
export class OwnNewsService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: PlatformAudit,
    private readonly news: LearnNewsService,
  ) {}
  private get c() {
    return this.db.learning;
  }
  private async done(by: string, action: string, id: string, more: object = {}) {
    await this.audit.record({
      ctx: null,
      action: 'platform.learning_own_news',
      metadata: { by, did: action, id, ...more },
    });
    this.news.changed();
  }

  async list(query: unknown): Promise<LearnOwnNewsPage> {
    const q = parse(LearnOwnNewsQuerySchema, query);
    const now = new Date();
    const words = q.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const search: Filter<LearnOwnNewsDoc> = q.q
      ? { $or: [{ title: { $regex: words, $options: 'i' } }, { text: { $regex: words, $options: 'i' } }] } // prettier-ignore
      : {};
    const of = (s: 'all' | LearnOwnState) => ({
      ...search,
      ...(s === 'all' ? {} : inState(s, now)),
    });
    const [counts, docs] = await Promise.all([
      Promise.all((['all', ...LEARN_OWN_STATES] as const).map(async (s) => [s, await this.c.ownNews.countDocuments(of(s))])), // prettier-ignore
      this.c.ownNews
        .find(of(q.state))
        .sort({ updatedAt: -1, _id: -1 })
        .skip(q.page * LEARN_OWN_PAGE)
        .limit(LEARN_OWN_PAGE)
        .toArray(),
    ]);
    const n = Object.fromEntries(counts) as LearnOwnNewsPage['counts'];
    return { items: docs.map(view), total: n[q.state], counts: n };
  }
  async one(id: string): Promise<LearnOwnNews> {
    return view(await this.doc(id));
  }
  private async doc(id: string) {
    const d = ID.test(id) ? await this.c.ownNews.findOne({ _id: id }) : null;
    if (!d) throw notFound('Story');
    return d;
  }

  async save(id: string | null, body: unknown, by: string): Promise<LearnOwnNews> {
    const { when, picture, ...p } = parse(LearnOwnNewsInputSchema, body);
    const was = id ? await this.doc(id) : null;
    const now = new Date();
    if (when !== 'draft' && !p.text && !p.link)
      throw new AppError('VALIDATION_FAILED', 'Write the story, or give a link to it');
    if (when !== 'draft' && when !== 'now' && +new Date(when) <= +now)
      throw new AppError('VALIDATION_FAILED', 'Choose a time that is still to come');
    if (!was && (await this.c.ownNews.estimatedDocumentCount()) >= LEARN_OWN_MOST)
      throw new AppError('VALIDATION_FAILED', 'There are too many stories. Delete some old ones first'); // prettier-ignore
    // A story that is out keeps its time when only its words change.
    const out = was && learnOwnState(was, +now) === 'published' ? was.at : null;
    const at = when === 'draft' ? null : when === 'now' ? (out ?? now) : new Date(when);
    const pic = picture && (await this.c.ownNewsPics.findOne({ _id: picture.id }, { projection: { data: 0 } })); // prettier-ignore
    if (picture && !pic) throw new AppError('VALIDATION_FAILED', 'The picture is gone. Add it again'); // prettier-ignore
    const doc: LearnOwnNewsDoc = {
      ...p,
      _id: was?._id ?? newId(),
      state: when === 'draft' ? 'draft' : 'live',
      at,
      picture: picture && pic ? { ...picture, w: pic.w, h: pic.h } : null,
      createdAt: was?.createdAt ?? now,
      createdBy: was?.createdBy ?? by,
      updatedAt: now,
      updatedBy: by,
    };
    await this.c.ownNews.replaceOne({ _id: doc._id }, doc, { upsert: true });
    if (was?.picture && was.picture.id !== doc.picture?.id) await this.c.ownNewsPics.deleteOne({ _id: was.picture.id }); // prettier-ignore
    await this.done(by, was ? 'changed' : 'written', doc._id, { title: doc.title, state: learnOwnState(doc, +now), at }); // prettier-ignore
    return view(doc);
  }
  async change(id: string, body: unknown, by: string): Promise<LearnOwnNews> {
    const p = parse(LearnOwnNewsChangeSchema, body);
    const d = await this.doc(id);
    if (p.hidden !== undefined) {
      if (d.state === 'draft') throw new AppError('VALIDATION_FAILED', 'This story is a draft: nobody sees it'); // prettier-ignore
      d.state = p.hidden ? 'hidden' : 'live';
    }
    if (p.pinned !== undefined) d.pinned = p.pinned;
    d.updatedAt = new Date();
    d.updatedBy = by;
    const { state, pinned, updatedAt, updatedBy } = d;
    await this.c.ownNews.updateOne({ _id: id }, { $set: { state, pinned, updatedAt, updatedBy } });
    await this.done(by, 'set', id, { title: d.title, ...p });
    return view(d);
  }
  async remove(id: string, by: string) {
    const d = await this.doc(id);
    await this.c.ownNews.deleteOne({ _id: id });
    if (d.picture) await this.c.ownNewsPics.deleteOne({ _id: d.picture.id });
    await this.done(by, 'deleted', id, { title: d.title });
    return { ok: true };
  }

  /** What the first bytes say it is, and no drawing with code in it (SVG). */
  async addPicture(data: Buffer, w: unknown, h: unknown): Promise<{ id: string }> {
    const type = pictureType(data);
    const size = [w, h].map(Number);
    if (!type) throw new AppError('VALIDATION_FAILED', 'Use a JPG, PNG or WebP picture');
    if (size.some((n) => !Number.isInteger(n) || n < 1 || n > 10_000)) throw new AppError('VALIDATION_FAILED', 'The size of the picture is missing'); // prettier-ignore
    const now = new Date();
    // Pictures nobody used go when the next one comes.
    const old = await this.c.ownNewsPics.find({ createdAt: { $lt: new Date(+now - DAY_MS) } }, { projection: { _id: 1 } }).toArray(); // prettier-ignore
    if (old.length) {
      const used = new Set((await this.c.ownNews.find({ picture: { $ne: null } }, { projection: { 'picture.id': 1 } }).toArray()).map((d) => d.picture!.id)); // prettier-ignore
      await this.c.ownNewsPics.deleteMany({ _id: { $in: old.map((x) => x._id).filter((x) => !used.has(x)) } }); // prettier-ignore
    }
    const _id = newId();
    await this.c.ownNewsPics.insertOne({ _id, type, w: size[0]!, h: size[1]!, data: new Binary(data), createdAt: now }); // prettier-ignore
    return { id: _id };
  }
  async picture(id: string): Promise<NewsPictureBytes> {
    const d = ID.test(id) ? await this.c.ownNewsPics.findOne({ _id: id }) : null;
    if (!d) throw notFound('Picture');
    return { type: d.type, data: Buffer.from(d.data.buffer) };
  }
}

const inState = (s: LearnOwnState, now: Date): Filter<LearnOwnNewsDoc> => {
  if (s === 'draft' || s === 'hidden') return { state: s };
  const week = new Date(+now - LEARN_NEWS_WINDOW_MS);
  return { state: 'live', at: s === 'scheduled' ? { $gt: now } : s === 'ended' ? { $lte: week } : { $lte: now, $gt: week } }; // prettier-ignore
};
const view = (d: LearnOwnNewsDoc): LearnOwnNews => ({
  id: d._id,
  state: learnOwnState(d),
  title: d.title,
  text: d.text,
  link: d.link,
  lang: d.lang,
  cats: d.cats,
  countries: d.countries,
  breaking: d.breaking,
  pinned: d.pinned,
  picture: d.picture,
  at: d.at?.toISOString() ?? null,
  createdAt: d.createdAt.toISOString(),
  updatedAt: d.updatedAt.toISOString(),
  updatedBy: d.updatedBy.replace(/^madp:/, ''),
});
