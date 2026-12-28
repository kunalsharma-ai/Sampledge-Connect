import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  BOARD_TEMPLATES,
  CreateBoardRequestSchema,
  SetBoardMemberRequestSchema,
  UpdateBoardRequestSchema,
  tenantCan,
  type Board,
  type BoardRole,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { AuditService } from '../audit/audit.service.js';
import { WorkStore } from '../integrations/collections.js';
import type { BoardDoc } from '../integrations/docs.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { WorkCardsService } from './work-cards.service.js';

const ACTIVE = ['open', 'in_progress', 'review', 'blocked'];
const ROLE_CAN: Record<BoardRole, string> = {
  admin: 'you can manage it',
  editor: 'you can edit it',
  viewer: 'you can view it',
};
const slugId = (name: string, taken: Set<string>) => {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30) || 'list';
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  taken.add(id);
  return id;
};

/**
 * Boards (Kanban "decks", docs/work.md): a shared space with its own lists and labels. Board
 * members see every task on it; admins manage the board and its people, editors work on
 * cards, viewers read. People with `work.manage` see every board.
 */
@Injectable()
export class BoardsService {
  private readonly log = new Logger('Boards');

  constructor(
    private readonly db: TenantDb,
    private readonly store: WorkStore,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly workCards: WorkCardsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** People put on a board: a card in your chat with each of them, and their notification. */
  private async giveTo(ctx: TenantContext, b: BoardDoc, userIds: string[], role: BoardRole) {
    await this.workCards.give(ctx, {
      userIds,
      kind: 'work_shared',
      headline: 'added you to a board',
      preview: b.name,
      card: {
        kind: 'board',
        id: b._id,
        title: b.name,
        status: 'active',
        summary: `Board · ${ROLE_CAN[role]}`,
        action: 'added you to a board',
      },
      text: `Board: ${b.name}`,
      refs: { boardId: b._id },
    });
  }

  /** News about a board. Someone taken off it gets no link: they can't open it anymore. */
  private async tell(
    ctx: TenantContext,
    b: BoardDoc,
    input: { userIds: string[]; headline: string; link?: boolean },
  ) {
    await this.notifications
      .notifyWork(ctx.tenantId, {
        userIds: input.userIds,
        actorId: ctx.userId,
        kind: 'work_update',
        headline: input.headline,
        preview: b.name,
        ...(input.link === false ? {} : { boardId: b._id }),
      })
      .catch((e) => this.log.warn(`board notify: ${String(e)}`));
  }

  roleOf(b: BoardDoc, userId: string): BoardRole | null {
    return b.members.find((m) => m.userId === userId)?.role ?? null;
  }

  /** The board, if the person may see it (member, or work manager). */
  async visible(ctx: TenantContext, boardId: string): Promise<BoardDoc | null> {
    const b = await this.store.for(ctx.tenantId).work_boards.findOne({ _id: boardId });
    if (!b) return null;
    if (this.roleOf(b, ctx.userId) || tenantCan(ctx, 'work.manage')) return b;
    return null;
  }

  async load(ctx: TenantContext, boardId: string): Promise<BoardDoc> {
    const b = await this.visible(ctx, boardId);
    if (!b) throw notFound('Board');
    return b;
  }

  /** May add, move and edit cards on this board. */
  canEdit(ctx: TenantContext, b: BoardDoc) {
    const r = this.roleOf(b, ctx.userId);
    return r === 'admin' || r === 'editor' || tenantCan(ctx, 'work.manage');
  }
  canManage(ctx: TenantContext, b: BoardDoc) {
    return this.roleOf(b, ctx.userId) === 'admin' || tenantCan(ctx, 'work.manage');
  }

  private async counts(tenantId: string, ids: string[]) {
    const out = new Map<string, { open: number; done: number; overdue: number }>();
    if (!ids.length) return out;
    const rows = await this.store
      .for(tenantId)
      .tasks.aggregate<{ _id: string; open: number; done: number; overdue: number }>([
        { $match: { boardId: { $in: ids }, archivedAt: { $in: [null, undefined] } } },
        {
          $group: {
            _id: '$boardId',
            open: { $sum: { $cond: [{ $in: ['$status', ACTIVE] }, 1, 0] } },
            done: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } },
            overdue: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $in: ['$status', ACTIVE] },
                      { $ne: ['$dueAt', null] },
                      { $lt: ['$dueAt', new Date()] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray();
    for (const r of rows) out.set(r._id, r);
    return out;
  }

  toBoard(b: BoardDoc, me: string, c?: { open: number; done: number; overdue: number }): Board {
    return {
      boardId: b._id,
      name: b.name,
      description: b.description,
      color: b.color,
      emoji: b.emoji,
      createdBy: b.createdBy,
      members: b.members,
      stacks: b.stacks,
      labels: b.labels,
      myRole: this.roleOf(b, me),
      openTasks: c?.open ?? 0,
      doneTasks: c?.done ?? 0,
      overdueTasks: c?.overdue ?? 0,
      archivedAt: b.archivedAt?.toISOString() ?? null,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    };
  }

  private async dto(tenantId: string, b: BoardDoc, me: string) {
    const c = await this.counts(tenantId, [b._id]);
    return this.toBoard(b, me, c.get(b._id));
  }

  private async broadcast(tenantId: string, b: BoardDoc, alsoRemoved: string[] = []) {
    const c = (await this.counts(tenantId, [b._id])).get(b._id);
    for (const m of b.members)
      this.realtime.toUser(tenantId, m.userId, 'board:upsert', this.toBoard(b, m.userId, c));
    for (const u of alsoRemoved)
      this.realtime.toUser(tenantId, u, 'board:removed', { boardId: b._id });
  }

  async list(ctx: TenantContext, includeArchived: boolean): Promise<Board[]> {
    const filter: Record<string, unknown> = tenantCan(ctx, 'work.manage')
      ? {}
      : { memberIds: ctx.userId };
    if (!includeArchived) filter.archivedAt = null;
    const rows = await this.store
      .for(ctx.tenantId)
      .work_boards.find(filter, { sort: { updatedAt: -1 }, limit: 300 })
      .toArray();
    const c = await this.counts(
      ctx.tenantId,
      rows.map((r) => r._id),
    );
    return rows.map((b) => this.toBoard(b, ctx.userId, c.get(b._id)));
  }

  async get(ctx: TenantContext, id: string): Promise<Board> {
    return this.dto(ctx.tenantId, await this.load(ctx, id), ctx.userId);
  }

  private async checkPeople(tenantId: string, ids: string[]) {
    const unique = [...new Set(ids)];
    if (!unique.length) return unique;
    const n = await this.db
      .for(tenantId)
      .users.countDocuments({ _id: { $in: unique }, status: 'active' });
    if (n !== unique.length)
      throw new AppError('VALIDATION_FAILED', 'One or more people do not exist');
    return unique;
  }

  async create(ctx: TenantContext, body: unknown): Promise<Board> {
    const req = parse(CreateBoardRequestSchema, body);
    const w = this.store.for(ctx.tenantId);
    const requestKey = req.clientRequestId ? `client:${ctx.userId}:${req.clientRequestId}` : null;
    if (requestKey) {
      const prior = await w.work_boards.findOne({ requestKey });
      if (prior) return this.dto(ctx.tenantId, prior, ctx.userId);
    }
    const others = (await this.checkPeople(ctx.tenantId, req.memberIds)).filter(
      (u) => u !== ctx.userId,
    );
    const taken = new Set<string>();
    const stacks = BOARD_TEMPLATES[req.template].map((s) => ({
      stackId: slugId(s.name, taken),
      name: s.name,
      status: s.status,
    }));
    const members = [
      { userId: ctx.userId, role: 'admin' as const },
      ...others.map((u) => ({ userId: u, role: 'editor' as const })),
    ];
    const now = new Date();
    let doc: BoardDoc;
    try {
      doc = await w.work_boards.insertOne({
        name: req.name,
        description: req.description,
        color: req.color,
        emoji: req.emoji,
        createdBy: ctx.userId,
        members,
        memberIds: members.map((m) => m.userId),
        stacks,
        labels: [
          { name: 'Important', color: 'rose' },
          { name: 'Client', color: 'sky' },
          { name: 'Idea', color: 'violet' },
          { name: 'Finance', color: 'amber' },
        ],
        requestKey,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000 && requestKey) {
        const prior = await w.work_boards.findOne({ requestKey });
        if (prior) return this.dto(ctx.tenantId, prior, ctx.userId);
      }
      throw e;
    }
    await this.broadcast(ctx.tenantId, doc);
    await this.giveTo(ctx, doc, others, 'editor');
    return this.dto(ctx.tenantId, doc, ctx.userId);
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<Board> {
    const req = parse(UpdateBoardRequestSchema, body);
    const b = await this.load(ctx, id);
    if (!this.canManage(ctx, b)) throw forbidden('Only board admins can change the board');
    const w = this.store.for(ctx.tenantId);
    const set: Partial<BoardDoc> = { updatedAt: new Date() };
    if (req.name !== undefined) set.name = req.name;
    if (req.description !== undefined) set.description = req.description;
    if (req.color !== undefined) set.color = req.color;
    if (req.emoji !== undefined) set.emoji = req.emoji;
    if (req.labels !== undefined) {
      const seen = new Set<string>();
      set.labels = req.labels.filter((l) => {
        const k = l.name.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }
    if (req.stacks !== undefined) {
      const ids = new Set<string>();
      for (const s of req.stacks) {
        if (ids.has(s.stackId)) throw new AppError('VALIDATION_FAILED', 'Duplicate list id');
        ids.add(s.stackId);
      }
      const removed = b.stacks.filter((s) => !ids.has(s.stackId)).map((s) => s.stackId);
      if (removed.length) {
        const left = await w.tasks.countDocuments({
          boardId: id,
          stackId: { $in: removed },
          archivedAt: { $in: [null, undefined] },
        });
        if (left)
          throw new AppError(
            'CONFLICT',
            'Move or archive the cards in a list before deleting the list',
          );
      }
      set.stacks = req.stacks;
    }
    if (req.archived !== undefined) set.archivedAt = req.archived ? new Date() : null;
    const doc = (await w.work_boards.findOneAndUpdate(
      { _id: id },
      { $set: set },
      { returnDocument: 'after' },
    ))!;
    await this.broadcast(ctx.tenantId, doc);
    if (!!doc.archivedAt !== !!b.archivedAt)
      await this.tell(ctx, doc, {
        userIds: doc.memberIds,
        headline: doc.archivedAt ? 'archived a board' : 'brought a board back',
      });
    return this.dto(ctx.tenantId, doc, ctx.userId);
  }

  async setMember(ctx: TenantContext, id: string, userId: string, body: unknown) {
    const { role } = parse(SetBoardMemberRequestSchema, body);
    const b = await this.load(ctx, id);
    if (!this.canManage(ctx, b)) throw forbidden('Only board admins can manage people');
    await this.checkPeople(ctx.tenantId, [userId]);
    const members = b.members.filter((m) => m.userId !== userId).concat({ userId, role });
    if (!members.some((m) => m.role === 'admin'))
      throw new AppError('CONFLICT', 'A board needs at least one admin');
    const doc = (await this.store
      .for(ctx.tenantId)
      .work_boards.findOneAndUpdate(
        { _id: id },
        { $set: { members, memberIds: members.map((m) => m.userId), updatedAt: new Date() } },
        { returnDocument: 'after' },
      ))!;
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'board.member_set',
      target: { type: 'board', id },
      metadata: { userId, role },
    });
    await this.broadcast(ctx.tenantId, doc);
    const had = this.roleOf(b, userId);
    if (!had) await this.giveTo(ctx, doc, [userId], role);
    else if (had !== role)
      await this.tell(ctx, doc, {
        userIds: [userId],
        headline: `changed your access to a board: ${ROLE_CAN[role]}`,
      });
    return this.dto(ctx.tenantId, doc, ctx.userId);
  }

  async removeMember(ctx: TenantContext, id: string, userId: string) {
    const b = await this.load(ctx, id);
    const self = userId === ctx.userId;
    if (!self && !this.canManage(ctx, b)) throw forbidden('Only board admins can manage people');
    const members = b.members.filter((m) => m.userId !== userId);
    if (!members.some((m) => m.role === 'admin'))
      throw new AppError('CONFLICT', 'A board needs at least one admin');
    const doc = (await this.store
      .for(ctx.tenantId)
      .work_boards.findOneAndUpdate(
        { _id: id },
        { $set: { members, memberIds: members.map((m) => m.userId), updatedAt: new Date() } },
        { returnDocument: 'after' },
      ))!;
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'board.member_removed',
      target: { type: 'board', id },
      metadata: { userId },
    });
    await this.broadcast(ctx.tenantId, doc, [userId]);
    await this.tell(
      ctx,
      doc,
      self
        ? {
            userIds: doc.members.filter((m) => m.role === 'admin').map((m) => m.userId),
            headline: 'left a board',
          }
        : { userIds: [userId], headline: 'took you off a board', link: false },
    );
    return this.dto(ctx.tenantId, doc, ctx.userId);
  }

  /** Board admins delete a board only once it has no cards left (archive it otherwise). */
  async remove(ctx: TenantContext, id: string) {
    const b = await this.load(ctx, id);
    if (!this.canManage(ctx, b)) throw forbidden('Only board admins can delete the board');
    const w = this.store.for(ctx.tenantId);
    if (await w.tasks.countDocuments({ boardId: id }))
      throw new AppError('CONFLICT', 'Archive the board instead: it still has cards');
    await w.work_boards.deleteMany({ _id: id });
    for (const m of b.members)
      this.realtime.toUser(ctx.tenantId, m.userId, 'board:removed', { boardId: id });
    return { ok: true };
  }
}
