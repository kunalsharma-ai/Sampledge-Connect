import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  AddWorkAttachmentRequestSchema,
  CreateApprovalRequestSchema,
  CreateApprovalTemplateRequestSchema,
  CreateWorkUploadRequestSchema,
  DecideApprovalRequestSchema,
  DelegateApprovalRequestSchema,
  ListApprovalsQuerySchema,
  ResubmitApprovalRequestSchema,
  UpdateApprovalRequestSchema,
  moduleDef,
  formatFact,
  tenantCan,
  type Approval,
  type ApprovalCategory,
  type ApprovalTemplate,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { TenantDb } from '../database/tenant-db.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { WorkCardsService } from './work-cards.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { AuditService } from '../audit/audit.service.js';
import { WorkStore } from '../integrations/collections.js';
import type {
  ApprovalDoc,
  ApprovalStageDoc,
  ApprovalTemplateDoc,
  WorkAttachmentDoc,
  WorkRecordDoc,
} from '../integrations/docs.js';
import { ModuleActionsService } from '../integrations/module-actions.service.js';
import { WebhooksService } from '../integrations/webhooks.service.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { recordOf, toWorkAttachment } from './tasks.service.js';
import { WorkActivityService, type WorkAudience } from './work-activity.service.js';

export const toApproval = (a: ApprovalDoc): Approval => ({
  approvalId: a._id,
  title: a.title,
  description: a.description,
  category: a.category,
  amount: a.amount,
  requesterId: a.requesterId,
  approverIds: a.approverIds,
  policy: a.policy,
  decisions: a.decisions.map((d) => ({
    userId: d.userId,
    decision: d.decision,
    comment: d.comment,
    at: d.at.toISOString(),
    stage: d.stage ?? 0,
    round: d.round ?? 0,
  })),
  status: a.status,
  conversationId: a.conversationId,
  sourceMessageId: a.sourceMessageId,
  record: a.record,
  origin: a.origin,
  dueAt: a.dueAt?.toISOString() ?? null,
  createdAt: a.createdAt.toISOString(),
  decidedAt: a.decidedAt?.toISOString() ?? null,
  stages: stagesOf(a),
  currentStage: a.currentStage ?? (a.status === 'approved' ? stagesOf(a).length : 0),
  waitingOn: waitingOn(a),
  watcherIds: a.watcherIds ?? [],
  priority: a.priority ?? 'normal',
  delegations: (a.delegations ?? []).map((d) => ({ ...d, at: d.at.toISOString() })),
  round: a.round ?? 0,
  attachments: (a.attachments ?? []).map((x) => toWorkAttachment(x)),
  commentCount: a.commentCount ?? 0,
  remindedAt: a.remindedAt?.toISOString() ?? null,
  updatedAt: a.updatedAt?.toISOString() ?? null,
});

/** The stages of a request; requests from before stages have one stage of every approver. */
export const stagesOf = (a: Pick<ApprovalDoc, 'stages' | 'approverIds' | 'policy'>) =>
  a.stages?.length
    ? a.stages
    : [{ stageId: 's1', name: 'Approval', approverIds: a.approverIds, policy: a.policy }];

/** Approvers whose decision is awaited now. */
export function waitingOn(a: ApprovalDoc): string[] {
  if (a.status !== 'pending') return [];
  const stages = stagesOf(a);
  const cur = a.currentStage ?? 0;
  const stage = stages[cur];
  if (!stage) return [];
  const round = a.round ?? 0;
  const decided = new Set(
    a.decisions
      .filter((d) => (d.stage ?? 0) === cur && (d.round ?? 0) === round)
      .map((d) => d.userId),
  );
  return stage.approverIds.filter((u) => !decided.has(u));
}

const toTemplate = (t: ApprovalTemplateDoc): ApprovalTemplate => ({
  templateId: t._id,
  name: t.name,
  category: t.category,
  description: t.description,
  stages: t.stages,
  createdBy: t.createdBy,
  shared: t.shared,
  createdAt: t.createdAt.toISOString(),
});

const STATUS_WORD: Record<ApprovalDoc['status'], string> = {
  pending: 'Waiting for a decision',
  changes_requested: 'Changes requested',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};
const REMIND_EVERY_MS = 60 * 60_000;

/**
 * Approvals: pricing, survey launch, expense, budget, invoice, leave and any other decisions.
 * Requests can have several stages decided in order (Manager → Finance → Director), each by
 * any one or all of its approvers. Approvers approve, reject or send it back for changes, and
 * can hand their decision to someone else; the requester resubmits, nudges and cancels. Every
 * step is audit-logged and shows in the request's activity. Approvals on HR and finance records
 * are visible only to the requester, the approvers, watchers and members of the private chat.
 */
@Injectable()
export class ApprovalsService {
  private readonly log = new Logger('Approvals');

  constructor(
    private readonly db: TenantDb,
    private readonly store: WorkStore,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly notifications: NotificationsService,
    private readonly workCards: WorkCardsService,
    private readonly realtime: RealtimePublisher,
    private readonly actions: ModuleActionsService,
    private readonly webhooks: WebhooksService,
    private readonly audit: AuditService,
    private readonly activity: WorkActivityService,
    private readonly attachments: AttachmentsService,
    private readonly streaks: StreaksService,
  ) {}

  private involved(a: ApprovalDoc, userId: string) {
    return (
      a.requesterId === userId ||
      a.approverIds.includes(userId) ||
      (a.watcherIds ?? []).includes(userId)
    );
  }

  private async canSee(ctx: TenantContext, a: ApprovalDoc) {
    if (this.involved(a, ctx.userId)) return true;
    if (a.conversationId) {
      try {
        await this.conversations.authorize(ctx, a.conversationId, 'conversation.read');
        return true;
      } catch {
        return false;
      }
    }
    return tenantCan(ctx, 'work.manage');
  }

  private async userCanSee(tenantId: string, userId: string, a: ApprovalDoc) {
    if (this.involved(a, userId)) return true;
    if (a.conversationId)
      return (await this.conversations.memberIds(tenantId, a.conversationId)).includes(userId);
    return false;
  }

  private async load(ctx: TenantContext, id: string) {
    const a = await this.store.for(ctx.tenantId).approvals.findOne({ _id: id });
    if (!a || !(await this.canSee(ctx, a))) throw notFound('Approval');
    return a;
  }

  async get(ctx: TenantContext, id: string) {
    const a = await this.load(ctx, id);
    return this.withUrls(ctx.tenantId, a);
  }

  private async withUrls(tenantId: string, a: ApprovalDoc): Promise<Approval> {
    const dto = toApproval(a);
    dto.attachments = await Promise.all(
      (a.attachments ?? []).map(async (x) =>
        toWorkAttachment(
          x,
          (await this.attachments.signedUrlUnchecked(tenantId, x.attachmentId))?.url ?? null,
        ),
      ),
    );
    return dto;
  }

  private async checkPeople(
    tenantId: string,
    ids: string[],
    conversationId: string | null,
    what = 'approvers',
  ) {
    const unique = [...new Set(ids)];
    if (!unique.length) return unique;
    const found = await this.db
      .for(tenantId)
      .users.countDocuments({ _id: { $in: unique }, status: 'active' });
    if (found !== unique.length)
      throw new AppError('VALIDATION_FAILED', `One or more ${what} do not exist`);
    if (conversationId) {
      const c = await this.db.for(tenantId).conversations.findOne({ _id: conversationId });
      if (c && c.kind !== 'channel_public') {
        const members = new Set(await this.conversations.memberIds(tenantId, conversationId));
        if (unique.some((id) => !members.has(id)))
          throw new AppError(
            'VALIDATION_FAILED',
            `${what[0]!.toUpperCase()}${what.slice(1)} must be members of this conversation`,
          );
      }
    }
    return unique;
  }

  /** Normalises stages: ids, unique approvers per stage, and the requester never alone. */
  private buildStages(
    req: {
      approverIds: string[];
      policy: 'any' | 'all';
      stages: { stageId?: string; name: string; approverIds: string[]; policy: 'any' | 'all' }[];
    },
    requesterId: string,
  ): ApprovalStageDoc[] {
    const input = req.stages.length
      ? req.stages
      : [{ name: 'Approval', approverIds: req.approverIds, policy: req.policy }];
    const ids = new Set<string>();
    return input.map((s, i) => {
      let stageId = s.stageId ?? `s${i + 1}`;
      while (ids.has(stageId)) stageId = `${stageId}x`;
      ids.add(stageId);
      const approverIds = [...new Set(s.approverIds)];
      if (!approverIds.length)
        throw new AppError('VALIDATION_FAILED', `Choose who approves “${s.name}”`);
      if (approverIds.length === 1 && approverIds[0] === requesterId)
        throw new AppError(
          'VALIDATION_FAILED',
          'You cannot be the only approver of your own request',
        );
      return { stageId, name: s.name, approverIds, policy: s.policy };
    });
  }

  async create(ctx: TenantContext, body: unknown): Promise<Approval> {
    const req = parse(CreateApprovalRequestSchema, body);
    const w = this.store.for(ctx.tenantId);
    const requestKey = req.clientRequestId ? `client:${ctx.userId}:${req.clientRequestId}` : null;
    if (requestKey) {
      const prior = await w.approvals.findOne({ requestKey });
      if (prior) return toApproval(prior);
    }
    let record: WorkRecordDoc | null = null;
    if (req.conversationId) {
      await this.conversations.authorize(ctx, req.conversationId, 'message.send');
      record = recordOf(
        await w.linked_records.findOne(
          { conversationId: req.conversationId, channelKey: null, parent: null },
          { sort: { createdAt: 1 } },
        ),
      );
      if (req.sourceMessageId) {
        const m = await this.db.for(ctx.tenantId).messages.findOne({
          _id: req.sourceMessageId,
          conversationId: req.conversationId,
          deletedAt: null,
        });
        if (!m) throw notFound('Message');
      }
    } else if (req.sourceMessageId) {
      throw new AppError('VALIDATION_FAILED', 'sourceMessageId needs its conversationId');
    }
    const stages = this.buildStages(req, ctx.userId);
    const approverIds = await this.checkPeople(
      ctx.tenantId,
      stages.flatMap((s) => s.approverIds),
      req.conversationId,
    );
    const watcherIds = await this.checkPeople(
      ctx.tenantId,
      req.watcherIds,
      req.conversationId,
      'watchers',
    );
    const doc = await this.insert(ctx.tenantId, {
      title: req.title,
      description: req.description,
      category: req.category,
      amount: req.amount,
      requesterId: ctx.userId,
      approverIds,
      policy: stages[0]!.policy,
      conversationId: req.conversationId,
      sourceMessageId: req.sourceMessageId,
      record,
      origin: 'connect',
      requestKey,
      dueAt: req.dueAt ? new Date(req.dueAt) : null,
      stages,
      currentStage: 0,
      waitingOn: stages[0]!.approverIds,
      watcherIds,
      priority: req.priority,
      delegations: [],
      round: 0,
      attachments: [],
      commentCount: 0,
      remindedAt: null,
      updatedAt: new Date(),
    });
    if (doc.duplicate) return toApproval(doc.doc);
    await this.activity.log(
      ctx.tenantId,
      'approval',
      doc.doc._id,
      ctx.userId,
      'created',
      stages.length > 1 ? `${stages.length} stages: ${stages.map((s) => s.name).join(' → ')}` : '',
    );
    return toApproval(await this.afterCreate(ctx.tenantId, doc.doc, { postCard: true, ctx }));
  }

  async createFromModule(
    tenantId: string,
    input: {
      title: string;
      description: string;
      category: ApprovalCategory;
      amount: ApprovalDoc['amount'];
      requesterId: string;
      approverIds: string[];
      conversationId: string | null;
      record: WorkRecordDoc;
      dueAt: Date | null;
      requestKey: string;
    },
  ): Promise<ApprovalDoc> {
    const r = await this.insert(tenantId, {
      ...input,
      policy: 'any',
      sourceMessageId: null,
      origin: 'module',
      waitingOn: input.approverIds,
      currentStage: 0,
    });
    if (r.duplicate) return r.doc;
    await this.activity.log(
      tenantId,
      'approval',
      r.doc._id,
      input.requesterId,
      'created',
      'From module',
    );
    return this.afterCreate(tenantId, r.doc, { postCard: false });
  }

  private async insert(
    tenantId: string,
    d: Omit<
      ApprovalDoc,
      '_id' | 'tenantId' | 'status' | 'decisions' | 'createdAt' | 'decidedAt' | 'cardMessageId'
    >,
  ) {
    try {
      const doc = await this.store.for(tenantId).approvals.insertOne({
        ...d,
        status: 'pending',
        decisions: [],
        cardMessageId: null,
        createdAt: new Date(),
        decidedAt: null,
      });
      return { doc, duplicate: false };
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000 && d.requestKey) {
        const prior = await this.store
          .for(tenantId)
          .approvals.findOne({ requestKey: d.requestKey });
        if (prior) return { doc: prior, duplicate: true };
      }
      throw e;
    }
  }

  private stageNote(a: ApprovalDoc) {
    const stages = stagesOf(a);
    if (stages.length < 2 || a.status !== 'pending') return '';
    const cur = a.currentStage ?? 0;
    return ` · step ${cur + 1} of ${stages.length}: ${stages[cur]?.name ?? ''}`;
  }

  cardText(a: ApprovalDoc) {
    const amt = a.amount ? ` · ${formatFact('money', a.amount)}` : '';
    return `Approval: ${a.title}${amt} (${STATUS_WORD[a.status]}${this.stageNote(a)})`;
  }
  cardMeta(a: ApprovalDoc) {
    return {
      work: {
        kind: 'approval',
        id: a._id,
        title: a.title,
        status: a.status,
        summary: `${a.category} approval${a.amount ? ` · ${formatFact('money', a.amount)}` : ''}${this.stageNote(a)}`,
        toIds: waitingOn(a),
      },
    };
  }

  private async nameOf(tenantId: string, userId: string) {
    const u = await this.db
      .for(tenantId)
      .users.findOne({ _id: userId }, { projection: { displayName: 1 } });
    return u?.displayName ?? 'Someone';
  }

  /**
   * The approvers of the current step, asked in the requester's name: a card in the requester's
   * chat with each of them (with Approve and Reject) and their notification.
   */
  private async askCurrentStage(ctx: TenantContext, a: ApprovalDoc): Promise<ApprovalDoc> {
    const step = this.stageNote(a);
    return this.ask(await this.asRequester(ctx, a), a, waitingOn(a), {
      headline: `needs your approval${step ? ` (${step.slice(3)})` : ''}`,
      action: 'asked for your approval',
    });
  }

  /** The next step is asked by whoever approved the last one, but it is the requester's request. */
  private async asRequester(ctx: TenantContext, a: ApprovalDoc): Promise<TenantContext> {
    if (ctx.userId === a.requesterId) return ctx;
    const m = await this.db
      .for(ctx.tenantId)
      .memberships.findOne({ userId: a.requesterId }, { projection: { role: 1 } });
    // Left the workspace since: the person who moved it on asks.
    if (!m) return ctx;
    const {
      viaApp: _app,
      adminAccess: _admin,
      ...rest
    } = ctx as TenantContext & {
      adminAccess?: unknown;
    };
    return { ...rest, userId: a.requesterId, role: m.role } as TenantContext;
  }

  private async ask(
    ctx: TenantContext,
    a: ApprovalDoc,
    userIds: string[],
    words: { headline: string; action: string; note?: string },
  ): Promise<ApprovalDoc> {
    if (!userIds.some((u) => u !== ctx.userId)) return a;
    const { work } = this.cardMeta(a);
    const cards = await this.workCards.give(ctx, {
      userIds,
      kind: 'approval',
      headline: words.headline,
      preview: `${a.title}${a.amount ? ` · ${formatFact('money', a.amount)}` : ''}`,
      card: {
        ...work,
        kind: 'approval',
        action: words.action,
        ...(words.note ? { note: words.note } : {}),
      },
      text: this.cardText(a),
      refs: { approvalId: a._id },
    });
    if (!cards.length) return a;
    return (
      (await this.store
        .for(ctx.tenantId)
        .approvals.findOneAndUpdate(
          { _id: a._id },
          { $push: { cards: { $each: cards } } },
          { returnDocument: 'after' },
        )) ?? a
    );
  }

  /** News about a request, for people who are part of it. */
  private async tell(
    ctx: Pick<TenantContext, 'tenantId' | 'userId'>,
    a: ApprovalDoc,
    input: { userIds: string[]; headline: string; comment?: string },
  ) {
    await this.notifications
      .notifyWork(ctx.tenantId, {
        userIds: input.userIds,
        headline: input.headline,
        actorId: ctx.userId,
        kind: 'work_update',
        approvalId: a._id,
        preview: input.comment ? `${a.title}: ${input.comment}` : a.title,
      })
      .catch((e) => this.log.warn(`approval notify: ${String(e)}`));
  }

  private async afterCreate(
    tenantId: string,
    a: ApprovalDoc,
    opts: { postCard: boolean; ctx?: TenantContext },
  ) {
    let doc = a;
    if (opts.postCard && a.conversationId) {
      const msg = await this.messages.postSystem(
        tenantId,
        a.conversationId,
        a.requesterId,
        this.cardText(a),
        this.cardMeta(a),
      );
      await this.store
        .for(tenantId)
        .approvals.updateOne({ _id: a._id }, { $set: { cardMessageId: msg.messageId } });
      doc = { ...doc, cardMessageId: msg.messageId };
      const m = await this.db.for(tenantId).messages.findOne({ _id: msg.messageId });
      if (m)
        await this.notifications
          .notifyAbout(tenantId, m, waitingOn(a), 'approval', 'Your approval is needed')
          .catch((e) => this.log.warn(`approval notify: ${String(e)}`));
    } else if (opts.postCard) {
      if (opts.ctx) doc = await this.askCurrentStage(opts.ctx, doc);
    }
    if (opts.ctx)
      await this.tell(opts.ctx, doc, {
        userIds: (doc.watcherIds ?? []).filter((u) => !waitingOn(doc).includes(u)),
        headline: 'keeps you informed about a request',
      });
    this.broadcast(tenantId, doc);
    void this.webhooks.emit(
      tenantId,
      'approval.requested',
      toApproval(doc),
      doc.record?.module ?? null,
    );
    return doc;
  }

  /** Set the card the module event posted, so decisions update it. */
  async attachCard(tenantId: string, approvalId: string, messageId: string) {
    await this.store
      .for(tenantId)
      .approvals.updateOne({ _id: approvalId }, { $set: { cardMessageId: messageId } });
  }

  private broadcast(tenantId: string, a: ApprovalDoc, also: string[] = []) {
    const dto = toApproval(a);
    for (const u of new Set([a.requesterId, ...a.approverIds, ...(a.watcherIds ?? []), ...also]))
      this.realtime.toUser(tenantId, u, 'approval:upsert', dto);
  }

  private audience(tenantId: string, a: ApprovalDoc): WorkAudience {
    return {
      kind: 'approval',
      id: a._id,
      title: a.title,
      conversationId: a.conversationId,
      people: [...new Set([a.requesterId, ...a.approverIds, ...(a.watcherIds ?? [])])],
      canSee: (u) => this.userCanSee(tenantId, u, a),
    };
  }

  async decide(ctx: TenantContext, id: string, body: unknown): Promise<Approval> {
    const req = parse(DecideApprovalRequestSchema, body);
    const a = await this.load(ctx, id);
    const stages = stagesOf(a);
    const cur = a.currentStage ?? 0;
    const round = a.round ?? 0;
    if (!a.approverIds.includes(ctx.userId))
      throw forbidden('You are not an approver of this request');
    if (a.status !== 'pending')
      throw new AppError(
        'CONFLICT',
        `This request is already ${STATUS_WORD[a.status].toLowerCase()}`,
      );
    const stage = stages[cur]!;
    if (!stage.approverIds.includes(ctx.userId))
      throw new AppError(
        'CONFLICT',
        `It isn't your turn yet: waiting on step ${cur + 1}, ${stage.name}`,
      );
    if (
      a.decisions.some(
        (d) => d.userId === ctx.userId && (d.stage ?? 0) === cur && (d.round ?? 0) === round,
      )
    )
      throw new AppError('CONFLICT', 'You already decided');
    const decisions = [
      ...a.decisions,
      {
        userId: ctx.userId,
        decision: req.decision,
        comment: req.comment,
        at: new Date(),
        stage: cur,
        round,
      },
    ];
    let status: ApprovalDoc['status'] = 'pending';
    let currentStage = cur;
    if (req.decision === 'reject') status = 'rejected';
    else if (req.decision === 'request_changes') status = 'changes_requested';
    else {
      const stageDone =
        stage.policy === 'any' ||
        stage.approverIds.every((u) =>
          decisions.some(
            (d) =>
              d.userId === u &&
              d.decision === 'approve' &&
              (d.stage ?? 0) === cur &&
              (d.round ?? 0) === round,
          ),
        );
      if (stageDone) {
        currentStage = cur + 1;
        if (currentStage >= stages.length) status = 'approved';
      }
    }
    const next: ApprovalDoc = { ...a, decisions, status, currentStage };
    let updated = await this.store.for(ctx.tenantId).approvals.findOneAndUpdate(
      // Optimistic concurrency: only if nobody decided in between.
      {
        _id: id,
        status: 'pending',
        decisions: { $size: a.decisions.length },
      },
      {
        $set: {
          decisions,
          status,
          currentStage,
          waitingOn: waitingOn(next),
          updatedAt: new Date(),
          decidedAt: status === 'pending' || status === 'changes_requested' ? null : new Date(),
        },
      },
      { returnDocument: 'after' },
    );
    if (!updated)
      throw new AppError('CONFLICT', 'Someone decided at the same time; reload and try again');
    void this.streaks.trackWork(
      ctx.tenantId,
      ctx.userId,
      `appr:${id}:${round}`,
      'Answered an approval',
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'approval.decided',
      target: { type: 'approval', id },
      metadata: { decision: req.decision, status, category: a.category, stage: cur },
    });
    const word =
      req.decision === 'approve'
        ? 'Approved'
        : req.decision === 'reject'
          ? 'Rejected'
          : 'Asked for changes';
    await this.activity.log(
      ctx.tenantId,
      'approval',
      id,
      ctx.userId,
      req.decision === 'request_changes' ? 'changes_requested' : 'decided',
      `${word}${stages.length > 1 ? ` at ${stage.name}` : ''}${req.comment ? `: “${req.comment}”` : ''}`,
    );
    if (status === 'pending' && currentStage !== cur) {
      await this.activity.log(
        ctx.tenantId,
        'approval',
        id,
        ctx.userId,
        'stage_advanced',
        `Now with ${stages[currentStage]!.name}`,
      );
      updated = await this.askCurrentStage(ctx, updated);
    }
    await this.settled(ctx.tenantId, updated, ctx.userId);
    const said =
      req.decision === 'request_changes' ? 'asked for changes to' : `${word.toLowerCase()}`;
    const last = status !== 'pending';
    await this.tell(ctx, updated, {
      userIds: [a.requesterId],
      headline: `${said} your request${last || req.decision !== 'approve' ? '' : ' · others still to decide'}`,
      comment: req.comment,
    });
    if (last)
      await this.tell(ctx, updated, {
        userIds: (a.watcherIds ?? []).filter((u) => u !== a.requesterId),
        headline: `${said} a request`,
        comment: req.comment,
      });
    return toApproval(updated);
  }

  /**
   * The requester fixes the request while nobody has decided yet (watchers and priority can
   * change any time it is open). Approvers see the change live and the card updates.
   */
  async update(ctx: TenantContext, id: string, body: unknown): Promise<Approval> {
    const req = parse(UpdateApprovalRequestSchema, body);
    const a = await this.load(ctx, id);
    if (a.requesterId !== ctx.userId) throw forbidden('Only the person who asked can edit it');
    const light = Object.keys(req).every((k) => k === 'watcherIds' || k === 'priority');
    if (a.origin === 'module' && !light)
      throw new AppError('CONFLICT', 'This request came from a module; change it there');
    if (a.status !== 'pending' && a.status !== 'changes_requested')
      throw new AppError(
        'CONFLICT',
        `This request is already ${STATUS_WORD[a.status].toLowerCase()}`,
      );
    const round = a.round ?? 0;
    const decidedThisRound = a.decisions.some((d) => (d.round ?? 0) === round);
    if (!light && a.status === 'pending' && decidedThisRound)
      throw new AppError(
        'CONFLICT',
        'Someone already decided on this request. Cancel it and ask again instead.',
      );
    const set: Partial<ApprovalDoc> = { updatedAt: new Date() };
    if (req.title !== undefined) set.title = req.title;
    if (req.description !== undefined) set.description = req.description;
    if (req.amount !== undefined) set.amount = req.amount;
    if (req.dueAt !== undefined) set.dueAt = req.dueAt ? new Date(req.dueAt) : null;
    if (req.priority !== undefined) set.priority = req.priority;
    if (req.watcherIds !== undefined)
      set.watcherIds = await this.checkPeople(
        ctx.tenantId,
        req.watcherIds,
        a.conversationId,
        'watchers',
      );
    const filter: Record<string, unknown> = { _id: id, status: a.status };
    // Only while still undecided: a decision racing this edit wins.
    if (!light) filter.decisions = { $size: a.decisions.length };
    const updated = await this.store
      .for(ctx.tenantId)
      .approvals.findOneAndUpdate(filter, { $set: set }, { returnDocument: 'after' });
    if (!updated)
      throw new AppError('CONFLICT', 'Someone decided at the same time; reload and try again');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'approval.edited',
      target: { type: 'approval', id },
      metadata: { fields: Object.keys(set) },
    });
    await this.activity.log(
      ctx.tenantId,
      'approval',
      id,
      ctx.userId,
      'updated',
      Object.keys(req).join(', '),
    );
    await this.settled(ctx.tenantId, updated, ctx.userId, a.watcherIds ?? []);
    return toApproval(updated);
  }

  /** After changes were requested: the requester edits and sends it back to the same stage. */
  async resubmit(ctx: TenantContext, id: string, body: unknown): Promise<Approval> {
    const req = parse(ResubmitApprovalRequestSchema, body);
    const a = await this.load(ctx, id);
    if (a.requesterId !== ctx.userId) throw forbidden('Only the person who asked can resubmit');
    if (a.status !== 'changes_requested')
      throw new AppError('CONFLICT', 'Only a request sent back for changes can be resubmitted');
    const round = (a.round ?? 0) + 1;
    const set: Partial<ApprovalDoc> = {
      status: 'pending',
      round,
      decidedAt: null,
      updatedAt: new Date(),
    };
    if (req.title !== undefined) set.title = req.title;
    if (req.description !== undefined) set.description = req.description;
    if (req.amount !== undefined) set.amount = req.amount;
    set.waitingOn = waitingOn({ ...a, ...set } as ApprovalDoc);
    let updated = await this.store
      .for(ctx.tenantId)
      .approvals.findOneAndUpdate(
        { _id: id, status: 'changes_requested' },
        { $set: set },
        { returnDocument: 'after' },
      );
    if (!updated) throw new AppError('CONFLICT', 'This request changed; reload and try again');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'approval.resubmitted',
      target: { type: 'approval', id },
      metadata: { round },
    });
    await this.activity.log(ctx.tenantId, 'approval', id, ctx.userId, 'resubmitted', req.note);
    updated = await this.askCurrentStage(ctx, updated);
    await this.settled(ctx.tenantId, updated, ctx.userId);
    return toApproval(updated);
  }

  /** An approver of the current stage hands their decision to someone else. */
  async delegate(ctx: TenantContext, id: string, body: unknown): Promise<Approval> {
    const req = parse(DelegateApprovalRequestSchema, body);
    const a = await this.load(ctx, id);
    if (a.status !== 'pending') throw new AppError('CONFLICT', 'This request is not open');
    if (!waitingOn(a).includes(ctx.userId))
      throw forbidden('Only an approver whose decision is awaited can hand it on');
    if (req.toUserId === a.requesterId)
      throw new AppError('VALIDATION_FAILED', 'The requester cannot approve their own request');
    const stages = stagesOf(a).map((s) => ({ ...s, approverIds: [...s.approverIds] }));
    const cur = a.currentStage ?? 0;
    const stage = stages[cur]!;
    if (stage.approverIds.includes(req.toUserId))
      throw new AppError('CONFLICT', 'They are already an approver at this step');
    await this.checkPeople(ctx.tenantId, [req.toUserId], a.conversationId);
    stage.approverIds = stage.approverIds.map((u) => (u === ctx.userId ? req.toUserId : u));
    const approverIds = [...new Set(stages.flatMap((s) => s.approverIds))];
    const delegations = [
      ...(a.delegations ?? []),
      {
        fromUserId: ctx.userId,
        toUserId: req.toUserId,
        stage: cur,
        note: req.note,
        at: new Date(),
      },
    ];
    const next = { ...a, stages, approverIds } as ApprovalDoc;
    let updated = await this.store.for(ctx.tenantId).approvals.findOneAndUpdate(
      { _id: id, status: 'pending', decisions: { $size: a.decisions.length } },
      {
        $set: {
          stages,
          approverIds,
          delegations,
          waitingOn: waitingOn(next),
          // Delegating keeps you informed.
          watcherIds: [...new Set([...(a.watcherIds ?? []), ctx.userId])],
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );
    if (!updated)
      throw new AppError('CONFLICT', 'Someone decided at the same time; reload and try again');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'approval.delegated',
      target: { type: 'approval', id },
      metadata: { toUserId: req.toUserId, stage: cur },
    });
    await this.activity.log(
      ctx.tenantId,
      'approval',
      id,
      ctx.userId,
      'delegated',
      `To ${await this.nameOf(ctx.tenantId, req.toUserId)}${req.note ? `: “${req.note}”` : ''}`,
    );
    updated = await this.ask(ctx, updated, [req.toUserId], {
      headline: 'asked you to decide in their place',
      action: 'asked you to decide in their place',
      note: req.note,
    });
    await this.settled(ctx.tenantId, updated, ctx.userId);
    return toApproval(updated);
  }

  /** Nudge the approvers whose decision is awaited (at most once an hour). */
  async remind(ctx: TenantContext, id: string): Promise<Approval> {
    const a = await this.load(ctx, id);
    if (a.requesterId !== ctx.userId && !tenantCan(ctx, 'work.manage'))
      throw forbidden('Only the person who asked can send a reminder');
    if (a.status !== 'pending') throw new AppError('CONFLICT', 'This request is not open');
    if (a.remindedAt && Date.now() - a.remindedAt.getTime() < REMIND_EVERY_MS)
      throw new AppError('RATE_LIMITED', 'A reminder was sent in the last hour');
    const updated = (await this.store
      .for(ctx.tenantId)
      .approvals.findOneAndUpdate(
        { _id: id },
        { $set: { remindedAt: new Date() } },
        { returnDocument: 'after' },
      ))!;
    await this.notifications.notifyWork(ctx.tenantId, {
      userIds: waitingOn(a),
      actorId: ctx.userId,
      kind: 'reminder',
      approvalId: id,
      headline: 'is waiting for your decision',
      preview: a.title,
    });
    await this.activity.log(ctx.tenantId, 'approval', id, ctx.userId, 'reminded', '');
    this.broadcast(ctx.tenantId, updated);
    return toApproval(updated);
  }

  async cancel(ctx: TenantContext, id: string): Promise<Approval> {
    const a = await this.load(ctx, id);
    const admin = tenantCan(ctx, 'work.manage');
    if (a.requesterId !== ctx.userId && !admin) throw forbidden();
    if (a.status !== 'pending' && a.status !== 'changes_requested')
      throw new AppError(
        'CONFLICT',
        `This request is already ${STATUS_WORD[a.status].toLowerCase()}`,
      );
    const updated = (await this.store.for(ctx.tenantId).approvals.findOneAndUpdate(
      { _id: id, status: a.status },
      {
        $set: {
          status: 'cancelled',
          decidedAt: new Date(),
          waitingOn: [],
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    ))!;
    await this.activity.log(ctx.tenantId, 'approval', id, ctx.userId, 'cancelled', '');
    await this.tell(ctx, updated, {
      userIds: [
        ...waitingOn(a),
        ...a.decisions.map((d) => d.userId),
        ...(a.watcherIds ?? []),
        a.requesterId,
      ],
      headline: 'cancelled a request',
    });
    await this.settled(ctx.tenantId, updated, ctx.userId);
    return toApproval(updated);
  }

  private async settled(tenantId: string, a: ApprovalDoc, actorId: string, also: string[] = []) {
    if (a.cardMessageId)
      await this.messages.updateSystem(tenantId, a.cardMessageId, this.cardText(a), {
        ...(await this.existingMeta(tenantId, a.cardMessageId)),
        ...this.cardMeta(a),
      });
    await this.workCards.refresh(tenantId, a.cards, this.cardText(a), this.cardMeta(a).work);
    this.broadcast(tenantId, a, also);
    // "Your approval is needed" is done for whoever decided or handed it on, and for everyone once it closed.
    for (const ref of [
      ...(a.cardMessageId ? [{ messageId: a.cardMessageId }] : []),
      { approvalId: a._id },
    ])
      await this.notifications
        .complete(tenantId, {
          ...ref,
          kind: 'approval',
          userId: a.status === 'pending' ? { $nin: waitingOn(a) } : { $in: a.approverIds },
        })
        .catch((e) => this.log.warn(`approval notification done: ${String(e)}`));
    if (a.status === 'pending') return;
    if (a.status === 'changes_requested') return;
    void this.webhooks.emit(tenantId, 'approval.decided', toApproval(a), a.record?.module ?? null);
    if (a.record && a.status !== 'cancelled') {
      const auto = moduleDef(a.record.module).actions.find(
        (x) => x.automatic === 'approval.decided',
      );
      if (auto)
        await this.actions.run(
          tenantId,
          a.record.module,
          'approval.decided',
          { type: a.record.recordType, id: a.record.externalId, title: a.record.title },
          { approval: toApproval(a) },
          actorId,
        );
    }
  }

  private async existingMeta(tenantId: string, messageId: string) {
    const m = await this.db.for(tenantId).messages.findOne({ _id: messageId });
    return (m?.metadata ?? {}) as Record<string, unknown>;
  }

  async list(ctx: TenantContext, query: unknown): Promise<Approval[]> {
    const q = parse(ListApprovalsQuerySchema, query);
    const w = this.store.for(ctx.tenantId);
    const filter: Record<string, unknown> = {};
    if (q.status === 'pending') filter.status = { $in: ['pending', 'changes_requested'] };
    else if (q.status === 'decided') filter.status = { $in: ['approved', 'rejected', 'cancelled'] };
    switch (q.scope) {
      case 'to_decide':
        filter.approverIds = ctx.userId;
        break;
      case 'requested':
        filter.requesterId = ctx.userId;
        break;
      case 'watching':
        filter.watcherIds = ctx.userId;
        break;
      case 'decided_by_me':
        filter['decisions.userId'] = ctx.userId;
        break;
      case 'conversation':
        if (!q.conversationId)
          throw new AppError('VALIDATION_FAILED', 'conversationId is required');
        await this.conversations.authorize(ctx, q.conversationId, 'conversation.read');
        filter.conversationId = q.conversationId;
        break;
      case 'record': {
        const rec = q.linkId ? await w.linked_records.findOne({ _id: q.linkId }) : null;
        if (!rec?.conversationId) throw notFound('Record');
        await this.conversations.authorize(ctx, rec.conversationId, 'conversation.read');
        filter['record.module'] = rec.module;
        filter['record.externalId'] = rec.externalId;
        break;
      }
      case 'all':
        if (!tenantCan(ctx, 'members.manage') && !tenantCan(ctx, 'work.manage')) throw forbidden();
        break;
    }
    const rows = await w.approvals.find(filter, { sort: { _id: -1 }, limit: q.limit }).toArray();
    if (q.scope !== 'all') return rows.map(toApproval);
    const out: ApprovalDoc[] = [];
    for (const r of rows) if (await this.canSee(ctx, r)) out.push(r);
    return out.map(toApproval);
  }

  // ── Files, comments, activity

  async createUpload(ctx: TenantContext, id: string, body: unknown) {
    const req = parse(CreateWorkUploadRequestSchema, body);
    const a = await this.load(ctx, id);
    if (!this.involved(a, ctx.userId)) throw forbidden('You can’t add files to this request');
    return this.attachments.createScopedUpload(ctx, `approval:${id}`, req);
  }

  async addAttachment(ctx: TenantContext, id: string, body: unknown): Promise<Approval> {
    const { attachmentId } = parse(AddWorkAttachmentRequestSchema, body);
    const a = await this.load(ctx, id);
    if (!this.involved(a, ctx.userId)) throw forbidden('You can’t add files to this request');
    if ((a.attachments ?? []).some((x) => x.attachmentId === attachmentId))
      return this.withUrls(ctx.tenantId, a);
    const f = await this.db.for(ctx.tenantId).attachments.findOne({ _id: attachmentId });
    if (!f || f.conversationId !== `approval:${id}` || f.uploaderId !== ctx.userId)
      throw notFound('Upload');
    if (f.status !== 'ready') throw new AppError('CONFLICT', 'Finish the upload first');
    const entry: WorkAttachmentDoc = {
      attachmentId,
      fileName: f.fileName,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      uploaderId: ctx.userId,
      addedAt: new Date(),
    };
    const doc = (await this.store
      .for(ctx.tenantId)
      .approvals.findOneAndUpdate(
        { _id: id },
        { $push: { attachments: entry }, $set: { updatedAt: new Date() } },
        { returnDocument: 'after' },
      ))!;
    await this.activity.log(
      ctx.tenantId,
      'approval',
      id,
      ctx.userId,
      'attachment_added',
      f.fileName,
    );
    this.broadcast(ctx.tenantId, doc);
    return this.withUrls(ctx.tenantId, doc);
  }

  async removeAttachment(ctx: TenantContext, id: string, attachmentId: string) {
    const a = await this.load(ctx, id);
    const f = (a.attachments ?? []).find((x) => x.attachmentId === attachmentId);
    if (!f) throw notFound('File');
    if (f.uploaderId !== ctx.userId && a.requesterId !== ctx.userId)
      throw forbidden('Only who added the file or the requester can remove it');
    const doc = (await this.store
      .for(ctx.tenantId)
      .approvals.findOneAndUpdate(
        { _id: id },
        { $pull: { attachments: { attachmentId } }, $set: { updatedAt: new Date() } },
        { returnDocument: 'after' },
      ))!;
    await this.activity.log(
      ctx.tenantId,
      'approval',
      id,
      ctx.userId,
      'attachment_removed',
      f.fileName,
    );
    this.broadcast(ctx.tenantId, doc);
    return this.withUrls(ctx.tenantId, doc);
  }

  async activityOf(ctx: TenantContext, id: string) {
    await this.load(ctx, id);
    return this.activity.activity(ctx.tenantId, 'approval', id);
  }
  async commentsOf(ctx: TenantContext, id: string) {
    await this.load(ctx, id);
    return this.activity.comments(ctx.tenantId, 'approval', id);
  }
  async addComment(ctx: TenantContext, id: string, body: unknown) {
    const a = await this.load(ctx, id);
    const c = await this.activity.addComment(ctx, this.audience(ctx.tenantId, a), body);
    const fresh = await this.store.for(ctx.tenantId).approvals.findOne({ _id: id });
    if (fresh) this.broadcast(ctx.tenantId, fresh);
    return c;
  }
  async editComment(ctx: TenantContext, id: string, commentId: string, body: unknown) {
    const a = await this.load(ctx, id);
    return this.activity.editComment(ctx, this.audience(ctx.tenantId, a), commentId, body);
  }
  async deleteComment(ctx: TenantContext, id: string, commentId: string) {
    const a = await this.load(ctx, id);
    const c = await this.activity.deleteComment(
      ctx,
      this.audience(ctx.tenantId, a),
      commentId,
      tenantCan(ctx, 'work.manage') || a.requesterId === ctx.userId,
    );
    const fresh = await this.store.for(ctx.tenantId).approvals.findOne({ _id: id });
    if (fresh) this.broadcast(ctx.tenantId, fresh);
    return c;
  }

  // ── Templates

  async templates(ctx: TenantContext): Promise<ApprovalTemplate[]> {
    const rows = await this.store
      .for(ctx.tenantId)
      .approval_templates.find(
        { $or: [{ createdBy: ctx.userId }, { shared: true }] },
        { sort: { name: 1 }, limit: 200 },
      )
      .toArray();
    return rows.map(toTemplate);
  }

  async createTemplate(ctx: TenantContext, body: unknown): Promise<ApprovalTemplate> {
    const req = parse(CreateApprovalTemplateRequestSchema, body);
    if (req.shared && !tenantCan(ctx, 'work.manage'))
      throw forbidden('Only admins can share a template with everyone');
    const stages = req.stages.map((s, i) => ({
      stageId: s.stageId ?? `s${i + 1}`,
      name: s.name,
      approverIds: [...new Set(s.approverIds)],
      policy: s.policy,
    }));
    await this.checkPeople(
      ctx.tenantId,
      stages.flatMap((s) => s.approverIds),
      null,
    );
    const doc = await this.store.for(ctx.tenantId).approval_templates.insertOne({
      name: req.name,
      category: req.category,
      description: req.description,
      stages,
      createdBy: ctx.userId,
      shared: req.shared,
      createdAt: new Date(),
    });
    return toTemplate(doc);
  }

  async deleteTemplate(ctx: TenantContext, id: string) {
    const w = this.store.for(ctx.tenantId);
    const t = await w.approval_templates.findOne({ _id: id });
    if (!t) throw notFound('Template');
    if (t.createdBy !== ctx.userId && !tenantCan(ctx, 'work.manage')) throw forbidden();
    await w.approval_templates.deleteMany({ _id: id });
    return { ok: true };
  }
}
