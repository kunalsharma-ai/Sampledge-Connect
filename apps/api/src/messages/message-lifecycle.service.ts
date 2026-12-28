import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Db } from 'mongodb';
import {
  ClearChatRequestSchema,
  DeleteMessageQuerySchema,
  DeleteMessagesRequestSchema,
  RecentlyDeletedActionSchema,
  SetDisappearingSchema,
  conversationCan,
  deleteForEveryoneBlockedReason,
  disappearingLabel,
  messageKind,
  type Conversation,
  type DeleteResult,
  type DeleteScope,
  type Message,
  type RecentlyDeletedActionResult,
  type RecentlyDeletedItem,
  type RecentlyDeletedList,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { MONGO_DB } from '../database/database.module.js';
import type { MessageDoc, MessageTrashDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { MessagesService } from './messages.service.js';
import { MessageEditingService } from './message-editing.service.js';
import { shownFileName, toMessage } from './message.mapper.js';
import { toHiddenMessage } from './visibility.js';
import { ChatSettingsService } from './chat-settings.service.js';
import { TemporaryMessagesService } from './temporary-messages.service.js';
import { runJob } from '../health/jobs.js';

const SWEEP_MS = 30_000;
const SWEEP_BATCH = 200;
const DAY_MS = 86_400_000;
const GONE = 'It can’t be restored any more.';

/**
 * Delete for me / for everyone, Undo, Recently Deleted, Delete chat and disappearing messages
 * (docs/messaging.md).
 *
 * - Delete for me hides a message from the caller's devices only (`message_hides`). Its
 *   changeSequence moves so every one of their devices drops it through sync, online or not.
 * - Delete for everyone erases the message for everyone. What it held waits in `message_trash`
 *   only for the Undo seconds, so the person who deleted it can take it back; then it is gone.
 *   Undo always asks the server, which says no once the window has passed.
 * - Delete chat hides the chat and its history from the caller (a sequence mark on their
 *   membership). A new message brings the chat back, empty. Recently Deleted can restore it.
 * - Disappearing messages: a per-chat timer stamps `metadata.expiresAt` on new messages and a
 *   sweeper erases them (and their files) when the time is up, whether devices are online or not.
 */
@Injectable()
export class MessageLifecycleService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('MessageLifecycle');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly rawDb: Db,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly editing: MessageEditingService,
    private readonly attachments: AttachmentsService,
    private readonly realtime: RealtimePublisher,
    private readonly chatSettings: ChatSettingsService,
    private readonly temporary: TemporaryMessagesService,
    private readonly entitlements: EntitlementsService,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweep() directly
    this.timer = setInterval(() => void runJob('messages.sweep', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------- deleting messages ----------

  /** DELETE /v1/messages/:id?scope=me|everyone. Answers the message as the caller now sees it. */
  async deleteOne(ctx: TenantContext, messageId: string, query: unknown): Promise<Message> {
    const { scope } = parse(DeleteMessageQuerySchema, query ?? {});
    const m = await this.db.for(ctx.tenantId).messages.findOne({ _id: messageId });
    if (!m) throw notFound('Message');
    return scope === 'me' ? this.hideForMe(ctx, m) : this.deleteForEveryone(ctx, m);
  }

  /** POST /v1/messages/delete: Select → Delete. Each message is checked on its own. */
  async deleteMany(ctx: TenantContext, body: unknown): Promise<DeleteResult> {
    const req = parse(DeleteMessagesRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const ids = [...new Set(req.messageIds)];
    const docs = await t.messages.find({ _id: { $in: ids } }).toArray();
    const byId = new Map(docs.map((d) => [d._id, d]));
    const out: DeleteResult = { scope: req.scope, messages: [], failed: [], undoUntil: null };
    for (const id of ids) {
      const m = byId.get(id);
      if (!m) {
        out.failed.push({ messageId: id, reason: 'Message not found' });
        continue;
      }
      try {
        out.messages.push(
          req.scope === 'me' ? await this.hideForMe(ctx, m) : await this.deleteForEveryone(ctx, m),
        );
      } catch (e) {
        out.failed.push({ messageId: id, reason: (e as Error).message });
      }
    }
    if (out.messages.length) out.undoUntil = await this.undoUntil(ctx.tenantId, req.scope);
    return out;
  }

  private async undoUntil(tenantId: string, scope: DeleteScope): Promise<string> {
    const policy = await this.editing.policy(tenantId);
    const ms = scope === 'me' ? policy.recentlyDeletedDays * DAY_MS : policy.undoSeconds * 1000;
    return new Date(Date.now() + ms).toISOString();
  }

  private async hideForMe(ctx: TenantContext, m: MessageDoc): Promise<Message> {
    await this.conversations.authorize(ctx, m.conversationId, 'conversation.read');
    const t = this.db.for(ctx.tenantId);
    const policy = await this.editing.policy(ctx.tenantId);
    const now = new Date();
    const existing = await t.message_hides.findOne({ userId: ctx.userId, messageId: m._id });
    if (existing) return toHiddenMessage(m);
    const updated = await this.messages.withNextSequence(
      ctx.tenantId,
      m.conversationId,
      async (seq) => {
        await t.message_hides.updateOne(
          { userId: ctx.userId, messageId: m._id },
          {
            $setOnInsert: {
              userId: ctx.userId,
              conversationId: m.conversationId,
              messageId: m._id,
              hiddenAt: now,
              restoreUntil: new Date(now.getTime() + policy.recentlyDeletedDays * DAY_MS),
            },
          } as never,
          { upsert: true },
        );
        // Move the message so the caller's other devices pick up the hide through sync.
        return t.messages.findOneAndUpdate(
          { _id: m._id },
          { $set: { changeSequence: seq } },
          { returnDocument: 'after' },
        );
      },
    );
    const dto = toHiddenMessage(updated ?? m);
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'message:updated', dto);
    return dto;
  }

  /**
   * A workspace admin removes a reported message (game chat reports). The caller has already
   * checked the admin's rights; they needn't be in the chat.
   */
  async removeReported(ctx: TenantContext, messageId: string): Promise<Message> {
    const m = await this.db.for(ctx.tenantId).messages.findOne({ _id: messageId });
    if (!m) throw notFound('Message');
    return this.deleteForEveryone(ctx, m, true);
  }

  private async deleteForEveryone(
    ctx: TenantContext,
    m: MessageDoc,
    reviewedReport = false,
  ): Promise<Message> {
    const own = m.senderId === ctx.userId && m.messageType !== 'system';
    const access = reviewedReport
      ? null
      : (
          await this.conversations.authorize(
            ctx,
            m.conversationId,
            own ? 'message.delete.own' : 'message.delete.any',
          )
        ).access;
    if (m.deletedAt) return toMessage(m);
    const policy = await this.editing.policy(ctx.tenantId);
    // Taking back your own message is part of Edit and delete; moderation always works.
    if (access && own) await this.entitlements.check(ctx, 'messaging.editing');
    // The time limit is for senders; moderators can always remove a message.
    if (access && own && !conversationCan(access, 'message.delete.any')) {
      const reason = deleteForEveryoneBlockedReason(m.createdAt, policy);
      if (reason) throw new AppError('FORBIDDEN', reason);
    }
    const now = new Date();
    await this.db.for(ctx.tenantId).message_trash.updateOne(
      { messageId: m._id },
      {
        $set: {
          conversationId: m.conversationId,
          deletedBy: ctx.userId,
          deletedAt: now,
          restoreUntil: new Date(now.getTime() + policy.undoSeconds * 1000),
          original: { content: m.content, metadata: m.metadata, pinned: m.pinned ?? null },
        },
        $setOnInsert: { messageId: m._id },
      } as never,
      { upsert: true },
    );
    return this.messages.tombstone(ctx.tenantId, m, ctx.userId, false, { keepHistory: true });
  }

  // ---------- Delete chat ----------

  /** POST /v1/conversations/:id/delete-for-me: clear the history and hide the chat, for me only. */
  async deleteChat(ctx: TenantContext, conversationId: string): Promise<Conversation> {
    const { conversation: c, membership } = await this.conversations.authorize(
      ctx,
      conversationId,
      'conversation.read',
    );
    if (!membership) throw forbidden('You can only delete chats you are in');
    if (c.kind === 'personal')
      throw new AppError('VALIDATION_FAILED', 'Your Personal Space can’t be deleted');
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    const prev = membership.clearedThrough ?? 0;
    const through = Math.max(prev, c.lastChangeSequence);
    await t.conversation_members.updateOne(
      { conversationId, userId: ctx.userId },
      {
        $set: {
          clearedThrough: through,
          deletedAt: now,
          deletedChat: { at: now, clearedThrough: through, prevClearedThrough: prev },
        },
      },
    );
    const dto = await this.conversations.toDto(ctx, c, undefined, {
      ...membership,
      clearedThrough: through,
      deletedAt: now,
    });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'conversation:upsert', dto);
    return dto;
  }

  /**
   * POST /v1/conversations/:id/clear: remove the messages so far, for me only. The chat stays in
   * the list (Delete chat also hides it). Restorable from Recently Deleted like a deleted chat.
   */
  async clearChat(
    ctx: TenantContext,
    conversationId: string,
    body: unknown = {},
  ): Promise<Conversation> {
    const req = parse(ClearChatRequestSchema, body ?? {});
    const { conversation: c, membership } = await this.conversations.authorize(
      ctx,
      conversationId,
      'conversation.read',
    );
    if (!membership) throw forbidden('You can only clear chats you are in');
    const prev = membership.clearedThrough ?? 0;
    const seen = Math.min(req.through ?? c.lastChangeSequence, c.lastChangeSequence);
    const through = Math.max(prev, seen);
    // Nothing new since the last clear: keep that one restorable instead of replacing it.
    if (through > prev)
      await this.db.for(ctx.tenantId).conversation_members.updateOne(
        { conversationId, userId: ctx.userId },
        {
          $set: {
            clearedThrough: through,
            deletedChat: { at: new Date(), clearedThrough: through, prevClearedThrough: prev },
          },
        },
      );
    const dto = await this.conversations.toDto(ctx, c, undefined, {
      ...membership,
      clearedThrough: through,
    });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'conversation:upsert', dto);
    return dto;
  }

  // ---------- Recently Deleted ----------

  async list(ctx: TenantContext): Promise<RecentlyDeletedList> {
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    const policy = await this.editing.policy(ctx.tenantId);
    const [hides, trash, chats] = await Promise.all([
      t.message_hides
        .find(
          { userId: ctx.userId, restoreUntil: { $gt: now } },
          { sort: { hiddenAt: -1 }, limit: 500 },
        )
        .toArray(),
      t.message_trash.find({ deletedBy: ctx.userId, restoreUntil: { $gt: now } }).toArray(),
      t.conversation_members
        .find({
          userId: ctx.userId,
          'deletedChat.at': { $gt: new Date(now.getTime() - policy.recentlyDeletedDays * DAY_MS) },
        })
        .toArray(),
    ]);
    const msgIds = [...hides.map((h) => h.messageId), ...trash.map((x) => x.messageId)];
    const msgs = msgIds.length ? await t.messages.find({ _id: { $in: msgIds } }).toArray() : [];
    const msgById = new Map(msgs.map((m) => [m._id, m]));
    const convIds = [
      ...new Set([...msgs.map((m) => m.conversationId), ...chats.map((c) => c.conversationId)]),
    ];
    const convs = convIds.length
      ? await t.conversations.find({ _id: { $in: convIds } }).toArray()
      : [];
    const convById = new Map(convs.map((c) => [c._id, c]));
    const items: RecentlyDeletedItem[] = [];
    const base = (conversationId: string) => {
      const c = convById.get(conversationId);
      return {
        conversationId,
        conversationName: c && c.kind !== 'dm' ? c.name : null,
        conversationKind: c?.kind ?? 'dm',
      };
    };
    for (const h of hides) {
      const m = msgById.get(h.messageId);
      // Expired, or erased for everyone since: nothing left to bring back.
      if (!m || m.deletedAt || !convById.has(m.conversationId)) continue;
      items.push({
        id: m._id,
        type: 'message',
        kind: messageKind(toMessage(m)),
        scope: 'me',
        ...base(m.conversationId),
        senderId: m.senderId,
        preview: previewOf(m),
        sentAt: m.createdAt.toISOString(),
        deletedAt: h.hiddenAt.toISOString(),
        restoreUntil: h.restoreUntil.toISOString(),
      });
    }
    for (const x of trash) {
      const m = msgById.get(x.messageId);
      if (!m || !m.deletedAt) continue;
      const original = { ...m, content: x.original.content, metadata: x.original.metadata };
      items.push({
        id: m._id,
        type: 'message',
        kind: messageKind(toMessage(original)),
        scope: 'everyone',
        ...base(m.conversationId),
        senderId: m.senderId,
        preview: previewOf(original),
        sentAt: m.createdAt.toISOString(),
        deletedAt: x.deletedAt.toISOString(),
        restoreUntil: x.restoreUntil.toISOString(),
      });
    }
    for (const c of chats) {
      const d = c.deletedChat!;
      const count = await t.messages.countDocuments({
        conversationId: c.conversationId,
        serverSequence: { $gt: d.prevClearedThrough, $lte: d.clearedThrough },
        deletedAt: null,
      });
      items.push({
        id: c.conversationId,
        type: 'chat',
        kind: 'chat',
        scope: 'me',
        ...base(c.conversationId),
        senderId: null,
        preview: count === 1 ? '1 message' : `${count} messages`,
        sentAt: null,
        deletedAt: d.at.toISOString(),
        restoreUntil: new Date(d.at.getTime() + policy.recentlyDeletedDays * DAY_MS).toISOString(),
      });
    }
    items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    return { items, days: policy.recentlyDeletedDays };
  }

  /** POST /v1/recently-deleted/restore (also Undo). The server decides whether it still can. */
  async restore(ctx: TenantContext, body: unknown): Promise<RecentlyDeletedActionResult> {
    const req = parse(RecentlyDeletedActionSchema, body);
    const out: RecentlyDeletedActionResult = {
      done: [],
      failed: [],
      messages: [],
      conversations: [],
    };
    for (const item of req.items) {
      try {
        if (item.type === 'chat') out.conversations.push(await this.restoreChat(ctx, item.id));
        else out.messages.push(await this.restoreMessage(ctx, item.id));
        out.done.push(item);
      } catch (e) {
        out.failed.push({ ...item, reason: (e as Error).message });
      }
    }
    return out;
  }

  private async restoreMessage(ctx: TenantContext, messageId: string): Promise<Message> {
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    const m = await t.messages.findOne({ _id: messageId });
    if (!m) throw notFound('Message');
    await this.conversations.authorize(ctx, m.conversationId, 'conversation.read');
    const hide = await t.message_hides.findOne({ userId: ctx.userId, messageId });
    if (hide) {
      if (hide.restoreUntil <= now || m.deletedAt) throw new AppError('CONFLICT', GONE);
      const updated = await this.messages.withNextSequence(
        ctx.tenantId,
        m.conversationId,
        async (seq) => {
          await t.message_hides.deleteMany({ userId: ctx.userId, messageId });
          return t.messages.findOneAndUpdate(
            { _id: messageId },
            { $set: { changeSequence: seq } },
            { returnDocument: 'after' },
          );
        },
      );
      const dto = toMessage(updated ?? m);
      this.realtime.toUser(ctx.tenantId, ctx.userId, 'message:updated', dto);
      return dto;
    }
    const trash = await t.message_trash.findOne({ messageId, deletedBy: ctx.userId });
    if (!trash || trash.restoreUntil <= now || !m.deletedAt) throw new AppError('CONFLICT', GONE);
    const updated = await this.messages.withNextSequence(
      ctx.tenantId,
      m.conversationId,
      async (seq) => {
        // Claim the trash row first, so two restores (or a restore racing the sweeper) can't both win.
        const claimed = await t.message_trash.findOneAndUpdate(
          { messageId, restoreUntil: { $gt: new Date() } },
          { $set: { restoreUntil: new Date(0) } },
        );
        if (!claimed) return null;
        await t.message_trash.deleteMany({ messageId });
        return t.messages.findOneAndUpdate(
          { _id: messageId, deletedAt: { $ne: null } },
          {
            $set: {
              content: trash.original.content,
              metadata: trash.original.metadata,
              pinned: trash.original.pinned ?? null,
              deletedAt: null,
              changeSequence: seq,
            },
          },
          { returnDocument: 'after' },
        );
      },
    );
    if (!updated) throw new AppError('CONFLICT', GONE);
    const dto = toMessage(updated);
    this.realtime.toConversation(ctx.tenantId, m.conversationId, 'message:updated', dto);
    return dto;
  }

  private async restoreChat(ctx: TenantContext, conversationId: string): Promise<Conversation> {
    const { conversation: c, membership } = await this.conversations.authorize(
      ctx,
      conversationId,
      'conversation.read',
    );
    const d = membership?.deletedChat;
    const policy = await this.editing.policy(ctx.tenantId);
    if (!membership || !d || d.at.getTime() + policy.recentlyDeletedDays * DAY_MS <= Date.now())
      throw new AppError('CONFLICT', GONE);
    // Only undo this delete's own mark: a newer delete keeps its own.
    const clearedThrough =
      (membership.clearedThrough ?? 0) === d.clearedThrough
        ? d.prevClearedThrough
        : (membership.clearedThrough ?? 0);
    await this.db
      .for(ctx.tenantId)
      .conversation_members.updateOne(
        { conversationId, userId: ctx.userId },
        { $set: { clearedThrough, deletedAt: null, deletedChat: null } },
      );
    const dto = await this.conversations.toDto(ctx, c, undefined, {
      ...membership,
      clearedThrough,
      deletedAt: null,
    });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'conversation:upsert', dto);
    return dto;
  }

  /** POST /v1/recently-deleted/purge: "Delete now". Gone for good; nobody can bring it back. */
  async purge(ctx: TenantContext, body: unknown): Promise<RecentlyDeletedActionResult> {
    const req = parse(RecentlyDeletedActionSchema, body);
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    const out: RecentlyDeletedActionResult = {
      done: [],
      failed: [],
      messages: [],
      conversations: [],
    };
    for (const item of req.items) {
      if (item.type === 'chat') {
        const r = await t.conversation_members.updateOne(
          { conversationId: item.id, userId: ctx.userId, deletedChat: { $type: 'object' } },
          { $set: { deletedChat: null } },
        );
        if (r.matchedCount) out.done.push(item);
        else out.failed.push({ ...item, reason: 'Not in Recently Deleted' });
        continue;
      }
      // The hide itself stays (the message must stay hidden); it just can't be restored.
      const h = await t.message_hides.updateOne(
        { userId: ctx.userId, messageId: item.id, restoreUntil: { $gt: now } },
        { $set: { restoreUntil: now } },
      );
      const x = await t.message_trash.findOne({ messageId: item.id, deletedBy: ctx.userId });
      if (x) await this.dropTrash(ctx.tenantId, x);
      if (h.matchedCount || x) out.done.push(item);
      else out.failed.push({ ...item, reason: 'Not in Recently Deleted' });
    }
    return out;
  }

  private async dropTrash(tenantId: string, x: MessageTrashDoc) {
    await this.db.for(tenantId).message_trash.deleteMany({ messageId: x.messageId });
    await this.editing.forget(tenantId, x.messageId);
  }

  // ---------- disappearing messages ----------

  /**
   * PUT /v1/conversations/:id/disappearing. In one-to-one chats either person can change it; in
   * groups and channels, whoever may rename the chat (owners and moderators). Everyone in the
   * chat sees a notice in the chat. Only messages sent afterwards disappear.
   */
  async setDisappearing(
    ctx: TenantContext,
    conversationId: string,
    body: unknown,
  ): Promise<Conversation> {
    const { seconds } = parse(SetDisappearingSchema, body);
    const { conversation: c, membership } = await this.chatSettings.authorizeShared(
      ctx,
      conversationId,
      'disappearing messages',
    );
    const before = c.disappearingSeconds ?? null;
    if (before === seconds) return this.conversations.toDto(ctx, c, undefined, membership);
    const updated = await this.db
      .for(ctx.tenantId)
      .conversations.findOneAndUpdate(
        { _id: conversationId },
        { $set: { disappearingSeconds: seconds } },
        { returnDocument: 'after' },
      );
    await this.chatSettings.announceChange(
      ctx,
      conversationId,
      seconds
        ? `Disappearing messages are on. New messages will disappear ${disappearingLabel(seconds).toLowerCase()} after they’re sent.`
        : 'Disappearing messages are off.',
      { disappearing: { seconds, by: ctx.userId } },
      'Disappearing messages changed',
    );
    const members = await this.conversations.memberIds(ctx.tenantId, conversationId);
    return this.conversations.announce(ctx, updated!, members);
  }

  // ---------- sweeper ----------

  /**
   * Erases disappearing messages whose time is up (with their files) and ends Undo windows.
   * Safe on several replicas: each erase is a conditional update.
   */
  async sweep(now = new Date()): Promise<{ expired: number; trashed: number }> {
    let expired = 0;
    const due = await this.rawDb
      .collection<MessageDoc>('messages')
      .find(
        // $type matches the partial index (disappearing_due), so the sweep reads only due rows.
        { 'metadata.expiresAt': { $type: 'string', $lte: now.toISOString() }, deletedAt: null },
        { limit: SWEEP_BATCH, sort: { 'metadata.expiresAt': 1 } },
      )
      .toArray();
    for (const m of due) {
      try {
        await this.expire(m);
        expired++;
      } catch (e) {
        this.log.warn(`expire ${m._id} failed: ${String(e)}`);
      }
    }
    let trashed = 0;
    const ended = await this.rawDb
      .collection<MessageTrashDoc>('message_trash')
      .find({ restoreUntil: { $lte: now } }, { limit: SWEEP_BATCH })
      .toArray();
    for (const x of ended) {
      await this.dropTrash(x.tenantId, x).catch(() => undefined);
      trashed++;
    }
    return { expired, trashed };
  }

  private async expire(m: MessageDoc) {
    // Temporary messages keep an "Opened" / "Expired" bubble (docs/temporary-messages.md).
    if (m.metadata?.temporary) return this.temporary.end(m);
    const t = this.db.for(m.tenantId);
    const files = m.attachmentIds.length
      ? await t.attachments.find({ _id: { $in: m.attachmentIds } }).toArray()
      : [];
    await this.messages.tombstone(m.tenantId, m, m.senderId, false, { expired: true });
    for (const a of files) await this.attachments.erase(m.tenantId, a, null);
    await t.message_hides.deleteMany({ messageId: m._id });
  }
}

function previewOf(m: Pick<MessageDoc, 'content' | 'attachments' | 'poll'>): string {
  const text =
    m.poll?.question ||
    m.content?.text ||
    (m.attachments?.[0] && shownFileName(m.attachments[0])) ||
    '';
  return text.length > 200 ? `${text.slice(0, 199)}…` : text;
}
