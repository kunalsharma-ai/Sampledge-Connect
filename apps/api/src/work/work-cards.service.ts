import { Injectable, Logger } from '@nestjs/common';
import type { WorkCardMetadata } from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { NotificationsService, type WorkRefs } from '../notifications/notifications.service.js';

/** Above this many people at once, only the notification goes out: no wall of chats. */
export const MAX_WORK_CARDS = 25;

export interface GiveInput {
  /** Who receives it. The person doing it is skipped. */
  userIds: string[];
  kind: 'task' | 'approval' | 'work_shared' | 'knowledge_shared';
  /** What you did, said after your name: "shared a note with you". */
  headline: string;
  /** The notification's second line. */
  preview: string;
  card: Omit<WorkCardMetadata, 'toIds'>;
  /** The chat list and older apps show this. */
  text: string;
  refs: WorkRefs;
  /** Extra chats to post the card in once (a note shared with a group chat). */
  chats?: { conversationId: string; memberIds: string[] }[];
}

/**
 * Giving someone something in a Work section (docs/notifications.md → Work sections): a card in
 * your chat with them, from you, and one notification that belongs to that card. When the two
 * of you can't have a chat (blocked, or your workspace has direct messages off) the
 * notification still goes out, so nothing given to someone is ever silent.
 */
@Injectable()
export class WorkCardsService {
  private readonly log = new Logger('WorkCards');

  constructor(
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Returns the cards posted in people's chats, to keep them current with `refresh`. */
  async give(
    ctx: TenantContext,
    input: GiveInput,
  ): Promise<{ userId: string; messageId: string }[]> {
    const to = [...new Set(input.userIds)].filter((u) => u !== ctx.userId);
    const cards = new Map<string, { conversationId: string; messageId: string }>();
    for (const chat of input.chats ?? []) {
      const toIds = chat.memberIds.filter((u) => to.includes(u) && !cards.has(u));
      const card = await this.post(ctx, chat.conversationId, input, toIds.slice(0, 500));
      if (card) for (const u of toIds) cards.set(u, card);
    }
    const alone = to.filter((u) => !cards.has(u));
    const own: { userId: string; messageId: string }[] = [];
    if (alone.length <= MAX_WORK_CARDS)
      for (const userId of alone) {
        const card = await this.postTo(ctx, userId, input);
        if (!card) continue;
        cards.set(userId, card);
        own.push({ userId, messageId: card.messageId });
      }
    await this.notifications
      .notifyWork(ctx.tenantId, {
        userIds: to,
        actorId: ctx.userId,
        kind: input.kind,
        headline: input.headline,
        preview: input.preview,
        cards,
        ...input.refs,
      })
      .catch((e) => this.log.warn(`notification failed: ${String(e)}`));
    return own;
  }

  /** The item changed: every copy of its card shows how it is now. */
  async refresh(
    tenantId: string,
    cards: { userId: string; messageId: string }[] | undefined,
    text: string,
    now: Pick<WorkCardMetadata, 'title' | 'status' | 'summary'>,
  ): Promise<void> {
    for (const c of cards ?? [])
      await this.messages
        .patchWorkCard(tenantId, c.messageId, text, now)
        .catch((e) => this.log.warn(`card ${c.messageId} not updated: ${String(e)}`));
  }

  private async postTo(ctx: TenantContext, userId: string, input: GiveInput) {
    try {
      const c = await this.conversations.create(ctx, { kind: 'dm', memberIds: [userId] });
      return await this.post(ctx, c.conversationId, input, [userId]);
    } catch (e) {
      this.log.debug(`no chat for a work card: ${String(e)}`);
      return null;
    }
  }

  private async post(
    ctx: TenantContext,
    conversationId: string,
    input: GiveInput,
    toIds: string[],
  ) {
    try {
      // Same rules as writing there yourself: blocks, read-only chats, left apps.
      await this.conversations.authorize(ctx, conversationId, 'message.send');
      const m = await this.messages.postSystem(
        ctx.tenantId,
        conversationId,
        ctx.userId,
        input.text,
        { work: { ...input.card, toIds } satisfies WorkCardMetadata },
      );
      // Like any new message: brings an archived or deleted chat back.
      void this.conversations
        .restoreOnNewMessage(ctx.tenantId, conversationId, ctx.userId)
        .catch(() => undefined);
      void this.conversations
        .reviveDeletedChats(ctx.tenantId, conversationId)
        .catch(() => undefined);
      return { conversationId, messageId: m.messageId };
    } catch (e) {
      this.log.debug(`work card not posted: ${String(e)}`);
      return null;
    }
  }
}
