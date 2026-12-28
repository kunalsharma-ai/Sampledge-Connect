import { Injectable } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  HubDecisionSchema,
  HubReportSchema,
  type HubListPage,
  type HubReportItem,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { HubReportDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { HubChannelsService } from './hub-channels.service.js';
import { HubCommentsService } from './hub-comments.service.js';
import { HubPostsService } from './hub-posts.service.js';

const PAGE = 20;

/**
 * Reported posts and comments (docs/community-hub.md → Reports). They go to the people who run
 * the channel; who reported is shown to them and never to the author.
 */
@Injectable()
export class HubReportsService {
  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly posts: HubPostsService,
    private readonly comments: HubCommentsService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  async report(ctx: TenantContext, body: unknown): Promise<void> {
    const b = parse(HubReportSchema, body);
    const { post, x } = await this.posts.live(ctx, b.postId);
    const t = this.db.for(ctx.tenantId);
    const comment = b.commentId
      ? await t.hub_comments.findOne({ _id: b.commentId, postId: b.postId, goneAt: null })
      : null;
    if (b.commentId && !comment) throw notFound('Comment');
    if ((comment ?? post).authorId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You can delete your own post instead');
    await this.rateLimit.consume('hub_engage', `${ctx.tenantId}:${ctx.userId}`);
    try {
      await t.hub_reports.insertOne({
        targetId: b.commentId ?? b.postId,
        postId: b.postId,
        commentId: b.commentId,
        channelId: post.channelId,
        reporterId: ctx.userId,
        reason: b.reason,
        details: b.details,
        status: 'open',
        createdAt: new Date(),
        decidedBy: null,
        decidedAt: null,
      });
    } catch (e) {
      // Reported by this person already.
      if (e instanceof MongoServerError && e.code === 11000) return;
      throw e;
    }
    this.channels.changedForMe(ctx, { area: 'post', postId: b.postId });
    const moderators = await this.moderators(ctx, x);
    for (const id of moderators)
      this.channels.changedFor(ctx.tenantId, id, { area: 'reports', postId: b.postId });
    void this.channels.tell(ctx, moderators, {
      kind: 'hub_report',
      key: `hub:report:${b.commentId ?? b.postId}`,
      preview: x.c.name ?? '',
      title: x.c.name ?? 'Channel',
      body: comment ? 'A comment was reported' : 'A post was reported',
      channelId: post.channelId,
      postId: post._id,
      ...(comment ? { commentId: comment._id } : {}),
      // Who reported stays inside the queue, not in a pop-up on somebody's screen.
      aboutId: (comment ?? post).authorId,
    });
  }

  private async moderators(ctx: TenantContext, x: Parameters<HubChannelsService['audience']>[1]) {
    const { admins } = await this.channels.audience(ctx.tenantId, x);
    if (admins.length) return admins;
    // A channel nobody looks after: the workspace's own admins.
    const rows = await this.db
      .for(ctx.tenantId)
      .memberships.find({ role: 'owner' }, { projection: { userId: 1 } })
      .toArray();
    return x.c.kind === 'channel_public' ? rows.map((r) => r.userId) : [];
  }

  async queue(ctx: TenantContext, cursor: unknown): Promise<HubListPage<HubReportItem>> {
    const scope = await this.channels.scope(ctx);
    const runs = [...scope.values()].filter((x) => x.admin).map((x) => x.c._id);
    if (!runs.length) throw forbidden();
    const t = this.db.for(ctx.tenantId);
    const offset = Number(cursor) || 0;
    const groups = await t.hub_reports
      .aggregate<{ _id: string; rows: HubReportDoc[] }>([
        { $match: { status: 'open', channelId: { $in: runs } } },
        { $sort: { createdAt: 1 } },
        {
          $group: { _id: '$targetId', rows: { $push: '$$ROOT' }, first: { $first: '$createdAt' } },
        },
        { $sort: { first: 1, _id: 1 } },
        { $skip: offset },
        { $limit: PAGE + 1 },
      ])
      .toArray();
    const page = groups.slice(0, PAGE);
    const all = page.flatMap((g) => g.rows);
    const [posts, comments, person] = await Promise.all([
      t.hub_posts.find({ _id: { $in: all.map((r) => r.postId) } }).toArray(),
      t.hub_comments.find({ _id: { $in: all.flatMap((r) => r.commentId ?? []) } }).toArray(),
      this.channels.people(
        ctx,
        all.map((r) => r.reporterId),
      ),
    ]);
    const shown = new Map(
      (await this.posts.views(ctx, posts, scope)).map((p) => [p.postId, p] as const),
    );
    const said = new Map(
      await Promise.all(
        comments.map(
          async (c) =>
            [c._id, (await this.comments.views(ctx, [c], scope.get(c.channelId)!))[0]!] as const,
        ),
      ),
    );
    return {
      items: page.flatMap((g): HubReportItem[] => {
        const post = shown.get(g.rows[0]!.postId);
        if (!post) return [];
        return [
          {
            targetId: g._id,
            post,
            comment: said.get(g._id) ?? null,
            reports: g.rows.map((r) => ({
              reason: r.reason,
              details: r.details,
              byName: person(r.reporterId).name,
              at: r.createdAt.toISOString(),
            })),
          },
        ];
      }),
      next: groups.length > PAGE ? String(offset + PAGE) : null,
    };
  }

  async decide(ctx: TenantContext, targetId: string, body: unknown): Promise<void> {
    const b = parse(HubDecisionSchema, body);
    const t = this.db.for(ctx.tenantId);
    const r = await t.hub_reports.findOne({ targetId, status: 'open' });
    if (!r) throw notFound('Report');
    const x = await this.channels.managed(ctx, r.channelId);
    const { post } = await this.posts.one(ctx, r.postId);
    if (b.decision === 'remove') {
      if (r.commentId) {
        const c = await t.hub_comments.findOne({ _id: r.commentId });
        if (c) await this.comments.takeAway(ctx, c, post, x, b.reason);
      } else await this.posts.takeDown(ctx, post, x, b.reason);
    }
    await t.hub_reports.updateMany(
      { targetId, status: 'open' },
      {
        $set: {
          status: b.decision === 'keep' ? 'kept' : 'removed',
          decidedBy: ctx.userId,
          decidedAt: new Date(),
        },
      },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.report_decided',
      target: { type: r.commentId ? 'hub_comment' : 'hub_post', id: targetId },
      metadata: { decision: b.decision, reason: b.reason },
    });
    for (const id of new Set([ctx.userId, ...(await this.moderators(ctx, x))]))
      this.channels.changedFor(ctx.tenantId, id, { area: 'reports', postId: r.postId });
  }
}
