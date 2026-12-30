import { createHash } from 'node:crypto';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { TenantContext } from '../common/tenant-context.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { TenantDb } from '../database/tenant-db.js';
import { MessagesService } from '../messages/messages.service.js';
import { NetworkService, type RequestGreeting } from '../network/network.service.js';
import { SecurityGate } from '../security/security-gate.service.js';

/**
 * What somebody wrote with their connection request becomes the first line of the chat once the
 * other person accepts (docs/ready-messages.md). It is an ordinary message with every check of
 * one, sent once: its id comes from the request. The connection stands whatever happens here.
 */
@Injectable()
export class RequestGreetingsService implements OnModuleInit {
  private readonly log = new Logger(RequestGreetingsService.name);

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkService,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly security: SecurityGate,
  ) {}

  onModuleInit() {
    this.network.onGreeting((g) =>
      this.deliver(g).catch((e: Error) =>
        this.log.warn(`Greeting of request ${g.key} was not delivered: ${e.message}`),
      ),
    );
  }

  private async deliver(g: RequestGreeting): Promise<void> {
    const ctx = await this.contextFor(g.fromUserId);
    if (!ctx) return;
    const clientMessageId = idFrom(`request-greeting:${g.key}`);
    const { conversationId } = await this.conversations.create(ctx, {
      kind: 'dm',
      memberIds: [g.toUserId],
    });
    // A website can become known as dangerous between writing and accepting.
    const text = await this.security.cleanText(ctx, g.text, {
      surface: 'chat_direct',
      conversationId,
      messageRef: clientMessageId,
    });
    // Quiet: the request had its own notification; the chat shows as unread.
    await this.messages.send(
      ctx,
      { conversationId, clientMessageId, content: { text, mentions: [] } },
      { quiet: true },
    );
  }

  /** The sender may be offline when the other person accepts. */
  private async contextFor(userId: string): Promise<TenantContext | null> {
    const { tenantId } = await this.network.ids();
    const t = this.db.for(tenantId);
    const [user, m] = await Promise.all([
      t.users.findOne({ _id: userId }),
      t.memberships.findOne({ userId }),
    ]);
    if (!user || user.status !== 'active' || !m) return null;
    return {
      tenantId,
      userId,
      sessionId: 'request-greeting',
      deviceId: 'request-greeting',
      role: m.role,
      workspaceId: m.workspaceId,
    };
  }
}

/** The same UUID for the same words, so an accept that is repeated sends nothing twice. */
function idFrom(key: string): string {
  const h = createHash('sha256').update(key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
