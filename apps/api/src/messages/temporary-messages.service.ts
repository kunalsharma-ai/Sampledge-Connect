import { Injectable, Logger } from '@nestjs/common';
import {
  TEMPORARY_KIND_LABEL,
  TEMPORARY_SESSION_MAX_SECONDS,
  myTemporaryState,
  temporaryLabel,
  type Message,
  type TemporaryFile,
  type TemporaryInfo,
  type TemporaryView,
} from '@sampledge/contracts';
import { AppError, notFound } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { AttachmentDoc, MessageDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { MessagesService } from './messages.service.js';
import { toMessage } from './message.mapper.js';
import { hiddenFor } from './visibility.js';

/** Extra seconds a session stays open for loading the file before a timed countdown starts. */
const LOAD_GRACE_SECONDS = 15;
/** After the last view of the last recipient, the content is erased this long after it closes. */
const ERASE_AFTER_VIEW_MS = 5_000;

/**
 * Temporary messages (docs/temporary-messages.md): view once, limited views, timed views and
 * expiring messages, all enforced here.
 *
 * - `metadata.temporary` holds the limits and who opened it how often (public). The text and
 *   files stay on the message but every listing seals them (message.mapper.ts).
 * - Opening (`view`) counts a view under the chat lock, starts a viewing session and returns the
 *   content with file links bound to that session. Reopening during an open session is free.
 * - File links of a temporary file work only while their session is open
 *   (AttachmentsService.openSigned asks `sessionOpen`).
 * - When every recipient has used every view, or the time is up, the sweeper calls `end`, which
 *   erases text and files and leaves an "Opened" / "Expired" bubble.
 */
@Injectable()
export class TemporaryMessagesService {
  private readonly log = new Logger('TemporaryMessages');

  constructor(
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly attachments: AttachmentsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
  ) {}

  /** POST /v1/messages/:id/view: opens it (counting a view for recipients). */
  async view(ctx: TenantContext, messageId: string): Promise<TemporaryView> {
    const t = this.db.for(ctx.tenantId);
    const found = await this.readable(ctx, messageId);
    const own = found.senderId === ctx.userId;
    const result = await this.messages.withNextSequence(
      ctx.tenantId,
      found.conversationId,
      async (seq) => {
        const m = await t.messages.findOne({ _id: messageId });
        if (!m || m.deletedAt) throw gone('This has expired');
        const info = m.metadata.temporary as TemporaryInfo;
        if (expiredAt(m) <= Date.now()) throw gone('This has expired');
        const now = new Date();
        const sessions = (m.viewSessions ?? []).filter((s) => !s.closedAt && s.endsAt > now);
        const open = sessions.find((s) => s.userId === ctx.userId);
        if (open) return { m, session: open, changed: false };
        const state = myTemporaryState(info, ctx.userId);
        if (!own && state.left === 0) throw gone('You’ve used all your views');
        const seconds = info.viewSeconds
          ? info.viewSeconds + LOAD_GRACE_SECONDS
          : TEMPORARY_SESSION_MAX_SECONDS;
        const session = {
          id: newId(),
          userId: ctx.userId,
          openedAt: now,
          endsAt: new Date(Math.min(now.getTime() + seconds * 1000, expiredAt(m))),
          closedAt: null,
        };
        const viewers = own ? info.viewers : countView(info.viewers, ctx.userId, now);
        const temporary: TemporaryInfo = { ...info, viewers };
        const expiresAt = own ? null : this.eraseAt(m, temporary, session.endsAt);
        const updated = await t.messages.findOneAndUpdate(
          { _id: m._id },
          {
            $set: {
              viewSessions: [...sessions, session],
              'metadata.temporary': temporary,
              ...(expiresAt ? { 'metadata.expiresAt': expiresAt } : {}),
              ...(own ? {} : { changeSequence: seq }),
            },
          },
          { returnDocument: 'after' },
        );
        return { m: updated!, session, changed: !own };
      },
    );
    const message = toMessage(result.m);
    if (result.changed) {
      this.realtime.toConversation(
        ctx.tenantId,
        result.m.conversationId,
        'message:updated',
        message,
      );
      const viewer = myTemporaryState(result.m.metadata.temporary as TemporaryInfo, ctx.userId);
      if (viewer.used === 1) void this.tellSender(ctx, result.m, 'opened');
    }
    return this.answer(ctx, result.m, result.session, message);
  }

  /** POST /v1/messages/:id/view/close: the viewer was closed; its file links stop working. */
  async close(ctx: TenantContext, messageId: string): Promise<{ closed: boolean }> {
    const t = this.db.for(ctx.tenantId);
    const m = await this.readable(ctx, messageId);
    const now = new Date();
    const res = await t.messages.updateOne(
      { _id: m._id },
      { $set: { 'viewSessions.$[s].closedAt': now } },
      { arrayFilters: [{ 's.userId': ctx.userId, 's.closedAt': null }] },
    );
    // The last view of the last recipient: erase soon instead of when the session would end.
    const info = m.metadata.temporary as TemporaryInfo;
    if (m.senderId !== ctx.userId && res.modifiedCount && this.allViewed(m, info))
      await t.messages.updateOne(
        { _id: m._id, deletedAt: null },
        {
          $set: {
            'metadata.expiresAt': new Date(now.getTime() + ERASE_AFTER_VIEW_MS).toISOString(),
          },
        },
      );
    return { closed: res.modifiedCount > 0 };
  }

  /** POST /v1/messages/:id/keep: a recipient keeps it (the sender allowed saving). */
  async keep(ctx: TenantContext, messageId: string): Promise<Message> {
    const t = this.db.for(ctx.tenantId);
    const found = await this.readable(ctx, messageId);
    if (found.senderId === ctx.userId) throw new AppError('VALIDATION_FAILED', 'It’s your own');
    const updated = await this.messages.withNextSequence(
      ctx.tenantId,
      found.conversationId,
      async (seq) => {
        const m = await t.messages.findOne({ _id: messageId });
        if (!m || m.deletedAt) throw gone('This has expired');
        const info = m.metadata.temporary as TemporaryInfo;
        if (!info.allowSave) throw new AppError('FORBIDDEN', 'The sender didn’t allow saving');
        const now = new Date();
        const open = (m.viewSessions ?? []).some(
          (s) => s.userId === ctx.userId && !s.closedAt && s.endsAt > now,
        );
        if (!open) throw new AppError('VALIDATION_FAILED', 'Open it first to keep it');
        const viewers = info.viewers.map((v) =>
          v.userId === ctx.userId ? { ...v, kept: true } : v,
        );
        return t.messages.findOneAndUpdate(
          { _id: m._id },
          { $set: { 'metadata.temporary': { ...info, viewers }, changeSequence: seq } },
          { returnDocument: 'after' },
        );
      },
    );
    const message = toMessage(updated!);
    this.realtime.toConversation(ctx.tenantId, updated!.conversationId, 'message:updated', message);
    void this.tellSender(ctx, updated!, 'kept');
    return message;
  }

  /**
   * Called by the sweeper when `metadata.expiresAt` passes: erases the text and files and keeps
   * a bubble that says why ("Opened" or "Expired"). Safe to run twice.
   */
  async end(m: MessageDoc): Promise<void> {
    const t = this.db.for(m.tenantId);
    const info = m.metadata.temporary as TemporaryInfo;
    const reason: 'viewed' | 'expired' = this.allViewed(m, info) ? 'viewed' : 'expired';
    const files = m.attachmentIds.length
      ? await t.attachments.find({ _id: { $in: m.attachmentIds } }).toArray()
      : [];
    const updated = await this.messages.withNextSequence(m.tenantId, m.conversationId, (seq) =>
      t.messages.findOneAndUpdate(
        { _id: m._id, deletedAt: null },
        {
          $set: {
            content: { text: '', mentions: [] },
            attachments: [],
            attachmentIds: [],
            pinned: null,
            deletedAt: new Date(),
            changeSequence: seq,
            viewSessions: [],
            metadata: {
              temporary: { ...info, ended: { reason, at: new Date().toISOString() } },
            },
          },
        },
        { returnDocument: 'after' },
      ),
    );
    if (!updated) return;
    for (const a of files) await this.attachments.erase(m.tenantId, a, null);
    await t.message_hides.deleteMany({ messageId: m._id });
    this.realtime.toConversation(
      m.tenantId,
      m.conversationId,
      'message:updated',
      toMessage(updated),
    );
    if (reason === 'expired')
      await this.tellExpired(m, info).catch((e) => this.log.warn(String(e)));
  }

  // ---------- helpers ----------

  private async readable(ctx: TenantContext, messageId: string): Promise<MessageDoc> {
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m) throw notFound('Message');
    // Not readable looks like not found, so private ids do not leak.
    await this.conversations
      .authorize(ctx, m.conversationId, 'conversation.read')
      .catch(() => Promise.reject(notFound('Message')));
    if ((await hiddenFor(t, ctx.userId, [m])).has(m._id)) throw notFound('Message');
    if (!m.metadata?.temporary)
      throw new AppError('VALIDATION_FAILED', 'This isn’t a temporary message');
    if (m.deletedAt) throw gone('This has expired');
    return m;
  }

  /** Once every current recipient has used every view, erase it when this session ends. */
  private eraseAt(m: MessageDoc, info: TemporaryInfo, sessionEnds: Date): string | null {
    if (!this.allViewed(m, info)) return null;
    const at = Math.min(sessionEnds.getTime() + ERASE_AFTER_VIEW_MS, expiredAt(m));
    return new Date(at).toISOString();
  }

  /** Every recipient used all their views (nobody kept it). Needs `recipients` cached on the doc. */
  private allViewed(m: MessageDoc, info: TemporaryInfo): boolean {
    if (info.views === null) return false;
    const recipients = m.recipients ?? [];
    if (!recipients.length) return false;
    return recipients.every((id) => {
      const s = myTemporaryState(info, id);
      return !s.kept && s.left === 0;
    });
  }

  private async answer(
    ctx: TenantContext,
    m: MessageDoc,
    session: { id: string; userId: string; openedAt: Date; endsAt: Date },
    message: Message,
  ): Promise<TemporaryView> {
    const info = m.metadata.temporary as TemporaryInfo;
    const own = m.senderId === ctx.userId;
    const files: TemporaryFile[] = [];
    const ttl = Math.max(1, Math.ceil((session.endsAt.getTime() - Date.now()) / 1000));
    for (const a of m.attachments ?? []) {
      if (a.deletedAt) continue;
      files.push({
        attachmentId: a.attachmentId,
        conversationId: m.conversationId,
        uploaderId: m.senderId,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        width: a.width,
        height: a.height,
        status: 'ready',
        createdAt: a.createdAt.toISOString(),
        recording: a.recording ?? null,
        durationMs: a.durationMs ?? null,
        deletedAt: null,
        url: this.attachments.sessionUrl(ctx.tenantId, a.attachmentId, session.id, ttl, false),
        downloadUrl:
          own || info.allowDownload
            ? this.attachments.sessionUrl(ctx.tenantId, a.attachmentId, session.id, ttl, true)
            : null,
      });
    }
    const state = myTemporaryState(info, ctx.userId);
    return {
      messageId: m._id,
      text: m.content.text,
      mentions: m.content.mentions,
      files,
      sessionEndsAt: session.endsAt.toISOString(),
      viewSeconds: info.viewSeconds,
      used: own ? 0 : state.used,
      left: own ? null : state.left,
      kept: state.kept,
      canKeep: !own && info.allowSave && !state.kept,
      message,
    };
  }

  private async tellSender(ctx: TenantContext, m: MessageDoc, what: 'opened' | 'kept') {
    try {
      const info = m.metadata.temporary as TemporaryInfo;
      const who = await this.db
        .for(ctx.tenantId)
        .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
      const name = who?.displayName ?? 'Someone';
      const label = temporaryLabel(info).replace(/^\w/, (c) => c.toLowerCase());
      await this.notifications.notifyTemporary(ctx.tenantId, {
        userId: m.senderId,
        actorId: ctx.userId,
        conversationId: m.conversationId,
        messageId: m._id,
        text: what === 'opened' ? `Opened your ${label}` : `Kept your ${label} in the chat`,
        pushTitle: name,
      });
    } catch (e) {
      this.log.warn(`temporary notice failed for ${m._id}: ${String(e)}`);
    }
  }

  /** Expired: tell the sender, and recipients who never opened it. */
  private async tellExpired(m: MessageDoc, info: TemporaryInfo) {
    const what = TEMPORARY_KIND_LABEL[info.kind].toLowerCase();
    const opened = new Set(info.viewers.map((v) => v.userId));
    const unopened = (m.recipients ?? []).filter((id) => !opened.has(id));
    const sender = await this.db
      .for(m.tenantId)
      .users.findOne({ _id: m.senderId }, { projection: { displayName: 1 } });
    await this.notifications.notifyTemporary(m.tenantId, {
      userId: m.senderId,
      actorId: unopened[0] ?? info.viewers[0]?.userId ?? m.senderId,
      conversationId: m.conversationId,
      messageId: m._id,
      text: unopened.length
        ? `Your temporary ${what} expired before everyone opened it`
        : `Your temporary ${what} expired`,
      pushTitle: 'Temporary message expired',
    });
    for (const userId of unopened)
      await this.notifications.notifyTemporary(m.tenantId, {
        userId,
        actorId: m.senderId,
        conversationId: m.conversationId,
        messageId: m._id,
        text: `A temporary ${what} expired before you opened it`,
        pushTitle: sender?.displayName ?? 'Temporary message expired',
      });
  }
}

function expiredAt(m: Pick<MessageDoc, 'metadata'>): number {
  const at = m.metadata?.expiresAt;
  return typeof at === 'string' ? Date.parse(at) : Number.POSITIVE_INFINITY;
}

function countView(viewers: TemporaryInfo['viewers'], userId: string, now: Date) {
  const at = now.toISOString();
  const mine = viewers.find((v) => v.userId === userId);
  if (!mine) return [...viewers, { userId, count: 1, firstAt: at, lastAt: at }];
  return viewers.map((v) => (v.userId === userId ? { ...v, count: v.count + 1, lastAt: at } : v));
}

function gone(message: string) {
  return new AppError('GONE', message);
}
