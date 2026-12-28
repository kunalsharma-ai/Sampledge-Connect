import { Injectable } from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  HubDecisionSchema,
  HubHistoryQuerySchema,
  HubLimitPersonSchema,
  HubReportSchema,
  isGroupAdmin,
  tenantCan,
  type HubHistoryItem,
  type HubLimitedPerson,
  type HubListPage,
  type HubReportItem,
} from '@sampledge/contracts';
import { SessionService } from '../auth/session.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { HubLimitDoc, HubModLogDoc, HubReportDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { HubChannelsService, isHubManager } from './hub-channels.service.js';
import { HubCommentsService } from './hub-comments.service.js';
import { HubGuardService } from './hub-guard.service.js';
import { HubPostsService } from './hub-posts.service.js';

const PAGE = 20;
const HISTORY_PAGE = 40;
const DAY = 86_400_000;

/**
 * The moderators' side of the hub (docs/community-hub.md → Moderation): reported posts and
 * comments, limits on people, and the history. Reports go to the people who run the channel;
 * who reported is shown to them and never to the author.
 */
@Injectable()
export class HubReportsService {
  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly posts: HubPostsService,
    private readonly comments: HubCommentsService,
    private readonly guard: HubGuardService,
    private readonly rateLimit: RateLimitService,
    private readonly sessions: SessionService,
  ) {}

  async report(ctx: TenantContext, body: unknown): Promise<void> {
    const b = parse(HubReportSchema, body);
    const { rules } = await this.channels.settings(ctx);
    if (b.ruleId && !rules.some((r) => r.id === b.ruleId))
      throw new AppError('VALIDATION_FAILED', 'That rule is gone. Choose another reason.');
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
        ruleId: b.ruleId,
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
    const { autoHide } = await this.channels.settings(ctx);
    if (autoHide) {
      const said = await t.hub_reports.countDocuments({
        targetId: b.commentId ?? b.postId,
        reporterId: { $ne: '' },
        status: 'open',
      });
      if (said >= autoHide) {
        const o = { reason: `Reported by ${said} people`, hidden: true, auto: true };
        if (comment) await this.comments.takeAway(ctx, comment, post, x, o);
        else await this.posts.takeDown(ctx, post, x, o);
      }
    }
    await this.guard.queued(
      ctx,
      x,
      post,
      comment,
      comment ? 'A comment was reported' : 'A post was reported',
    );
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
    const [posts, comments, person, { rules }] = await Promise.all([
      t.hub_posts.find({ _id: { $in: all.map((r) => r.postId) } }).toArray(),
      t.hub_comments.find({ _id: { $in: all.flatMap((r) => r.commentId ?? []) } }).toArray(),
      this.channels.people(
        ctx,
        all.map((r) => r.reporterId),
      ),
      this.channels.settings(ctx),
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
            hidden: said.get(g._id)?.hidden ?? (!g.rows[0]!.commentId && post.status === 'removed'),
            reports: g.rows.map((r) => ({
              reason: r.reason,
              rule: rules.find((x) => x.id === r.ruleId)?.title ?? null,
              details: r.details,
              byName: r.reporterId ? person(r.reporterId).name : null,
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
    const c = r.commentId ? await t.hub_comments.findOne({ _id: r.commentId }) : null;
    if (b.decision === 'keep') {
      if (c) await this.comments.bringBack(ctx, c, post, x, b.reason);
      else if (!r.commentId && post.removed?.hidden)
        await this.posts.bringBack(ctx, post, x, b.reason);
    } else {
      const o = { reason: b.reason, hidden: b.decision === 'hide' };
      if (c) await this.comments.takeAway(ctx, c, post, x, o);
      else if (!r.commentId) await this.posts.takeDown(ctx, post, x, o);
    }
    if (b.decision !== 'hide')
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
    if (b.decision === 'keep')
      await this.guard.log(ctx, {
        action: 'report_kept',
        target: r.commentId ? 'comment' : 'post',
        targetId,
        channelId: r.channelId,
        postId: r.postId,
        userId: (c ?? post).authorId,
        excerpt: c ? (c.hidden?.text ?? c.text) : post.title || post.text,
        reason: b.reason,
      });
    this.guard.queueChanged(ctx, [ctx.userId, ...(await this.guard.moderators(ctx, x))], r.postId);
  }

  // ─── people ───────────────────────────────────────────────────────────────

  /** Stops one person from posting, or from taking part at all, in a channel or everywhere. */
  async limit(ctx: TenantContext, userId: string, body: unknown): Promise<void> {
    const b = parse(HubLimitPersonSchema, body);
    const t = this.db.for(ctx.tenantId);
    const x = b.channelId ? await this.channels.managed(ctx, b.channelId) : null;
    if (!x && !isHubManager(ctx))
      throw forbidden('Only people who manage the hub can do that in every channel');
    const [member, there] = await Promise.all([
      t.memberships.findOne({ userId }),
      x && t.conversation_members.findOne({ conversationId: x.c._id, userId }),
    ]);
    if (!member || (x?.c.kind === 'channel_private' && !there)) throw notFound('Person');
    if (b.limit) {
      if (userId === ctx.userId)
        throw new AppError('VALIDATION_FAILED', 'You can’t limit yourself');
      const runsHub = tenantCan(
        {
          role: member.role,
          delegated: this.sessions.delegated({
            ...member,
            adminAccess: member.adminAccess && {
              ...member.adminAccess,
              groupIds: member.adminAccess.groupIds ?? null,
            },
          }),
        },
        'community.manage',
      );
      if (runsHub || isGroupAdmin(there?.role))
        throw forbidden('This person runs the channel. Take that role away first.');
    }
    const key = { userId, channelId: b.channelId ?? '' };
    if (!b.limit) {
      const { deletedCount } = await t.hub_limits.deleteMany(key);
      if (!deletedCount) return;
    } else
      await t.hub_limits.updateOne(
        key,
        {
          $set: {
            limit: b.limit,
            until: b.days ? new Date(Date.now() + b.days * DAY) : null,
            reason: b.reason,
            byId: ctx.userId,
            at: new Date(),
          },
          $setOnInsert: key as never,
        },
        { upsert: true },
      );
    await this.guard.log(ctx, {
      action: b.limit ? `limit_${b.limit}` : 'limit_lifted',
      target: 'person',
      channelId: key.channelId,
      postId: null,
      userId,
      excerpt: '',
      reason: b.reason,
    });
    const where = x ? (x.c.name ?? 'the channel') : 'Teams & Channels';
    const said = !b.limit
      ? 'You can take part again'
      : `${b.limit === 'all' ? 'You are suspended here' : 'You can’t publish posts here'}${b.days ? ` for ${b.days} ${b.days === 1 ? 'day' : 'days'}` : ''}`;
    void this.channels.tell(ctx, [userId], {
      kind: 'hub_removed',
      key: `hub:limit:${key.channelId}:${Date.now()}`,
      preview: b.reason || said,
      title: where,
      body: b.reason ? `${said}: ${b.reason}` : said,
      ...(b.channelId ? { channelId: b.channelId } : {}),
      // Decisions about a person come from the hub, not from a colleague by name.
      system: true,
    });
    this.channels.changedFor(ctx.tenantId, userId, { area: 'limits', list: true });
    this.channels.changedForMe(ctx, { area: 'limits' });
  }

  /** The channels whose moderation the caller sees; hub managers also what counts everywhere. */
  private async runs(ctx: TenantContext) {
    const scope = await this.channels.scope(ctx);
    const ids = [...scope.values()].filter((x) => x.admin).map((x) => x.c._id);
    if (!ids.length && !isHubManager(ctx)) throw forbidden();
    return { scope, ids: isHubManager(ctx) ? ['', ...ids] : ids };
  }

  async limits(ctx: TenantContext): Promise<{ items: HubLimitedPerson[] }> {
    const { scope, ids } = await this.runs(ctx);
    const rows = await this.db
      .for(ctx.tenantId)
      .hub_limits.find(
        {
          channelId: { $in: ids },
          $or: [{ until: null }, { until: { $gt: new Date() } }],
        } as Filter<HubLimitDoc>,
        { sort: { at: -1 }, limit: 500 },
      )
      .toArray();
    const person = await this.channels.people(
      ctx,
      rows.flatMap((l) => [l.userId, l.byId]),
    );
    return {
      items: rows.map((l) => ({
        id: l._id,
        person: person(l.userId),
        channel: l.channelId ? this.channels.brief(scope.get(l.channelId)!) : null,
        limit: l.limit,
        until: l.until?.toISOString() ?? null,
        reason: l.reason,
        byName: person(l.byId).name,
        at: l.at.toISOString(),
      })),
    };
  }

  // ─── history ──────────────────────────────────────────────────────────────

  async history(ctx: TenantContext, q: unknown): Promise<HubListPage<HubHistoryItem>> {
    const f = parse(HubHistoryQuerySchema, q ?? {});
    const { scope, ids } = await this.runs(ctx);
    if (f.channelId && !ids.includes(f.channelId)) throw notFound('Channel');
    const t = this.db.for(ctx.tenantId);
    const [at, id] = (f.cursor ?? '').split('_');
    const before = new Date(Number(at));
    const rows = await t.hub_mod_log
      .find(
        {
          channelId: f.channelId ?? { $in: ids },
          ...(f.personId ? { userId: f.personId } : {}),
          ...(id && !Number.isNaN(before.getTime())
            ? { $or: [{ at: { $lt: before } }, { at: before, _id: { $lt: id } }] }
            : {}),
        } as Filter<HubModLogDoc>,
        { sort: { at: -1, _id: -1 }, limit: HISTORY_PAGE + 1 },
      )
      .toArray();
    const page = rows.slice(0, HISTORY_PAGE);
    const last = page.at(-1);
    const [person, there] = await Promise.all([
      this.channels.people(
        ctx,
        page.flatMap((l) => [l.userId, ...(l.byId ? [l.byId] : [])]),
      ),
      t.hub_posts.distinct('_id', { _id: { $in: page.flatMap((l) => l.postId ?? []) } }),
    ]);
    const posts = new Set(there as string[]);
    return {
      items: page.map((l) => ({
        id: l._id,
        action: l.action,
        target: l.target,
        postId: l.postId && posts.has(l.postId) ? l.postId : null,
        person: person(l.userId),
        channel: l.channelId ? this.channels.brief(scope.get(l.channelId)!) : null,
        excerpt: l.excerpt,
        reason: l.reason,
        byName: l.byId ? person(l.byId).name : null,
        at: l.at.toISOString(),
      })),
      next: rows.length > HISTORY_PAGE && last ? `${last.at.getTime()}_${last._id}` : null,
    };
  }
}
