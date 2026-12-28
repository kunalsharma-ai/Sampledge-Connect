import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  HubSearchSchema,
  calendyOccurrences,
  findHubChannels,
  hubSearchTypes,
  searchTerms,
  type HubFound,
  type HubFoundComment,
  type HubFoundFile,
  type HubFoundSocial,
  type HubPerson,
  type HubSearchResult,
  type HubSearchType,
} from '@sampledge/contracts';
import type { z } from 'zod';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { WorldEventsService } from '../calendy/world-events.service.js';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  HubCommentDoc,
  HubLibraryDoc,
  HubPostDoc,
  SocialPostDoc,
  UserDoc,
} from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { MAX_TIME_MS, allTerms, ranOutOfTime } from '../search/terms.js';
import { CompanySocialService } from './company-social.service.js';
import { HubChannelsService, type Chan } from './hub-channels.service.js';
import { HubCommentsService } from './hub-comments.service.js';
import { HubLibraryService } from './hub-library.service.js';
import { HubPostsService } from './hub-posts.service.js';

const FEW = 4;
const PAGE = 20;
/** Comments are read in batches, because their post decides who may see them. */
const BATCH = 100;
const BATCHES = 10;
const EVENT_YEARS = 5 * 366 * 86_400_000;

type Query = z.output<typeof HubSearchSchema>;
interface Look {
  ctx: TenantContext;
  f: Query;
  terms: string[];
  /** The channels it looks in: ones the caller can open, narrowed by the filters. */
  scope: Map<string, Chan>;
  /** Everything the caller can open, for posts that quote others. */
  all: Map<string, Chan>;
  forMe: Filter<HubPostDoc>;
  size: number;
}

/**
 * Search in Teams & Channels (docs/community-hub.md → Search). It starts from the channels and
 * posts the caller can read, exactly as the feed does, so it can't show more than the feed.
 */
@Injectable()
export class HubSearchService {
  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly posts: HubPostsService,
    private readonly comments: HubCommentsService,
    private readonly company: CompanySocialService,
    private readonly library: HubLibraryService,
    private readonly world: WorldEventsService,
    private readonly attachments: AttachmentsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async search(ctx: TenantContext, q: unknown): Promise<HubSearchResult> {
    const f = parse(HubSearchSchema, q ?? {});
    await this.rateLimit.consume('hub_search', `${ctx.tenantId}:${ctx.userId}`);
    const all = await this.channels.scope(ctx);
    if (f.channelId && !all.has(f.channelId)) throw notFound('Channel');
    const scope = new Map(
      [...all].filter(
        ([id, x]) =>
          (!f.channelId || id === f.channelId) && (!f.category || x.page.category === f.category),
      ),
    );
    const look: Look = {
      ctx,
      f,
      terms: searchTerms(f.q.replace(/(^|\s)[#@](?=\S)/g, '$1')),
      scope,
      all,
      forMe: await this.channels.forMe(ctx, all),
      size: f.type ? PAGE : FEW,
    };
    const kinds = hubSearchTypes(f).filter((t) => !f.type || t === f.type);
    const out: HubSearchResult = {};
    await Promise.all(
      kinds.map(async (kind) => {
        try {
          out[kind] = (await this.find[kind](look)) as never;
        } catch (e) {
          if (!ranOutOfTime(e)) throw e;
          out[kind] = { items: [], next: null };
          out.partial = true;
        }
      }),
    );
    return out;
  }

  private readonly find: Record<HubSearchType, (l: Look) => Promise<HubFound<unknown>>> = {
    channels: (l) => this.channelHits(l),
    posts: (l) => this.postHits(l, { kind: { $ne: 'notice' } }),
    announcements: (l) => this.postHits(l, { kind: 'notice' }),
    comments: (l) => this.commentHits(l),
    people: (l) => this.peopleHits(l),
    events: (l) => this.eventHits(l),
    files: (l) => this.fileHits(l),
    library: (l) => this.libraryHits(l),
    social: (l) => this.socialHits(l),
    topics: (l) => this.topicHits(l),
  };

  /** One page of rows read with one more than it needs. */
  private cut<T>(l: Look, rows: T[]): { rows: T[]; next: number | null } {
    return {
      rows: rows.slice(0, l.size),
      next: rows.length > l.size ? l.f.offset + l.size : null,
    };
  }

  private page(l: Look) {
    return { skip: l.f.offset, limit: l.size + 1, maxTimeMS: MAX_TIME_MS };
  }

  private between(f: Query) {
    return f.after || f.before
      ? {
          ...(f.after ? { $gte: new Date(f.after) } : {}),
          ...(f.before ? { $lt: new Date(f.before) } : {}),
        }
      : null;
  }

  /** Published posts the caller can read, inside the filters. */
  private readable(l: Look): Filter<HubPostDoc>[] {
    const when = this.between(l.f);
    return [
      { status: 'published', channelId: { $in: [...l.scope.keys()] } },
      l.forMe,
      ...(l.f.authorId ? [{ authorId: l.f.authorId }] : []),
      ...(when ? [{ publishedAt: when } as Filter<HubPostDoc>] : []),
    ];
  }

  private async channelHits(l: Look) {
    const found = findHubChannels(await this.channels.toChannels(l.ctx, [...l.scope.values()]), {
      q: l.terms.join(' '),
      sort: 'followed',
    });
    const { rows, next } = this.cut(l, found.slice(l.f.offset, l.f.offset + l.size + 1));
    return { items: rows, next };
  }

  private async postHits(l: Look, kind: Filter<HubPostDoc>) {
    const found = await this.db
      .for(l.ctx.tenantId)
      .hub_posts.find(
        {
          $and: [
            ...this.readable(l),
            kind,
            allTerms<HubPostDoc>(l.terms, ['title', 'text', 'poll.options', 'media.fileName']),
          ],
        },
        { sort: { publishedAt: -1, _id: -1 }, ...this.page(l) },
      )
      .toArray();
    const { rows, next } = this.cut(l, found);
    return { items: await this.posts.views(l.ctx, rows, l.all), next };
  }

  private async commentHits(l: Look): Promise<HubFound<HubFoundComment>> {
    const t = this.db.for(l.ctx.tenantId);
    const when = this.between(l.f);
    const items: { c: HubCommentDoc; post: HubPostDoc }[] = [];
    let offset = l.f.offset;
    for (let i = 0; i < BATCHES; i++) {
      const rows = await t.hub_comments
        .find(
          {
            $and: [
              { channelId: { $in: [...l.scope.keys()] }, goneAt: null },
              ...(l.f.authorId ? [{ authorId: l.f.authorId }] : []),
              ...(when ? [{ createdAt: when }] : []),
              allTerms<HubCommentDoc>(l.terms, ['text']),
            ],
          } as Filter<HubCommentDoc>,
          {
            sort: { createdAt: -1, _id: -1 },
            skip: offset,
            limit: BATCH,
            maxTimeMS: MAX_TIME_MS,
          },
        )
        .toArray();
      const posts = new Map(
        (
          await t.hub_posts
            .find({
              $and: [
                { _id: { $in: rows.map((c) => c.postId) }, status: 'published' },
                l.forMe,
              ] as Filter<HubPostDoc>[],
            })
            .toArray()
        ).map((p) => [p._id, p]),
      );
      for (const [k, c] of rows.entries()) {
        const post = posts.get(c.postId);
        if (!post) continue;
        if (items.length === l.size) return { items: await this.said(l, items), next: offset + k };
        items.push({ c, post });
      }
      offset += rows.length;
      if (rows.length < BATCH) return { items: await this.said(l, items), next: null };
    }
    return { items: await this.said(l, items), next: offset };
  }

  private said(l: Look, items: { c: HubCommentDoc; post: HubPostDoc }[]) {
    return Promise.all(
      items.map(async ({ c, post }): Promise<HubFoundComment> => {
        const x = l.all.get(c.channelId)!;
        return {
          comment: (await this.comments.views(l.ctx, [c], x))[0]!,
          post: {
            postId: post._id,
            text: (post.title || post.text).slice(0, 160),
            channel: this.channels.brief(x),
          },
        };
      }),
    );
  }

  /** Colleagues; a guest only finds people of the channels they are in. */
  private async peopleHits(l: Look): Promise<HubFound<HubPerson>> {
    const t = this.db.for(l.ctx.tenantId);
    const near =
      l.ctx.role === 'guest'
        ? await t.conversation_members.distinct('userId', {
            conversationId: { $in: [...l.all.keys()] },
          })
        : null;
    const found = await t.users
      .find(
        {
          status: 'active',
          ...(near ? { _id: { $in: near } } : {}),
          ...allTerms<UserDoc>(l.terms, ['displayName', 'title', 'department']),
        } as Filter<UserDoc>,
        { sort: { displayName: 1, _id: 1 }, ...this.page(l) },
      )
      .toArray();
    const { rows, next } = this.cut(l, found);
    return { items: rows.map((u) => this.channels.toPerson(u)), next };
  }

  /** Events shared inside the company, by the calendar's own rules. */
  private async eventHits(l: Look) {
    const r = await this.world.discover(l.ctx, {
      q: l.f.q.slice(0, 100),
      list: 'work',
      when: 'any',
      cursor: l.f.offset,
      limit: l.size,
    });
    // An event is found on any day it takes place, also a repeating one.
    const from = new Date(l.f.after ?? Date.now() - EVENT_YEARS);
    const to = new Date(l.f.before ?? Date.now() + EVENT_YEARS);
    return {
      items: r.items.filter(
        (e) => !(l.f.after || l.f.before) || calendyOccurrences(e, from, to, e.timeZone).length > 0,
      ),
      next: r.next === null ? null : Number(r.next),
    };
  }

  private async fileHits(l: Look): Promise<HubFound<HubFoundFile>> {
    const names = allTerms<HubPostDoc>(l.terms, ['media.fileName', 'media.alt']);
    const found = await this.db
      .for(l.ctx.tenantId)
      .hub_posts.aggregate<HubPostDoc & { media: HubPostDoc['media'][number] }>(
        [
          { $match: { $and: [...this.readable(l), { 'media.0': { $exists: true } }, names] } },
          { $sort: { publishedAt: -1, _id: -1 } },
          { $unwind: '$media' },
          // The post matched as a whole; now the file itself has to.
          { $match: names },
          { $skip: l.f.offset },
          { $limit: l.size + 1 },
        ],
        { maxTimeMS: MAX_TIME_MS },
      )
      .toArray();
    const { rows, next } = this.cut(l, found);
    const [urls, person] = await Promise.all([
      this.attachments.stableSignedUrls(
        l.ctx.tenantId,
        rows.map((p) => p.media.attachmentId),
      ),
      this.channels.people(
        l.ctx,
        rows.map((p) => p.authorId),
      ),
    ]);
    return {
      items: rows.map((p) => ({
        attachmentId: p.media.attachmentId,
        fileName: p.media.fileName,
        mimeType: p.media.mimeType,
        sizeBytes: p.media.sizeBytes,
        url: urls.get(p.media.attachmentId)?.url ?? null,
        postId: p._id,
        channel: this.channels.brief(l.all.get(p.channelId)!),
        author: person(p.authorId),
        at: p.publishedAt!.toISOString(),
      })),
      next,
    };
  }

  private async libraryHits(l: Look) {
    const when = this.between(l.f);
    const found = await this.db
      .for(l.ctx.tenantId)
      .hub_library.find(
        {
          $and: [
            { channelId: { $in: [...l.scope.keys()] } },
            ...(l.f.authorId ? [{ addedBy: l.f.authorId }] : []),
            ...(when ? [{ createdAt: when }] : []),
            this.library.matching(l.terms),
          ],
        } as Filter<HubLibraryDoc>,
        { sort: { createdAt: -1, _id: -1 }, ...this.page(l) },
      )
      .toArray();
    const { rows, next } = this.cut(l, found);
    return { items: await this.library.views(l.ctx, rows, l.all), next };
  }

  /** What the company published on its accounts: publishers see all, others what a channel shows. */
  private async socialHits(l: Look): Promise<HubFound<HubFoundSocial>> {
    const t = this.db.for(l.ctx.tenantId);
    const { publisher } = await this.company.forMenu(l.ctx);
    const placed = !!(l.f.channelId || l.f.category);
    const shown = await t.hub_posts
      .find(
        {
          $and: [
            ...this.readable({
              ...l,
              f: { ...l.f, after: undefined, before: undefined, authorId: undefined },
            }),
            { socialPostId: { $gt: '' } },
          ],
        } as Filter<HubPostDoc>,
        { projection: { socialPostId: 1 } },
      )
      .toArray();
    const inChannel = new Map(shown.map((p) => [p.socialPostId!, p._id]));
    const when = this.between(l.f);
    const found = await t.social_posts
      .find(
        {
          $and: [
            { company: true, status: { $in: ['published', 'partial'] } },
            ...(publisher && !placed ? [] : [{ _id: { $in: [...inChannel.keys()] } }]),
            ...(l.f.authorId ? [{ userId: l.f.authorId }] : []),
            ...(when ? [{ publishedAt: when }] : []),
            allTerms<SocialPostDoc>(l.terms, ['title', 'caption', 'hashtags']),
          ],
        } as Filter<SocialPostDoc>,
        { sort: { publishedAt: -1, _id: -1 }, ...this.page(l) },
      )
      .toArray();
    const { rows, next } = this.cut(l, found);
    const sent = await t.social_deliveries
      .find(
        { postId: { $in: rows.map((p) => p._id) }, status: 'published' },
        { projection: { postId: 1, platform: 1 } },
      )
      .toArray();
    return {
      items: rows.map((p) => ({
        socialPostId: publisher ? p._id : null,
        postId: inChannel.get(p._id) ?? null,
        text: (p.title || p.caption).slice(0, 200),
        platforms: [...new Set(sent.filter((d) => d.postId === p._id).map((d) => d.platform))],
        at: (p.publishedAt ?? p.updatedAt).toISOString(),
      })),
      next,
    };
  }

  private async topicHits(l: Look) {
    const start = l.terms.map((t) => t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const found = await this.db
      .for(l.ctx.tenantId)
      .hub_posts.aggregate<{ _id: string; n: number }>(
        [
          { $match: { $and: [...this.readable(l), { 'hashtags.0': { $exists: true } }] } },
          { $unwind: '$hashtags' },
          { $match: { $and: start.map((t) => ({ hashtags: { $regex: t } })) } },
          { $group: { _id: '$hashtags', n: { $sum: 1 } } },
          { $sort: { n: -1, _id: 1 } },
          { $skip: l.f.offset },
          { $limit: l.size + 1 },
        ],
        { maxTimeMS: MAX_TIME_MS },
      )
      .toArray();
    const { rows, next } = this.cut(l, found);
    return { items: rows.map((r) => ({ tag: r._id, posts: r.n })), next };
  }
}
