import { Inject, Injectable, Logger } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  AckReceiptRequestSchema,
  CreatePollRequestSchema,
  EditPollRequestSchema,
  PollVoteRequestSchema,
  type MyPollVote,
  EditMessageRequestSchema,
  ListMessagesQuerySchema,
  MAX_PINS_PER_CONVERSATION,
  MAX_REACTIONS_PER_MESSAGE,
  RECEIPT_TRACKING_MAX_MEMBERS,
  receiptForViewer,
  SendMessageRequestSchema,
  SetReactionRequestSchema,
  avatarReactionOf,
  type Message,
  type MessageReactors,
  type Receipt,
  type SendMessageAck,
  uuidv7,
  LoopOpError,
  loopNextCheck,
  loopPlainText,
  loopRecordFromDraft,
  loopTexts,
  publicLoop,
  type LoopDraft,
  type LoopRecord,
  threadReplyOf,
  creativeOf,
  creativeText,
  type SafetyScreen,
  findLinks,
  avatarStickerText,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { AttachmentDoc, AttachmentSnapshot, MessageDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { withLock } from '../redis/lock.js';
import { flushArchive, nudgeArchive } from '../compliance/dirty.js';
import { pollClosedAt, toMessage, toReceipt } from './message.mapper.js';
import { receiptsOffAmong } from './receipt-privacy.js';
import { BusinessChatBus } from '../business/reach/business-chat.bus.js';
import { hiddenFor, isDue } from './visibility.js';
import { WebhooksService } from '../integrations/webhooks.service.js';
import { MessageEditingService } from './message-editing.service.js';
import { prepareTemporary } from './temporary.js';
import { AuditService } from '../audit/audit.service.js';
import { GreetingsService } from '../greetings/greetings.controller.js';
import { CelebrationsService } from '../celebrations/celebrations.service.js';
import { SecurityGate } from '../security/security-gate.service.js';
import { MediaScreener } from '../safety/media/media-screener.service.js';
import { SafetyService, chatSurface } from '../safety/safety.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { CreativeService } from '../creative/creative.service.js';
import { GifsService } from '../gifs/gifs.service.js';

@Injectable()
export class MessagesService {
  private readonly log = new Logger(MessagesService.name);

  constructor(
    private readonly notifications: NotificationsService,
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly webhooks: WebhooksService,
    private readonly editing: MessageEditingService,
    private readonly audit: AuditService,
    private readonly greetings: GreetingsService,
    private readonly streaks: StreaksService,
    private readonly celebrations: CelebrationsService,
    private readonly safety: SafetyService,
    private readonly entitlements: EntitlementsService,
    private readonly gifs: GifsService,
    private readonly creative: CreativeService,
    private readonly screener: MediaScreener,
    private readonly security: SecurityGate,
    private readonly businessChats: BusinessChatBus,
  ) {
    screener.onScreen((a, screen) => this.markAttachmentScreen(a, screen));
  }

  lockKey(tenantId: string, conversationId: string) {
    return `lock:seq:${tenantId}:${conversationId}`;
  }

  /** Allocate the next changeSequence for a conversation. Must run inside the conversation lock. */
  async nextSequence(
    tenantId: string,
    conversationId: string,
    touchLastMessage: boolean,
  ): Promise<number> {
    const now = new Date();
    const c = await this.db.for(tenantId).conversations.findOneAndUpdate(
      { _id: conversationId },
      {
        $inc: { lastChangeSequence: 1 },
        ...(touchLastMessage ? { $set: { lastMessageAt: now } } : {}),
      },
      { returnDocument: 'after', projection: { lastChangeSequence: 1 } },
    );
    if (!c) throw notFound('Conversation');
    nudgeArchive(this.redis, tenantId, conversationId);
    return c.lastChangeSequence;
  }

  /**
   * Idempotent send. The same clientMessageId always yields the same message,
   * whether the retry arrives over REST or Socket.IO, from this device or another.
   */
  /** `quiet`: no notification and no streak, for words the other person was already told about. */
  async send(
    ctx: TenantContext,
    input: unknown,
    opts: {
      quiet?: boolean;
      /** They pressed a button of a business message; `option`: a choice of its chatbot. */
      answer?: true | { option: string };
    } = {},
  ): Promise<SendMessageAck> {
    const req = parse(SendMessageRequestSchema, input);
    const t = this.db.for(ctx.tenantId);

    const existing = await t.messages.findOne({ clientMessageId: req.clientMessageId });
    if (existing) return this.duplicateAck(ctx, existing, req.conversationId);

    await this.rateLimit.consume('message_send', `${ctx.tenantId}:${ctx.userId}`);
    const { conversation } = await this.conversations.authorize(
      ctx,
      req.conversationId,
      'message.send',
    );
    await this.conversations.assertNoFiles(
      ctx,
      !!(req.attachmentIds?.length || req.gif || req.creative),
    );
    let replyParentSenderId: string | null = null;
    let threadRootId: string | null = null;
    if (req.thread && !req.replyToMessageId)
      throw new AppError('VALIDATION_FAILED', 'A thread reply needs the message it answers');
    if (req.thread) await this.entitlements.check(ctx, 'messaging.threads');
    if (req.forwardOf) await this.entitlements.check(ctx, 'messaging.forwarding');
    if (req.greeting) await this.entitlements.check(ctx, 'messaging.greetings');
    if (req.temporary) await this.entitlements.check(ctx, 'messaging.disappearing');
    if (req.replyToMessageId) {
      const parent = await t.messages.findOne({
        _id: req.replyToMessageId,
        conversationId: req.conversationId,
      });
      if (!parent)
        throw new AppError('VALIDATION_FAILED', 'Reply target not found in this conversation');
      replyParentSenderId = parent.deletedAt ? null : parent.senderId;
      if (req.thread) threadRootId = threadReplyOf(parent)?.rootId ?? parent._id;
    }

    const attachmentIds = [...new Set(req.attachmentIds ?? [])];
    const files = attachmentIds.length
      ? await t.attachments.find({ _id: { $in: attachmentIds } }).toArray()
      : [];
    if (
      files.length !== attachmentIds.length ||
      files.some(
        (f) =>
          f.status !== 'ready' ||
          f.uploaderId !== ctx.userId ||
          f.conversationId !== req.conversationId ||
          f.messageId !== null,
      )
    ) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Attachments must be your own completed, unused uploads in this conversation',
      );
    }
    const ordered = attachmentIds.map((id) => files.find((f) => f._id === id)!);
    if (ordered.some((f) => f.screen?.status === 'blocked'))
      throw new AppError(
        'VALIDATION_FAILED',
        'One of these files was blocked because it goes against SampConnect’s rules. Remove it and try again.',
      );
    if (ordered.some((f) => f.recording === 'voice'))
      await this.entitlements.check(ctx, 'messaging.voice_notes');
    if (req.greeting) {
      if (req.forwardOf)
        throw new AppError('VALIDATION_FAILED', 'A greeting card can’t also be a forward');
      await this.greetings.assertAllowed(ctx.tenantId, req.greeting.occasionId);
    }
    if (req.avatarSticker && (req.forwardOf || req.greeting))
      throw new AppError(
        'VALIDATION_FAILED',
        'An avatar sticker can’t also be a forward or a card',
      );
    if (req.avatarSticker) {
      await this.entitlements.checkAvatarSticker(ctx, req.avatarSticker.sticker);
      // Own words on a sticker are its text too, so the safety check and search read them.
      if (req.avatarSticker.words)
        req.content.text = avatarStickerText(req.avatarSticker.sticker, req.avatarSticker.words);
    }
    if (req.sticker) {
      if (req.forwardOf || req.greeting || req.avatarSticker || attachmentIds.length)
        throw new AppError(
          'VALIDATION_FAILED',
          'A sticker can’t also be a forward, card, avatar sticker or carry files',
        );
      await this.entitlements.check(ctx, 'messaging.stickers');
    }
    if (req.creative) {
      // Creative Studio (docs/creative-studio.md): always sent on its own.
      if (
        req.forwardOf ||
        req.greeting ||
        req.avatarSticker ||
        req.sticker ||
        req.loop ||
        req.gif ||
        req.temporary ||
        attachmentIds.length
      )
        throw new AppError(
          'VALIDATION_FAILED',
          'Send this from the Creative Studio on its own, then send the rest separately.',
        );
      req.creative = await this.creative.prepareSend(ctx, req.creative);
      if (req.creative.kind === 'card' || req.creative.kind === 'html')
        await this.greetings.assertAllowed(ctx.tenantId, req.creative.card.occasion);
    }
    if (
      req.loop &&
      (req.forwardOf || req.greeting || req.avatarSticker || req.sticker || req.temporary)
    )
      throw new AppError(
        'VALIDATION_FAILED',
        'A Loop component is sent on its own. Send it, then send the rest separately.',
      );
    // Loop components (docs/loop-components.md): the record rides on the message.
    const loop = req.loop
      ? await this.prepareLoop(ctx, req.conversationId, req.loop, req.clientMessageId)
      : null;
    if (
      req.gif &&
      (req.forwardOf ||
        req.greeting ||
        req.avatarSticker ||
        req.sticker ||
        req.loop ||
        req.temporary)
    )
      throw new AppError(
        'VALIDATION_FAILED',
        'A GIF can’t also be a forward, card, sticker or temporary message',
      );
    // GIFs (docs/gifs.md): signed provider links checked, library/earlier GIFs copied in.
    const gif = req.gif
      ? await this.gifs.prepareSend(ctx, req.gif, req.conversationId, ordered)
      : null;
    if (req.temporary && (req.forwardOf || req.greeting || req.avatarSticker || req.sticker))
      throw new AppError(
        'VALIDATION_FAILED',
        'A temporary message can’t also be a forward, card or sticker',
      );
    // Temporary messages (docs/temporary-messages.md): limits stored now, enforced on viewing.
    const temporary = req.temporary
      ? prepareTemporary(req.temporary, req.content.text, ordered, conversation.disappearingSeconds)
      : null;
    const recipients = temporary
      ? (await this.conversations.memberIds(ctx.tenantId, req.conversationId)).filter(
          (id) => id !== ctx.userId,
        )
      : null;
    const forward = req.forwardOf
      ? await this.prepareForward(ctx, req.forwardOf, req.conversationId, ordered.length)
      : null;
    if (ordered.length || gif) await this.conversations.assertCanSendFiles(ctx, conversation);
    if (forward)
      await this.conversations.assertNoFiles(
        ctx,
        forward.copies.length > 0 || !!forward.gif || !!forward.creative,
      );
    // Platform safety (docs/safety.md): the one server-side check every chat text goes through.
    const surface = chatSurface(conversation);
    if (surface)
      await this.safety.check(ctx, {
        surface,
        texts: [
          req.content.text,
          ...(loop ? loopTexts(loop) : []),
          req.creative && creativeText(req.creative, req.content.text),
          forward?.snapshot.text as string | undefined,
          gif?.metadata.title,
          ...ordered.map((f) => f.fileName),
        ],
        conversationId: req.conversationId,
        mentions: (req.content.mentions ?? []).length > 0,
        files: ordered.map((f) => ({ name: f.fileName, type: f.mimeType, size: f.sizeBytes })),
        submissionId: req.clientMessageId,
      });

    let doc: MessageDoc;
    try {
      doc = await withLock(this.redis, this.lockKey(ctx.tenantId, req.conversationId), async () => {
        const seq = await this.nextSequence(ctx.tenantId, req.conversationId, true);
        return t.messages.insertOne({
          conversationId: req.conversationId,
          clientMessageId: req.clientMessageId,
          senderId: ctx.userId,
          senderDeviceId: ctx.deviceId,
          messageType: 'text',
          content: {
            // A component's text is its plain-text summary (search, archive, older apps).
            text: loop
              ? loopPlainText(publicLoop(loop))
              : req.creative
                ? creativeText(req.creative, req.content.text)
                : req.content.text,
            mentions: req.content.mentions ?? [],
          },
          attachmentIds: [
            ...attachmentIds,
            ...(forward?.copies.map((c) => c._id) ?? []),
            ...(gif?.copies.map((c) => c._id) ?? []),
          ],
          attachments: [...ordered, ...(forward?.copies ?? []), ...(gif?.copies ?? [])].map(
            (f) => ({
              attachmentId: f._id,
              fileName: f.fileName,
              mimeType: f.mimeType,
              sizeBytes: f.sizeBytes,
              width: f.width,
              height: f.height,
              createdAt: f.createdAt,
              recording: f.recording ?? null,
              durationMs: f.durationMs ?? null,
              ...(f.screen ? { screen: f.screen.status } : {}),
            }),
          ),
          replyToMessageId: req.replyToMessageId ?? null,
          serverSequence: seq,
          changeSequence: seq,
          createdAt: new Date(),
          editedAt: null,
          deletedAt: null,
          metadata: {
            ...(req.composedAt ? { composedAt: req.composedAt } : {}),
            ...(forward ? { forwarded: forward.snapshot } : {}),
            ...(forward?.gif ? { gif: forward.gif } : {}),
            ...(gif ? { gif: gif.metadata } : {}),
            ...(req.greeting ? { greeting: req.greeting } : {}),
            ...(req.avatarSticker ? { avatarSticker: req.avatarSticker } : {}),
            ...(req.sticker ? { sticker: req.sticker } : {}),
            ...(req.creative ? { creative: req.creative } : {}),
            ...(forward?.creative ? { creative: forward.creative } : {}),
            ...(threadRootId
              ? { thread: { rootId: threadRootId, alsoInChat: req.thread?.alsoInChat ?? false } }
              : {}),
            ...(temporary ?? expiresMeta(conversation.disappearingSeconds)),
          },
          ...(recipients ? { recipients, viewSessions: [] } : {}),
          ...(loop ? { loop, loopCheckAt: loopNextCheck(loop) } : {}),
        });
      });
    } catch (e) {
      // Lost a race with a concurrent retry of the same clientMessageId (leaves a harmless sequence gap).
      if (e instanceof MongoServerError && e.code === 11000) {
        const winner = await t.messages.findOne({ clientMessageId: req.clientMessageId });
        if (winner) return this.duplicateAck(ctx, winner, req.conversationId);
      }
      throw e;
    }

    if (req.avatarSticker) {
      // Trending avatar reactions: one counter per sticker per day (no sender kept).
      void t.avatar_sticker_stats
        .updateOne(
          { day: new Date().toISOString().slice(0, 10), sticker: req.avatarSticker.sticker },
          { $inc: { n: 1 }, $setOnInsert: { _id: newId() } },
          { upsert: true },
        )
        .catch(() => undefined);
    }

    if (attachmentIds.length) {
      await t.attachments.updateMany(
        { _id: { $in: attachmentIds }, messageId: null },
        { $set: { messageId: doc._id, ...(temporary ? { temporary: true } : {}) } },
      );
    }
    // Forwarded files become rows of the target conversation that share the original bytes.
    if (forward?.copies.length)
      await t.attachments.insertMany(forward.copies.map((c) => ({ ...c, messageId: doc._id })));
    for (const c of forward?.copies ?? [])
      if (c.screen) this.screener.later({ ...c, tenantId: ctx.tenantId });
    if (gif?.copies.length)
      await t.attachments.insertMany(gif.copies.map((c) => ({ ...c, messageId: doc._id })));
    // A check that ended while the message was being sent.
    if (ordered.some((f) => f.screen))
      for (const f of await t.attachments.find({ _id: { $in: attachmentIds } }).toArray())
        await this.markAttachmentScreen(f, f.screen?.status ?? null);
    const message = toMessage(doc);
    this.realtime.toConversation(ctx.tenantId, req.conversationId, 'message:new', message);
    // Archived Chats: bring it back for people who chose "Restore chats on new messages".
    void this.conversations
      .restoreOnNewMessage(ctx.tenantId, req.conversationId, ctx.userId)
      .catch((e) => this.log.warn(`archive restore failed for ${doc._id}: ${String(e)}`));
    // Delete chat (for me): a new message brings the chat back, without the old history.
    void this.conversations
      .reviveDeletedChats(ctx.tenantId, req.conversationId)
      .catch((e) => this.log.warn(`deleted chat revive failed for ${doc._id}: ${String(e)}`));
    try {
      if (!opts.quiet)
        await this.notifications.onMessageCreated(ctx.tenantId, doc, replyParentSenderId);
    } catch (e) {
      // The message is committed and delivered; a missed notification must not fail the send.
      this.log.error(`notification fan-out failed for ${doc._id}: ${String(e)}`);
    }
    // Webhook subscribers of linked (module record) conversations. Best effort, never blocks.
    void this.webhooks
      .onMessageCreated(ctx.tenantId, doc)
      .catch((e) => this.log.warn(`webhook fan-out failed for ${doc._id}: ${String(e)}`));
    // Friend and community streaks (docs/streaks.md). Never blocks or fails the send.
    if (!opts.quiet) void this.streaks.onMessage(ctx.tenantId, doc);
    if (conversation.business)
      this.businessChats.emit({
        type: 'wrote',
        businessId: conversation.business.businessId,
        userId: ctx.userId,
        conversationId: conversation._id,
        messageId: doc._id,
        text: doc.content.text,
        at: doc.createdAt,
        answer: !!opts.answer,
        ...(typeof opts.answer === 'object' ? { option: opts.answer.option } : {}),
      });
    // A birthday card in a DM counts as wishing them (Home and bell clear everywhere).
    const other = conversation.dmKey?.split(':').find((id) => id !== ctx.userId);
    if (req.greeting?.occasionId === 'birthday' && conversation.kind === 'dm' && other)
      void this.celebrations
        .greetedInChat(ctx.tenantId, ctx.userId, other)
        .catch((e) => this.log.warn(`birthday greeting wish failed for ${doc._id}: ${String(e)}`));
    return { clientMessageId: req.clientMessageId, message, duplicate: false };
  }

  /** Builds a Loop component's record from the composer's draft (members only, size limits). */
  private async prepareLoop(
    ctx: TenantContext,
    conversationId: string,
    draft: LoopDraft,
    clientMessageId: string,
  ): Promise<LoopRecord> {
    const members = await this.conversations.memberIds(ctx.tenantId, conversationId);
    try {
      return loopRecordFromDraft(draft, {
        componentId: clientMessageId,
        userId: ctx.userId,
        now: new Date(),
        members,
      });
    } catch (e) {
      if (e instanceof LoopOpError) throw new AppError('VALIDATION_FAILED', e.message);
      throw e;
    }
  }

  /**
   * Checks a forward and builds what the new message carries: a snapshot of the original (the
   * first original when forwarding a forward) and copies of its files for the target.
   */
  private async prepareForward(
    ctx: TenantContext,
    sourceId: string,
    targetConversationId: string,
    ownFiles: number,
  ) {
    const t = this.db.for(ctx.tenantId);
    const src = await t.messages.findOne({ _id: sourceId });
    if (!src || src.deletedAt || src.messageType !== 'text' || src.poll || src.loop)
      throw new AppError('VALIDATION_FAILED', 'That message can’t be forwarded');
    // Not readable looks like not found, so private ids do not leak.
    const { conversation } = await this.conversations.authorize(
      ctx,
      src.conversationId,
      'conversation.read',
    );
    if (conversation.allowForwarding === false && src.conversationId !== targetConversationId)
      throw forbidden('Forwarding is turned off in that conversation');
    const temp = src.metadata?.temporary as { allowForward?: boolean } | undefined;
    if (temp && !temp.allowForward && src.senderId !== ctx.userId)
      throw forbidden('The sender didn’t allow forwarding this temporary message');
    const prior = src.metadata?.forwarded as Record<string, unknown> | undefined;
    const names = async () => {
      if (conversation.kind !== 'dm') return conversation.name ? `#${conversation.name}` : null;
      const other = (await this.conversations.memberIds(ctx.tenantId, conversation._id)).find(
        (id) => id !== ctx.userId,
      );
      const u = other ? await t.users.findOne({ _id: other }) : null;
      return u?.displayName ?? null;
    };
    const snapshot =
      prior && typeof prior.messageId === 'string'
        ? prior
        : {
            messageId: src._id,
            conversationId: src.conversationId,
            senderId: src.senderId,
            text: src.content.text,
            createdAt: src.createdAt.toISOString(),
            from:
              conversation.kind === 'group'
                ? (conversation.name ?? null)
                : conversation.kind === 'personal'
                  ? null // never reveal someone's Personal Space
                  : await names(),
          };
    const live = (src.attachments ?? []).filter((a) => !a.deletedAt);
    if (live.length + ownFiles > MAX_ATTACHMENTS_PER_MESSAGE)
      throw new AppError('VALIDATION_FAILED', 'Too many files to forward with this message');
    const originals = live.length
      ? await t.attachments
          .find({ _id: { $in: live.map((a) => a.attachmentId) }, deletedAt: null, status: 'ready' })
          .toArray()
      : [];
    if (originals.some((o) => o.security))
      throw new AppError(
        'VALIDATION_FAILED',
        'That file was blocked because it is dangerous, so it can’t be forwarded',
      );
    // Known files and links pass at once; ones from before the security gate are checked now.
    const going = { surface: 'other', conversationId: targetConversationId };
    for (const o of originals) await this.security.stored(ctx, o, going);
    const text = await this.security.cleanText(ctx, String(snapshot.text ?? ''), going);
    if (text !== snapshot.text) snapshot.text = text;
    const waiting = originals.find((o) => o.screen);
    if (waiting)
      throw new AppError(
        'VALIDATION_FAILED',
        waiting.screen!.status === 'blocked'
          ? 'That file was blocked, so it can’t be forwarded'
          : 'That file is still being checked. Please try again later.',
      );
    const now = new Date();
    // Files in someone's Personal Space are private and unchecked until they are shared.
    const check = await Promise.all(
      originals.map(
        async (o) =>
          conversation.kind === 'personal' &&
          (await this.screener.needed({ ...o, conversationId: targetConversationId })),
      ),
    );
    const copies: (Omit<AttachmentDoc, 'tenantId'> & { _id: string })[] = originals.map((o, i) => ({
      ...o,
      _id: newId(),
      conversationId: targetConversationId,
      uploaderId: ctx.userId,
      messageId: null,
      createdAt: now,
      copyOf: o.copyOf ?? o._id,
      callId: null,
      screen: check[i] ? { status: 'checking' as const, at: now } : null,
    }));
    // A forwarded GIF stays a GIF (its file, if any, is among the copies).
    const gif = src.metadata?.gif && typeof src.metadata.gif === 'object' ? src.metadata.gif : null;
    // 3D and animated emoji stay as they were sent.
    return { snapshot, copies, gif, creative: creativeOf(src) };
  }

  private duplicateAck(
    ctx: TenantContext,
    existing: MessageDoc,
    conversationId: string,
  ): SendMessageAck {
    if (existing.senderId !== ctx.userId || existing.conversationId !== conversationId) {
      throw new AppError('CONFLICT', 'clientMessageId already used for a different message');
    }
    return {
      clientMessageId: existing.clientMessageId,
      message: toMessage(existing),
      duplicate: true,
    };
  }

  async edit(ctx: TenantContext, messageId: string, input: unknown): Promise<Message> {
    const req = parse(EditMessageRequestSchema, input);
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m) throw notFound('Message');
    const { conversation: editIn } = await this.conversations.authorize(
      ctx,
      m.conversationId,
      'message.edit.own',
    );
    if (m.senderId !== ctx.userId || m.messageType === 'system')
      throw new AppError('FORBIDDEN', 'You can only edit your own messages');
    if (m.poll)
      throw new AppError('CONFLICT', 'Polls can’t be edited. Close it and start a new one.');
    if (m.game) throw new AppError('CONFLICT', 'Game invites can’t be edited.');
    if (m.loop)
      throw new AppError('CONFLICT', 'Edit a Loop component right inside it, not as text.');
    if (m.metadata?.temporary)
      throw new AppError('CONFLICT', 'Temporary messages can’t be edited.');
    if (m.metadata?.creative)
      throw new AppError('CONFLICT', 'Creative Studio messages can’t be edited. Send a new one.');
    if (m.deletedAt) throw new AppError('CONFLICT', 'Message was deleted');
    await this.entitlements.check(ctx, 'messaging.editing');
    await this.editing.assertCanEdit(ctx, m);
    if (req.content.text !== m.content.text) await this.conversations.assertCanEditTo(ctx, editIn);
    const editSurface = chatSurface(editIn);
    if (editSurface && req.content.text !== m.content.text)
      await this.safety.check(ctx, {
        surface: editSurface,
        texts: [req.content.text],
        mentions: (req.content.mentions ?? []).length > 0,
        target: { type: 'submission', id: m._id },
      });
    await flushArchive(ctx.tenantId, m.conversationId);
    let version = 0;
    const updated = await withLock(
      this.redis,
      this.lockKey(ctx.tenantId, m.conversationId),
      async () => {
        // Re-read under the lock: the version kept must be the text this edit replaces.
        const cur = await t.messages.findOne({ _id: messageId, deletedAt: null });
        if (!cur) return null;
        const mentions = req.content.mentions ?? [];
        // A retried request (same text) changes nothing and keeps no extra version.
        if (cur.content.text === req.content.text) return cur;
        const at = new Date();
        version = await this.editing.keepVersion(ctx.tenantId, cur, ctx.userId, at);
        const seq = await this.nextSequence(ctx.tenantId, m.conversationId, false);
        return t.messages.findOneAndUpdate(
          { _id: messageId, deletedAt: null },
          {
            $set: {
              content: { text: req.content.text, mentions },
              editedAt: at,
              changeSequence: seq,
            },
          },
          { returnDocument: 'after' },
        );
      },
    );
    if (!updated) throw new AppError('CONFLICT', 'Message was deleted');
    if (version) await this.editing.recordEdit(ctx, updated, version);
    const dto = toMessage(updated);
    this.realtime.toConversation(ctx.tenantId, m.conversationId, 'message:updated', dto);
    return dto;
  }

  /**
   * Posts a server-authored system message (for example a call card) on behalf of `senderId`.
   * It syncs and renders like any message but never notifies, and members cannot edit it.
   */
  async postSystem(
    tenantId: string,
    conversationId: string,
    senderId: string,
    text: string,
    metadata: Record<string, unknown>,
    attachments: AttachmentSnapshot[] = [],
  ): Promise<Message> {
    const t = this.db.for(tenantId);
    const doc = await withLock(this.redis, this.lockKey(tenantId, conversationId), async () => {
      const seq = await this.nextSequence(tenantId, conversationId, true);
      return t.messages.insertOne({
        conversationId,
        clientMessageId: uuidv7(),
        senderId,
        senderDeviceId: 'server',
        messageType: 'system',
        content: { text, mentions: [] },
        attachmentIds: attachments.map((a) => a.attachmentId),
        ...(attachments.length ? { attachments } : {}),
        replyToMessageId: null,
        serverSequence: seq,
        changeSequence: seq,
        createdAt: new Date(),
        editedAt: null,
        deletedAt: null,
        metadata,
      });
    });
    const message = toMessage(doc);
    this.realtime.toConversation(tenantId, conversationId, 'message:new', message);
    return message;
  }

  /**
   * A text message from an external meeting guest (see GuestsService). The sender is the
   * guest's identity, never a user id, and `metadata.guest` carries their name.
   */
  async postGuest(
    tenantId: string,
    conversationId: string,
    guest: { guestId: string; name: string },
    text: string,
  ): Promise<Message> {
    const t = this.db.for(tenantId);
    const doc = await withLock(this.redis, this.lockKey(tenantId, conversationId), async () => {
      const seq = await this.nextSequence(tenantId, conversationId, true);
      return t.messages.insertOne({
        conversationId,
        clientMessageId: uuidv7(),
        senderId: `guest:${guest.guestId}`,
        senderDeviceId: 'guest',
        messageType: 'text',
        content: { text, mentions: [] },
        attachmentIds: [],
        replyToMessageId: null,
        serverSequence: seq,
        changeSequence: seq,
        createdAt: new Date(),
        editedAt: null,
        deletedAt: null,
        metadata: { guest: { guestId: guest.guestId, name: guest.name } },
      });
    });
    const message = toMessage(doc);
    this.realtime.toConversation(tenantId, conversationId, 'message:new', message);
    return message;
  }

  /**
   * A message of a workspace's business account in a person's chat (docs/broadcasts.md →
   * SampConnect). The same `clientMessageId` never posts twice. The caller has checked consent.
   */
  async postBusiness(
    tenantId: string,
    conversationId: string,
    senderId: string,
    clientMessageId: string,
    text: string,
    metadata: Record<string, unknown>,
  ): Promise<MessageDoc> {
    const t = this.db.for(tenantId);
    let doc: MessageDoc;
    try {
      doc = await withLock(this.redis, this.lockKey(tenantId, conversationId), async () => {
        const seq = await this.nextSequence(tenantId, conversationId, true);
        return t.messages.insertOne({
          conversationId,
          clientMessageId,
          senderId,
          senderDeviceId: 'server',
          messageType: 'text',
          content: { text, mentions: [] },
          attachmentIds: [],
          replyToMessageId: null,
          serverSequence: seq,
          changeSequence: seq,
          createdAt: new Date(),
          editedAt: null,
          deletedAt: null,
          metadata,
        });
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      return (await t.messages.findOne({ clientMessageId }))!;
    }
    this.realtime.toConversation(tenantId, conversationId, 'message:new', toMessage(doc));
    await Promise.all([
      this.conversations.restoreOnNewMessage(tenantId, conversationId, senderId),
      this.conversations.reviveDeletedChats(tenantId, conversationId),
      this.notifications.onMessageCreated(tenantId, doc, null),
    ]).catch((e) => this.log.warn(`after business message ${doc._id}: ${String(e)}`));
    return doc;
  }

  /** The person pressed an answer button. Only the first press counts; null = already pressed. */
  async pickBusinessButton(
    tenantId: string,
    messageId: string,
    buttonId: string,
  ): Promise<Message | null> {
    const t = this.db.for(tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m || m.deletedAt) return null;
    return withLock(this.redis, this.lockKey(tenantId, m.conversationId), async () => {
      const open = await t.messages.countDocuments({
        _id: messageId,
        'metadata.business.picked': null,
      });
      if (!open) return null;
      const seq = await this.nextSequence(tenantId, m.conversationId, false);
      const updated = await t.messages.findOneAndUpdate(
        { _id: messageId, deletedAt: null },
        { $set: { 'metadata.business.picked': buttonId, changeSequence: seq } as never },
        { returnDocument: 'after' },
      );
      if (!updated) return null;
      const dto = toMessage(updated);
      this.realtime.toConversation(tenantId, m.conversationId, 'message:updated', dto);
      return dto;
    });
  }

  /** Keeps a work card current (its task or approval changed); who gave it and why stay. */
  async patchWorkCard(
    tenantId: string,
    messageId: string,
    text: string,
    now: { title: string; status: string; summary: string },
  ): Promise<Message | null> {
    const m = await this.db.for(tenantId).messages.findOne({ _id: messageId });
    const work = m?.metadata?.work;
    if (!m || !work) return null;
    const next = { ...m.metadata, work: { ...work, ...now } };
    if (m.content.text === text && JSON.stringify(next) === JSON.stringify(m.metadata)) return null;
    return this.updateSystem(tenantId, messageId, text, next);
  }

  /** Replaces a system message's text and metadata (for example when a call ends). */
  async updateSystem(
    tenantId: string,
    messageId: string,
    text: string,
    metadata: Record<string, unknown>,
  ): Promise<Message | null> {
    const t = this.db.for(tenantId);
    const m = await t.messages.findOne({ _id: messageId, messageType: 'system' });
    if (!m || m.deletedAt) return null;
    const updated = await withLock(
      this.redis,
      this.lockKey(tenantId, m.conversationId),
      async () => {
        const seq = await this.nextSequence(tenantId, m.conversationId, false);
        return t.messages.findOneAndUpdate(
          { _id: messageId, deletedAt: null },
          { $set: { content: { text, mentions: [] }, metadata, changeSequence: seq } },
          { returnDocument: 'after' },
        );
      },
    );
    if (!updated) return null;
    const dto = toMessage(updated);
    this.realtime.toConversation(tenantId, m.conversationId, 'message:updated', dto);
    return dto;
  }

  /**
   * Marks one attachment on a message as deleted (its bytes are gone) so every device shows
   * "deleted" instead of a broken player. Bumps changeSequence so it syncs offline.
   */
  async markAttachmentDeleted(
    tenantId: string,
    messageId: string,
    attachmentId: string,
    at: Date,
  ): Promise<Message | null> {
    const t = this.db.for(tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m) return null;
    const updated = await withLock(
      this.redis,
      this.lockKey(tenantId, m.conversationId),
      async () => {
        const seq = await this.nextSequence(tenantId, m.conversationId, false);
        return t.messages.findOneAndUpdate(
          { _id: messageId, 'attachments.attachmentId': attachmentId },
          { $set: { 'attachments.$.deletedAt': at, changeSequence: seq } },
          { returnDocument: 'after' },
        );
      },
    );
    if (!updated) return null;
    const dto = toMessage(updated);
    this.realtime.toConversation(tenantId, m.conversationId, 'message:updated', dto);
    return dto;
  }

  /** A file on a message was checked, held or blocked: every device shows it (docs/safety.md). */
  private async markAttachmentScreen(a: AttachmentDoc, screen: SafetyScreen | null) {
    if (!a.messageId) return;
    const t = this.db.for(a.tenantId);
    const m = await t.messages.findOne({ _id: a.messageId });
    const now = m?.attachments?.find((x) => x.attachmentId === a._id);
    if (!m || !now || (now.screen ?? null) === screen) return;
    const updated = await withLock(
      this.redis,
      this.lockKey(a.tenantId, m.conversationId),
      async () => {
        const seq = await this.nextSequence(a.tenantId, m.conversationId, false);
        return t.messages.findOneAndUpdate(
          { _id: m._id, 'attachments.attachmentId': a._id },
          { $set: { 'attachments.$.screen': screen, changeSequence: seq } },
          { returnDocument: 'after' },
        );
      },
    );
    if (updated)
      this.realtime.toConversation(
        a.tenantId,
        m.conversationId,
        'message:updated',
        toMessage(updated),
      );
  }

  /** Soft delete: content is erased and a tombstone syncs to every device. */
  async remove(ctx: TenantContext, messageId: string): Promise<Message> {
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m) throw notFound('Message');
    await this.conversations.authorize(
      ctx,
      m.conversationId,
      m.senderId === ctx.userId && m.messageType !== 'system'
        ? 'message.delete.own'
        : 'message.delete.any',
    );
    if (m.deletedAt) return toMessage(m);
    return this.tombstone(ctx.tenantId, m, ctx.userId);
  }

  /**
   * SampConnect Network moderation: a platform operator or community moderator removes a
   * reported message. Authorization is done by the caller (ModerationService).
   */
  async removeAsModerator(
    tenantId: string,
    messageId: string,
    byUserId: string,
  ): Promise<Message | null> {
    const m = await this.db.for(tenantId).messages.findOne({ _id: messageId });
    if (!m) return null;
    if (m.deletedAt) return toMessage(m);
    return this.tombstone(tenantId, m, byUserId, true);
  }

  /**
   * Runs `fn` under the conversation lock with a fresh changeSequence (for changes made by
   * other services, such as delete for me and restore, so cursor sync carries them).
   */
  async withNextSequence<T>(
    tenantId: string,
    conversationId: string,
    fn: (seq: number) => Promise<T>,
  ): Promise<T> {
    return withLock(this.redis, this.lockKey(tenantId, conversationId), async () =>
      fn(await this.nextSequence(tenantId, conversationId, false)),
    );
  }

  /**
   * Delete for everyone. With `keepHistory` the edit history stays until the Undo window ends
   * (MessageLifecycleService drops it then); `expired` marks a disappearing message whose time
   * is up, which apps remove entirely instead of showing "This message was deleted".
   */
  async tombstone(
    tenantId: string,
    m: MessageDoc,
    byUserId: string,
    moderated = false,
    opts: { keepHistory?: boolean; expired?: boolean } = {},
  ): Promise<Message> {
    const t = this.db.for(tenantId);
    // The compliance archive keeps the original before it is blanked (docs/compliance.md).
    await flushArchive(tenantId, m.conversationId);
    const updated = await withLock(
      this.redis,
      this.lockKey(tenantId, m.conversationId),
      async () => {
        const seq = await this.nextSequence(tenantId, m.conversationId, false);
        return t.messages.findOneAndUpdate(
          { _id: m._id },
          {
            $set: {
              content: { text: '', mentions: [] },
              pinned: null,
              deletedAt: new Date(),
              changeSequence: seq,
              metadata: opts.expired
                ? { expired: true, expiredAt: new Date().toISOString() }
                : { deletedBy: byUserId, ...(moderated ? { moderated: true } : {}) },
              // A disappearing message leaves nothing behind, not even file names.
              ...(opts.expired ? { attachments: [], attachmentIds: [] } : {}),
            },
          },
          { returnDocument: 'after' },
        );
      },
    );
    const dto = toMessage(updated!);
    this.realtime.toConversation(tenantId, m.conversationId, 'message:updated', dto);
    if (!opts.keepHistory) await this.editing.forget(tenantId, m._id);
    await this.notifications.onMessageDeleted(tenantId, m._id);
    return dto;
  }

  /**
   * Idempotent reaction toggle. A real change bumps changeSequence (so cursor sync
   * carries it to every device) and is broadcast as `message:updated`; a no-op returns
   * the current message without touching the sequence.
   */
  async react(ctx: TenantContext, input: unknown): Promise<Message> {
    const req = parse(SetReactionRequestSchema, input);
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne({ _id: req.messageId });
    if (!m) throw notFound('Message');
    await this.conversations.authorize(ctx, m.conversationId, 'message.react');
    if (m.deletedAt) throw new AppError('CONFLICT', 'Message was deleted');
    await this.rateLimit.consume('reaction', `${ctx.tenantId}:${ctx.userId}`);
    // Avatar reactions follow the workspace's Avatar stickers rule; taking one away always works.
    const avatarRx = avatarReactionOf(req.emoji);
    if (avatarRx && req.op === 'add') await this.entitlements.checkAvatarSticker(ctx, avatarRx.id);

    const result = await withLock(
      this.redis,
      this.lockKey(ctx.tenantId, m.conversationId),
      async () => {
        // Re-read inside the lock: every reaction write for this conversation is serialized here.
        const cur = await t.messages.findOne({ _id: req.messageId });
        if (!cur || cur.deletedAt) throw new AppError('CONFLICT', 'Message was deleted');
        const reactions = (cur.reactions ?? []).map((r) => ({ ...r, userIds: [...r.userIds] }));
        const existing = reactions.find((r) => r.emoji === req.emoji);
        const has = existing?.userIds.includes(ctx.userId) ?? false;
        if (req.op === 'add' ? has : !has) return { doc: cur, changed: false };
        if (req.op === 'add') {
          if (existing) existing.userIds.push(ctx.userId);
          else {
            if (reactions.length >= MAX_REACTIONS_PER_MESSAGE) {
              throw new AppError(
                'VALIDATION_FAILED',
                'This message has too many different reactions',
              );
            }
            reactions.push({ emoji: req.emoji, userIds: [ctx.userId] });
          }
        } else {
          existing!.userIds = existing!.userIds.filter((u) => u !== ctx.userId);
        }
        const next = reactions.filter((r) => r.userIds.length > 0);
        const seq = await this.nextSequence(ctx.tenantId, m.conversationId, false);
        const doc = await t.messages.findOneAndUpdate(
          { _id: req.messageId },
          { $set: { reactions: next, changeSequence: seq } },
          { returnDocument: 'after' },
        );
        return { doc: doc!, changed: true };
      },
    );
    const dto = toMessage(result.doc);
    if (result.changed) {
      this.realtime.toConversation(ctx.tenantId, m.conversationId, 'message:updated', dto);
      // Like WhatsApp: "Ravi reacted ❤️ to your message", outside the app too.
      if (req.op === 'add' && m.senderId !== ctx.userId)
        void this.notifications
          .onMessageReaction(ctx.tenantId, result.doc, ctx.userId, req.emoji)
          .catch((e) => this.log.warn(`reaction push failed for ${m._id}: ${String(e)}`));
    }
    return dto;
  }

  /**
   * Takes your avatar out of avatar stickers you sent (docs/avatar-studio.md → Delete): each one
   * becomes its plain caption ("👋 Hi"), so conversations never break. Conversations in `skip`
   * (legal holds) keep theirs. Reactions need nothing: they draw your current avatar, or the
   * emoji when there is none. Every device syncs the change.
   */
  async forgetAvatarStickers(
    ctx: TenantContext,
    skip: ReadonlySet<string>,
  ): Promise<{ removed: number; kept: number }> {
    const t = this.db.for(ctx.tenantId);
    const mine = await t.messages
      .find(
        { senderId: ctx.userId, 'metadata.avatarSticker': { $exists: true }, deletedAt: null },
        { projection: { _id: 1, conversationId: 1 } },
      )
      .limit(5000)
      .toArray();
    let removed = 0;
    let kept = 0;
    const byConversation = new Map<string, string[]>();
    for (const m of mine) {
      if (skip.has(m.conversationId)) kept++;
      else
        byConversation.set(m.conversationId, [
          ...(byConversation.get(m.conversationId) ?? []),
          m._id,
        ]);
    }
    for (const [conversationId, ids] of byConversation) {
      const docs = await withLock(
        this.redis,
        this.lockKey(ctx.tenantId, conversationId),
        async () => {
          const out: MessageDoc[] = [];
          for (const id of ids) {
            const seq = await this.nextSequence(ctx.tenantId, conversationId, false);
            const doc = await t.messages.findOneAndUpdate(
              { _id: id, 'metadata.avatarSticker': { $exists: true } },
              { $unset: { 'metadata.avatarSticker': '' }, $set: { changeSequence: seq } },
              { returnDocument: 'after' },
            );
            if (doc) out.push(doc);
          }
          return out;
        },
      );
      removed += docs.length;
      for (const d of docs)
        this.realtime.toConversation(ctx.tenantId, conversationId, 'message:updated', toMessage(d));
    }
    return { removed, kept };
  }

  /** Who reacted with what (docs/messaging.md → Reactions); members of the chat only. */
  async reactors(ctx: TenantContext, messageId: string): Promise<MessageReactors> {
    const m = await this.db.for(ctx.tenantId).messages.findOne({ _id: messageId });
    if (!m || m.deletedAt) throw notFound('Message');
    await this.conversations.authorize(ctx, m.conversationId, 'conversation.read');
    return {
      messageId,
      reactions: (m.reactions ?? [])
        .filter((r) => r.userIds.length > 0)
        .map((r) => ({ emoji: r.emoji, userIds: [...r.userIds] })),
    };
  }

  // ---------- polls ----------

  /** Post a poll. Idempotent on clientMessageId, like an ordinary send. */
  async createPoll(ctx: TenantContext, conversationId: string, input: unknown): Promise<Message> {
    const req = parse(CreatePollRequestSchema, input);
    const t = this.db.for(ctx.tenantId);
    const existing = await t.messages.findOne({ clientMessageId: req.clientMessageId });
    if (existing) return this.duplicateAck(ctx, existing, conversationId).message;
    await this.rateLimit.consume('message_send', `${ctx.tenantId}:${ctx.userId}`);
    const { conversation } = await this.conversations.authorize(
      ctx,
      conversationId,
      'message.send',
    );
    const pollSurface = chatSurface(conversation);
    if (pollSurface)
      await this.safety.check(ctx, {
        surface: pollSurface,
        texts: [req.question, ...req.options],
        conversationId,
      });
    const closesAt = req.closesAt ? new Date(req.closesAt) : null;
    if (closesAt && closesAt.getTime() < Date.now() + 60_000)
      throw new AppError('VALIDATION_FAILED', 'The closing time must be at least a minute away');
    let doc: MessageDoc;
    try {
      doc = await withLock(this.redis, this.lockKey(ctx.tenantId, conversationId), async () => {
        const seq = await this.nextSequence(ctx.tenantId, conversationId, true);
        return t.messages.insertOne({
          conversationId,
          clientMessageId: req.clientMessageId,
          senderId: ctx.userId,
          senderDeviceId: ctx.deviceId,
          messageType: 'text',
          // Older clients render the question as plain text.
          content: { text: `📊 ${req.question}`, mentions: [] },
          attachmentIds: [],
          replyToMessageId: null,
          serverSequence: seq,
          changeSequence: seq,
          createdAt: new Date(),
          editedAt: null,
          deletedAt: null,
          metadata: expiresMeta(conversation.disappearingSeconds),
          poll: {
            question: req.question,
            options: req.options.map((text, i) => ({ optionId: `o${i + 1}`, text })),
            multiple: req.multiple,
            anonymous: req.anonymous,
            closesAt,
            closedAt: null,
            closedBy: null,
            votes: [],
          },
        });
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const winner = await t.messages.findOne({ clientMessageId: req.clientMessageId });
        if (winner) return this.duplicateAck(ctx, winner, conversationId).message;
      }
      throw e;
    }
    const message = toMessage(doc);
    this.realtime.toConversation(ctx.tenantId, conversationId, 'message:new', message);
    // Archived Chats: bring it back for people who chose "Restore chats on new messages".
    void this.conversations
      .restoreOnNewMessage(ctx.tenantId, conversationId, ctx.userId)
      .catch((e) => this.log.warn(`archive restore failed for ${doc._id}: ${String(e)}`));
    void this.conversations
      .reviveDeletedChats(ctx.tenantId, conversationId)
      .catch((e) => this.log.warn(`deleted chat revive failed for ${doc._id}: ${String(e)}`));
    try {
      await this.notifications.onMessageCreated(ctx.tenantId, doc, null);
    } catch (e) {
      this.log.error(`notification fan-out failed for ${doc._id}: ${String(e)}`);
    }
    return message;
  }

  /** Change a poll nobody has voted on yet (question, options, settings). */
  async editPoll(ctx: TenantContext, messageId: string, input: unknown): Promise<Message> {
    const req = parse(EditPollRequestSchema, input);
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m?.poll) throw notFound('Poll');
    const { conversation: pollIn } = await this.conversations.authorize(
      ctx,
      m.conversationId,
      'message.edit.own',
    );
    if (m.senderId !== ctx.userId) throw forbidden('Only the person who asked can edit the poll');
    if (m.deletedAt) throw new AppError('CONFLICT', 'Message was deleted');
    await this.entitlements.check(ctx, 'messaging.editing');
    await this.editing.assertCanEdit(ctx, m);
    const pollSurface = chatSurface(pollIn);
    if (pollSurface)
      await this.safety.check(ctx, {
        surface: pollSurface,
        texts: [req.question, ...req.options],
        target: { type: 'submission', id: m._id },
      });
    const closesAt = req.closesAt ? new Date(req.closesAt) : null;
    if (closesAt && closesAt.getTime() < Date.now() + 60_000)
      throw new AppError('VALIDATION_FAILED', 'The closing time must be at least a minute away');
    const doc = await withLock(
      this.redis,
      this.lockKey(ctx.tenantId, m.conversationId),
      async () => {
        const cur = await t.messages.findOne({ _id: messageId });
        if (!cur?.poll || cur.deletedAt) throw new AppError('CONFLICT', 'Message was deleted');
        if (pollClosedAt(cur.poll)) throw new AppError('CONFLICT', 'This poll is closed');
        if (cur.poll.votes.length)
          throw new AppError(
            'CONFLICT',
            'People have already voted, so the poll can’t change. Close it and start a new one.',
          );
        const seq = await this.nextSequence(ctx.tenantId, m.conversationId, false);
        return t.messages.findOneAndUpdate(
          { _id: messageId, 'poll.votes': { $size: 0 } },
          {
            $set: {
              content: { text: `📊 ${req.question}`, mentions: [] },
              poll: {
                ...cur.poll,
                question: req.question,
                // Fresh ids: nobody has voted, so nothing points at the old ones.
                options: req.options.map((text, i) => ({ optionId: `o${i + 1}`, text })),
                multiple: req.multiple,
                anonymous: req.anonymous,
                closesAt,
              },
              editedAt: new Date(),
              changeSequence: seq,
            },
          },
          { returnDocument: 'after' },
        );
      },
    );
    if (!doc)
      throw new AppError('CONFLICT', 'Someone voted at the same time; reload and try again');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'poll.edited',
      target: { type: 'message', id: messageId },
      metadata: { conversationId: m.conversationId, options: req.options.length },
    });
    const dto = toMessage(doc);
    this.realtime.toConversation(ctx.tenantId, m.conversationId, 'message:updated', dto);
    return dto;
  }

  /** Replace the caller's vote. An empty list withdraws it. */
  async votePoll(ctx: TenantContext, messageId: string, input: unknown): Promise<Message> {
    const req = parse(PollVoteRequestSchema, input);
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m?.poll) throw notFound('Poll');
    await this.conversations.authorize(ctx, m.conversationId, 'message.react');
    const optionIds = [...new Set(req.optionIds)];
    if (optionIds.some((id) => !m.poll!.options.some((o) => o.optionId === id)))
      throw new AppError('VALIDATION_FAILED', 'Unknown poll option');
    if (!m.poll.multiple && optionIds.length > 1)
      throw new AppError('VALIDATION_FAILED', 'This poll allows one choice');
    const dto = await this.mutatePoll(ctx, m, (poll) => {
      if (pollClosedAt(poll)) throw new AppError('CONFLICT', 'This poll is closed');
      const mine = poll.votes.find((v) => v.userId === ctx.userId);
      if (mine && mine.optionIds.join() === optionIds.join()) return false;
      poll.votes = optionIds.length
        ? mine
          ? poll.votes.map((v) => (v.userId === ctx.userId ? { ...v, optionIds } : v))
          : [...poll.votes, { userId: ctx.userId, optionIds, at: new Date() }]
        : poll.votes.filter((v) => v.userId !== ctx.userId);
      return true;
    });
    // Your other devices learn your choice even when the poll hides who voted.
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'poll:myVote', { messageId, optionIds });
    return dto;
  }

  /** Close voting. The author or a moderator can close. */
  async closePoll(ctx: TenantContext, messageId: string): Promise<Message> {
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m?.poll) throw notFound('Poll');
    if (m.senderId === ctx.userId)
      await this.conversations.authorize(ctx, m.conversationId, 'message.react');
    else await this.conversations.authorize(ctx, m.conversationId, 'message.delete.any');
    return this.mutatePoll(ctx, m, (poll) => {
      if (pollClosedAt(poll)) return false;
      poll.closedAt = new Date();
      poll.closedBy = ctx.userId;
      return true;
    });
  }

  /** The caller's own choice; the only way to see it in an anonymous poll. */
  async myPollVote(ctx: TenantContext, messageId: string): Promise<MyPollVote> {
    const m = await this.db.for(ctx.tenantId).messages.findOne({ _id: messageId });
    if (!m?.poll) throw notFound('Poll');
    await this.conversations.authorize(ctx, m.conversationId, 'conversation.read');
    return {
      messageId,
      optionIds: m.poll.votes.find((v) => v.userId === ctx.userId)?.optionIds ?? [],
    };
  }

  private async mutatePoll(
    ctx: TenantContext,
    m: MessageDoc,
    change: (poll: NonNullable<MessageDoc['poll']>) => boolean,
  ): Promise<Message> {
    const t = this.db.for(ctx.tenantId);
    if (m.deletedAt) throw new AppError('CONFLICT', 'Message was deleted');
    const result = await withLock(
      this.redis,
      this.lockKey(ctx.tenantId, m.conversationId),
      async () => {
        const cur = await t.messages.findOne({ _id: m._id });
        if (!cur?.poll || cur.deletedAt) throw new AppError('CONFLICT', 'Message was deleted');
        const poll = { ...cur.poll, votes: [...cur.poll.votes] };
        if (!change(poll)) return { doc: cur, changed: false };
        const seq = await this.nextSequence(ctx.tenantId, m.conversationId, false);
        const doc = await t.messages.findOneAndUpdate(
          { _id: m._id },
          { $set: { poll, changeSequence: seq } },
          { returnDocument: 'after' },
        );
        return { doc: doc!, changed: true };
      },
    );
    const dto = toMessage(result.doc);
    if (result.changed)
      this.realtime.toConversation(ctx.tenantId, m.conversationId, 'message:updated', dto);
    return dto;
  }

  /** Pin or unpin a message for everyone in the conversation. Idempotent. */
  async pin(ctx: TenantContext, messageId: string, pin: boolean): Promise<Message> {
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m) throw notFound('Message');
    await this.conversations.authorize(ctx, m.conversationId, 'message.pin');
    if (m.deletedAt) throw new AppError('CONFLICT', 'Message was deleted');
    const result = await withLock(
      this.redis,
      this.lockKey(ctx.tenantId, m.conversationId),
      async () => {
        const cur = await t.messages.findOne({ _id: messageId });
        if (!cur || cur.deletedAt) throw new AppError('CONFLICT', 'Message was deleted');
        if (!!cur.pinned === pin) return { doc: cur, changed: false };
        if (pin) {
          const pins = await t.messages.countDocuments({
            conversationId: m.conversationId,
            'pinned.pinnedAt': { $type: 'date' },
          });
          if (pins >= MAX_PINS_PER_CONVERSATION) {
            throw new AppError(
              'VALIDATION_FAILED',
              `A conversation can have up to ${MAX_PINS_PER_CONVERSATION} pinned messages`,
            );
          }
        }
        const seq = await this.nextSequence(ctx.tenantId, m.conversationId, false);
        const doc = await t.messages.findOneAndUpdate(
          { _id: messageId },
          {
            $set: {
              pinned: pin ? { pinnedBy: ctx.userId, pinnedAt: new Date() } : null,
              changeSequence: seq,
            },
          },
          { returnDocument: 'after' },
        );
        return { doc: doc!, changed: true };
      },
    );
    const dto = toMessage(result.doc);
    if (result.changed) {
      this.realtime.toConversation(ctx.tenantId, m.conversationId, 'message:updated', dto);
    }
    return dto;
  }

  async history(ctx: TenantContext, conversationId: string, query: unknown): Promise<Message[]> {
    const q = parse(ListMessagesQuerySchema, query);
    await this.conversations.authorize(ctx, conversationId, 'conversation.read');
    const docs = await this.db
      .for(ctx.tenantId)
      .messages.find(
        { conversationId, ...(q.before ? { serverSequence: { $lt: q.before } } : {}) },
        { sort: { serverSequence: -1 }, limit: q.limit },
      )
      .toArray();
    // Deleted for me and expired messages are left out (the page may come back shorter).
    const hidden = await hiddenFor(this.db.for(ctx.tenantId), ctx.userId, docs);
    return docs
      .reverse()
      .filter((d) => !hidden.has(d._id) && !isDue(d))
      .map(toMessage);
  }

  /** Delivered/read watermarks. Watermarks only move forward. */
  async ackReceipt(ctx: TenantContext, input: unknown): Promise<Receipt> {
    const req = parse(AckReceiptRequestSchema, input);
    const { conversation } = await this.conversations.authorize(
      ctx,
      req.conversationId,
      'conversation.read',
    );
    const t = this.db.for(ctx.tenantId);
    const upTo = Math.min(req.upToSequence, conversation.lastChangeSequence);
    const $max: Record<string, number> = { deliveredUpTo: upTo };
    if (req.kind === 'read') $max.readUpTo = upTo;
    const now = new Date();
    const before = await t.message_receipts.findOneAndUpdate(
      { conversationId: req.conversationId, userId: ctx.userId },
      {
        $max,
        $set: { updatedAt: now },
        $setOnInsert: {
          conversationId: req.conversationId,
          userId: ctx.userId,
          ...(req.kind === 'read' ? {} : { readUpTo: 0 }),
        },
      } as never,
      { upsert: true, returnDocument: 'before' },
    );
    const receipt = toReceipt({
      conversationId: req.conversationId,
      userId: ctx.userId,
      deliveredUpTo: Math.max(before?.deliveredUpTo ?? 0, upTo),
      readUpTo:
        req.kind === 'read' ? Math.max(before?.readUpTo ?? 0, upTo) : (before?.readUpTo ?? 0),
      updatedAt: now,
    } as never);
    // When each watermark moved, for "Seen by" times (docs/groups.md). Best effort.
    const marks: { kind: 'delivered' | 'read'; upTo: number }[] = [];
    if (upTo > (before?.deliveredUpTo ?? 0)) marks.push({ kind: 'delivered', upTo });
    if (req.kind === 'read' && upTo > (before?.readUpTo ?? 0)) marks.push({ kind: 'read', upTo });
    if (marks.length && conversation.kind !== 'personal')
      await t.receipt_marks
        .insertMany(
          marks.map((k) => ({
            conversationId: req.conversationId,
            userId: ctx.userId,
            kind: k.kind,
            upTo: k.upTo,
            at: now,
          })),
        )
        .catch(() => undefined);
    const memberCount = await t.conversation_members.countDocuments({
      conversationId: req.conversationId,
    });
    if (memberCount <= RECEIPT_TRACKING_MAX_MEMBERS) {
      // Read-receipt privacy: when anyone here turned receipts off, each member gets the
      // receipt as they may see it (receiptForViewer); otherwise one broadcast.
      const memberIds = (
        await t.conversation_members
          .find({ conversationId: req.conversationId }, { projection: { userId: 1 } })
          .toArray()
      ).map((x) => x.userId);
      const off = await receiptsOffAmong(this.db, ctx.tenantId, memberIds, this.entitlements);
      if (conversation.business && marks.length)
        this.businessChats.emit({
          type: 'seen',
          businessId: conversation.business.businessId,
          userId: ctx.userId,
          upTo,
          // Read receipts off: the business only learns that it arrived.
          read: req.kind === 'read' && !off.has(ctx.userId),
        });
      const me = await t.users.findOne({ _id: ctx.userId }, { projection: { restrictedIds: 1 } });
      const shy = new Set(me?.restrictedIds ?? []);
      if (off.size === 0 && !memberIds.some((id) => shy.has(id)))
        this.realtime.toConversation(ctx.tenantId, req.conversationId, 'receipt:updated', receipt);
      else
        for (const id of memberIds)
          this.realtime.toUser(
            ctx.tenantId,
            id,
            'receipt:updated',
            receiptForViewer(receipt, id, shy.has(id) ? new Set([...off, ctx.userId]) : off),
          );
    } else {
      this.realtime.toUser(ctx.tenantId, ctx.userId, 'receipt:updated', receipt);
    }
    return receipt;
  }
}

/** metadata.expiresAt for a message sent while disappearing messages are on. */
export function expiresMeta(seconds: number | null | undefined): { expiresAt?: string } {
  return seconds ? { expiresAt: new Date(Date.now() + seconds * 1000).toISOString() } : {};
}
