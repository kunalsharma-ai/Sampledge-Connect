import { archivedOrgIds } from '../platform/archived-orgs.js';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  DELETABLE_FOR_EVERYONE_KINDS,
  DELETED_CONVERSATION_RESTORE_DAYS,
  DeleteChatsRequestSchema,
  DeleteForEveryoneRequestSchema,
  PurgeConversationsRequestSchema,
  conversationCan,
  type Conversation,
  type DeleteChatsResult,
  type DeletePersonChatsResult,
  type DeleteForEveryonePreview,
  type DeletedConversationList,
  type PurgeConversationsResult,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import type { ConversationDoc, DeletedConversationDoc } from '../database/documents.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { LegalHoldsService } from '../compliance/holds.service.js';
import { StorageService } from '../storage/storage.service.js';
import { MessageLifecycleService } from '../messages/message-lifecycle.service.js';
import { runJob } from '../health/jobs.js';
import { WorkStore } from '../integrations/collections.js';
import { ConversationsService } from './conversations.service.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;

const isAdmin = (ctx: TenantContext) => ctx.role === 'owner' || ctx.role === 'admin';

/**
 * Delete controls for conversations (docs/delete-controls.md):
 * - Delete for everyone: a group or channel disappears for every member at once. Its member
 *   list waits in deleted_conversations for DELETED_CONVERSATION_RESTORE_DAYS so the workspace
 *   owner/admins (or whoever deleted it) can restore it.
 * - Permanently delete: erases the conversation, its messages and files now. The hourly sweep
 *   does the same when the restore period ends. A legal hold keeps it until released.
 * - Delete several chats for me (Chat management → Select).
 */
@Injectable()
export class ConversationDeleteService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('ConversationDelete');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly lifecycle: MessageLifecycleService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    private readonly holds: LegalHoldsService,
    private readonly storage: StorageService,
    private readonly work: WorkStore,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(
      () => void runJob('conversations.purgeDeleted', () => this.purgeDue()),
      HOUR,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async held(tenantId: string, conversationId: string): Promise<boolean> {
    const scopes = await this.holds.activeScopes(tenantId).catch(() => []);
    return scopes.some((s) => s.all || s.conversationIds.has(conversationId));
  }

  private async counts(tenantId: string, conversationId: string) {
    const t = this.db.for(tenantId);
    const [members, messages, files] = await Promise.all([
      t.conversation_members.countDocuments({ conversationId }),
      t.messages.countDocuments({ conversationId }),
      t.attachments.countDocuments({ conversationId, deletedAt: null }),
    ]);
    return { members, messages, files };
  }

  /** POST /v1/conversations/:id/delete-for-everyone ({ dryRun } answers the counts only). */
  async deleteForEveryone(
    ctx: TenantContext,
    conversationId: string,
    body: unknown,
  ): Promise<DeleteForEveryonePreview> {
    const req = parse(DeleteForEveryoneRequestSchema, body ?? {});
    const { conversation: c, access } = await this.conversations.authorize(
      ctx,
      conversationId,
      'conversation.read',
    );
    if (!DELETABLE_FOR_EVERYONE_KINDS.includes(c.kind))
      throw new AppError(
        'VALIDATION_FAILED',
        'Direct messages and your Personal Space can only be deleted for you',
      );
    if (c.gameId) throw new AppError('VALIDATION_FAILED', 'Game chat rooms can’t be deleted');
    if (c.communityRole === 'announcements')
      throw new AppError(
        'VALIDATION_FAILED',
        'This is the community’s announcements channel. Delete the community instead.',
      );
    if (!conversationCan(access, 'conversation.delete'))
      throw forbidden('Only the group’s owner or a workspace admin can delete it for everyone');
    const project = await this.work
      .for(ctx.tenantId)
      .projects.findOne({ conversationId }, { projection: { _id: 1 } });
    if (project)
      throw new AppError(
        'VALIDATION_FAILED',
        'This is a project’s chat. Delete the project in Projects instead.',
      );
    const counts = await this.counts(ctx.tenantId, conversationId);
    const preview: DeleteForEveryonePreview = {
      conversationId,
      kind: c.kind,
      name: c.name,
      ...counts,
      held: await this.held(ctx.tenantId, conversationId),
      restoreDays: DELETED_CONVERSATION_RESTORE_DAYS,
    };
    if (req.dryRun) return preview;

    await this.softDelete(ctx.tenantId, ctx.userId, c, counts.messages);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.deleted_for_everyone',
      target: { type: 'conversation', id: conversationId },
      metadata: { name: c.name, kind: c.kind, ...counts, held: preview.held },
    });
    return preview;
  }

  /**
   * Takes a conversation away from every member and keeps its member list in
   * deleted_conversations for the restore period. A DM also gives up its pair key (kept in
   * deletedDmKey) so the two people can start a new chat straight away.
   */
  private async softDelete(
    tenantId: string,
    by: string,
    c: ConversationDoc,
    messages: number,
    name: string | null = c.name,
  ) {
    const t = this.db.for(tenantId);
    const conversationId = c._id;
    const now = new Date();
    const members = await t.conversation_members.find({ conversationId }).toArray();
    await t.deleted_conversations.updateOne(
      { conversationId },
      {
        $set: {
          kind: c.kind,
          name,
          deletedBy: by,
          deletedAt: now,
          purgeAfter: new Date(now.getTime() + DELETED_CONVERSATION_RESTORE_DAYS * DAY),
          messages,
          members: members.map((m) => ({
            userId: m.userId,
            role: m.role,
            joinedAt: m.joinedAt,
            ...(m.readOnly ? { readOnly: true } : {}),
            ...(m.notifyLevel ? { notifyLevel: m.notifyLevel } : {}),
            ...(m.clearedThrough ? { clearedThrough: m.clearedThrough } : {}),
          })),
        },
      },
      { upsert: true },
    );
    await t.conversations.updateOne(
      { _id: conversationId },
      c.dmKey
        ? { $set: { deletedAt: now, deletedDmKey: c.dmKey }, $unset: { dmKey: '' } }
        : { $set: { deletedAt: now } },
    );
    await t.conversation_members.deleteMany({ conversationId });
    for (const m of members) {
      this.realtime.leaveConversation(tenantId, m.userId, conversationId);
      this.realtime.toUser(tenantId, m.userId, 'conversation:revoked', { conversationId });
    }
    // Public channels are listed for everyone in the workspace, members or not.
    if (c.kind === 'channel_public')
      this.realtime.toTenant(tenantId, 'conversation:revoked', { conversationId });
  }

  /**
   * Settings → Members → Manage → Delete chats: the person's one-to-one chats in this
   * workspace, for the owner or a full super admin to delete for both people. The caller
   * (AccountManagementService) has already checked who may do this.
   */
  async personChats(tenantId: string, userId: string, displayName: string) {
    const t = this.db.for(tenantId);
    const mine = await t.conversation_members
      .find({ userId }, { projection: { conversationId: 1 } })
      .toArray();
    const convs = mine.length
      ? await t.conversations
          .find(
            {
              _id: { $in: mine.map((m) => m.conversationId) },
              kind: 'dm',
              deletedAt: null,
            },
            { sort: { lastMessageAt: -1 } },
          )
          .toArray()
      : [];
    const otherOf = (c: ConversationDoc) =>
      (c.dmKey ?? '').split(':').find((id) => id && id !== userId) ?? userId;
    const others = await t.users
      .find({ _id: { $in: convs.map(otherOf) } }, { projection: { displayName: 1 } })
      .toArray();
    const names = new Map(others.map((u) => [u._id, u.displayName]));
    const scopes = await this.holds.activeScopes(tenantId).catch(() => []);
    const chats = await Promise.all(
      convs.map(async (c) => {
        const counts = await this.counts(tenantId, c._id);
        return {
          conversationId: c._id,
          otherUserId: otherOf(c),
          otherName: names.get(otherOf(c)) ?? 'Deleted user',
          messages: counts.messages,
          files: counts.files,
          lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
          held: scopes.some((s) => s.all || s.conversationIds.has(c._id)),
        };
      }),
    );
    return { userId, displayName, chats, restoreDays: DELETED_CONVERSATION_RESTORE_DAYS };
  }

  /** Deletes some of `userId`'s one-to-one chats for both people. Accounts are untouched. */
  async deletePersonChats(
    ctx: TenantContext,
    userId: string,
    displayName: string,
    conversationIds: string[],
    reason: string,
  ): Promise<DeletePersonChatsResult> {
    const t = this.db.for(ctx.tenantId);
    const out: DeletePersonChatsResult = {
      deleted: [],
      held: [],
      failed: [],
      restoreDays: DELETED_CONVERSATION_RESTORE_DAYS,
    };
    for (const id of [...new Set(conversationIds)]) {
      const c = await t.conversations.findOne({ _id: id });
      const member = c
        ? await t.conversation_members.findOne({ conversationId: id, userId })
        : null;
      if (!c || c.deletedAt || !member) {
        out.failed.push({ conversationId: id, reason: `Not one of ${displayName}’s chats` });
        continue;
      }
      if (c.kind !== 'dm') {
        out.failed.push({
          conversationId: id,
          reason: 'Only one-to-one chats. Delete groups and channels from their info.',
        });
        continue;
      }
      const otherId = (c.dmKey ?? '').split(':').find((x) => x && x !== userId) ?? userId;
      const other = await t.users.findOne({ _id: otherId }, { projection: { displayName: 1 } });
      const counts = await this.counts(ctx.tenantId, id);
      const held = await this.held(ctx.tenantId, id);
      const label = `${displayName} & ${other?.displayName ?? 'Deleted user'}`;
      await this.softDelete(ctx.tenantId, ctx.userId, c, counts.messages, label);
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'conversation.direct_chat_deleted',
        target: { type: 'conversation', id },
        metadata: {
          name: label,
          kind: 'dm',
          ...counts,
          held,
          person: userId,
          from: 'members',
          ...(reason ? { reason } : {}),
        },
      });
      out.deleted.push(id);
      if (held) out.held.push(id);
    }
    return out;
  }

  private visible(ctx: TenantContext) {
    return isAdmin(ctx) ? {} : { deletedBy: ctx.userId };
  }

  /** GET /v1/conversations/deleted: what you (or, for owners/admins, anyone) deleted. */
  async listDeleted(ctx: TenantContext): Promise<DeletedConversationList> {
    const t = this.db.for(ctx.tenantId);
    const rows = await t.deleted_conversations
      .find(this.visible(ctx), { sort: { deletedAt: -1 }, limit: 500 })
      .toArray();
    const people = rows.length
      ? await t.users
          .find(
            { _id: { $in: [...new Set(rows.map((r) => r.deletedBy))] } },
            { projection: { displayName: 1 } },
          )
          .toArray()
      : [];
    const names = new Map(people.map((p) => [p._id, p.displayName]));
    const scopes = await this.holds.activeScopes(ctx.tenantId).catch(() => []);
    return {
      items: rows.map((r) => {
        const held = scopes.some((s) => s.all || s.conversationIds.has(r.conversationId));
        return {
          conversationId: r.conversationId,
          kind: r.kind,
          name: r.name,
          members: r.members.length,
          messages: r.messages,
          deletedAt: r.deletedAt.toISOString(),
          deletedBy: r.deletedBy,
          deletedByName: names.get(r.deletedBy) ?? 'Someone',
          purgeAfter: r.purgeAfter.toISOString(),
          held,
          canRestore: true,
          canPurge: !held,
        };
      }),
    };
  }

  private async loadDeleted(ctx: TenantContext, conversationId: string) {
    const row = await this.db
      .for(ctx.tenantId)
      .deleted_conversations.findOne({ conversationId, ...this.visible(ctx) });
    if (!row) throw notFound('Deleted conversation');
    return row;
  }

  /** POST /v1/conversations/deleted/:id/restore: everyone is back in it, history intact. */
  async restore(ctx: TenantContext, conversationId: string): Promise<Conversation> {
    const row = await this.loadDeleted(ctx, conversationId);
    const t = this.db.for(ctx.tenantId);
    const c = await t.conversations.findOne({ _id: conversationId });
    if (!c) throw notFound('Conversation');
    if (c.kind === 'channel_public' || c.kind === 'channel_private') {
      const clash = await t.conversations.findOne({
        workspaceId: c.workspaceId,
        kind: { $in: ['channel_public', 'channel_private'] },
        name: c.name,
        deletedAt: null,
        _id: { $ne: conversationId },
      });
      if (clash)
        throw new AppError(
          'CONFLICT',
          `Another channel is now called “${c.name}”. Rename it first, then restore this one.`,
        );
    }
    if (c.deletedDmKey) {
      const again = await t.conversations.findOne(
        { dmKey: c.deletedDmKey },
        { projection: { _id: 1 } },
      );
      if (again)
        throw new AppError(
          'CONFLICT',
          'These two people have started a new chat since, so the old one can’t be put back next to it.',
        );
    }
    if (c.socialOf) {
      const again = await t.conversations.findOne(
        { 'socialOf.conversationId': c.socialOf.conversationId, deletedAt: null },
        { projection: { _id: 1 } },
      );
      if (again)
        throw new AppError(
          'CONFLICT',
          'This group has started a new Social side since, so the old one can’t be put back next to it.',
        );
    }
    // Only people still in the workspace come back.
    const active = new Set(
      (
        await t.users
          .find(
            { _id: { $in: row.members.map((m) => m.userId) }, status: 'active' },
            { projection: { _id: 1 } },
          )
          .toArray()
      ).map((u) => u._id),
    );
    for (const m of row.members) {
      if (!active.has(m.userId)) continue;
      await t.conversation_members.updateOne(
        { conversationId, userId: m.userId },
        { $setOnInsert: { ...m, conversationId } },
        { upsert: true },
      );
    }
    const restored = (await t.conversations.findOneAndUpdate(
      { _id: conversationId },
      c.deletedDmKey
        ? { $set: { deletedAt: null, dmKey: c.deletedDmKey }, $unset: { deletedDmKey: '' } }
        : { $set: { deletedAt: null } },
      { returnDocument: 'after' },
    )) as ConversationDoc;
    await t.deleted_conversations.deleteMany({ conversationId });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.restored',
      target: { type: 'conversation', id: conversationId },
      metadata: { name: c.name, kind: c.kind, members: active.size },
    });
    const members = await this.conversations.memberIds(ctx.tenantId, conversationId);
    if (c.kind === 'channel_public') {
      // Everyone lists public channels: tell the whole workspace to refresh its list.
      this.realtime.toTenant(ctx.tenantId, 'conversation:restored', { conversationId });
    }
    return this.conversations.announce(ctx, restored, members);
  }

  /** POST /v1/conversations/deleted/purge: Permanently delete now (legal holds keep theirs). */
  async purgeNow(ctx: TenantContext, body: unknown): Promise<PurgeConversationsResult> {
    const req = parse(PurgeConversationsRequestSchema, body);
    const out: PurgeConversationsResult = { purged: [], kept: [] };
    for (const id of [...new Set(req.conversationIds)]) {
      const row = await this.db
        .for(ctx.tenantId)
        .deleted_conversations.findOne({ conversationId: id, ...this.visible(ctx) });
      if (!row) {
        out.kept.push({ conversationId: id, reason: 'Not found in Deleted' });
        continue;
      }
      if (await this.purge(ctx.tenantId, row, ctx.userId)) out.purged.push(id);
      else out.kept.push({ conversationId: id, reason: 'A legal hold keeps it' });
    }
    return out;
  }

  /** Erases one deleted conversation. Returns false when a legal hold keeps it. */
  async purge(tenantId: string, row: DeletedConversationDoc, by: string | null) {
    const id = row.conversationId;
    if (await this.held(tenantId, id)) return false;
    const t = this.db.for(tenantId);
    for await (const a of t.attachments.find({ conversationId: id, deletedAt: null })) {
      await this.storage.eraseFile(tenantId, a, by).catch((e: Error) => {
        this.log.warn(`erase file ${a._id}: ${e.message}`);
      });
    }
    const messages = await t.messages.deleteMany({ conversationId: id });
    await Promise.all([
      t.message_hides.deleteMany({ conversationId: id }),
      t.message_trash.deleteMany({ conversationId: id }),
      t.conversation_members.deleteMany({ conversationId: id }),
    ]);
    await t.conversations.deleteMany({ _id: id });
    await t.deleted_conversations.deleteMany({ conversationId: id });
    await this.audit.record({
      tenantId,
      actorId: by,
      action: 'conversation.purged',
      target: { type: 'conversation', id },
      metadata: {
        name: row.name,
        kind: row.kind,
        messages: messages.deletedCount,
        automatic: by === null,
      },
    });
    return true;
  }

  /** Hourly: erase groups and channels whose restore period ended (index purge_due). */
  async purgeDue(now = new Date()) {
    let purged = 0;
    const due = await this.db.raw
      .collection<DeletedConversationDoc>('deleted_conversations')
      .find(
        { purgeAfter: { $lte: now }, tenantId: { $nin: [...(await archivedOrgIds(this.db.raw))] } },
        { limit: 50 },
      )
      .toArray();
    for (const row of due) {
      try {
        if (await this.purge(row.tenantId, row, null)) purged += 1;
      } catch (e) {
        this.log.warn(`purge ${row.conversationId}: ${(e as Error).message}`);
      }
    }
    return { purged };
  }

  /** POST /v1/conversations/delete-for-me: several chats at once, for you only. */
  async deleteChats(ctx: TenantContext, body: unknown): Promise<DeleteChatsResult> {
    const req = parse(DeleteChatsRequestSchema, body);
    const out: DeleteChatsResult = { deleted: [], failed: [] };
    for (const id of [...new Set(req.conversationIds)]) {
      try {
        await this.lifecycle.deleteChat(ctx, id);
        out.deleted.push(id);
      } catch (e) {
        out.failed.push({ conversationId: id, reason: (e as Error).message });
      }
    }
    if (out.deleted.length)
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'conversation.chats_deleted_for_me',
        target: { type: 'user', id: ctx.userId },
        metadata: { count: out.deleted.length },
      });
    return out;
  }
}
