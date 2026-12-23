import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { MongoServerError, type Db } from 'mongodb';
import {
  SupportConversationUpsertSchema,
  SupportMessageSchema,
  type PartnerProduct,
  type SupportConversationResult,
  type SupportMessageResult,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { PartnerService, type PartnerPrincipal } from './partner.service.js';

const Ref = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9._:@-]+$/);

interface PartnerConversationDoc {
  _id: string;
  partnerId: string;
  tenantId: string;
  ref: string;
  /** null while it is being made. */
  conversationId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Support conversations for a partner product (docs/sampcrew-partner.md → Support conversations). SampCrew keeps the
 * support ticket (status, internal notes, history of decisions); the conversation itself lives here, in the
 * organization's SampConnect, like any other group: people read and answer it in SampConnect, with SampConnect's own
 * notifications. The partner can make the conversation, add the people who handle the question and post messages it
 * collected while SampConnect was unreachable, but it never reads the conversation.
 */
@Injectable()
export class PartnerSupportService {
  constructor(
    @Inject(MONGO_DB) private readonly raw: Db,
    private readonly db: TenantDb,
    private readonly partners: PartnerService,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly audit: AuditService,
  ) {}

  private get links() {
    return this.raw.collection<PartnerConversationDoc>('partner_conversations');
  }

  /** SampConnect user ids of the partner's people (active accounts only), by their external id. */
  private async users(tenantId: string, product: PartnerProduct, externalIds: string[]) {
    const links = await this.raw
      .collection<{ externalUserId: string; userId: string }>('identity_links')
      .find({ tenantId, module: product, externalUserId: { $in: [...new Set(externalIds)] } })
      .toArray();
    const active = new Set(
      (
        await this.db
          .for(tenantId)
          .users.find(
            { _id: { $in: links.map((l) => l.userId) }, status: 'active' },
            { projection: { _id: 1 } },
          )
          .toArray()
      ).map((u) => u._id),
    );
    return new Map(
      links.filter((l) => active.has(l.userId)).map((l) => [l.externalUserId, l.userId]),
    );
  }

  /** What a request on someone's behalf runs as (their role and the default workspace); never a real session. */
  private async contextFor(tenantId: string, userId: string): Promise<TenantContext> {
    const t = this.db.for(tenantId);
    const m = await t.memberships.findOne({ userId });
    if (!m) throw notFound('Person');
    return {
      tenantId,
      userId,
      sessionId: 'partner',
      deviceId: 'partner',
      role: m.role,
      workspaceId: m.workspaceId,
    };
  }

  async upsertConversation(
    p: PartnerPrincipal,
    externalOrgId: string,
    ref: string,
    body: unknown,
  ): Promise<SupportConversationResult> {
    const tenantId = await this.partners.tenantOf(p, externalOrgId);
    const id = parse(Ref, ref);
    const req = parse(SupportConversationUpsertSchema, body);
    const users = await this.users(tenantId, p.product, [
      req.ownerExternalUserId,
      ...req.memberExternalUserIds,
    ]);
    const missing = [req.ownerExternalUserId, ...req.memberExternalUserIds].filter(
      (x) => !users.has(x),
    );
    const wanted = [...new Set([...users.values()])];
    const t = this.db.for(tenantId);
    const now = new Date();
    const link = await this.links.findOne({ partnerId: p.partnerId, tenantId, ref: id });
    const existing = link?.conversationId
      ? await t.conversations.findOne({ _id: link.conversationId, deletedAt: null } as never)
      : null;

    if (existing) {
      const have = new Set(
        (
          await t.conversation_members
            .find({ conversationId: existing._id }, { projection: { userId: 1 } })
            .toArray()
        ).map((m) => m.userId),
      );
      const add = wanted.filter((u) => !have.has(u));
      if (add.length) {
        await t.conversation_members.insertMany(
          add.map((userId) => ({
            conversationId: existing._id,
            userId,
            role: 'member' as const,
            joinedAt: now,
          })),
        );
        const owner = await this.contextFor(tenantId, existing.createdBy);
        await this.conversations.announce(owner, existing, add);
      }
      await this.links.updateOne({ _id: link!._id }, { $set: { updatedAt: now } });
      return { conversationId: existing._id, created: false, added: add.length, missing };
    }

    const ownerId = users.get(req.ownerExternalUserId);
    if (!ownerId)
      throw new AppError(
        'VALIDATION_FAILED',
        'The person who asked has no SampConnect account yet',
      );
    // Claim the question first (unique per partner, organization and ref), so two calls at once make one conversation.
    if (!link) {
      try {
        await this.links.insertOne({
          _id: randomUUID(),
          partnerId: p.partnerId,
          tenantId,
          ref: id,
          conversationId: null,
          createdAt: now,
          updatedAt: now,
        });
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        throw new AppError(
          'CONFLICT',
          'This conversation is being made right now; try again in a moment',
        );
      }
    }
    const ctx = await this.contextFor(tenantId, ownerId);
    // Made directly (not through "new group"): the organization may not let members start groups, and a support
    // question must still get its conversation.
    const c = await t.conversations.insertOne({
      workspaceId: ctx.workspaceId,
      kind: 'group',
      name: req.title,
      topic: req.topic || null,
      createdBy: ownerId,
      createdAt: now,
      archivedAt: null,
      lastChangeSequence: 0,
      lastMessageAt: null,
    });
    await t.conversation_members.insertMany(
      wanted.map((userId) => ({
        conversationId: c._id,
        userId,
        role: userId === ownerId ? ('owner' as const) : ('member' as const),
        joinedAt: now,
      })),
    );
    await this.links.updateOne(
      { partnerId: p.partnerId, tenantId, ref: id },
      { $set: { conversationId: c._id, updatedAt: now } },
    );
    await this.audit.record({
      tenantId,
      actorId: null,
      action: 'conversation.created_by_partner',
      target: { type: 'conversation', id: c._id },
      metadata: { partner: p.product, ref: id, members: wanted.length },
    });
    await this.conversations.announce(ctx, c, wanted);
    return { conversationId: c._id, created: true, added: wanted.length, missing };
  }

  async postMessage(
    p: PartnerPrincipal,
    externalOrgId: string,
    ref: string,
    body: unknown,
  ): Promise<SupportMessageResult> {
    const tenantId = await this.partners.tenantOf(p, externalOrgId);
    const id = parse(Ref, ref);
    const req = parse(SupportMessageSchema, body);
    const link = await this.links.findOne({ partnerId: p.partnerId, tenantId, ref: id });
    if (!link?.conversationId) throw notFound('Conversation');
    const conversationId = link.conversationId;
    const t = this.db.for(tenantId);
    if (!req.externalUserId) {
      // A notice from the partner (status changes): posted once per clientMessageId.
      const dup = await t.messages.findOne({
        conversationId: conversationId,
        'metadata.partnerClientMessageId': req.clientMessageId,
      } as never);
      if (dup) return { messageId: dup._id, duplicate: true };
      const c = await t.conversations.findOne({ _id: conversationId });
      if (!c) throw notFound('Conversation');
      const m = await this.messages.postSystem(tenantId, conversationId, c.createdBy, req.text, {
        partner: p.product,
        partnerClientMessageId: req.clientMessageId,
      });
      return { messageId: m.messageId, duplicate: false };
    }
    const userId = (await this.users(tenantId, p.product, [req.externalUserId])).get(
      req.externalUserId,
    );
    if (!userId) throw notFound('Person');
    if (!(await t.conversation_members.findOne({ conversationId: conversationId, userId })))
      throw new AppError('FORBIDDEN', 'That person is not in this conversation');
    const ctx = await this.contextFor(tenantId, userId);
    const ack = await this.messages.send(ctx, {
      conversationId: conversationId,
      clientMessageId: req.clientMessageId,
      content: { text: req.text, mentions: [] },
    });
    return { messageId: ack.message.messageId, duplicate: ack.duplicate };
  }
}
