import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  CreateProjectRequestSchema,
  SetProjectMemberRequestSchema,
  UpdateProjectRequestSchema,
  tenantCan,
  type Project,
  type ProjectRole,
  type RecordRef,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { WorkStore } from '../integrations/collections.js';
import type { ProjectDoc } from '../integrations/docs.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { AuditService } from '../audit/audit.service.js';
import { TenantDb } from '../database/tenant-db.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { WorkCardsService } from './work-cards.service.js';

type MemberRow = { userId: string; role: ProjectRole };

const PROJECT_STATUSES = ['active', 'on_hold', 'at_risk', 'completed', 'cancelled'] as const;
const STATUS_WORD: Record<ProjectDoc['status'], string> = {
  active: 'active',
  on_hold: 'on hold',
  at_risk: 'at risk',
  completed: 'completed',
  cancelled: 'cancelled',
};
const ROLE_WORD: Record<ProjectRole, string> = {
  admin: 'an admin',
  member: 'a member',
  guest: 'a guest (reads only)',
};
const asStatus = (v: unknown): ProjectDoc['status'] | null =>
  typeof v === 'string' && (PROJECT_STATUSES as readonly string[]).includes(v)
    ? (v as ProjectDoc['status'])
    : null;
const asDate = (v: unknown): Date | null => {
  if (typeof v !== 'string') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Projects: Samptrek projects (kept current by project.* and milestone.* events) and projects
 * made in Connect. Each has a project channel; tasks and approvals in it count toward it.
 */
@Injectable()
export class ProjectsService {
  private readonly log = new Logger('Projects');

  constructor(
    private readonly store: WorkStore,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly db: TenantDb,
    private readonly workCards: WorkCardsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** People put on a project: a card in your chat with each of them, and their notification. */
  private async giveTo(ctx: TenantContext, p: ProjectDoc, userIds: string[], role: ProjectRole) {
    await this.workCards.give(ctx, {
      userIds,
      kind: 'work_shared',
      headline: 'added you to a project',
      preview: p.name,
      card: {
        kind: 'project',
        id: p._id,
        title: p.name,
        status: p.status,
        summary: `Project · you are ${ROLE_WORD[role]}`,
        action: 'added you to a project',
      },
      text: `Project: ${p.name}`,
      refs: { projectId: p._id },
    });
  }

  /** News about a project. Someone taken off it gets no link: they can't open it anymore. */
  private async tell(
    ctx: TenantContext,
    p: ProjectDoc,
    input: { userIds: string[]; headline: string; link?: boolean },
  ) {
    await this.notifications
      .notifyWork(ctx.tenantId, {
        userIds: input.userIds,
        actorId: ctx.userId,
        kind: 'work_update',
        headline: input.headline,
        preview: p.name,
        ...(input.link === false ? {} : { projectId: p._id }),
      })
      .catch((e) => this.log.warn(`project notify: ${String(e)}`));
  }

  /** Project roles from the project channel's members (owner = admin, read-only = guest). */
  private async membersOf(tenantId: string, conversationIds: string[]) {
    const rows = conversationIds.length
      ? await this.db
          .for(tenantId)
          .conversation_members.find(
            { conversationId: { $in: conversationIds } },
            { projection: { conversationId: 1, userId: 1, role: 1, readOnly: 1 } },
          )
          .toArray()
      : [];
    const by = new Map<string, MemberRow[]>();
    for (const r of rows) {
      const role: ProjectRole = r.role === 'owner' ? 'admin' : r.readOnly ? 'guest' : 'member';
      by.set(r.conversationId, [...(by.get(r.conversationId) ?? []), { userId: r.userId, role }]);
    }
    return by;
  }

  private canManage(ctx: TenantContext, p: ProjectDoc, members: MemberRow[]) {
    return (
      tenantCan(ctx, 'work.manage') ||
      p.ownerIds.includes(ctx.userId) ||
      members.some((m) => m.userId === ctx.userId && m.role === 'admin')
    );
  }

  private async counts(tenantId: string, conversationIds: string[]) {
    const w = this.store.for(tenantId);
    const now = new Date();
    const [tasks, approvals] = await Promise.all([
      w.tasks
        .aggregate<{ _id: string; open: number; overdue: number }>([
          {
            $match: {
              conversationId: { $in: conversationIds },
              status: { $in: ['open', 'in_progress', 'blocked'] },
            },
          },
          {
            $group: {
              _id: '$conversationId',
              open: { $sum: 1 },
              overdue: {
                $sum: {
                  $cond: [{ $and: [{ $ne: ['$dueAt', null] }, { $lt: ['$dueAt', now] }] }, 1, 0],
                },
              },
            },
          },
        ])
        .toArray(),
      w.approvals
        .aggregate<{ _id: string; n: number }>([
          { $match: { conversationId: { $in: conversationIds }, status: 'pending' } },
          { $group: { _id: '$conversationId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    return {
      tasks: new Map(tasks.map((t) => [t._id, t])),
      approvals: new Map(approvals.map((a) => [a._id, a.n])),
    };
  }

  private toDto(
    p: ProjectDoc,
    c: Awaited<ReturnType<ProjectsService['counts']>>,
    ctx?: TenantContext,
    members: MemberRow[] = [],
  ): Project {
    const t = p.conversationId ? c.tasks.get(p.conversationId) : undefined;
    const mine = ctx ? members.find((m) => m.userId === ctx.userId) : undefined;
    return {
      members,
      myRole: mine?.role ?? null,
      canManage: ctx ? p.source === 'connect' && this.canManage(ctx, p, members) : false,
      projectId: p._id,
      name: p.name,
      description: p.description,
      status: p.status,
      source: p.source,
      externalId: p.externalId,
      url: p.url,
      conversationId: p.conversationId,
      ownerIds: p.ownerIds,
      dueAt: p.dueAt?.toISOString() ?? null,
      milestones: p.milestones.map((m) => ({ ...m, dueAt: m.dueAt?.toISOString() ?? null })),
      openTasks: t?.open ?? 0,
      overdueTasks: t?.overdue ?? 0,
      pendingApprovals: (p.conversationId && c.approvals.get(p.conversationId)) || 0,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  /** Projects whose channel the caller can read. */
  async list(ctx: TenantContext): Promise<Project[]> {
    const readable = new Set(
      (await this.conversations.listReadable(ctx)).map((c) => c.conversationId),
    );
    const rows = await this.store
      .for(ctx.tenantId)
      .projects.find({}, { sort: { updatedAt: -1 }, limit: 500 })
      .toArray();
    // Members see their projects; admins (work.manage) see every project, to manage people.
    const admin = tenantCan(ctx, 'work.manage');
    const visible = rows.filter(
      (p) => p.conversationId && (readable.has(p.conversationId) || admin),
    );
    const ids = visible.map((p) => p.conversationId!);
    const [c, members] = await Promise.all([
      this.counts(ctx.tenantId, ids),
      this.membersOf(ctx.tenantId, ids),
    ]);
    return visible.map((p) => this.toDto(p, c, ctx, members.get(p.conversationId!) ?? []));
  }

  async get(ctx: TenantContext, id: string): Promise<Project> {
    const p = await this.store.for(ctx.tenantId).projects.findOne({ _id: id });
    if (!p || !p.conversationId) throw notFound('Project');
    if (!tenantCan(ctx, 'work.manage'))
      await this.conversations.authorize(ctx, p.conversationId, 'conversation.read');
    return this.dto(ctx, p);
  }

  private async dto(ctx: TenantContext, p: ProjectDoc): Promise<Project> {
    const [c, members] = await Promise.all([
      this.counts(ctx.tenantId, [p.conversationId!]),
      this.membersOf(ctx.tenantId, [p.conversationId!]),
    ]);
    return this.toDto(p, c, ctx, members.get(p.conversationId!) ?? []);
  }

  /**
   * Adds someone to a project or changes their role (issue #144). Project admins and people
   * with `work.manage`. Admin = channel owner and project owner; member = channel member;
   * guest = reads the channel but can't post. A project always keeps at least one admin.
   */
  async setMember(ctx: TenantContext, id: string, userId: string, body: unknown) {
    const { role } = parse(SetProjectMemberRequestSchema, body);
    const { p, members } = await this.manageable(ctx, id);
    const t = this.db.for(ctx.tenantId);
    const user = await t.users.findOne(
      { _id: userId, status: 'active' },
      { projection: { _id: 1 } },
    );
    if (!user) throw new AppError('VALIDATION_FAILED', 'That person isn’t in this organization');
    const before = members.find((m) => m.userId === userId);
    if (
      before?.role === 'admin' &&
      role !== 'admin' &&
      !members.some((m) => m.userId !== userId && m.role === 'admin')
    )
      throw new AppError('VALIDATION_FAILED', 'Make someone else a project admin first');
    await t.conversation_members.updateOne(
      { conversationId: p.conversationId!, userId },
      {
        $set: { role: role === 'admin' ? 'owner' : 'member', readOnly: role === 'guest' },
        $setOnInsert: { conversationId: p.conversationId!, userId, joinedAt: new Date() } as never,
      },
      { upsert: true },
    );
    const ownerIds =
      role === 'admin'
        ? [...new Set([...p.ownerIds, userId])]
        : p.ownerIds.filter((o) => o !== userId);
    const updated = (await this.store
      .for(ctx.tenantId)
      .projects.findOneAndUpdate(
        { _id: id },
        { $set: { ownerIds, updatedAt: new Date() } },
        { returnDocument: 'after' },
      ))!;
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: before ? 'project.member_role' : 'project.member_added',
      target: { type: 'project', id },
      metadata: { userId, role, previous: before?.role ?? null },
    });
    await this.changed(ctx, updated);
    if (!before) await this.giveTo(ctx, updated, [userId], role);
    else if (before.role !== role)
      await this.tell(ctx, updated, {
        userIds: [userId],
        headline: `made you ${ROLE_WORD[role]} of a project`,
      });
    return this.dto(ctx, updated);
  }

  /** Removes someone from a project (and its channel). Anyone may also leave on their own. */
  async removeMember(ctx: TenantContext, id: string, userId: string) {
    const self = userId === ctx.userId;
    const { p, members } = self ? await this.loaded(ctx, id) : await this.manageable(ctx, id);
    const before = members.find((m) => m.userId === userId);
    if (!before) return this.dto(ctx, p);
    if (before.role === 'admin' && !members.some((m) => m.userId !== userId && m.role === 'admin'))
      throw new AppError('VALIDATION_FAILED', 'Make someone else a project admin first');
    await this.db
      .for(ctx.tenantId)
      .conversation_members.deleteMany({ conversationId: p.conversationId!, userId });
    this.realtime.leaveConversation(ctx.tenantId, userId, p.conversationId!);
    this.realtime.toUser(ctx.tenantId, userId, 'conversation:revoked', {
      conversationId: p.conversationId!,
    });
    const updated = (await this.store
      .for(ctx.tenantId)
      .projects.findOneAndUpdate(
        { _id: id },
        { $set: { ownerIds: p.ownerIds.filter((o) => o !== userId), updatedAt: new Date() } },
        { returnDocument: 'after' },
      ))!;
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'project.member_removed',
      target: { type: 'project', id },
      metadata: { userId, role: before.role },
    });
    await this.changed(ctx, updated);
    await this.tell(
      ctx,
      updated,
      self
        ? { userIds: updated.ownerIds, headline: 'left a project' }
        : { userIds: [userId], headline: 'took you off a project', link: false },
    );
    return this.dto(ctx, updated);
  }

  private async loaded(ctx: TenantContext, id: string) {
    const p = await this.store.for(ctx.tenantId).projects.findOne({ _id: id });
    if (!p || !p.conversationId) throw notFound('Project');
    const members =
      (await this.membersOf(ctx.tenantId, [p.conversationId])).get(p.conversationId) ?? [];
    if (!members.some((m) => m.userId === ctx.userId) && !tenantCan(ctx, 'work.manage'))
      throw notFound('Project');
    return { p, members };
  }

  private async manageable(ctx: TenantContext, id: string) {
    const r = await this.loaded(ctx, id);
    if (r.p.source !== 'connect')
      throw new AppError('CONFLICT', 'This project comes from Samptrek; manage its people there');
    if (!this.canManage(ctx, r.p, r.members))
      throw forbidden('Only the project’s admins can change who is in it');
    return r;
  }

  /** Everyone sees the change at once: the project list and the channel (members, access). */
  private async changed(ctx: TenantContext, p: ProjectDoc) {
    this.realtime.toTenant(ctx.tenantId, 'project:changed', { projectId: p._id });
    const c = await this.db.for(ctx.tenantId).conversations.findOne({ _id: p.conversationId! });
    if (c)
      await this.conversations.announce(
        ctx,
        c,
        await this.conversations.memberIds(ctx.tenantId, c._id),
      );
  }

  /** Owners of a SampConnect project (or `work.manage`): name, description, status, due date. */
  async update(ctx: TenantContext, id: string, body: unknown): Promise<Project> {
    const req = parse(UpdateProjectRequestSchema, body);
    const t = this.store.for(ctx.tenantId);
    const p = await t.projects.findOne({ _id: id });
    if (!p || !p.conversationId) throw notFound('Project');
    if (!tenantCan(ctx, 'work.manage'))
      await this.conversations.authorize(ctx, p.conversationId, 'conversation.read');
    if (!p.ownerIds.includes(ctx.userId) && !tenantCan(ctx, 'work.manage'))
      throw forbidden('Only the project’s owners and admins can edit it');
    if (p.source !== 'connect')
      throw new AppError('CONFLICT', 'This project comes from Samptrek; edit it there');
    const set: Partial<ProjectDoc> = { updatedAt: new Date() };
    if (req.name !== undefined) set.name = req.name;
    if (req.description !== undefined) set.description = req.description;
    if (req.status !== undefined) set.status = req.status;
    if (req.dueAt !== undefined) set.dueAt = req.dueAt ? new Date(req.dueAt) : null;
    const updated = (await t.projects.findOneAndUpdate(
      { _id: id },
      { $set: set },
      { returnDocument: 'after' },
    ))!;
    // The project channel carries the same name (best effort: a channel-name rule may differ).
    if (req.name !== undefined && req.name !== p.name)
      await this.conversations
        .rename({ ...ctx, role: 'owner' }, p.conversationId, { name: req.name })
        .catch(() => undefined);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'project.edited',
      target: { type: 'project', id },
      metadata: { fields: Object.keys(set).filter((k) => k !== 'updatedAt') },
    });
    this.realtime.toTenant(ctx.tenantId, 'project:changed', { projectId: id });
    const news = [
      ...(updated.status !== p.status ? [`marked a project ${STATUS_WORD[updated.status]}`] : []),
      ...(updated.dueAt?.getTime() !== p.dueAt?.getTime()
        ? [updated.dueAt ? 'changed when a project is due' : 'took the due date off a project']
        : []),
    ];
    if (news.length) {
      const members = await this.conversations.memberIds(ctx.tenantId, p.conversationId);
      for (const headline of news) await this.tell(ctx, updated, { userIds: members, headline });
    }
    return this.dto(ctx, updated);
  }

  async create(ctx: TenantContext, body: unknown): Promise<Project> {
    const req = parse(CreateProjectRequestSchema, body);
    const c = await this.conversations.createProjectChannel(ctx, {
      // Only the people added to a project see it (issue #144), so its channel is private.
      kind: 'channel_private',
      name: req.name,
      topic: req.description ? req.description.slice(0, 250) : `Project: ${req.name}`,
      memberIds: req.memberIds,
    });
    const now = new Date();
    const p = await this.store.for(ctx.tenantId).projects.insertOne({
      name: req.name,
      description: req.description,
      status: 'active',
      source: 'connect',
      externalId: null,
      url: null,
      conversationId: c.conversationId,
      ownerIds: [ctx.userId],
      dueAt: req.dueAt ? new Date(req.dueAt) : null,
      milestones: [],
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
    });
    this.realtime.toTenant(ctx.tenantId, 'project:changed', { projectId: p._id });
    await this.giveTo(ctx, p, req.memberIds, 'member');
    return this.dto(ctx, p);
  }

  /** project.created / project.updated from Samptrek. */
  async upsertFromSamptrek(
    tenantId: string,
    record: RecordRef,
    data: Record<string, unknown>,
    conversationId: string | null,
    ownerIds: string[],
    botId: string,
  ) {
    const now = new Date();
    const set: Partial<ProjectDoc> = { name: record.title.slice(0, 80), updatedAt: now };
    if (record.url) set.url = record.url;
    if (conversationId) set.conversationId = conversationId;
    const status = asStatus(data.status);
    if (status) set.status = status;
    if ('dueAt' in data) set.dueAt = asDate(data.dueAt);
    if (typeof data.description === 'string') set.description = data.description.slice(0, 2000);
    try {
      await this.store.for(tenantId).projects.updateOne(
        { source: 'samptrek', externalId: record.id },
        {
          $set: set,
          $addToSet: { ownerIds: { $each: ownerIds } },
          $setOnInsert: {
            source: 'samptrek',
            externalId: record.id,
            ...(status ? {} : { status: 'active' }),
            ...('description' in set ? {} : { description: '' }),
            ...('dueAt' in set ? {} : { dueAt: null }),
            ...(record.url ? {} : { url: null }),
            ...(conversationId ? {} : { conversationId: null }),
            milestones: [],
            createdBy: botId,
            createdAt: now,
          } as never,
        },
        { upsert: true },
      );
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
    }
    const saved = await this.store
      .for(tenantId)
      .projects.findOne({ source: 'samptrek', externalId: record.id }, { projection: { _id: 1 } });
    if (saved) this.realtime.toTenant(tenantId, 'project:changed', { projectId: saved._id });
  }

  /** milestone.* from Samptrek: keeps the project's milestone list current. */
  async milestone(
    tenantId: string,
    parent: RecordRef | undefined,
    record: RecordRef,
    eventType: string,
    data: Record<string, unknown>,
    conversationId: string | null,
    botId: string,
  ) {
    if (!parent)
      throw new AppError('VALIDATION_FAILED', 'Milestone events need `parent` (the project)');
    await this.upsertFromSamptrek(tenantId, parent, {}, conversationId, [], botId);
    const w = this.store.for(tenantId);
    const p = await w.projects.findOne({ source: 'samptrek', externalId: parent.id });
    if (!p) return;
    const status: ProjectDoc['milestones'][number]['status'] =
      eventType === 'milestone.reached'
        ? 'reached'
        : data.status === 'missed'
          ? 'missed'
          : eventType === 'milestone.due'
            ? 'due'
            : 'upcoming';
    const ms = p.milestones.filter((m) => m.milestoneId !== record.id);
    const prev = p.milestones.find((m) => m.milestoneId === record.id);
    ms.push({
      milestoneId: record.id,
      title: record.title.slice(0, 160),
      dueAt: asDate(data.dueAt) ?? prev?.dueAt ?? null,
      status,
    });
    ms.sort((a, b) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity));
    await w.projects.updateOne(
      { _id: p._id },
      { $set: { milestones: ms.slice(-50), updatedAt: new Date() } },
    );
    this.realtime.toTenant(tenantId, 'project:changed', { projectId: p._id });
  }
}
