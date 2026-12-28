import { Injectable } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  CreateWorkCommentRequestSchema,
  EditWorkCommentRequestSchema,
  type WorkActivity,
  type WorkActivityAction,
  type WorkComment,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { WorkStore } from '../integrations/collections.js';
import type { WorkActivityDoc, WorkCommentDoc } from '../integrations/docs.js';
import { SafetyService } from '../safety/safety.service.js';

export type TargetKind = 'task' | 'approval';

export const toActivity = (a: WorkActivityDoc): WorkActivity => ({
  activityId: a._id,
  target: { kind: a.targetKind, id: a.targetId },
  actorId: a.actorId,
  action: a.action,
  detail: a.detail,
  minutes: a.minutes,
  at: a.at.toISOString(),
});

export const toComment = (c: WorkCommentDoc): WorkComment => ({
  commentId: c._id,
  target: { kind: c.targetKind, id: c.targetId },
  authorId: c.authorId,
  text: c.deletedAt ? '' : c.text,
  mentionIds: c.mentionIds,
  replyToId: c.replyToId,
  createdAt: c.createdAt.toISOString(),
  editedAt: c.editedAt?.toISOString() ?? null,
  deletedAt: c.deletedAt?.toISOString() ?? null,
});

/** Who a task or approval concerns: they see its comments live and get its notifications. */
export interface WorkAudience {
  kind: TargetKind;
  id: string;
  title: string;
  conversationId: string | null;
  /** Everyone who should hear about changes (owners, assignees/approvers, watchers). */
  people: string[];
  /** Who may mention-notify: people who can see the item. Checked by the caller's service. */
  canSee: (userId: string) => Promise<boolean>;
}

/**
 * The history ("activity") and comments ("remarks") of tasks and approvals. Callers check that
 * the person may see the item; this service records, lists and fans out.
 */
@Injectable()
export class WorkActivityService {
  constructor(
    private readonly db: TenantDb,
    private readonly store: WorkStore,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly safety: SafetyService,
  ) {}

  async log(
    tenantId: string,
    kind: TargetKind,
    targetId: string,
    actorId: string,
    action: WorkActivityAction,
    detail: string,
    minutes: number | null = null,
    at = new Date(),
  ) {
    await this.store.for(tenantId).work_activity.insertOne({
      targetKind: kind,
      targetId,
      actorId,
      action,
      detail: detail.slice(0, 500),
      minutes,
      at,
    });
  }

  async activity(tenantId: string, kind: TargetKind, targetId: string): Promise<WorkActivity[]> {
    const rows = await this.store
      .for(tenantId)
      .work_activity.find({ targetKind: kind, targetId }, { sort: { at: 1, _id: 1 }, limit: 500 })
      .toArray();
    return rows.map(toActivity);
  }

  async comments(tenantId: string, kind: TargetKind, targetId: string): Promise<WorkComment[]> {
    const rows = await this.store
      .for(tenantId)
      .work_comments.find(
        { targetKind: kind, targetId },
        { sort: { createdAt: 1, _id: 1 }, limit: 1000 },
      )
      .toArray();
    return rows.map(toComment);
  }

  private async bumpCount(tenantId: string, kind: TargetKind, id: string, by: number) {
    const w = this.store.for(tenantId);
    if (kind === 'task') await w.tasks.updateOne({ _id: id }, { $inc: { commentCount: by } });
    else await w.approvals.updateOne({ _id: id }, { $inc: { commentCount: by } });
  }

  async addComment(ctx: TenantContext, target: WorkAudience, body: unknown): Promise<WorkComment> {
    const req = parse(CreateWorkCommentRequestSchema, body);
    const w = this.store.for(ctx.tenantId);
    const requestKey = req.clientRequestId ? `client:${ctx.userId}:${req.clientRequestId}` : null;
    if (requestKey) {
      const prior = await w.work_comments.findOne({ requestKey });
      if (prior) return toComment(prior);
    }
    if (req.replyToId) {
      const parent = await w.work_comments.findOne({
        _id: req.replyToId,
        targetKind: target.kind,
        targetId: target.id,
      });
      if (!parent) throw notFound('Comment');
    }
    await this.safety.check(ctx, {
      surface: 'comment',
      texts: [req.text],
      mentions: req.mentionIds.length > 0,
      submissionId: req.clientRequestId ?? null,
    });
    // Mentions only notify people who can see the item, so nothing leaks.
    const mentionIds: string[] = [];
    for (const u of [...new Set(req.mentionIds)])
      if (u !== ctx.userId && (await target.canSee(u))) mentionIds.push(u);
    let doc: WorkCommentDoc;
    try {
      doc = await w.work_comments.insertOne({
        targetKind: target.kind,
        targetId: target.id,
        authorId: ctx.userId,
        text: req.text,
        mentionIds,
        replyToId: req.replyToId,
        requestKey,
        createdAt: new Date(),
        editedAt: null,
        deletedAt: null,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000 && requestKey) {
        const prior = await w.work_comments.findOne({ requestKey });
        if (prior) return toComment(prior);
      }
      throw e;
    }
    await this.bumpCount(ctx.tenantId, target.kind, target.id, 1);
    await this.log(
      ctx.tenantId,
      target.kind,
      target.id,
      ctx.userId,
      'commented',
      req.text.slice(0, 140),
    );
    const dto = toComment(doc);
    this.realtime.toUsers(
      ctx.tenantId,
      [...new Set([...target.people, ...mentionIds])],
      'work:comment',
      dto,
    );
    const author = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    const who = author?.displayName ?? 'Someone';
    const ref = target.kind === 'task' ? { taskId: target.id } : { approvalId: target.id };
    if (mentionIds.length)
      await this.notifications.notifyWork(ctx.tenantId, {
        userIds: mentionIds,
        actorId: ctx.userId,
        kind: 'mention',
        ...ref,
        conversationId: target.conversationId,
        pushTitle: `${who} mentioned you on “${target.title}”`,
        preview: req.text,
      });
    const others = target.people.filter((u) => !mentionIds.includes(u));
    if (others.length)
      await this.notifications.notifyWork(ctx.tenantId, {
        userIds: others,
        actorId: ctx.userId,
        kind: target.kind,
        ...ref,
        conversationId: target.conversationId,
        pushTitle: `${who} commented on “${target.title}”`,
        preview: req.text,
      });
    return dto;
  }

  async editComment(
    ctx: TenantContext,
    target: WorkAudience,
    commentId: string,
    body: unknown,
  ): Promise<WorkComment> {
    const req = parse(EditWorkCommentRequestSchema, body);
    const w = this.store.for(ctx.tenantId);
    const c = await w.work_comments.findOne({
      _id: commentId,
      targetKind: target.kind,
      targetId: target.id,
    });
    if (!c || c.deletedAt) throw notFound('Comment');
    if (c.authorId !== ctx.userId) throw forbidden('Only the author can edit a comment');
    if (req.text !== c.text)
      await this.safety.check(ctx, { surface: 'comment', texts: [req.text] });
    const doc = (await w.work_comments.findOneAndUpdate(
      { _id: commentId },
      { $set: { text: req.text, editedAt: new Date() } },
      { returnDocument: 'after' },
    ))!;
    const dto = toComment(doc);
    this.realtime.toUsers(ctx.tenantId, target.people, 'work:comment', dto);
    return dto;
  }

  async deleteComment(
    ctx: TenantContext,
    target: WorkAudience,
    commentId: string,
    isManager: boolean,
  ): Promise<WorkComment> {
    const w = this.store.for(ctx.tenantId);
    const c = await w.work_comments.findOne({
      _id: commentId,
      targetKind: target.kind,
      targetId: target.id,
    });
    if (!c) throw notFound('Comment');
    if (c.deletedAt) return toComment(c);
    if (c.authorId !== ctx.userId && !isManager)
      throw forbidden('Only the author or an admin can delete a comment');
    const doc = await w.work_comments.findOneAndUpdate(
      { _id: commentId, deletedAt: null },
      { $set: { deletedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!doc) throw new AppError('CONFLICT', 'Already deleted');
    await this.bumpCount(ctx.tenantId, target.kind, target.id, -1);
    const dto = toComment(doc);
    this.realtime.toUsers(ctx.tenantId, target.people, 'work:comment', dto);
    return dto;
  }
}
