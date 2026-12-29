import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { receiptsOffAmong, restrictedBy } from '../messages/receipt-privacy.js';
import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  GROUP_MAX_MEMBERS,
  SetGroupIconRequestSchema,
  SetMemberRoleRequestSchema,
  UpdateConversationRequestSchema,
  UpdateGroupSettingsRequestSchema,
  MAX_GROUP_ICON_BYTES,
  isGroupAdmin,
  receiptForViewer,
  tenantCan,
  type Conversation,
  type GroupInvitePreview,
  type MessageSeenBy,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { ConversationDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { sniff } from '../directory/profile.controller.js';
import { ConversationsService } from './conversations.service.js';

/**
 * Group chats (docs/groups.md): everything that changes a group for everyone posts a short
 * notice in it ("Asha added Ben", "Ben left"), like WhatsApp. The member list, icon, admins and
 * settings reach every member's devices through `conversation:upsert` (announce()).
 */
@Injectable()
export class GroupsService {
  constructor(
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
  ) {}

  private async names(tenantId: string, ids: string[]): Promise<Map<string, string>> {
    const rows = await this.db
      .for(tenantId)
      .users.find({ _id: { $in: ids } }, { projection: { displayName: 1 } })
      .toArray();
    return new Map(rows.map((u) => [u._id, u.displayName]));
  }

  private list(names: string[]): string {
    if (names.length <= 1) return names[0] ?? '';
    if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
    return `${names.slice(0, 2).join(', ')} and ${names.length - 2} others`;
  }

  /** A notice in the chat. Never blocks the change it describes. */
  private async notice(
    ctx: TenantContext,
    c: Pick<ConversationDoc, '_id' | 'kind'>,
    text: string,
    event: Record<string, unknown>,
  ) {
    if (c.kind === 'dm' || c.kind === 'personal') return;
    await this.messages
      .postSystem(ctx.tenantId, c._id, ctx.userId, text, { group: { ...event, by: ctx.userId } })
      .catch(() => undefined);
  }

  private async myName(ctx: TenantContext) {
    return (await this.names(ctx.tenantId, [ctx.userId])).get(ctx.userId) ?? 'Someone';
  }

  // ---------------------------------------------------------------- create, members, info

  async create(ctx: TenantContext, body: unknown): Promise<Conversation> {
    // One chat per person (docs/unified-app.md): colleagues chat in their organization.
    const b = body as { kind?: unknown; memberIds?: unknown } | null;
    if (b?.kind === 'dm' && Array.isArray(b.memberIds)) {
      const other = b.memberIds.find(
        (id): id is string => typeof id === 'string' && id !== ctx.userId,
      );
      if (other) await this.conversations.assertNotColleagueDm(ctx, other);
    }
    // Community Hub settings can keep new channels to the people who run it.
    if (String(b?.kind).startsWith('channel') && !tenantCan(ctx, 'community.manage')) {
      const hub = await this.db.for(ctx.tenantId).hub_settings.findOne({});
      if (hub?.value.createChannels === 'admins')
        throw forbidden('Your organization lets only its admins make new channels');
    }
    const c = await this.conversations.create(ctx, body);
    if (c.kind === 'group' && c.lastChangeSequence === 0) {
      const me = await this.myName(ctx);
      await this.notice(
        ctx,
        { _id: c.conversationId, kind: c.kind },
        c.name ? `${me} created the group “${c.name}”` : `${me} created this group`,
        { event: 'created' },
      );
    }
    return c;
  }

  async addMembers(ctx: TenantContext, id: string, body: unknown): Promise<Conversation> {
    const { conversation, added } = await this.conversations.addMembersDetailed(ctx, id, body);
    if (added.length && conversation.kind !== 'channel_public') {
      const n = await this.names(ctx.tenantId, [ctx.userId, ...added]);
      await this.notice(
        ctx,
        { _id: id, kind: conversation.kind },
        `${n.get(ctx.userId) ?? 'Someone'} added ${this.list(added.map((u) => n.get(u) ?? 'someone'))}`,
        { event: 'added', userIds: added },
      );
    }
    return conversation;
  }

  async removeMember(ctx: TenantContext, id: string, userId: string): Promise<void> {
    const n = await this.names(ctx.tenantId, [ctx.userId, userId]);
    const { conversation, newOwner } = await this.conversations.removeMember(ctx, id, userId);
    if (conversation.kind === 'channel_public' && userId === ctx.userId) return;
    await this.notice(
      ctx,
      conversation,
      userId === ctx.userId
        ? `${n.get(userId) ?? 'Someone'} left`
        : `${n.get(ctx.userId) ?? 'Someone'} removed ${n.get(userId) ?? 'someone'}`,
      { event: userId === ctx.userId ? 'left' : 'removed', userId },
    );
    if (newOwner) {
      const who = (await this.names(ctx.tenantId, [newOwner])).get(newOwner) ?? 'Someone';
      await this.notice(ctx, conversation, `${who} is now the group owner`, {
        event: 'owner',
        userId: newOwner,
      });
    }
  }

  async rename(ctx: TenantContext, id: string, body: unknown): Promise<Conversation> {
    const req = parse(UpdateConversationRequestSchema, body);
    const before = await this.db.for(ctx.tenantId).conversations.findOne({ _id: id });
    const dto = await this.conversations.rename(ctx, id, req);
    const me = await this.myName(ctx);
    const c = { _id: id, kind: dto.kind };
    if (req.name !== undefined && (req.name || null) !== (before?.name ?? null))
      await this.notice(
        ctx,
        c,
        req.name ? `${me} changed the name to “${req.name}”` : `${me} removed the group name`,
        { event: 'renamed', name: req.name || null },
      );
    if (req.topic !== undefined && (req.topic || null) !== (before?.topic ?? null))
      await this.notice(
        ctx,
        c,
        req.topic ? `${me} changed the description` : `${me} removed the description`,
        { event: 'description' },
      );
    return dto;
  }

  // ---------------------------------------------------------------- icon

  /** A photo, picture or emoji everyone sees as the group's icon. `body` null removes it. */
  async setIcon(ctx: TenantContext, id: string, body: unknown): Promise<Conversation> {
    const { conversation } = await this.conversations.authorizeGroupAction(
      ctx,
      id,
      'editInfo',
      'conversation.rename',
    );
    if (conversation.kind === 'dm' || conversation.kind === 'personal')
      throw new AppError('VALIDATION_FAILED', 'Only groups and channels have an icon');
    const t = this.db.for(ctx.tenantId);
    let icon: ConversationDoc['icon'] = null;
    if (body !== null) {
      const req = parse(SetGroupIconRequestSchema, body);
      if (req.kind === 'emoji') icon = { kind: 'emoji', emoji: req.emoji, color: req.color };
      else {
        const data = Buffer.from(req.image.slice(req.image.indexOf(',') + 1), 'base64');
        if (data.length > MAX_GROUP_ICON_BYTES)
          throw new AppError('VALIDATION_FAILED', 'The picture must be 160 KB or smaller');
        const mimeType = sniff(data);
        if (!mimeType) throw new AppError('VALIDATION_FAILED', 'Use a PNG, JPEG or WebP image');
        const key = randomBytes(16).toString('hex');
        await t.user_avatars.insertOne({
          _id: key,
          userId: ctx.userId,
          conversationId: id,
          mimeType,
          data,
          size: data.length,
          createdAt: new Date(),
        });
        icon = { kind: 'image', key };
      }
    }
    const updated = await t.conversations.findOneAndUpdate(
      { _id: id },
      { $set: { icon } },
      { returnDocument: 'after' },
    );
    // Only one picture per group is kept: the old one stops resolving.
    if (conversation.icon?.kind === 'image')
      await t.user_avatars.deleteMany({ _id: conversation.icon.key });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.icon',
      target: { type: 'conversation', id },
      metadata: { kind: icon?.kind ?? null },
    });
    const me = await this.myName(ctx);
    await this.notice(
      ctx,
      conversation,
      icon ? `${me} changed the group icon` : `${me} removed the group icon`,
      { event: 'icon' },
    );
    return this.conversations.announce(
      ctx,
      updated!,
      await this.conversations.memberIds(ctx.tenantId, id),
    );
  }

  // ---------------------------------------------------------------- admins and permissions

  /** Group admins choose who may edit info, add people and send messages. */
  async setSettings(ctx: TenantContext, id: string, body: unknown): Promise<Conversation> {
    const req = parse(UpdateGroupSettingsRequestSchema, body);
    const { conversation, membership } = await this.conversations.authorize(
      ctx,
      id,
      'conversation.read',
    );
    if (conversation.kind !== 'group')
      throw new AppError('VALIDATION_FAILED', 'Only groups have these settings');
    if (conversation.archivedAt) throw forbidden('This group is archived');
    if (!isGroupAdmin(membership?.role)) throw forbidden('Only group admins can change this');
    const set: Record<string, unknown> = {};
    if (req.editInfo) set['groupSettings.editInfo'] = req.editInfo;
    if (req.addMembers) set['groupSettings.addMembers'] = req.addMembers;
    if (req.sendMessages)
      set.postingPolicy = req.sendMessages === 'admins' ? 'moderators' : 'everyone';
    if (conversation.groupSettings === null) {
      // A null parent can't take dotted fields.
      await this.db
        .for(ctx.tenantId)
        .conversations.updateOne({ _id: id }, { $set: { groupSettings: {} } });
    }
    const updated = await this.db
      .for(ctx.tenantId)
      .conversations.findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: 'after' });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.group_settings',
      target: { type: 'conversation', id },
      metadata: req,
    });
    const me = await this.myName(ctx);
    const who = (v: string) => (v === 'admins' ? 'only admins' : 'all members');
    const lines: string[] = [];
    const before = this.conversations.settingsOf(conversation);
    if (req.sendMessages && req.sendMessages !== before.sendMessages)
      lines.push(`${me} changed this group so ${who(req.sendMessages)} can send messages`);
    if (req.editInfo && req.editInfo !== before.editInfo)
      lines.push(`${me} changed this group so ${who(req.editInfo)} can edit the group info`);
    if (req.addMembers && req.addMembers !== before.addMembers)
      lines.push(`${me} changed this group so ${who(req.addMembers)} can add people`);
    for (const line of lines) await this.notice(ctx, conversation, line, { event: 'settings' });
    return this.conversations.announce(
      ctx,
      updated!,
      await this.conversations.memberIds(ctx.tenantId, id),
    );
  }

  /** Make someone a group admin, or dismiss them. The owner stays the owner. */
  async setRole(
    ctx: TenantContext,
    id: string,
    userId: string,
    body: unknown,
  ): Promise<Conversation> {
    const { role } = parse(SetMemberRoleRequestSchema, body);
    const { conversation, membership } = await this.conversations.authorize(
      ctx,
      id,
      'conversation.read',
    );
    if (conversation.kind === 'dm' || conversation.kind === 'personal')
      throw new AppError('VALIDATION_FAILED', 'Only groups and channels have admins');
    if (conversation.archivedAt) throw forbidden('This group is archived');
    if (!isGroupAdmin(membership?.role)) throw forbidden('Only group admins can change admins');
    const t = this.db.for(ctx.tenantId);
    const target = await t.conversation_members.findOne({ conversationId: id, userId });
    if (!target) throw notFound('Member');
    if (target.role === 'owner') throw forbidden('The group’s owner is always an admin');
    if (target.role !== role) {
      await t.conversation_members.updateOne({ conversationId: id, userId }, { $set: { role } });
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'conversation.member_role',
        target: { type: 'conversation', id },
        metadata: { userId, role },
      });
      const n = await this.names(ctx.tenantId, [ctx.userId, userId]);
      const me = n.get(ctx.userId) ?? 'Someone';
      const them = n.get(userId) ?? 'someone';
      await this.notice(
        ctx,
        conversation,
        role === 'moderator'
          ? `${me} made ${them} a group admin`
          : `${me} dismissed ${them} as admin`,
        { event: 'role', userId, role },
      );
    }
    return this.conversations.announce(
      ctx,
      conversation,
      await this.conversations.memberIds(ctx.tenantId, id),
    );
  }

  // ---------------------------------------------------------------- invite link

  /** Creates the invite link, or a new one (`reset`), which stops the old link working. */
  async createInvite(ctx: TenantContext, id: string, body: unknown): Promise<Conversation> {
    const reset = !!(body && typeof body === 'object' && (body as { reset?: unknown }).reset);
    const { conversation } = await this.conversations.authorizeGroupAction(
      ctx,
      id,
      'addMembers',
      'members.add',
    );
    if (conversation.kind !== 'group')
      throw new AppError('VALIDATION_FAILED', 'Only groups have invite links');
    if (conversation.socialOf)
      throw new AppError(
        'VALIDATION_FAILED',
        'People join this Social side from the work group, so it has no invite link',
      );
    let updated = conversation;
    if (!conversation.invite || reset) {
      updated = (await this.db.for(ctx.tenantId).conversations.findOneAndUpdate(
        { _id: id },
        {
          $set: {
            invite: {
              code: randomBytes(12).toString('base64url'),
              createdBy: ctx.userId,
              createdAt: new Date(),
            },
          },
        },
        { returnDocument: 'after' },
      ))!;
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: reset ? 'conversation.invite_reset' : 'conversation.invite_created',
        target: { type: 'conversation', id },
      });
    }
    return this.conversations.announce(
      ctx,
      updated,
      await this.conversations.memberIds(ctx.tenantId, id),
    );
  }

  async revokeInvite(ctx: TenantContext, id: string): Promise<Conversation> {
    const { conversation } = await this.conversations.authorizeGroupAction(
      ctx,
      id,
      'addMembers',
      'members.add',
    );
    const updated = await this.db
      .for(ctx.tenantId)
      .conversations.findOneAndUpdate(
        { _id: id },
        { $set: { invite: null } },
        { returnDocument: 'after' },
      );
    if (conversation.invite)
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'conversation.invite_revoked',
        target: { type: 'conversation', id },
      });
    return this.conversations.announce(
      ctx,
      updated!,
      await this.conversations.memberIds(ctx.tenantId, id),
    );
  }

  private async byCode(ctx: TenantContext, code: string): Promise<ConversationDoc> {
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(code)) throw notFound('Invite link');
    const c = await this.db
      .for(ctx.tenantId)
      .conversations.findOne({ 'invite.code': code, kind: 'group' });
    if (!c || c.archivedAt) throw notFound('Invite link');
    if (ctx.role === 'guest') throw forbidden('Guests can’t join groups by link');
    return c;
  }

  async previewInvite(ctx: TenantContext, code: string): Promise<GroupInvitePreview> {
    const c = await this.byCode(ctx, code);
    const members = await this.conversations.memberIds(ctx.tenantId, c._id);
    const n = await this.names(ctx.tenantId, members.slice(0, 4));
    const dto = await this.conversations.toDto(ctx, c, members, null, []);
    return {
      conversationId: c._id,
      name: c.name,
      topic: c.topic,
      icon: dto.icon ?? null,
      memberCount: members.length,
      memberNames: members.slice(0, 4).map((u) => n.get(u) ?? 'Someone'),
      alreadyMember: members.includes(ctx.userId),
    };
  }

  async joinByInvite(ctx: TenantContext, code: string): Promise<Conversation> {
    const c = await this.byCode(ctx, code);
    const t = this.db.for(ctx.tenantId);
    const members = await this.conversations.memberIds(ctx.tenantId, c._id);
    if (!members.includes(ctx.userId)) {
      if (members.length >= GROUP_MAX_MEMBERS) throw new AppError('CONFLICT', 'This group is full');
      await t.conversation_members.updateOne(
        { conversationId: c._id, userId: ctx.userId },
        {
          $setOnInsert: {
            conversationId: c._id,
            userId: ctx.userId,
            role: 'member',
            joinedAt: new Date(),
          } as never,
        },
        { upsert: true },
      );
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'conversation.joined_by_link',
        target: { type: 'conversation', id: c._id },
      });
      await this.notice(ctx, c, `${await this.myName(ctx)} joined using the invite link`, {
        event: 'joined',
      });
    }
    return this.conversations.announce(
      ctx,
      c,
      await this.conversations.memberIds(ctx.tenantId, c._id),
    );
  }

  // ---------------------------------------------------------------- seen by

  /**
   * "Message info" for your own message: who has read it and when, who has it on their device,
   * and who hasn't got it yet. People who joined after it was sent are left out.
   */
  async seenBy(ctx: TenantContext, messageId: string): Promise<MessageSeenBy> {
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m || m.serverSequence == null) throw notFound('Message');
    await this.conversations.authorize(ctx, m.conversationId, 'conversation.read');
    if (m.senderId !== ctx.userId) throw forbidden('Message info is only for your own messages');
    const seq = m.serverSequence;
    const members = (
      await t.conversation_members
        .find({ conversationId: m.conversationId }, { projection: { userId: 1, joinedAt: 1 } })
        .toArray()
    ).filter((r) => r.userId !== ctx.userId && r.joinedAt <= m.createdAt);
    const ids = members.map((r) => r.userId);
    const [receipts, marks] = await Promise.all([
      t.message_receipts.find({ conversationId: m.conversationId, userId: { $in: ids } }).toArray(),
      t.receipt_marks
        .find(
          { conversationId: m.conversationId, userId: { $in: ids }, upTo: { $gte: seq } },
          { sort: { at: 1 } },
        )
        .toArray(),
    ]);
    const firstAt = new Map<string, Date>();
    for (const k of marks) {
      const key = `${k.kind}:${k.userId}`;
      if (!firstAt.has(key)) firstAt.set(key, k.at);
    }
    // Read-receipt privacy: anyone who turned receipts off (or a viewer who did) shows as delivered.
    const off = await receiptsOffAmong(
      this.db,
      ctx.tenantId,
      [ctx.userId, ...ids],
      this.entitlements,
    );
    for (const id of await restrictedBy(this.db, ctx.tenantId, ctx.userId, ids)) off.add(id);
    const byUser = new Map(receipts.map((r) => [r.userId, receiptForViewer(r, ctx.userId, off)]));
    const iso = (d: Date | undefined) => d?.toISOString() ?? null;
    const out: MessageSeenBy = { messageId, read: [], delivered: [], waiting: [] };
    for (const userId of ids) {
      const r = byUser.get(userId);
      const readAt = firstAt.get(`read:${userId}`);
      const deliveredAt = firstAt.get(`delivered:${userId}`);
      if ((r?.readUpTo ?? 0) >= seq) out.read.push({ userId, at: iso(readAt) });
      else if (Math.max(r?.deliveredUpTo ?? 0, r?.readUpTo ?? 0) >= seq)
        out.delivered.push({ userId, at: iso(deliveredAt) });
      else out.waiting.push(userId);
    }
    const newest = (a: { at: string | null }, b: { at: string | null }) =>
      (b.at ?? '').localeCompare(a.at ?? '');
    out.read.sort(newest);
    out.delivered.sort(newest);
    return out;
  }
}
