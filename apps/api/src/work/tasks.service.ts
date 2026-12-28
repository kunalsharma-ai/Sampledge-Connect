import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  ACTIVE_TASK_STATUSES,
  AddWorkAttachmentRequestSchema,
  BulkUpdateTasksRequestSchema,
  CreateTaskRequestSchema,
  CreateWorkUploadRequestSchema,
  ListTasksQuerySchema,
  LogTimeRequestSchema,
  moduleDef,
  UpdateTaskRequestSchema,
  tenantCan,
  type BulkUpdateTasksResponse,
  type ChecklistItem,
  type Task,
  type TaskKind,
  type TaskPriority,
  type TaskRecurrence,
  type WorkAttachment,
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
import { WorkStore } from '../integrations/collections.js';
import type {
  BoardDoc,
  LinkedRecordDoc,
  TaskDoc,
  WorkAttachmentDoc,
  WorkRecordDoc,
} from '../integrations/docs.js';
import { ModuleActionsService } from '../integrations/module-actions.service.js';
import { WebhooksService } from '../integrations/webhooks.service.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { BoardsService } from './boards.service.js';
import { WorkActivityService, type WorkAudience } from './work-activity.service.js';

export const toTask = (t: TaskDoc): Task => ({
  taskId: t._id,
  title: t.title,
  description: t.description,
  kind: t.kind,
  status: t.status,
  priority: t.priority,
  assigneeIds: t.assigneeIds,
  createdBy: t.createdBy,
  dueAt: t.dueAt?.toISOString() ?? null,
  conversationId: t.conversationId,
  sourceMessageId: t.sourceMessageId,
  sourceExcerpt: t.sourceExcerpt,
  record: t.record,
  origin: t.origin,
  moduleSync: t.moduleSync
    ? { status: t.moduleSync.status, at: t.moduleSync.at.toISOString() }
    : null,
  createdAt: t.createdAt.toISOString(),
  updatedAt: t.updatedAt.toISOString(),
  completedAt: t.completedAt?.toISOString() ?? null,
  boardId: t.boardId ?? null,
  stackId: t.stackId ?? null,
  position: t.position ?? 0,
  labels: t.labels ?? [],
  watcherIds: t.watcherIds ?? [],
  startAt: t.startAt?.toISOString() ?? null,
  checklist: t.checklist ?? [],
  dependsOn: t.dependsOn ?? [],
  estimateMinutes: t.estimateMinutes ?? null,
  timeSpentMinutes: t.timeSpentMinutes ?? 0,
  progress: t.progress ?? null,
  recurrence: t.recurrence ?? null,
  reminderMinutes: t.reminderMinutes ?? null,
  attachments: (t.attachments ?? []).map((a) => toWorkAttachment(a)),
  commentCount: t.commentCount ?? 0,
  archivedAt: t.archivedAt?.toISOString() ?? null,
});

export const toWorkAttachment = (
  a: WorkAttachmentDoc,
  url: string | null = null,
): WorkAttachment => ({
  attachmentId: a.attachmentId,
  fileName: a.fileName,
  mimeType: a.mimeType,
  sizeBytes: a.sizeBytes,
  uploaderId: a.uploaderId,
  url,
  addedAt: a.addedAt.toISOString(),
});

const ACTIVE = new Set<string>(ACTIVE_TASK_STATUSES);
/** A validated task change (defaults applied). */
type UpdateTaskRequest = ReturnType<typeof UpdateTaskRequestSchema.parse>;

/** The next date of a repeating task. */
export function nextOccurrence(d: Date, r: TaskRecurrence): Date {
  const n = new Date(d);
  const k = r.interval || 1;
  switch (r.freq) {
    case 'daily':
      n.setUTCDate(n.getUTCDate() + k);
      break;
    case 'weekdays': {
      let left = k;
      while (left > 0) {
        n.setUTCDate(n.getUTCDate() + 1);
        const wd = n.getUTCDay();
        if (wd !== 0 && wd !== 6) left--;
      }
      break;
    }
    case 'weekly':
      n.setUTCDate(n.getUTCDate() + 7 * k);
      break;
    case 'monthly':
      n.setUTCMonth(n.getUTCMonth() + k);
      break;
    case 'yearly':
      n.setUTCFullYear(n.getUTCFullYear() + k);
      break;
  }
  return n;
}

export const recordOf = (r: LinkedRecordDoc | null): WorkRecordDoc | null =>
  r && r.recordType !== '_channel'
    ? {
        module: r.module,
        recordType: r.recordType,
        externalId: r.externalId,
        title: r.title,
        url: r.url,
      }
    : null;

const KIND_WORD: Record<TaskKind, string> = {
  task: 'Task',
  bug: 'Bug',
  follow_up: 'Follow-up',
  escalation: 'Escalation',
};
const STATUS_WORD: Record<TaskDoc['status'], string> = {
  open: 'Open',
  in_progress: 'In progress',
  review: 'In review',
  blocked: 'Blocked',
  done: 'Done',
  cancelled: 'Cancelled',
};
const PRIORITY_WORD: Record<TaskPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

/**
 * Tasks: Connect's own work items, created by hand, from a chat message ("chat-to-task") or by
 * a module event. A task in a conversation posts a live card there; assignees are notified.
 * The Tasks & Approvals hub adds boards, checklists, watchers, dependencies, time, files,
 * repeats, reminders, comments and a full activity history (docs/work.md).
 */
@Injectable()
export class TasksService {
  private readonly log = new Logger('Tasks');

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
    private readonly boards: BoardsService,
    private readonly activity: WorkActivityService,
    private readonly attachments: AttachmentsService,
    private readonly streaks: StreaksService,
  ) {}

  private isAdmin(ctx: TenantContext) {
    return tenantCan(ctx, 'work.manage');
  }

  private involved(t: TaskDoc, userId: string) {
    return (
      t.createdBy === userId ||
      t.assigneeIds.includes(userId) ||
      (t.watcherIds ?? []).includes(userId)
    );
  }

  async canSee(ctx: TenantContext, t: TaskDoc): Promise<boolean> {
    if (this.involved(t, ctx.userId)) return true;
    if (t.boardId && (await this.boards.visible(ctx, t.boardId))) return true;
    if (t.conversationId) {
      try {
        await this.conversations.authorize(ctx, t.conversationId, 'conversation.read');
        return true;
      } catch {
        return false;
      }
    }
    return this.isAdmin(ctx);
  }

  /** Whether someone else may see the task (for mentions), without their session. */
  private async userCanSee(tenantId: string, userId: string, t: TaskDoc): Promise<boolean> {
    if (this.involved(t, userId)) return true;
    if (t.boardId) {
      const b = await this.store.for(tenantId).work_boards.findOne({ _id: t.boardId });
      if (b?.memberIds.includes(userId)) return true;
    }
    if (t.conversationId) {
      const c = await this.db.for(tenantId).conversations.findOne({ _id: t.conversationId });
      if (c?.kind === 'channel_public') return true;
      return (await this.conversations.memberIds(tenantId, t.conversationId)).includes(userId);
    }
    return false;
  }

  private async canEdit(ctx: TenantContext, t: TaskDoc): Promise<boolean> {
    if (t.createdBy === ctx.userId || t.assigneeIds.includes(ctx.userId) || this.isAdmin(ctx))
      return true;
    if (t.boardId) {
      const b = await this.boards.visible(ctx, t.boardId);
      if (b && this.boards.canEdit(ctx, b)) return true;
    }
    return false;
  }

  private async load(ctx: TenantContext, id: string): Promise<TaskDoc> {
    const t = await this.store.for(ctx.tenantId).tasks.findOne({ _id: id });
    if (!t || !(await this.canSee(ctx, t))) throw notFound('Task');
    return t;
  }

  /** The task with signed links for its files (the detail view). */
  async get(ctx: TenantContext, id: string): Promise<Task> {
    const t = await this.load(ctx, id);
    return this.withUrls(ctx.tenantId, t);
  }

  private async withUrls(tenantId: string, t: TaskDoc): Promise<Task> {
    const dto = toTask(t);
    dto.attachments = await Promise.all(
      (t.attachments ?? []).map(async (a) =>
        toWorkAttachment(
          a,
          (await this.attachments.signedUrlUnchecked(tenantId, a.attachmentId))?.url ?? null,
        ),
      ),
    );
    return dto;
  }

  private async checkPeopleIn(
    tenantId: string,
    ids: string[],
    conversationId: string | null,
    what: string,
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

  private checkAssignees(tenantId: string, ids: string[], conversationId: string | null) {
    return this.checkPeopleIn(tenantId, ids, conversationId, 'assignees');
  }

  private async checkDependencies(ctx: TenantContext, ids: string[], self: string | null) {
    const unique = [...new Set(ids)].filter((x) => x !== self);
    if (!unique.length) return unique;
    const rows = await this.store
      .for(ctx.tenantId)
      .tasks.find({ _id: { $in: unique } })
      .toArray();
    if (rows.length !== unique.length) throw notFound('Task this one depends on');
    for (const r of rows)
      if (!(await this.canSee(ctx, r))) throw notFound('Task this one depends on');
    return unique;
  }

  private checkChecklist(items: ChecklistItem[]) {
    const seen = new Set<string>();
    for (const i of items) {
      if (seen.has(i.itemId)) throw new AppError('VALIDATION_FAILED', 'Duplicate checklist item');
      seen.add(i.itemId);
    }
    return items;
  }

  /** Board, list and status for a card placed on a board. */
  private async placeOnBoard(
    ctx: TenantContext,
    boardId: string,
    stackId: string | null,
  ): Promise<{ board: BoardDoc; stackId: string; status: TaskDoc['status'] | null }> {
    const board = await this.boards.load(ctx, boardId);
    if (!this.boards.canEdit(ctx, board))
      throw forbidden('You can only read this board; ask a board admin to make you an editor');
    if (board.archivedAt) throw new AppError('CONFLICT', 'This board is archived');
    const stack = stackId ? board.stacks.find((s) => s.stackId === stackId) : board.stacks[0];
    if (!stack) throw notFound('List');
    return { board, stackId: stack.stackId, status: stack.status ?? null };
  }

  async create(ctx: TenantContext, body: unknown): Promise<Task> {
    const req = parse(CreateTaskRequestSchema, body);
    const w = this.store.for(ctx.tenantId);
    if (req.clientRequestId) {
      const prior = await w.tasks.findOne({
        requestKey: `client:${ctx.userId}:${req.clientRequestId}`,
      });
      if (prior) return toTask(prior);
    }
    let excerpt: string | null = null;
    let record: WorkRecordDoc | null = null;
    if (req.conversationId) {
      await this.conversations.authorize(ctx, req.conversationId, 'message.send');
      const linked = await w.linked_records.findOne(
        { conversationId: req.conversationId, channelKey: null, parent: null },
        { sort: { createdAt: 1 } },
      );
      record = recordOf(linked);
      if (req.sourceMessageId) {
        const m = await this.db.for(ctx.tenantId).messages.findOne({
          _id: req.sourceMessageId,
          conversationId: req.conversationId,
          deletedAt: null,
        });
        if (!m) throw notFound('Message');
        excerpt = m.content.text.replace(/\s+/g, ' ').trim().slice(0, 280) || null;
      }
    } else if (req.sourceMessageId) {
      throw new AppError('VALIDATION_FAILED', 'sourceMessageId needs its conversationId');
    }
    const assigneeIds = await this.checkAssignees(
      ctx.tenantId,
      req.assigneeIds,
      req.conversationId,
    );
    const watcherIds = (
      await this.checkPeopleIn(ctx.tenantId, req.watcherIds, req.conversationId, 'watchers')
    ).filter((u) => u !== ctx.userId || !assigneeIds.includes(u));
    let boardId: string | null = null;
    let stackId: string | null = null;
    let status: TaskDoc['status'] = req.status;
    if (req.boardId) {
      const placed = await this.placeOnBoard(ctx, req.boardId, req.stackId);
      boardId = placed.board._id;
      stackId = placed.stackId;
      if (placed.status && req.status === 'open') status = placed.status;
    }
    const dependsOn = await this.checkDependencies(ctx, req.dependsOn, null);
    const task = await this.insert(ctx.tenantId, {
      title: req.title,
      description: req.description,
      kind: req.kind,
      priority: req.priority,
      assigneeIds,
      createdBy: ctx.userId,
      dueAt: req.dueAt ? new Date(req.dueAt) : null,
      conversationId: req.conversationId,
      sourceMessageId: req.sourceMessageId,
      sourceExcerpt: excerpt,
      record,
      origin: 'connect',
      requestKey: req.clientRequestId ? `client:${ctx.userId}:${req.clientRequestId}` : null,
      status,
      boardId,
      stackId,
      position: Date.now(),
      labels: [...new Set(req.labels)],
      watcherIds,
      startAt: req.startAt ? new Date(req.startAt) : null,
      checklist: this.checkChecklist(req.checklist),
      dependsOn,
      estimateMinutes: req.estimateMinutes,
      timeSpentMinutes: 0,
      progress: null,
      recurrence: req.recurrence,
      reminderMinutes: req.reminderMinutes,
      remindedFor: null,
      attachments: [],
      commentCount: 0,
      archivedAt: null,
    });
    if (task.duplicate) return toTask(task.doc);
    await this.activity.log(
      ctx.tenantId,
      'task',
      task.doc._id,
      ctx.userId,
      'created',
      task.doc.title,
    );
    const doc = await this.afterCreate(ctx.tenantId, task.doc, { postCard: true, ctx });
    return toTask(doc);
  }

  /** Used by module events: no card here (the event card carries the task). */
  async createFromModule(
    tenantId: string,
    input: {
      title: string;
      description: string;
      kind: TaskKind;
      priority: TaskPriority;
      assigneeIds: string[];
      dueAt: Date | null;
      conversationId: string | null;
      record: WorkRecordDoc;
      createdBy: string;
      requestKey: string;
    },
  ): Promise<TaskDoc> {
    const r = await this.insert(tenantId, {
      ...input,
      sourceMessageId: null,
      sourceExcerpt: null,
      origin: 'module',
    });
    if (r.duplicate) return r.doc;
    await this.activity.log(tenantId, 'task', r.doc._id, input.createdBy, 'created', r.doc.title);
    return this.afterCreate(tenantId, r.doc, { postCard: false });
  }

  private async insert(
    tenantId: string,
    d: Omit<
      TaskDoc,
      | '_id'
      | 'tenantId'
      | 'status'
      | 'createdAt'
      | 'updatedAt'
      | 'completedAt'
      | 'cardMessageId'
      | 'moduleSync'
    > & { status?: TaskDoc['status'] },
  ): Promise<{ doc: TaskDoc; duplicate: boolean }> {
    const now = new Date();
    try {
      const status = d.status ?? 'open';
      const doc = await this.store.for(tenantId).tasks.insertOne({
        ...d,
        status,
        cardMessageId: null,
        moduleSync: null,
        createdAt: now,
        updatedAt: now,
        completedAt: status === 'done' ? now : null,
      });
      return { doc, duplicate: false };
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000 && d.requestKey) {
        const prior = await this.store.for(tenantId).tasks.findOne({ requestKey: d.requestKey });
        if (prior) return { doc: prior, duplicate: true };
      }
      throw e;
    }
  }

  cardText(t: TaskDoc) {
    return `${KIND_WORD[t.kind]}: ${t.title} (${STATUS_WORD[t.status]})`;
  }
  cardMeta(t: TaskDoc) {
    return {
      work: {
        kind: 'task',
        id: t._id,
        title: t.title,
        status: t.status,
        summary: `${KIND_WORD[t.kind]} · ${t.priority} priority`,
        toIds: t.assigneeIds,
      },
    };
  }

  private async nameOf(tenantId: string, userId: string) {
    const u = await this.db
      .for(tenantId)
      .users.findOne({ _id: userId }, { projection: { displayName: 1 } });
    return u?.displayName ?? 'Someone';
  }

  /** A task given to people: a card in your chat with each of them, and their notification. */
  private async giveTo(ctx: TenantContext, t: TaskDoc, userIds: string[]): Promise<TaskDoc> {
    if (!userIds.some((u) => u !== ctx.userId)) return t;
    const { work } = this.cardMeta(t);
    const cards = await this.workCards.give(ctx, {
      userIds,
      kind: 'task',
      headline: 'gave you a task',
      preview: t.title,
      card: { ...work, kind: 'task', action: 'gave you a task' },
      text: this.cardText(t),
      refs: { taskId: t._id },
    });
    if (!cards.length) return t;
    return (
      (await this.store
        .for(ctx.tenantId)
        .tasks.findOneAndUpdate(
          { _id: t._id },
          { $push: { cards: { $each: cards } } },
          { returnDocument: 'after' },
        )) ?? t
    );
  }

  /** News about a task, for people who are part of it. */
  private async tell(
    ctx: TenantContext,
    t: TaskDoc,
    input: { userIds: string[]; headline: string },
  ) {
    await this.notifications
      .notifyWork(ctx.tenantId, {
        ...input,
        actorId: ctx.userId,
        kind: 'work_update',
        taskId: t._id,
        preview: t.title,
      })
      .catch((e) => this.log.warn(`task notify: ${String(e)}`));
  }

  private async afterCreate(
    tenantId: string,
    t: TaskDoc,
    opts: { postCard: boolean; ctx?: TenantContext },
  ) {
    const w = this.store.for(tenantId);
    let doc = t;
    if (opts.postCard && t.conversationId) {
      const msg = await this.messages.postSystem(
        tenantId,
        t.conversationId,
        t.createdBy,
        this.cardText(t),
        this.cardMeta(t),
      );
      await w.tasks.updateOne({ _id: t._id }, { $set: { cardMessageId: msg.messageId } });
      doc = { ...doc, cardMessageId: msg.messageId };
      const m = await this.db.for(tenantId).messages.findOne({ _id: msg.messageId });
      if (m)
        await this.notifications
          .notifyAbout(tenantId, m, t.assigneeIds, 'task', 'New task for you')
          .catch((e) => this.log.warn(`task notify: ${String(e)}`));
    } else if (opts.postCard) {
      if (opts.ctx) doc = await this.giveTo(opts.ctx, doc, doc.assigneeIds);
    }
    if (opts.ctx && doc.conversationId) {
      // Given to someone who isn't in the (public) channel it was made in: their own card.
      const inChat = await this.conversations.memberIds(tenantId, doc.conversationId);
      doc = await this.giveTo(
        opts.ctx,
        doc,
        doc.assigneeIds.filter((u) => !inChat.includes(u)),
      );
    }
    if (opts.ctx)
      await this.tell(opts.ctx, doc, {
        userIds: (doc.watcherIds ?? []).filter((u) => !doc.assigneeIds.includes(u)),
        headline: 'added you as a watcher on a task',
      });
    if (doc.record && doc.origin === 'connect') doc = await this.pushToModule(tenantId, doc);
    await this.broadcast(tenantId, doc);
    void this.webhooks.emit(tenantId, 'task.created', toTask(doc), doc.record?.module ?? null);
    return doc;
  }

  /** Chat-to-task in a linked conversation: create the task in the module too (live mode). */
  private async pushToModule(tenantId: string, t: TaskDoc): Promise<TaskDoc> {
    const rec = t.record!;
    const auto = moduleDef(rec.module).actions.find((a) => a.automatic === 'task.created');
    if (!auto) return t;
    const creator = await this.db.for(tenantId).users.findOne({ _id: t.createdBy });
    const assignees = await this.db
      .for(tenantId)
      .users.find({ _id: { $in: t.assigneeIds } }, { projection: { email: 1, displayName: 1 } })
      .toArray();
    const action = await this.actions.run(
      tenantId,
      rec.module,
      'task.created',
      { type: rec.recordType, id: rec.externalId, title: rec.title },
      {
        task: toTask(t),
        createdBy: { userId: t.createdBy, email: creator?.email ?? null },
        assignees: assignees.map((a) => ({ userId: a._id, email: a.email, name: a.displayName })),
      },
      t.createdBy,
    );
    const moduleSync = { status: action.status, at: new Date() };
    await this.store.for(tenantId).tasks.updateOne({ _id: t._id }, { $set: { moduleSync } });
    return { ...t, moduleSync };
  }

  /** Everyone involved, plus the board's members, get the task live. */
  private async broadcast(tenantId: string, t: TaskDoc, also: string[] = []) {
    const dto = toTask(t);
    const people = new Set([t.createdBy, ...t.assigneeIds, ...(t.watcherIds ?? []), ...also]);
    if (t.boardId) {
      const b = await this.store.for(tenantId).work_boards.findOne({ _id: t.boardId });
      for (const u of b?.memberIds ?? []) people.add(u);
    }
    for (const u of people) this.realtime.toUser(tenantId, u, 'task:upsert', dto);
  }

  private audience(tenantId: string, t: TaskDoc): WorkAudience {
    return {
      kind: 'task',
      id: t._id,
      title: t.title,
      conversationId: t.conversationId,
      people: [...new Set([t.createdBy, ...t.assigneeIds, ...(t.watcherIds ?? [])])],
      canSee: (u) => this.userCanSee(tenantId, u, t),
    };
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<Task> {
    const req = parse(UpdateTaskRequestSchema, body);
    const t = await this.load(ctx, id);
    // Watching is open to anyone who can see the task: following it changes nothing else.
    const onlyWatch =
      Object.keys(req).length === 1 &&
      req.watcherIds !== undefined &&
      sameExceptMe(t.watcherIds ?? [], req.watcherIds, ctx.userId);
    if (!onlyWatch && !(await this.canEdit(ctx, t)))
      throw forbidden(
        'Only the creator, assignees, board editors or an admin can change this task',
      );
    const doc = await this.apply(ctx, t, req);
    return this.withUrls(ctx.tenantId, doc);
  }

  /** Applies a validated change: activity, notifications, card, live events, repeats. */
  private async apply(ctx: TenantContext, t: TaskDoc, req: UpdateTaskRequest): Promise<TaskDoc> {
    const id = t._id;
    const set: Partial<TaskDoc> = { updatedAt: new Date() };
    const notes: { action: Parameters<WorkActivityService['log']>[4]; detail: string }[] = [];
    const changed: string[] = [];
    if (req.title !== undefined && req.title !== t.title) {
      set.title = req.title;
      changed.push('title');
    }
    if (req.description !== undefined && req.description !== t.description) {
      set.description = req.description;
      changed.push('details');
    }
    if (req.kind !== undefined && req.kind !== t.kind) {
      set.kind = req.kind;
      changed.push(`type: ${KIND_WORD[req.kind]}`);
    }
    if (req.priority !== undefined && req.priority !== t.priority) {
      set.priority = req.priority;
      changed.push(`priority: ${PRIORITY_WORD[req.priority]}`);
    }
    if (req.dueAt !== undefined) {
      set.dueAt = req.dueAt ? new Date(req.dueAt) : null;
      set.remindedFor = null;
      if ((t.dueAt?.toISOString() ?? null) !== (set.dueAt?.toISOString() ?? null))
        changed.push(set.dueAt ? `due ${set.dueAt.toISOString().slice(0, 10)}` : 'no due date');
    }
    if (req.startAt !== undefined) {
      set.startAt = req.startAt ? new Date(req.startAt) : null;
      changed.push(
        set.startAt ? `start ${set.startAt.toISOString().slice(0, 10)}` : 'no start date',
      );
    }
    if (req.labels !== undefined) {
      set.labels = [...new Set(req.labels)];
      changed.push('labels');
    }
    if (req.estimateMinutes !== undefined) {
      set.estimateMinutes = req.estimateMinutes;
      changed.push('estimate');
    }
    if (req.progress !== undefined) {
      set.progress = req.progress;
      changed.push(req.progress === null ? 'progress: automatic' : `progress: ${req.progress}%`);
    }
    if (req.recurrence !== undefined) {
      set.recurrence = req.recurrence;
      changed.push(req.recurrence ? `repeats ${req.recurrence.freq}` : 'no repeat');
    }
    if (req.reminderMinutes !== undefined) {
      set.reminderMinutes = req.reminderMinutes;
      set.remindedFor = null;
      changed.push('reminder');
    }
    if (req.dependsOn !== undefined) {
      set.dependsOn = await this.checkDependencies(ctx, req.dependsOn, id);
      changed.push('dependencies');
    }
    if (req.checklist !== undefined) {
      set.checklist = this.checkChecklist(req.checklist);
      const before = new Map((t.checklist ?? []).map((i) => [i.itemId, i]));
      const ticked = req.checklist.filter((i) => i.done && before.get(i.itemId)?.done === false);
      const added = req.checklist.filter((i) => !before.has(i.itemId));
      const detail = ticked.length
        ? `Ticked “${ticked.map((i) => i.text).join('”, “')}”`
        : added.length
          ? `Added “${added.map((i) => i.text).join('”, “')}”`
          : 'Checklist changed';
      notes.push({ action: 'checklist', detail });
    }
    if (req.assigneeIds !== undefined)
      set.assigneeIds = await this.checkAssignees(ctx.tenantId, req.assigneeIds, t.conversationId);
    if (req.watcherIds !== undefined)
      set.watcherIds = await this.checkPeopleIn(
        ctx.tenantId,
        req.watcherIds,
        t.conversationId,
        'watchers',
      );
    if (req.archived !== undefined) {
      const now = req.archived ? new Date() : null;
      if (!!t.archivedAt !== req.archived) {
        set.archivedAt = now;
        notes.push({ action: req.archived ? 'archived' : 'restored', detail: '' });
      }
    }
    // Board and list.
    let status = req.status;
    if (req.boardId !== undefined || req.stackId !== undefined) {
      const boardId = req.boardId !== undefined ? req.boardId : (t.boardId ?? null);
      if (boardId) {
        const placed = await this.placeOnBoard(
          ctx,
          boardId,
          req.stackId !== undefined
            ? req.stackId
            : boardId === t.boardId
              ? (t.stackId ?? null)
              : null,
        );
        set.boardId = boardId;
        set.stackId = placed.stackId;
        if (placed.status && status === undefined && placed.status !== t.status)
          status = placed.status;
        if (boardId !== t.boardId || placed.stackId !== t.stackId) {
          const stack = placed.board.stacks.find((s) => s.stackId === placed.stackId)!;
          notes.push({
            action: 'moved',
            detail:
              boardId !== t.boardId
                ? `To ${placed.board.name} › ${stack.name}`
                : `To ${stack.name}`,
          });
        }
      } else {
        set.boardId = null;
        set.stackId = null;
        if (t.boardId) notes.push({ action: 'moved', detail: 'Off the board' });
      }
    } else if (status !== undefined && status !== t.status && t.boardId && t.stackId) {
      // Status changed on a board card: follow it to the list for that status.
      const b = await this.store.for(ctx.tenantId).work_boards.findOne({ _id: t.boardId });
      const cur = b?.stacks.find((s) => s.stackId === t.stackId);
      if (b && cur?.status && cur.status !== status) {
        const to = b.stacks.find((s) => s.status === status);
        if (to) set.stackId = to.stackId;
      }
    }
    if (req.position !== undefined) set.position = req.position;
    if (status !== undefined && status !== t.status) {
      set.status = status;
      set.completedAt = status === 'done' ? new Date() : null;
      notes.push({ action: 'status', detail: `${STATUS_WORD[t.status]} → ${STATUS_WORD[status]}` });
    }
    if (changed.length) notes.push({ action: 'updated', detail: changed.join(', ') });

    let doc = (await this.store
      .for(ctx.tenantId)
      .tasks.findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: 'after' }))!;
    const added = (set.assigneeIds ?? []).filter((u) => !t.assigneeIds.includes(u));
    const removed = set.assigneeIds
      ? t.assigneeIds.filter((u) => !doc.assigneeIds.includes(u))
      : [];
    for (const u of added)
      notes.push({ action: 'assigned', detail: await this.nameOf(ctx.tenantId, u) });
    for (const u of removed)
      notes.push({ action: 'unassigned', detail: await this.nameOf(ctx.tenantId, u) });
    for (const n of notes)
      await this.activity.log(ctx.tenantId, 'task', id, ctx.userId, n.action, n.detail);

    if (doc.cardMessageId)
      await this.messages.updateSystem(
        ctx.tenantId,
        doc.cardMessageId,
        this.cardText(doc),
        this.cardMeta(doc),
      );
    if (added.length && doc.cardMessageId) {
      const m = await this.db.for(ctx.tenantId).messages.findOne({ _id: doc.cardMessageId });
      if (m)
        await this.notifications.notifyAbout(ctx.tenantId, m, added, 'task', 'New task for you');
      const inChat = await this.conversations.memberIds(ctx.tenantId, doc.conversationId!);
      doc = await this.giveTo(
        ctx,
        doc,
        added.filter((u) => !inChat.includes(u)),
      );
    } else if (added.length) {
      doc = await this.giveTo(ctx, doc, added);
    }
    if (doc.title !== t.title || doc.status !== t.status || doc.priority !== t.priority)
      await this.workCards.refresh(
        ctx.tenantId,
        doc.cards,
        this.cardText(doc),
        this.cardMeta(doc).work,
      );
    await this.tell(ctx, doc, { userIds: removed, headline: 'took you off a task' });
    await this.tell(ctx, doc, {
      userIds: (doc.watcherIds ?? []).filter(
        (u) => !(t.watcherIds ?? []).includes(u) && !added.includes(u),
      ),
      headline: 'added you as a watcher on a task',
    });
    if (req.dueAt !== undefined && t.dueAt?.getTime() !== doc.dueAt?.getTime())
      await this.tell(ctx, doc, {
        userIds: doc.assigneeIds.filter((u) => !added.includes(u)),
        headline: doc.dueAt ? 'changed when a task is due' : 'took the due date off a task',
      });
    if (set.status)
      await this.tell(ctx, doc, {
        userIds: [doc.createdBy, ...doc.assigneeIds, ...(doc.watcherIds ?? [])].filter(
          (u) => !added.includes(u),
        ),
        headline:
          doc.status === 'done' ? 'finished a task' : `moved a task to ${STATUS_WORD[doc.status]}`,
      });
    await this.broadcast(ctx.tenantId, doc, [
      ...removed,
      ...(t.watcherIds ?? []).filter((u) => !(doc.watcherIds ?? []).includes(u)),
      ...(t.boardId && t.boardId !== doc.boardId
        ? ((await this.store.for(ctx.tenantId).work_boards.findOne({ _id: t.boardId }))
            ?.memberIds ?? [])
        : []),
    ]);
    // "New task for you" is done once the task is finished or cancelled, or you're taken off it.
    {
      const closed = doc.status === 'done' || doc.status === 'cancelled';
      const off = t.assigneeIds.filter((u) => !doc.assigneeIds.includes(u));
      const who = closed ? [...new Set([...t.assigneeIds, ...doc.assigneeIds])] : off;
      if (who.length)
        for (const ref of [
          ...(doc.cardMessageId ? [{ messageId: doc.cardMessageId }] : []),
          { taskId: doc._id },
        ])
          await this.notifications
            .complete(ctx.tenantId, { ...ref, kind: 'task', userId: { $in: who } })
            .catch((e) => this.log.warn(`task notification done: ${String(e)}`));
    }
    void this.webhooks.emit(ctx.tenantId, 'task.updated', toTask(doc), doc.record?.module ?? null);
    // Streaks: a task counts once, however often it is reopened.
    if (set.status === 'done')
      void this.streaks.trackWork(ctx.tenantId, ctx.userId, `task:${id}`, 'Finished a task');
    if (set.status === 'done' && doc.recurrence) await this.repeat(ctx, doc);
    return doc;
  }

  /** A repeating task was finished: the next one is created with its dates moved on. */
  private async repeat(ctx: TenantContext, t: TaskDoc) {
    const r = t.recurrence!;
    const nextDue = t.dueAt ? nextOccurrence(t.dueAt, r) : null;
    const nextStart = t.startAt ? nextOccurrence(t.startAt, r) : null;
    let stackId = t.stackId ?? null;
    if (t.boardId) {
      const b = await this.store.for(ctx.tenantId).work_boards.findOne({ _id: t.boardId });
      stackId = (b?.stacks.find((s) => s.status === 'open') ?? b?.stacks[0])?.stackId ?? null;
    }
    const next = await this.insert(ctx.tenantId, {
      title: t.title,
      description: t.description,
      kind: t.kind,
      priority: t.priority,
      assigneeIds: t.assigneeIds,
      createdBy: t.createdBy,
      dueAt: nextDue,
      conversationId: t.conversationId,
      sourceMessageId: t.sourceMessageId,
      sourceExcerpt: t.sourceExcerpt,
      record: t.record,
      origin: 'connect',
      // One next occurrence per finished one, even if "done" is sent twice.
      requestKey: `repeat:${t._id}`,
      boardId: t.boardId ?? null,
      stackId,
      position: Date.now(),
      labels: t.labels ?? [],
      watcherIds: t.watcherIds ?? [],
      startAt: nextStart,
      checklist: (t.checklist ?? []).map((i) => ({ ...i, done: false })),
      dependsOn: [],
      estimateMinutes: t.estimateMinutes ?? null,
      timeSpentMinutes: 0,
      progress: null,
      recurrence: r,
      reminderMinutes: t.reminderMinutes ?? null,
      remindedFor: null,
      attachments: [],
      commentCount: 0,
      archivedAt: null,
    });
    if (next.duplicate) return;
    await this.activity.log(
      ctx.tenantId,
      'task',
      t._id,
      ctx.userId,
      'recurred',
      nextDue ? `Next one due ${nextDue.toISOString().slice(0, 10)}` : 'Next one created',
    );
    await this.activity.log(ctx.tenantId, 'task', next.doc._id, ctx.userId, 'created', 'Repeat');
    await this.broadcast(ctx.tenantId, next.doc);
  }

  async list(ctx: TenantContext, query: unknown): Promise<Task[]> {
    const q = parse(ListTasksQuerySchema, query);
    const w = this.store.for(ctx.tenantId);
    const filter: Record<string, unknown> = {};
    if (q.status === 'active') filter.status = { $in: [...ACTIVE_TASK_STATUSES] };
    else if (q.status === 'done') filter.status = { $in: ['done', 'cancelled'] };
    if (q.archived === 'true') filter.archivedAt = { $ne: null };
    else filter.archivedAt = null;
    let sort: Record<string, 1 | -1> = { dueAt: 1, _id: -1 };
    switch (q.scope) {
      case 'mine':
        filter.assigneeIds = ctx.userId;
        break;
      case 'created':
        filter.createdBy = ctx.userId;
        break;
      case 'watching':
        filter.watcherIds = ctx.userId;
        break;
      case 'involved':
        filter.$or = [
          { assigneeIds: ctx.userId },
          { createdBy: ctx.userId },
          { watcherIds: ctx.userId },
        ];
        break;
      case 'board': {
        if (!q.boardId) throw new AppError('VALIDATION_FAILED', 'boardId is required');
        await this.boards.load(ctx, q.boardId);
        filter.boardId = q.boardId;
        sort = { position: 1, _id: 1 };
        break;
      }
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
        filter['record.recordType'] = rec.recordType;
        filter['record.externalId'] = rec.externalId;
        break;
      }
      case 'all':
        if (!tenantCan(ctx, 'members.manage') && !this.isAdmin(ctx)) throw forbidden();
        break;
    }
    const rows = await w.tasks.find(filter, { sort, limit: q.limit }).toArray();
    if (q.scope !== 'all') return rows.map(toTask);
    // Admins see everything except tasks in private conversations they can't read.
    const visible: TaskDoc[] = [];
    for (const r of rows) if (await this.canSee(ctx, r)) visible.push(r);
    return visible.map(toTask);
  }

  async bulk(ctx: TenantContext, body: unknown): Promise<BulkUpdateTasksResponse> {
    const req = parse(BulkUpdateTasksRequestSchema, body);
    const out: BulkUpdateTasksResponse = { updated: [], failed: [] };
    for (const id of [...new Set(req.taskIds)]) {
      try {
        const t = await this.load(ctx, id);
        if (!(await this.canEdit(ctx, t))) throw forbidden('You can’t change this task');
        const p = req.patch;
        const change: UpdateTaskRequest = {};
        if (p.status !== undefined) change.status = p.status;
        if (p.priority !== undefined) change.priority = p.priority;
        if (p.dueAt !== undefined) change.dueAt = p.dueAt;
        if (p.boardId !== undefined) change.boardId = p.boardId;
        if (p.stackId !== undefined) change.stackId = p.stackId;
        if (p.archived !== undefined) change.archived = p.archived;
        if (p.addAssigneeId && !t.assigneeIds.includes(p.addAssigneeId))
          change.assigneeIds = [...t.assigneeIds, p.addAssigneeId];
        if (p.addLabel && !(t.labels ?? []).includes(p.addLabel))
          change.labels = [...(t.labels ?? []), p.addLabel];
        if (!Object.keys(change).length) {
          out.updated.push(toTask(t));
          continue;
        }
        out.updated.push(toTask(await this.apply(ctx, t, change)));
      } catch (e) {
        out.failed.push({ taskId: id, reason: (e as Error).message });
      }
    }
    return out;
  }

  /** A copy of the task (not its comments, time or files), placed right after it. */
  async duplicate(ctx: TenantContext, id: string): Promise<Task> {
    const t = await this.load(ctx, id);
    if (t.boardId) await this.placeOnBoard(ctx, t.boardId, t.stackId ?? null);
    const r = await this.insert(ctx.tenantId, {
      title: `${t.title} (copy)`.slice(0, 200),
      description: t.description,
      kind: t.kind,
      priority: t.priority,
      assigneeIds: t.assigneeIds,
      createdBy: ctx.userId,
      dueAt: t.dueAt,
      conversationId: t.conversationId,
      sourceMessageId: null,
      sourceExcerpt: t.sourceExcerpt,
      record: t.record,
      origin: 'connect',
      requestKey: null,
      boardId: t.boardId ?? null,
      stackId: t.stackId ?? null,
      position: (t.position ?? 0) + 0.5,
      labels: t.labels ?? [],
      watcherIds: t.watcherIds ?? [],
      startAt: t.startAt ?? null,
      checklist: (t.checklist ?? []).map((i) => ({ ...i, done: false })),
      dependsOn: t.dependsOn ?? [],
      estimateMinutes: t.estimateMinutes ?? null,
      timeSpentMinutes: 0,
      progress: null,
      recurrence: t.recurrence ?? null,
      reminderMinutes: t.reminderMinutes ?? null,
      remindedFor: null,
      attachments: [],
      commentCount: 0,
      archivedAt: null,
    });
    await this.activity.log(
      ctx.tenantId,
      'task',
      r.doc._id,
      ctx.userId,
      'created',
      `Copy of ${t.title}`,
    );
    await this.broadcast(ctx.tenantId, r.doc);
    return toTask(r.doc);
  }

  async logTime(ctx: TenantContext, id: string, body: unknown): Promise<Task> {
    const req = parse(LogTimeRequestSchema, body);
    const t = await this.load(ctx, id);
    if (!(await this.canEdit(ctx, t))) throw forbidden('You can’t log time on this task');
    const doc = (await this.store
      .for(ctx.tenantId)
      .tasks.findOneAndUpdate(
        { _id: id },
        { $inc: { timeSpentMinutes: req.minutes }, $set: { updatedAt: new Date() } },
        { returnDocument: 'after' },
      ))!;
    await this.activity.log(
      ctx.tenantId,
      'task',
      id,
      ctx.userId,
      'time_logged',
      req.note,
      req.minutes,
      req.at ? new Date(req.at) : new Date(),
    );
    await this.broadcast(ctx.tenantId, doc);
    return toTask(doc);
  }

  async createUpload(ctx: TenantContext, id: string, body: unknown) {
    const req = parse(CreateWorkUploadRequestSchema, body);
    const t = await this.load(ctx, id);
    if (!(await this.canEdit(ctx, t))) throw forbidden('You can’t add files to this task');
    if ((t.attachments ?? []).length >= 50)
      throw new AppError('VALIDATION_FAILED', 'A task can hold up to 50 files');
    return this.attachments.createScopedUpload(ctx, `task:${id}`, req);
  }

  async addAttachment(ctx: TenantContext, id: string, body: unknown): Promise<Task> {
    const { attachmentId } = parse(AddWorkAttachmentRequestSchema, body);
    const t = await this.load(ctx, id);
    if (!(await this.canEdit(ctx, t))) throw forbidden('You can’t add files to this task');
    if ((t.attachments ?? []).some((a) => a.attachmentId === attachmentId))
      return this.withUrls(ctx.tenantId, t);
    const a = await this.db.for(ctx.tenantId).attachments.findOne({ _id: attachmentId });
    if (!a || a.conversationId !== `task:${id}` || a.uploaderId !== ctx.userId)
      throw notFound('Upload');
    if (a.status !== 'ready') throw new AppError('CONFLICT', 'Finish the upload first');
    const entry: WorkAttachmentDoc = {
      attachmentId,
      fileName: a.fileName,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      uploaderId: ctx.userId,
      addedAt: new Date(),
    };
    const doc = (await this.store
      .for(ctx.tenantId)
      .tasks.findOneAndUpdate(
        { _id: id },
        { $push: { attachments: entry }, $set: { updatedAt: new Date() } },
        { returnDocument: 'after' },
      ))!;
    await this.activity.log(ctx.tenantId, 'task', id, ctx.userId, 'attachment_added', a.fileName);
    await this.broadcast(ctx.tenantId, doc);
    return this.withUrls(ctx.tenantId, doc);
  }

  async removeAttachment(ctx: TenantContext, id: string, attachmentId: string): Promise<Task> {
    const t = await this.load(ctx, id);
    if (!(await this.canEdit(ctx, t))) throw forbidden('You can’t remove files from this task');
    const a = (t.attachments ?? []).find((x) => x.attachmentId === attachmentId);
    if (!a) throw notFound('File');
    const doc = (await this.store
      .for(ctx.tenantId)
      .tasks.findOneAndUpdate(
        { _id: id },
        { $pull: { attachments: { attachmentId } }, $set: { updatedAt: new Date() } },
        { returnDocument: 'after' },
      ))!;
    await this.activity.log(ctx.tenantId, 'task', id, ctx.userId, 'attachment_removed', a.fileName);
    await this.broadcast(ctx.tenantId, doc);
    return this.withUrls(ctx.tenantId, doc);
  }

  async activityOf(ctx: TenantContext, id: string) {
    await this.load(ctx, id);
    return this.activity.activity(ctx.tenantId, 'task', id);
  }
  async commentsOf(ctx: TenantContext, id: string) {
    await this.load(ctx, id);
    return this.activity.comments(ctx.tenantId, 'task', id);
  }
  async addComment(ctx: TenantContext, id: string, body: unknown) {
    const t = await this.load(ctx, id);
    const c = await this.activity.addComment(ctx, this.audience(ctx.tenantId, t), body);
    const fresh = await this.store.for(ctx.tenantId).tasks.findOne({ _id: id });
    if (fresh) await this.broadcast(ctx.tenantId, fresh);
    return c;
  }
  async editComment(ctx: TenantContext, id: string, commentId: string, body: unknown) {
    const t = await this.load(ctx, id);
    return this.activity.editComment(ctx, this.audience(ctx.tenantId, t), commentId, body);
  }
  async deleteComment(ctx: TenantContext, id: string, commentId: string) {
    const t = await this.load(ctx, id);
    const c = await this.activity.deleteComment(
      ctx,
      this.audience(ctx.tenantId, t),
      commentId,
      this.isAdmin(ctx) || t.createdBy === ctx.userId,
    );
    const fresh = await this.store.for(ctx.tenantId).tasks.findOne({ _id: id });
    if (fresh) await this.broadcast(ctx.tenantId, fresh);
    return c;
  }

  /** Due reminders: called by the reminder sweep for one claimed task. */
  async sendDueReminder(tenantId: string, t: TaskDoc) {
    const people = t.assigneeIds.length ? t.assigneeIds : [t.createdBy];
    const when = t.dueAt!;
    const mins = Math.round((when.getTime() - Date.now()) / 60_000);
    const text =
      mins <= 0
        ? 'is due now'
        : mins < 120
          ? `is due in ${mins} min`
          : mins < 48 * 60
            ? `is due in ${Math.round(mins / 60)} h`
            : `is due in ${Math.round(mins / 1440)} days`;
    await this.notifications.notifyWork(tenantId, {
      userIds: people,
      actorId: t.createdBy,
      kind: 'reminder',
      taskId: t._id,
      headline: '· a task of yours is due',
      pushTitle: `Reminder: “${t.title}” ${text}`,
      preview: `“${t.title}” ${text}`,
    });
  }

  isActive(t: Pick<TaskDoc, 'status'>) {
    return ACTIVE.has(t.status);
  }
}

/** True when `next` differs from `prev` only by adding or removing `me`. */
function sameExceptMe(prev: string[], next: string[], me: string) {
  const a = new Set(prev.filter((u) => u !== me));
  const b = new Set(next.filter((u) => u !== me));
  return a.size === b.size && [...a].every((u) => b.has(u));
}
