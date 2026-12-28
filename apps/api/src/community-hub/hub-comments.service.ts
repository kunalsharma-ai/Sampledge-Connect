import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  CreateHubCommentSchema,
  HubCommentMeSchema,
  UpdateHubCommentSchema,
  type HubComment,
  type HubListPage,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { HubCommentDoc, HubPostDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { HubChannelsService, type Chan } from './hub-channels.service.js';
import { HubPostsService } from './hub-posts.service.js';

const PAGE = 30;
const isDuplicate = (e: unknown) => e instanceof MongoServerError && e.code === 11000;

/** Comments on channel posts, with one level of replies (docs/community-hub.md → Comments). */
@Injectable()
export class HubCommentsService {
  private readonly log = new Logger('CommunityHub');

  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly posts: HubPostsService,
    private readonly safety: SafetyService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  private async one(ctx: TenantContext, id: string) {
    const c = await this.db.for(ctx.tenantId).hub_comments.findOne({ _id: id });
    if (!c || c.goneAt) throw notFound('Comment');
    const { post, x } = await this.posts.live(ctx, c.postId).catch((e) => {
      if (e instanceof AppError && e.code === 'NOT_FOUND') throw notFound('Comment');
      throw e;
    });
    return { c, post, x };
  }

  /** Oldest first, so a thread reads top to bottom; `parent` lists the replies to one comment. */
  async list(
    ctx: TenantContext,
    postId: string,
    q: { parent?: unknown; cursor?: unknown },
  ): Promise<HubListPage<HubComment>> {
    const { x } = await this.posts.one(ctx, postId);
    const parentId = typeof q.parent === 'string' && q.parent ? q.parent : null;
    const and: Filter<HubCommentDoc>[] = [
      // A comment that is gone keeps its place only while people answered it.
      { postId, parentId, $or: [{ goneAt: null }, { replies: { $gt: 0 } }] },
    ];
    if (typeof q.cursor === 'string' && q.cursor) {
      const [at, id] = q.cursor.split('_');
      const d = new Date(Number(at));
      if (!id || Number.isNaN(d.getTime()))
        throw new AppError('VALIDATION_FAILED', 'That page is gone. Open the comments again.');
      and.push({ $or: [{ createdAt: { $gt: d } }, { createdAt: d, _id: { $gt: id } }] });
    }
    const rows = await this.db
      .for(ctx.tenantId)
      .hub_comments.find({ $and: and }, { sort: { createdAt: 1, _id: 1 }, limit: PAGE + 1 })
      .toArray();
    const page = rows.slice(0, PAGE);
    const last = page.at(-1);
    return {
      items: await this.views(ctx, page, x),
      next: rows.length > PAGE && last ? `${last.createdAt.getTime()}_${last._id}` : null,
    };
  }

  async views(ctx: TenantContext, rows: HubCommentDoc[], x: Chan): Promise<HubComment[]> {
    if (!rows.length) return [];
    const [person, likes] = await Promise.all([
      this.channels.people(
        ctx,
        rows.flatMap((c) => [c.authorId, ...c.mentionIds]),
      ),
      this.db
        .for(ctx.tenantId)
        .hub_reactions.find({ userId: ctx.userId, targetId: { $in: rows.map((c) => c._id) } })
        .toArray(),
    ]);
    const liked = new Set(likes.map((l) => l.targetId));
    return rows.map((c): HubComment => {
      const gone = !!c.goneAt;
      const mine = c.authorId === ctx.userId;
      return {
        commentId: c._id,
        clientId: c.clientId,
        postId: c.postId,
        parentId: c.parentId,
        author: gone
          ? { userId: '', name: 'Removed', title: null, avatarUrl: null }
          : person(c.authorId),
        text: gone ? '' : c.text,
        mentions: gone ? [] : c.mentionIds.map(person),
        likes: gone ? 0 : c.likes,
        replies: c.replies,
        createdAt: c.createdAt.toISOString(),
        editedAt: c.editedAt?.toISOString() ?? null,
        gone,
        me: { liked: liked.has(c._id), mine },
        can: {
          edit: mine && !gone && !x.c.archivedAt,
          delete: (mine || x.admin) && !gone && !x.c.archivedAt,
        },
      };
    });
  }

  private async view(ctx: TenantContext, id: string, x: Chan) {
    const c = await this.db.for(ctx.tenantId).hub_comments.findOne({ _id: id });
    if (!c) throw notFound('Comment');
    return (await this.views(ctx, [c], x))[0]!;
  }

  private async readers(ctx: TenantContext, x: Chan, post: HubPostDoc, ids: string[]) {
    if (!ids.length) return [];
    const { canRead } = await this.channels.audience(ctx.tenantId, x, post);
    return [...new Set(ids)].filter(canRead);
  }

  private check(ctx: TenantContext, text: string, to?: string) {
    return this.safety.check(ctx, { surface: 'comment', texts: [text], to: to ? [to] : [] });
  }

  async create(ctx: TenantContext, postId: string, body: unknown): Promise<HubComment> {
    const b = parse(CreateHubCommentSchema, body);
    const { post, x } = await this.posts.live(ctx, postId);
    const t = this.db.for(ctx.tenantId);
    const sent = () => t.hub_comments.findOne({ authorId: ctx.userId, clientId: b.clientId });
    const same = await sent();
    if (same) return this.view(ctx, same._id, x);
    if (!post.commentsOn || !this.channels.can(ctx, x).comment)
      throw forbidden(
        post.commentsOn ? 'You can’t comment in this channel' : 'Comments are off for this post',
      );
    const parent = b.parentId
      ? await t.hub_comments.findOne({ _id: b.parentId, postId, goneAt: null })
      : null;
    if (b.parentId && !parent) throw notFound('Comment');
    await this.rateLimit.consume('hub_comment', `${ctx.tenantId}:${ctx.userId}`);
    await this.check(ctx, b.text, parent?.authorId ?? post.authorId);
    let c: HubCommentDoc;
    try {
      c = await t.hub_comments.insertOne({
        clientId: b.clientId,
        postId,
        channelId: post.channelId,
        // An answer to a reply joins the same thread.
        parentId: parent ? (parent.parentId ?? parent._id) : null,
        authorId: ctx.userId,
        text: b.text,
        mentionIds: await this.readers(ctx, x, post, b.mentionIds),
        likes: 0,
        replies: 0,
        createdAt: new Date(),
        editedAt: null,
        goneAt: null,
      });
    } catch (e) {
      if (!isDuplicate(e)) throw e;
      return this.view(ctx, (await sent())!._id, x);
    }
    await this.counted(ctx, c, post, x);
    void this.tell(ctx, c, post, x, parent?.authorId ?? null).catch((e) =>
      this.log.warn(`comment ${c._id} not announced: ${String(e)}`),
    );
    return this.view(ctx, c._id, x);
  }

  /** The post's number, the thread's number, and everyone's screens. */
  private async counted(ctx: TenantContext, c: HubCommentDoc, post: HubPostDoc, x: Chan) {
    const t = this.db.for(ctx.tenantId);
    if (c.parentId)
      await t.hub_comments.updateOne(
        { _id: c.parentId },
        {
          $set: {
            replies: await t.hub_comments.countDocuments({ parentId: c.parentId, goneAt: null }),
          },
        },
      );
    await this.posts.recount(ctx, post._id);
    this.channels.changed(x, { area: 'comments', channelId: post.channelId, postId: post._id });
  }

  private async tell(
    ctx: TenantContext,
    c: HubCommentDoc,
    post: HubPostDoc,
    x: Chan,
    answered: string | null,
  ) {
    const [a, person] = await Promise.all([
      this.channels.audience(ctx.tenantId, x, post),
      this.channels.people(ctx, [ctx.userId]),
    ]);
    const name = person(ctx.userId).name;
    const told = new Set([ctx.userId]);
    const send = async (
      kind: 'hub_mention' | 'hub_reply' | 'hub_comment',
      ids: string[],
      body: string,
    ) => {
      const to = ids.filter((id) => {
        const level = a.level(id);
        if (told.has(id) || !a.canRead(id) || level === 'muted') return false;
        return kind === 'hub_mention' || level !== 'mentions';
      });
      for (const id of to) told.add(id);
      await this.channels.tell(ctx, to, {
        kind,
        key: `hub:comment:${c._id}`,
        preview: c.text,
        title: name,
        body: `${body}: ${c.text.slice(0, 160)}`,
        channelId: post.channelId,
        postId: post._id,
        commentId: c._id,
      });
    };
    await send('hub_mention', c.mentionIds, 'Mentioned you');
    if (answered) await send('hub_reply', [answered], 'Answered your comment');
    await send('hub_comment', [post.authorId], 'Commented on your post');
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<HubComment> {
    const b = parse(UpdateHubCommentSchema, body);
    const { c, post, x } = await this.one(ctx, id);
    if (c.authorId !== ctx.userId) throw forbidden('Only its author can change a comment');
    if (b.text !== c.text) {
      await this.check(ctx, b.text);
      await this.db.for(ctx.tenantId).hub_comments.updateOne(
        { _id: id },
        {
          $set: {
            text: b.text,
            mentionIds: await this.readers(ctx, x, post, b.mentionIds),
            editedAt: new Date(),
          },
        },
      );
      this.channels.changed(x, { area: 'comments', channelId: post.channelId, postId: post._id });
    }
    return this.view(ctx, id, x);
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const { c, post, x } = await this.one(ctx, id);
    if (c.authorId !== ctx.userId && !x.admin) throw forbidden();
    await this.takeAway(ctx, c, post, x, '');
  }

  async takeAway(ctx: TenantContext, c: HubCommentDoc, post: HubPostDoc, x: Chan, reason: string) {
    const t = this.db.for(ctx.tenantId);
    const own = c.authorId === ctx.userId;
    const r = await t.hub_comments.updateOne(
      { _id: c._id, goneAt: null },
      // The words really go; the row stays so answers keep their place.
      { $set: { goneAt: new Date(), text: '', mentionIds: [], likes: 0 } },
    );
    if (!r.modifiedCount) return;
    await t.hub_reactions.deleteMany({ targetId: c._id });
    await this.counted(ctx, c, post, x);
    if (own) return;
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.comment_removed',
      target: { type: 'hub_comment', id: c._id },
      metadata: { postId: post._id, authorId: c.authorId, reason },
    });
    void this.channels.tell(ctx, [c.authorId], {
      kind: 'hub_removed',
      key: `hub:removed:${c._id}`,
      preview: reason || c.text,
      title: x.c.name ?? 'Channel',
      body: reason ? `Your comment was removed: ${reason}` : 'Your comment was removed',
      channelId: post.channelId,
      postId: post._id,
    });
  }

  async setMe(ctx: TenantContext, id: string, body: unknown): Promise<HubComment> {
    const { liked } = parse(HubCommentMeSchema, body);
    const { c, post, x } = await this.one(ctx, id);
    await this.rateLimit.consume('hub_engage', `${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    const key = { targetId: id, userId: ctx.userId };
    if (!liked) await t.hub_reactions.deleteMany(key);
    else
      await t.hub_reactions
        .updateOne(
          key,
          {
            $setOnInsert: {
              ...key,
              postId: c.postId,
              reaction: 'like',
              at: new Date(),
            } as never,
          },
          { upsert: true },
        )
        .catch((e) => {
          if (!isDuplicate(e)) throw e;
        });
    await t.hub_comments.updateOne(
      { _id: id },
      { $set: { likes: await t.hub_reactions.countDocuments({ targetId: id }) } },
    );
    this.channels.changed(x, { area: 'comments', channelId: post.channelId, postId: post._id });
    return this.view(ctx, id, x);
  }
}
