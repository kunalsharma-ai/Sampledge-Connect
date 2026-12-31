import { Injectable, Logger } from '@nestjs/common';

/** Something a person did in the chat with a business account. */
export type BusinessChatEvent =
  | {
      type: 'wrote';
      businessId: string;
      userId: string;
      conversationId: string;
      messageId: string;
      text: string;
      at: Date;
      /** They pressed an answer button instead of writing. */
      answer: boolean;
      /** The choice of the business's chatbot they pressed. */
      option?: string;
    }
  | { type: 'seen'; businessId: string; userId: string; upTo: number; read: boolean };

/**
 * Chats with business accounts, for Broadcasts and the Business Inbox (docs/broadcasts.md →
 * SampConnect). No dependencies, so the chat code can tell it things without import cycles; a
 * failing listener never fails the chat.
 */
@Injectable()
export class BusinessChatBus {
  private readonly log = new Logger('BusinessChats');
  private listener: ((e: BusinessChatEvent) => Promise<void>) | null = null;
  /** One person's events in order; different people don't wait for each other. */
  private readonly chains = new Map<string, Promise<void>>();

  listen(fn: (e: BusinessChatEvent) => Promise<void>) {
    this.listener = fn;
  }

  emit(e: BusinessChatEvent) {
    const fn = this.listener;
    if (!fn) return;
    const key = `${e.businessId}:${e.userId}`;
    const next = (this.chains.get(key) ?? Promise.resolve())
      .then(() => fn(e))
      .catch((err) => this.log.warn(`${e.type}: ${String(err)}`))
      .finally(() => {
        if (this.chains.get(key) === next) this.chains.delete(key);
      });
    this.chains.set(key, next);
  }

  /** Everything this person did so far has been handled. */
  async settled(businessId: string, userId: string): Promise<void> {
    await this.chains.get(`${businessId}:${userId}`);
  }

  /** Tests: wait until every event so far has been handled. */
  async idle(): Promise<void> {
    while (this.chains.size) await Promise.all(this.chains.values());
  }
}
