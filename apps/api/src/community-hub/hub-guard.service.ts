import { Injectable } from '@nestjs/common';
import { hubRuleHit, type HubRule } from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { HubCommentDoc, HubModLogDoc, HubPostDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { HubChannelsService, type Chan } from './hub-channels.service.js';

const EXCERPT = 200;
/** What the workspace's audit log calls each decision. */
const AUDIT: Partial<Record<HubModLogDoc['action'], string>> = {
  hide: 'hidden',
  remove: 'removed',
  restore: 'restored',
  comments_off: 'comments_off',
  comments_on: 'comments_on',
};

/**
 * What posts, comments and reports share for moderation (docs/community-hub.md → Moderation):
 * the workspace's own rules, who looks after a channel, and the history of every decision.
 */
@Injectable()
export class HubGuardService {
  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly audit: AuditService,
  ) {}

  /** Refuses what a rule blocks; answers with a rule whose posts go to the queue. */
  async check(ctx: TenantContext, texts: string[]): Promise<HubRule | null> {
    const hit = hubRuleHit(texts, (await this.channels.settings(ctx)).rules);
    if (hit?.action === 'block')
      throw new AppError(
        'VALIDATION_FAILED',
        `This goes against a community rule: ${hit.title}. Change the words and try again.`,
      );
    return hit;
  }

  /** Into the queue because of a rule. Edited again after a decision: looked at again. */
  async flag(
    ctx: TenantContext,
    x: Chan,
    post: HubPostDoc,
    comment: HubCommentDoc | null,
    rule: HubRule,
  ): Promise<void> {
    const targetId = comment?._id ?? post._id;
    await this.db.for(ctx.tenantId).hub_reports.updateOne(
      { targetId, reporterId: '' },
      {
        $set: {
          reason: 'other',
          ruleId: rule.id,
          details: '',
          status: 'open',
          createdAt: new Date(),
          decidedBy: null,
          decidedAt: null,
        },
        $setOnInsert: {
          targetId,
          reporterId: '',
          postId: post._id,
          commentId: comment?._id ?? null,
          channelId: post.channelId,
        } as never,
      },
      { upsert: true },
    );
    await this.log(ctx, {
      action: 'flag',
      target: comment ? 'comment' : 'post',
      channelId: post.channelId,
      postId: post._id,
      userId: (comment ?? post).authorId,
      excerpt: comment?.text ?? (post.title || post.text),
      reason: rule.title,
      auto: true,
    });
    await this.queued(ctx, x, post, comment, `Found by the rule “${rule.title}”`);
  }

  /** A moderator acted on it directly: hidden waits in the queue, anything else is the decision. */
  async acted(
    ctx: TenantContext,
    x: Chan,
    post: HubPostDoc,
    comment: HubCommentDoc | null,
    action: 'hide' | 'remove' | 'restore',
    reason: string,
  ): Promise<void> {
    const t = this.db.for(ctx.tenantId);
    const targetId = comment?._id ?? post._id;
    const open = {
      status: 'open' as const,
      createdAt: new Date(),
      decidedBy: null,
      decidedAt: null,
    };
    if (action === 'hide')
      await t.hub_reports.updateOne(
        { targetId, reporterId: ctx.userId },
        {
          $set: { ...open, reason: 'other', ruleId: null, details: reason },
          $setOnInsert: {
            targetId,
            reporterId: ctx.userId,
            postId: post._id,
            commentId: comment?._id ?? null,
            channelId: post.channelId,
          } as never,
        },
        { upsert: true },
      );
    else
      await t.hub_reports.updateMany(
        { targetId, status: 'open' },
        {
          $set: {
            status: action === 'restore' ? 'kept' : 'removed',
            decidedBy: ctx.userId,
            decidedAt: new Date(),
          },
        },
      );
    this.queueChanged(ctx, [ctx.userId, ...(await this.moderators(ctx, x))], post._id);
  }

  /** Something new waits: the moderators' queues, and their bells. */
  async queued(
    ctx: TenantContext,
    x: Chan,
    post: HubPostDoc,
    comment: HubCommentDoc | null,
    body: string,
  ): Promise<void> {
    const moderators = await this.moderators(ctx, x);
    this.queueChanged(ctx, moderators, post._id);
    void this.channels.tell(ctx, moderators, {
      kind: 'hub_report',
      key: `hub:report:${comment?._id ?? post._id}`,
      preview: x.c.name ?? '',
      title: x.c.name ?? 'Channel',
      body,
      channelId: post.channelId,
      postId: post._id,
      ...(comment ? { commentId: comment._id } : {}),
      // Who reported stays inside the queue, not in a pop-up on somebody's screen.
      aboutId: (comment ?? post).authorId,
    });
  }

  queueChanged(ctx: TenantContext, moderators: Iterable<string>, postId: string) {
    for (const id of new Set(moderators))
      this.channels.changedFor(ctx.tenantId, id, { area: 'reports', postId });
  }

  async moderators(ctx: TenantContext, x: Chan): Promise<string[]> {
    const { admins } = await this.channels.audience(ctx.tenantId, x);
    if (admins.length) return admins;
    // A channel nobody looks after: the workspace's own admins.
    const rows = await this.db
      .for(ctx.tenantId)
      .memberships.find({ role: 'owner' }, { projection: { userId: 1 } })
      .toArray();
    return x.c.kind === 'channel_public' ? rows.map((r) => r.userId) : [];
  }

  /** Kept in the hub's history and, when a person did it, in the workspace's audit log. */
  async log(
    ctx: TenantContext,
    e: Pick<
      HubModLogDoc,
      'action' | 'target' | 'channelId' | 'postId' | 'userId' | 'excerpt' | 'reason'
    > & { auto?: boolean; targetId?: string },
  ): Promise<void> {
    const { auto, targetId, ...row } = e;
    await this.db.for(ctx.tenantId).hub_mod_log.insertOne({
      ...row,
      excerpt: row.excerpt.replace(/\s+/g, ' ').trim().slice(0, EXCERPT),
      byId: auto ? '' : ctx.userId,
      at: new Date(),
    });
    const action = e.action.startsWith('limit_')
      ? 'community.person_limited'
      : e.action === 'report_kept'
        ? 'community.report_decided'
        : AUDIT[e.action] && `community.${e.target}_${AUDIT[e.action]}`;
    if (auto || !action) return;
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action,
      target:
        e.target === 'person'
          ? { type: 'user', id: e.userId }
          : { type: `hub_${e.target}`, id: targetId ?? e.postId ?? '' },
      metadata: {
        channelId: e.channelId,
        authorId: e.userId,
        reason: e.reason,
        decision: e.action,
      },
    });
  }
}
