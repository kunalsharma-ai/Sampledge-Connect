import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  CreateHubPostSchema,
  HUB_ADMIN_KINDS,
  HUB_POST_KIND_INFO,
  HubFeedQuerySchema,
  HubPostMeSchema,
  HubSeenSchema,
  PostUploadSchema,
  UpdateHubPostSchema,
  checkPostFile,
  hashtagsOf,
  hubHotness,
  hubPostProblem,
  hubReaction,
  type HubFile,
  type HubListPage,
  type HubPost,
  type HubReaction,
  type UploadTicket,
} from '@sampledge/contracts';
import type { z } from 'zod';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { HubPostDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { ContentPolicyService } from '../posts/content-policy.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { HubChannelsService, type Chan } from './hub-channels.service.js';

const PAGE = 15;
const DAY = 86_400_000;
const PINS_MAX = 3;
/** Popular and Most discussed look back this far, so old favourites don't sit on top for ever. */
const POPULAR_DAYS = 90;

const uploadScope = (userId: string) => `hub:${userId}`;
const NO_COUNTS = { reactions: 0, byReaction: {}, comments: 0, reposts: 0, views: 0 };
const isDuplicate = (e: unknown) => e instanceof MongoServerError && e.code === 11000;

/** The parts of a post its words come from, before it is saved. */
type Content = Pick<
  HubPostDoc,
  'kind' | 'title' | 'text' | 'media' | 'poll' | 'peopleIds' | 'mentionIds' | 'repostOf'
>;

/**
 * The company feed (docs/community-hub.md → The feed). A post lives in one channel and is only
 * ever read through it: every method starts from the channels the caller can read.
 */
@Injectable()
export class HubPostsService {
  private readonly log = new Logger('CommunityHub');

  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly attachments: AttachmentsService,
    private readonly policy: ContentPolicyService,
    private readonly safety: SafetyService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  // ─── finding a post ──────────────────────────────────────────────────────

  /** A post the caller can read, with its channel. Drafts and removed posts have few readers. */
  async one(ctx: TenantContext, id: string): Promise<{ post: HubPostDoc; x: Chan }> {
    const post = await this.db.for(ctx.tenantId).hub_posts.findOne({ _id: id });
    if (!post) throw notFound('Post');
    const x = await this.channels.one(ctx, post.channelId).catch(() => {
      throw notFound('Post');
    });
    const mine = post.authorId === ctx.userId;
    if (post.status === 'draft' && !mine) throw notFound('Post');
    if (post.status === 'removed' && !mine && !x.admin) throw notFound('Post');
    return { post, x };
  }

  /** A post people can take part in now. */
  async live(ctx: TenantContext, id: string) {
    const r = await this.one(ctx, id);
    if (r.post.status !== 'published') throw notFound('Post');
    if (r.x.c.archivedAt) throw forbidden('This channel is archived');
    return r;
  }

  async get(ctx: TenantContext, id: string): Promise<HubPost> {
    const { post, x } = await this.one(ctx, id);
    return (await this.views(ctx, [post], new Map([[x.c._id, x]])))[0]!;
  }

  async feed(ctx: TenantContext, q: unknown): Promise<HubListPage<HubPost>> {
    const f = parse(HubFeedQuerySchema, q ?? {});
    const t = this.db.for(ctx.tenantId);
    const scope = await this.channels.scope(ctx);
    if (f.channelId && !scope.has(f.channelId)) throw notFound('Channel');
    const readable = f.channelId ? [f.channelId] : [...scope.keys()];
    const and: Filter<HubPostDoc>[] = [];
    if (f.tag) and.push({ hashtags: f.tag.replace(/^#/, '').toLowerCase() });
    if (f.kind) and.push({ kind: f.kind });

    if (f.view === 'saved') {
      const offset = Number(f.cursor) || 0;
      const saves = await t.hub_saves
        .find({ userId: ctx.userId }, { sort: { at: -1, _id: -1 }, skip: offset, limit: PAGE + 1 })
        .toArray();
      const page = saves.slice(0, PAGE).map((s) => s.postId);
      const rows = await t.hub_posts
        .find({
          $and: [...and, { _id: { $in: page }, status: 'published', channelId: { $in: readable } }],
        })
        .toArray();
      rows.sort((a, b) => page.indexOf(a._id) - page.indexOf(b._id));
      return {
        items: await this.views(ctx, rows, scope),
        next: saves.length > PAGE ? String(offset + PAGE) : null,
      };
    }

    let sort: Record<string, 1 | -1> = { publishedAt: -1, _id: -1 };
    let by: 'publishedAt' | 'updatedAt' | null = 'publishedAt';
    let pinned: HubPostDoc[] = [];
    const following = () => readable.filter((id) => this.channels.following(ctx, scope.get(id)!));
    if (f.view === 'drafts' || f.view === 'mine') {
      and.push({
        authorId: ctx.userId,
        channelId: { $in: readable },
        status: f.view === 'drafts' ? 'draft' : { $in: ['published', 'removed'] },
      });
      if (f.view === 'drafts') {
        sort = { updatedAt: -1, _id: -1 };
        by = 'updatedAt';
      }
    } else {
      and.push({ status: 'published' });
      let ids = readable;
      if (f.view === 'following') ids = following();
      if (f.view === 'foryou') {
        const mine = following().filter((id) => scope.get(id)!.follow?.level !== 'muted');
        // Following nothing yet: everything open to them, so the first visit isn't empty.
        ids = mine.length ? mine : readable;
        sort = { hot: -1, _id: -1 };
        by = null;
      }
      if (f.view === 'popular' || f.view === 'discussed') {
        const field = f.view === 'popular' ? 'score' : 'counts.comments';
        and.push({
          [field]: { $gt: 0 },
          publishedAt: { $gt: new Date(Date.now() - POPULAR_DAYS * DAY) },
        } as Filter<HubPostDoc>);
        sort = { [field]: -1, publishedAt: -1, _id: -1 };
        by = null;
      }
      if (f.view === 'important')
        and.push({ $or: [{ kind: 'notice' }, { pinnedAt: { $ne: null } }] });
      if (f.channelId && f.view === 'latest' && !f.tag && !f.kind) {
        if (!f.cursor)
          pinned = await t.hub_posts
            .find(
              { channelId: f.channelId, status: 'published', pinnedAt: { $ne: null } },
              { sort: { pinnedAt: -1 } },
            )
            .toArray();
        and.push({ pinnedAt: null });
      }
      and.push({ channelId: { $in: ids } });
    }

    let skip = 0;
    if (f.cursor && by) {
      const [at, id] = f.cursor.split('_');
      const d = new Date(Number(at));
      if (!id || Number.isNaN(d.getTime()))
        throw new AppError('VALIDATION_FAILED', 'That page is gone. Open the feed again.');
      and.push({
        $or: [{ [by]: { $lt: d } }, { [by]: d, _id: { $lt: id } }],
      } as Filter<HubPostDoc>);
    } else if (f.cursor) skip = Math.min(Number(f.cursor) || 0, 1000);
    const rows = await t.hub_posts.find({ $and: and }, { sort, skip, limit: PAGE + 1 }).toArray();
    const page = rows.slice(0, PAGE);
    const last = page.at(-1);
    return {
      items: await this.views(ctx, [...pinned, ...page], scope),
      next:
        rows.length <= PAGE || !last
          ? null
          : by
            ? `${last[by]!.getTime()}_${last._id}`
            : String(skip + PAGE),
    };
  }

  // ─── writing ─────────────────────────────────────────────────────────────

  async upload(ctx: TenantContext, body: unknown): Promise<UploadTicket> {
    const f = parse(PostUploadSchema, body);
    const bad = checkPostFile(await this.policy.get(), f);
    if (bad) throw new AppError('VALIDATION_FAILED', bad);
    return this.attachments.createScopedUpload(ctx, uploadScope(ctx.userId), f);
  }

  private async claim(
    ctx: TenantContext,
    media: { attachmentId: string; alt: string }[],
  ): Promise<HubPostDoc['media']> {
    if (!media.length) return [];
    const ids = media.map((m) => m.attachmentId);
    if (new Set(ids).size !== ids.length)
      throw new AppError('VALIDATION_FAILED', 'The same file is in the post twice');
    const [rows, policy] = await Promise.all([
      this.db
        .for(ctx.tenantId)
        .attachments.find({
          _id: { $in: ids },
          uploaderId: ctx.userId,
          conversationId: uploadScope(ctx.userId),
          status: 'ready',
          deletedAt: null,
        })
        .toArray(),
      this.policy.get(),
    ]);
    return media.map((m) => {
      const a = rows.find((r) => r._id === m.attachmentId);
      if (!a) throw new AppError('VALIDATION_FAILED', 'A file isn’t ready. Add it again.');
      const bad = checkPostFile(policy, a);
      if (bad) throw new AppError('VALIDATION_FAILED', bad);
      return {
        attachmentId: a._id,
        alt: m.alt,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        width: a.width,
        height: a.height,
      };
    });
  }

  /** Everything a published post must meet; drafts may be half done. */
  private async assertReady(ctx: TenantContext, id: string, x: Chan, c: Content) {
    if (!this.channels.can(ctx, x).post)
      throw forbidden(
        x.c.archivedAt ? 'This channel is archived' : 'You can’t post in this channel',
      );
    if (HUB_ADMIN_KINDS.includes(c.kind) && !x.admin)
      throw forbidden('Only the people who run this channel can post a notice');
    const problem = hubPostProblem({
      ...c,
      files: c.media.length,
      people: c.peopleIds.length,
      repost: !!c.repostOf,
    });
    if (problem) throw new AppError('VALIDATION_FAILED', problem);
    await this.safety.check(ctx, {
      surface: 'post',
      texts: [c.title, c.text, ...(c.poll?.options ?? []), ...c.media.map((m) => m.alt)],
      files: c.media.map((m) => ({ name: m.fileName, type: m.mimeType, size: m.sizeBytes })),
      target: { type: 'submission', id },
    });
  }

  /** The people named in a post who can really read it. */
  private async readers(ctx: TenantContext, x: Chan, ids: string[]) {
    if (!ids.length) return [];
    const { canRead } = await this.channels.audience(ctx.tenantId, x);
    return [...new Set(ids)].filter(canRead);
  }

  private pollOf(p: z.output<typeof CreateHubPostSchema>['poll'], live: boolean) {
    return (
      p && {
        options: p.options,
        multiple: p.multiple,
        days: p.days,
        closesAt: live && p.days ? new Date(Date.now() + p.days * DAY) : null,
      }
    );
  }

  /** What a repost may point at: something the caller can read, from an open channel. */
  private async shareable(ctx: TenantContext, id: string): Promise<HubPostDoc> {
    const { post, x } = await this.live(ctx, id);
    if (x.c.kind !== 'channel_public')
      throw forbidden('Posts from a private channel stay in that channel');
    // Sharing a plain share means sharing what it shows.
    return post.repostOf && !post.title && !post.text && !post.media.length
      ? this.shareable(ctx, post.repostOf)
      : post;
  }

  async create(ctx: TenantContext, body: unknown): Promise<HubPost> {
    const b = parse(CreateHubPostSchema, body);
    const t = this.db.for(ctx.tenantId);
    const sent = () => t.hub_posts.findOne({ authorId: ctx.userId, clientId: b.clientId });
    // Sent twice (an offline retry, a double tap): the first one stands.
    const same = await sent();
    if (same) return this.get(ctx, same._id);
    const x = await this.channels.one(ctx, b.channelId);
    await this.rateLimit.consume('hub_post', `${ctx.tenantId}:${ctx.userId}`);
    const original = b.repostOf ? await this.shareable(ctx, b.repostOf) : null;
    const id = newId();
    const now = new Date();
    const content: Content = {
      kind: b.kind,
      title: b.title,
      text: b.text,
      media: await this.claim(ctx, b.media),
      poll: b.kind === 'poll' ? this.pollOf(b.poll, !b.draft) : null,
      peopleIds: b.kind === 'appreciation' ? await this.readers(ctx, x, b.peopleIds) : [],
      mentionIds: await this.readers(ctx, x, b.mentionIds),
      repostOf: original?._id ?? null,
    };
    if (!b.draft) await this.assertReady(ctx, id, x, content);
    let post: HubPostDoc;
    try {
      post = await t.hub_posts.insertOne({
        _id: id,
        clientId: b.clientId,
        channelId: b.channelId,
        authorId: ctx.userId,
        ...content,
        status: b.draft ? 'draft' : 'published',
        hashtags: hashtagsOf(`${b.title}\n${b.text}`),
        commentsOn: b.comments,
        pinnedAt: null,
        counts: { ...NO_COUNTS },
        score: 0,
        hot: b.draft ? 0 : hubHotness(NO_COUNTS, now),
        createdAt: now,
        updatedAt: now,
        publishedAt: b.draft ? null : now,
        editedAt: null,
        removed: null,
      });
    } catch (e) {
      if (!isDuplicate(e)) throw e;
      return this.get(ctx, (await sent())!._id);
    }
    if (b.draft) this.channels.changedForMe(ctx, { area: 'post', postId: id, list: true });
    else await this.wentOut(ctx, post, x);
    return this.get(ctx, id);
  }

  /** After a post is published: counts, everyone's screens, and the people it concerns. */
  private async wentOut(ctx: TenantContext, post: HubPostDoc, x: Chan) {
    if (post.repostOf) await this.recount(ctx, post.repostOf);
    this.channels.changed(x, {
      area: 'post',
      channelId: post.channelId,
      postId: post._id,
      list: true,
    });
    void this.tellReaders(ctx, post, x).catch((e) =>
      this.log.warn(`post ${post._id} not announced: ${String(e)}`),
    );
  }

  private async tellReaders(ctx: TenantContext, post: HubPostDoc, x: Chan) {
    const [a, person] = await Promise.all([
      this.channels.audience(ctx.tenantId, x),
      this.channels.people(ctx, [ctx.userId]),
    ]);
    const name = person(ctx.userId).name;
    const where = x.c.name ?? 'a channel';
    const words = post.title || post.text || (post.media.length ? 'Shared files' : 'Shared a post');
    const base = { preview: words, channelId: post.channelId, postId: post._id };
    const told = new Set([ctx.userId]);
    const send = async (
      kind: 'hub_mention' | 'hub_repost' | 'hub_notice' | 'hub_post',
      ids: Iterable<string>,
      title: string,
      body: string,
    ) => {
      const to = [...ids].filter((id) => !told.has(id) && a.level(id) !== 'muted');
      for (const id of to) told.add(id);
      await this.channels.tell(ctx, to, {
        ...base,
        kind,
        key: `hub:post:${post._id}`,
        title,
        body,
      });
    };
    await send(
      'hub_mention',
      [...post.mentionIds, ...post.peopleIds].filter(a.canRead),
      name,
      post.kind === 'appreciation' ? `Thanked you in ${where}` : `Mentioned you in ${where}`,
    );
    if (post.repostOf) {
      const original = await this.db
        .for(ctx.tenantId)
        .hub_posts.findOne({ _id: post.repostOf }, { projection: { authorId: 1 } });
      if (original && a.canRead(original.authorId))
        await send('hub_repost', [original.authorId], name, `Shared your post in ${where}`);
    }
    const loud = [...a.followers];
    if (post.kind === 'notice')
      await send(
        'hub_notice',
        loud.filter((id) => a.level(id) !== 'mentions'),
        `Important · ${where}`,
        words.slice(0, 200),
      );
    else
      await send(
        'hub_post',
        loud.filter((id) => a.level(id) === 'all'),
        `${name} in ${where}`,
        words.slice(0, 200),
      );
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<HubPost> {
    const b = parse(UpdateHubPostSchema, body);
    const { post, x } = await this.one(ctx, id);
    const t = this.db.for(ctx.tenantId);
    const mine = post.authorId === ctx.userId;
    const { pinned, publish, closePoll, ...words } = b;
    const rewrites = Object.keys(words).length > 0;
    if ((rewrites || publish) && !mine) throw forbidden('Only its author can change a post');
    if (pinned !== undefined || closePoll) {
      if (!(closePoll && mine && pinned === undefined) && !x.admin)
        throw forbidden('Only the people who run this channel can do that');
      if (post.status !== 'published') throw notFound('Post');
    }
    if (post.status === 'removed') throw forbidden('This post was removed');
    if (x.c.archivedAt) throw forbidden('This channel is archived');
    const draft = post.status === 'draft';
    if (publish && !draft) return this.get(ctx, id);
    if (!draft && (b.channelId || b.kind || b.poll || b.peopleIds || b.media))
      throw new AppError(
        'VALIDATION_FAILED',
        'Once a post is out, only its words and comments setting can change',
      );

    const to =
      b.channelId && b.channelId !== post.channelId ? await this.channels.one(ctx, b.channelId) : x;
    const kind = b.kind ?? post.kind;
    const kept = new Map(post.media.map((m) => [m.attachmentId, m]));
    const content: Content = {
      kind,
      title: b.title ?? post.title,
      text: b.text ?? post.text,
      media: b.media ? await this.claim(ctx, b.media) : post.media,
      poll: kind !== 'poll' ? null : b.poll !== undefined ? this.pollOf(b.poll, false) : post.poll,
      peopleIds:
        kind === 'appreciation' ? await this.readers(ctx, to, b.peopleIds ?? post.peopleIds) : [],
      mentionIds: b.mentionIds ? await this.readers(ctx, to, b.mentionIds) : post.mentionIds,
      repostOf: post.repostOf,
    };
    // An author who can no longer post here can still correct or hide their words, not add new.
    if (publish) await this.assertReady(ctx, id, to, content);
    else if (!draft && (b.title !== undefined || b.text !== undefined)) {
      const problem = hubPostProblem({
        ...content,
        files: content.media.length,
        people: content.peopleIds.length,
        repost: !!content.repostOf,
      });
      if (problem) throw new AppError('VALIDATION_FAILED', problem);
      await this.safety.check(ctx, {
        surface: 'post',
        texts: [content.title, content.text],
        target: { type: 'submission', id },
      });
    }
    if (pinned && !post.pinnedAt) {
      const pins = await t.hub_posts.countDocuments({
        channelId: post.channelId,
        pinnedAt: { $ne: null },
      });
      if (pins >= PINS_MAX)
        throw new AppError(
          'VALIDATION_FAILED',
          `A channel can have ${PINS_MAX} pinned posts. Unpin one first.`,
        );
    }
    const now = new Date();
    const edited =
      !draft && (content.title !== post.title || content.text !== post.text) ? now : post.editedAt;
    if (closePoll && content.poll) content.poll = { ...content.poll, closesAt: now };
    if (publish && content.poll?.days)
      content.poll = {
        ...content.poll,
        closesAt: new Date(now.getTime() + content.poll.days * DAY),
      };
    const saved = await t.hub_posts.findOneAndUpdate(
      // Published on another device meanwhile: that one stands.
      { _id: id, status: post.status },
      {
        $set: {
          ...content,
          channelId: to.c._id,
          hashtags: hashtagsOf(`${content.title}\n${content.text}`),
          commentsOn: b.comments ?? post.commentsOn,
          updatedAt: now,
          editedAt: edited,
          ...(pinned === undefined ? {} : { pinnedAt: pinned ? (post.pinnedAt ?? now) : null }),
          ...(publish
            ? { status: 'published' as const, publishedAt: now, hot: hubHotness(NO_COUNTS, now) }
            : {}),
        },
      },
      { returnDocument: 'after' },
    );
    if (saved) {
      if (b.media)
        for (const m of kept.keys())
          if (!content.media.some((n) => n.attachmentId === m)) await this.dropFile(ctx, m);
      if (publish) await this.wentOut(ctx, saved, to);
      else if (draft) this.channels.changedForMe(ctx, { area: 'post', postId: id, list: true });
      else
        this.channels.changed(x, {
          area: 'post',
          channelId: post.channelId,
          postId: id,
          ...(pinned === undefined ? {} : { list: true }),
        });
    }
    return this.get(ctx, id);
  }

  /** The author deletes it for good; someone who runs the channel takes it down. */
  async remove(ctx: TenantContext, id: string): Promise<void> {
    const { post, x } = await this.one(ctx, id);
    if (post.authorId === ctx.userId) return this.erase(ctx, post, x);
    if (!x.admin) throw forbidden();
    await this.takeDown(ctx, post, x, '');
  }

  private async erase(ctx: TenantContext, post: HubPostDoc, x: Chan) {
    const t = this.db.for(ctx.tenantId);
    const postId = post._id;
    await t.hub_posts.deleteMany({ _id: postId });
    for (const c of [
      t.hub_comments,
      t.hub_reactions,
      t.hub_saves,
      t.hub_votes,
      t.hub_views,
      t.hub_reports,
    ] as { deleteMany(f: { postId: string }): Promise<unknown> }[])
      await c.deleteMany({ postId });
    for (const m of post.media) await this.dropFile(ctx, m.attachmentId);
    if (post.repostOf) await this.recount(ctx, post.repostOf);
    if (post.status === 'draft')
      return this.channels.changedForMe(ctx, { area: 'post', postId, list: true });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.post_deleted',
      target: { type: 'hub_post', id: postId },
      metadata: { channelId: post.channelId },
    });
    this.channels.changed(x, { area: 'post', channelId: post.channelId, postId, list: true });
  }

  /** Hidden from everyone but its author and moderators, with who did it and why. */
  async takeDown(ctx: TenantContext, post: HubPostDoc, x: Chan, reason: string) {
    if (post.status !== 'published') return;
    const byName = (await this.channels.people(ctx, [ctx.userId]))(ctx.userId).name;
    await this.db.for(ctx.tenantId).hub_posts.updateOne(
      { _id: post._id },
      {
        $set: {
          status: 'removed',
          pinnedAt: null,
          updatedAt: new Date(),
          removed: { byId: ctx.userId, byName, reason, at: new Date() },
        },
      },
    );
    if (post.repostOf) await this.recount(ctx, post.repostOf);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.post_removed',
      target: { type: 'hub_post', id: post._id },
      metadata: { channelId: post.channelId, authorId: post.authorId, reason },
    });
    this.channels.changed(x, {
      area: 'post',
      channelId: post.channelId,
      postId: post._id,
      list: true,
    });
    void this.channels.tell(ctx, [post.authorId], {
      kind: 'hub_removed',
      key: `hub:removed:${post._id}`,
      preview: reason || post.title || post.text,
      title: x.c.name ?? 'Channel',
      body: reason ? `Your post was removed: ${reason}` : 'Your post was removed',
      channelId: post.channelId,
      postId: post._id,
    });
  }

  private async dropFile(ctx: TenantContext, attachmentId: string) {
    const t = this.db.for(ctx.tenantId);
    const [a, used] = await Promise.all([
      t.attachments.findOne({ _id: attachmentId }),
      t.hub_posts.countDocuments({ 'media.attachmentId': attachmentId } as Filter<HubPostDoc>),
    ]);
    if (a && !a.deletedAt && !used) await this.attachments.erase(ctx.tenantId, a, ctx.userId);
  }

  // ─── taking part ─────────────────────────────────────────────────────────

  async setMe(ctx: TenantContext, id: string, body: unknown): Promise<HubPost> {
    const b = parse(HubPostMeSchema, body);
    const { post, x } = await this.live(ctx, id);
    const t = this.db.for(ctx.tenantId);
    const me = { postId: id, userId: ctx.userId };
    await this.rateLimit.consume('hub_engage', `${ctx.tenantId}:${ctx.userId}`);
    if (b.saved === false) await t.hub_saves.deleteMany(me);
    if (b.saved) await upsert(() => t.hub_saves.updateOne(me, onInsert(me), { upsert: true }));
    if (b.saved !== undefined)
      this.channels.changedForMe(ctx, { area: 'post', postId: id, list: true });
    if (b.vote !== undefined) await this.vote(ctx, post, b.vote);
    if (b.reaction !== undefined) {
      const key = { targetId: id, userId: ctx.userId };
      const had = await t.hub_reactions.findOne(key);
      if (b.reaction === null) await t.hub_reactions.deleteMany(key);
      else
        await upsert(() =>
          t.hub_reactions.updateOne(
            key,
            {
              $set: { reaction: b.reaction!, at: new Date() },
              $setOnInsert: { ...key, postId: id } as never,
            },
            { upsert: true },
          ),
        );
      await this.recount(ctx, id);
      if (b.reaction && !had) void this.tellReaction(ctx, post, x, b.reaction);
    }
    if (b.vote !== undefined || b.reaction !== undefined)
      this.channels.changed(x, { area: 'post', channelId: post.channelId, postId: id });
    return this.get(ctx, id);
  }

  private async tellReaction(ctx: TenantContext, post: HubPostDoc, x: Chan, r: HubReaction) {
    if (post.authorId === ctx.userId) return;
    const [a, person] = await Promise.all([
      this.channels.audience(ctx.tenantId, x),
      this.channels.people(ctx, [ctx.userId]),
    ]);
    const level = a.level(post.authorId);
    if (level === 'muted' || level === 'mentions' || !a.canRead(post.authorId)) return;
    const words = post.title || post.text || HUB_POST_KIND_INFO[post.kind].label;
    await this.channels.tell(ctx, [post.authorId], {
      kind: 'hub_reaction',
      key: `hub:react:${post._id}:${ctx.userId}`,
      preview: `${hubReaction(r)!.emoji} ${words}`,
      title: person(ctx.userId).name,
      body: `Reacted ${hubReaction(r)!.emoji} to your post`,
      channelId: post.channelId,
      postId: post._id,
    });
  }

  private async vote(ctx: TenantContext, post: HubPostDoc, picked: number[]) {
    const poll = post.poll;
    if (!poll) throw new AppError('VALIDATION_FAILED', 'This post has no poll');
    if (poll.closesAt && poll.closesAt.getTime() <= Date.now())
      throw new AppError('CONFLICT', 'This poll is closed');
    const choices = [...new Set(picked)].sort((a, b) => a - b);
    if (choices.some((c) => c >= poll.options.length) || (!poll.multiple && choices.length > 1))
      throw new AppError('VALIDATION_FAILED', 'Choose one of the options');
    const votes = this.db.for(ctx.tenantId).hub_votes;
    const me = { postId: post._id, userId: ctx.userId };
    if (!choices.length) await votes.deleteMany(me);
    else
      await upsert(() =>
        votes.updateOne(
          me,
          { $set: { choices, at: new Date() }, $setOnInsert: me as never },
          { upsert: true },
        ),
      );
  }

  /** Posts that were on screen. One view per person, never the author's own. */
  async seen(ctx: TenantContext, body: unknown): Promise<void> {
    const { postIds } = parse(HubSeenSchema, body);
    const t = this.db.for(ctx.tenantId);
    const scope = await this.channels.scope(ctx);
    const rows = await t.hub_posts
      .find(
        {
          _id: { $in: postIds },
          status: 'published',
          authorId: { $ne: ctx.userId },
          channelId: { $in: [...scope.keys()] },
        },
        { projection: { _id: 1 } },
      )
      .toArray();
    for (const { _id } of rows) {
      const me = { postId: _id, userId: ctx.userId };
      const r = await upsert(() => t.hub_views.updateOne(me, onInsert(me), { upsert: true }));
      if (r?.upsertedCount)
        await t.hub_posts.updateOne({ _id }, { $inc: { 'counts.views': 1 } as never });
    }
  }

  /** Numbers come from the rows themselves, so they can't drift. */
  async recount(ctx: Pick<TenantContext, 'tenantId'>, id: string): Promise<void> {
    const t = this.db.for(ctx.tenantId);
    const [post, reactions, comments, reposts] = await Promise.all([
      t.hub_posts.findOne({ _id: id }, { projection: { publishedAt: 1 } }),
      t.hub_reactions
        .aggregate<{ _id: HubReaction; n: number }>([
          { $match: { targetId: id } },
          { $group: { _id: '$reaction', n: { $sum: 1 } } },
        ])
        .toArray(),
      t.hub_comments.countDocuments({ postId: id, goneAt: null }),
      t.hub_posts.countDocuments({ repostOf: id, status: 'published' }),
    ]);
    if (!post) return;
    const total = reactions.reduce((n, r) => n + r.n, 0);
    await t.hub_posts.updateOne(
      { _id: id },
      {
        $set: {
          'counts.reactions': total,
          'counts.byReaction': Object.fromEntries(reactions.map((r) => [r._id, r.n])),
          'counts.comments': comments,
          'counts.reposts': reposts,
          score: total + 2 * comments + 3 * reposts,
          hot: post.publishedAt
            ? hubHotness({ reactions: total, comments, reposts }, post.publishedAt)
            : 0,
        } as never,
      },
    );
  }

  // ─── posts as the apps show them ─────────────────────────────────────────

  async views(
    ctx: TenantContext,
    posts: HubPostDoc[],
    scope: Map<string, Chan>,
    nested = false,
  ): Promise<HubPost[]> {
    if (!posts.length) return [];
    const t = this.db.for(ctx.tenantId);
    const ids = posts.map((p) => p._id);
    const polls = posts.filter((p) => p.poll).map((p) => p._id);
    const mine = { userId: ctx.userId, postId: { $in: ids } };
    const quoted = nested ? [] : posts.flatMap((p) => p.repostOf ?? []);
    const [person, urls, reactions, saves, reports, votes, originals] = await Promise.all([
      this.channels.people(
        ctx,
        posts.flatMap((p) => [p.authorId, ...p.peopleIds, ...p.mentionIds]),
      ),
      this.attachments.stableSignedUrls(
        ctx.tenantId,
        posts.flatMap((p) => p.media.map((m) => m.attachmentId)),
      ),
      t.hub_reactions.find({ userId: ctx.userId, targetId: { $in: ids } }).toArray(),
      t.hub_saves.find(mine).toArray(),
      t.hub_reports.find({ reporterId: ctx.userId, targetId: { $in: ids } }).toArray(),
      polls.length ? t.hub_votes.find({ postId: { $in: polls } }).toArray() : [],
      quoted.length
        ? t.hub_posts.find({ _id: { $in: quoted }, status: 'published' }).toArray()
        : [],
    ]);
    // A shared post shows only to people who can read the channel it came from.
    const missing = originals.map((o) => o.channelId).filter((id) => !scope.has(id));
    const wide = missing.length ? await this.channels.scope(ctx) : scope;
    const shown = await this.views(
      ctx,
      originals.filter((o) => wide.has(o.channelId)),
      wide,
      true,
    );
    const quote = new Map(shown.map((p) => [p.postId, p]));
    const reaction = new Map(reactions.map((r) => [r.targetId, r.reaction]));
    const saved = new Set(saves.map((s) => s.postId));
    const reported = new Set(reports.map((r) => r.targetId));
    return posts.map((p): HubPost => {
      const x = scope.get(p.channelId)!;
      const can = this.channels.can(ctx, x);
      const own = p.authorId === ctx.userId;
      const live = p.status === 'published' && !x.c.archivedAt;
      return {
        postId: p._id,
        clientId: p.clientId,
        channel: this.channels.brief(x),
        author: person(p.authorId),
        kind: p.kind,
        status: p.status,
        title: p.title,
        text: p.text,
        media: p.media.map((m): HubFile => ({ ...m, url: urls.get(m.attachmentId)?.url ?? null })),
        poll:
          p.poll &&
          this.pollView(
            ctx,
            p.poll,
            votes.filter((v) => v.postId === p._id),
          ),
        people: p.peopleIds.map(person),
        mentions: p.mentionIds.map(person),
        hashtags: p.hashtags,
        repost: (p.repostOf && quote.get(p.repostOf)) || null,
        repostGone: !nested && !!p.repostOf && !quote.has(p.repostOf),
        pinned: !!p.pinnedAt,
        createdAt: p.createdAt.toISOString(),
        publishedAt: p.publishedAt?.toISOString() ?? null,
        editedAt: p.editedAt?.toISOString() ?? null,
        counts: p.counts,
        me: {
          reaction: reaction.get(p._id) ?? null,
          saved: saved.has(p._id),
          mine: own,
          reported: reported.has(p._id),
        },
        can: {
          comment: live && p.commentsOn && can.comment,
          react: live,
          edit: own && p.status !== 'removed' && !x.c.archivedAt,
          delete: own || (x.admin && p.status === 'published'),
          pin: live && x.admin,
          repost: live && x.c.kind === 'channel_public',
        },
        commentsOn: p.commentsOn,
        removed: p.removed && {
          byName: p.removed.byName,
          reason: p.removed.reason,
          at: p.removed.at.toISOString(),
        },
      };
    });
  }

  private pollView(
    ctx: TenantContext,
    poll: NonNullable<HubPostDoc['poll']>,
    votes: { userId: string; choices: number[] }[],
  ): NonNullable<HubPost['poll']> {
    const mine = votes.find((v) => v.userId === ctx.userId)?.choices ?? [];
    const closed = !!poll.closesAt && poll.closesAt.getTime() <= Date.now();
    const show = closed || mine.length > 0;
    return {
      options: poll.options.map((text, i) => ({
        text,
        votes: show ? votes.filter((v) => v.choices.includes(i)).length : null,
      })),
      multiple: poll.multiple,
      closesAt: poll.closesAt?.toISOString() ?? null,
      closed,
      voters: votes.length,
      mine,
    };
  }
}

const onInsert = (key: Record<string, string>) => ({
  $setOnInsert: { ...key, at: new Date() } as never,
});

/** Two devices at once: the unique index lets one through, and the other already has its wish. */
async function upsert<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (e) {
    if (!isDuplicate(e)) throw e;
    return null;
  }
}
