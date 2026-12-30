import { Injectable } from '@nestjs/common';
import {
  SetSharedChatThemeSchema,
  chatThemeAllowed,
  customImagesAllowed,
  type Conversation,
} from '@sampledge/contracts';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { ConversationDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { ChatThemesService } from '../chat-themes/chat-themes.controller.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { MessagesService } from './messages.service.js';

/**
 * Chat settings that change the chat for everyone in it, and so are announced in the chat and
 * notified to the others (docs/messaging.md, docs/chat-themes.md → Theme for both).
 */
@Injectable()
export class ChatSettingsService {
  constructor(
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly themes: ChatThemesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** Who may change a setting that everyone in the chat sees. */
  async authorizeShared(ctx: TenantContext, conversationId: string, what: string) {
    const r = await this.conversations.authorize(ctx, conversationId, 'conversation.read');
    if (!r.membership) throw forbidden('Only people in this chat can change this');
    const c = r.conversation;
    if (c.kind !== 'dm' && c.kind !== 'personal') {
      try {
        await this.conversations.authorizeGroupAction(
          ctx,
          conversationId,
          'editInfo',
          'conversation.rename',
        );
      } catch {
        throw forbidden(`Only group admins can change ${what}`);
      }
    }
    return r;
  }

  /**
   * Posts a notice in the chat and tells the others (in-app notification, live event and
   * push, respecting each person's mute).
   */
  async announceChange(
    ctx: TenantContext,
    conversationId: string,
    text: string,
    metadata: Record<string, unknown>,
    pushTitle: string,
  ) {
    const m = await this.messages.postSystem(
      ctx.tenantId,
      conversationId,
      ctx.userId,
      text,
      metadata,
    );
    const members = await this.conversations.memberIds(ctx.tenantId, conversationId);
    await this.notifications
      .notifyAbout(
        ctx.tenantId,
        {
          _id: m.messageId!,
          conversationId,
          senderId: ctx.userId,
          content: { text, mentions: [] },
          attachments: [],
        } as never,
        members.filter((u) => u !== ctx.userId),
        'alert',
        pushTitle,
      )
      .catch(() => undefined);
  }

  /** "Apply for both": a theme everyone in the chat sees, unless they set their own. */
  async setSharedTheme(
    ctx: TenantContext,
    conversationId: string,
    body: unknown,
  ): Promise<Conversation> {
    const { theme } = parse(SetSharedChatThemeSchema, body);
    const { conversation: c, membership } = await this.authorizeShared(
      ctx,
      conversationId,
      'the chat theme',
    );
    const t = this.db.for(ctx.tenantId);
    if (theme) {
      const policy = await this.themes.policy(ctx.tenantId);
      if (theme.background.kind === 'image') {
        // On the Connect side a picture of one's own is for oneself: "for both" would send it.
        await this.conversations.assertNoFiles(ctx, true);
        if (!customImagesAllowed(policy))
          throw forbidden('Your organization has turned off pictures in chats');
        const img = await t.chat_theme_images.findOne(
          { _id: theme.background.imageId, userId: ctx.userId },
          { projection: { _id: 1 } },
        );
        if (!img) throw new AppError('VALIDATION_FAILED', 'Upload the picture first');
      }
      if (
        theme.background.kind === 'preset' &&
        !chatThemeAllowed(theme.background.presetId, policy)
      )
        throw new AppError('VALIDATION_FAILED', 'Your organization doesn’t offer that chat theme');
    }
    const sharedTheme: ConversationDoc['sharedTheme'] = theme
      ? { ...theme, setBy: ctx.userId, updatedAt: new Date() }
      : null;
    if (!theme && !c.sharedTheme) return this.conversations.toDto(ctx, c, undefined, membership);
    const updated = await t.conversations.findOneAndUpdate(
      { _id: conversationId },
      { $set: { sharedTheme } },
      { returnDocument: 'after' },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.theme',
      target: { type: 'conversation', id: conversationId },
      metadata: { name: theme?.name ?? null, kind: theme?.background.kind ?? null },
    });
    const who = c.kind === 'dm' ? 'both of you' : 'everyone';
    await this.announceChange(
      ctx,
      conversationId,
      theme
        ? `Changed the chat theme to “${theme.name}” for ${who}.`
        : 'Removed the shared chat theme.',
      { sharedTheme: { name: theme?.name ?? null, by: ctx.userId } },
      'Chat theme changed',
    );
    const members = await this.conversations.memberIds(ctx.tenantId, conversationId);
    return this.conversations.announce(ctx, updated!, members);
  }
}
