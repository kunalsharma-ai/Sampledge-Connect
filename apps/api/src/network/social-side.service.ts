import { Injectable } from '@nestjs/common';
import {
  OpenSocialSideSchema,
  type Conversation,
  type SocialSideStatus,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import type { ConversationDoc, NetworkProfileDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { NetworkTenant } from './network-tenant.js';

/** A Social group younger than this may still be adding its first members. */
const STARTING_MS = 10_000;

interface Side {
  home: { tenantId: string; userId: string };
  work: ConversationDoc;
  /** The Social chat, whether or not the caller is in it. */
  existing: ConversationDoc | null;
  mine: boolean;
  /** Connected people of the work chat (network ids), nobody blocked either way. */
  people: string[];
  on: boolean;
}

/**
 * Work and Social mode (docs/messaging.md). Called with the person's Network session: their
 * linked organization identity proves which work chats they are in, and the Social chat is
 * created in the network tenant between Network identities only. Nothing about it is written
 * to the organization, not even an audit entry: that it exists is private too.
 */
@Injectable()
export class SocialSideService {
  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly conversations: ConversationsService,
    private readonly entitlements: EntitlementsService,
  ) {}

  private async load(ctx: TenantContext, workConversationId: string): Promise<Side> {
    if (!(await this.network.isNetwork(ctx.tenantId)))
      throw forbidden('Social mode uses your SampConnect Network account');
    const net = await this.network.scoped();
    const me = await net.network_profiles.findOne({ userId: ctx.userId });
    if (!me?.homeTenantId || !me.homeUserId || me.suspendedAt) throw notFound('Conversation');
    const home = { tenantId: me.homeTenantId, userId: me.homeUserId };
    const t = this.db.for(home.tenantId);
    const [work, member, user, membership] = await Promise.all([
      t.conversations.findOne({ _id: workConversationId }),
      t.conversation_members.findOne({ conversationId: workConversationId, userId: home.userId }),
      t.users.findOne({ _id: home.userId, status: 'active' }, { projection: { _id: 1 } }),
      t.memberships.findOne({ userId: home.userId }, { projection: { role: 1 } }),
    ]);
    // Same answer for a chat that doesn't exist and one they aren't in.
    if (!work || work.deletedAt || !member || !user || !membership) throw notFound('Conversation');
    if ((work.kind !== 'dm' && work.kind !== 'group') || work.gameRoomId)
      throw new AppError('VALIDATION_FAILED', 'Social mode is for direct and group chats');

    const workIds = (await this.conversations.memberIds(home.tenantId, work._id)).filter(
      (id) => id !== home.userId,
    );
    const profiles = await net.network_profiles
      .find(
        { homeTenantId: home.tenantId, homeUserId: { $in: workIds }, suspendedAt: { $in: [null] } },
        { projection: { userId: 1 } },
      )
      .toArray();
    const people = await this.connectedOf(ctx.userId, profiles);
    let existing =
      work.kind === 'dm'
        ? profiles[0]
          ? await net.conversations.findOne({
              dmKey: [ctx.userId, profiles[0].userId].sort().join(':'),
            })
          : null
        : await net.conversations.findOne({
            'socialOf.conversationId': work._id,
            deletedAt: null,
          });
    // Everyone left this Social group: nobody may walk into its old messages, so it is closed
    // and the next person starts a new one.
    if (
      existing?.kind === 'group' &&
      existing.createdAt.getTime() < Date.now() - STARTING_MS &&
      !(await net.conversation_members.findOne({ conversationId: existing._id }))
    ) {
      await net.conversations.updateOne(
        { _id: existing._id, deletedAt: null },
        { $set: { deletedAt: new Date() } },
      );
      existing = null;
    }
    const mine =
      !!existing &&
      !!(await net.conversation_members.findOne({
        conversationId: existing._id,
        userId: ctx.userId,
      }));
    const on = await this.entitlements
      .check(
        { ...ctx, tenantId: home.tenantId, userId: home.userId, role: membership.role },
        'messaging.social_mode',
      )
      .then(() => true)
      .catch((e) => {
        if (e instanceof AppError) return false;
        throw e;
      });
    return { home, work, existing, mine, people, on };
  }

  private async connectedOf(userId: string, profiles: Pick<NetworkProfileDoc, 'userId'>[]) {
    const ids = profiles.map((p) => p.userId);
    if (!ids.length) return [];
    const net = await this.network.scoped();
    const [links, blocks] = await Promise.all([
      net.network_connections.find({ userId, otherUserId: { $in: ids } }).toArray(),
      net.network_blocks
        .find({
          $or: [
            { userId, blockedUserId: { $in: ids } },
            { userId: { $in: ids }, blockedUserId: userId },
          ],
        })
        .toArray(),
    ]);
    const blocked = new Set(blocks.flatMap((b) => [b.userId, b.blockedUserId]));
    return links.map((l) => l.otherUserId).filter((id) => !blocked.has(id));
  }

  /** Someone already in the Social group that the caller is connected with. */
  private async knowsSomeone(side: Side): Promise<boolean> {
    if (!side.existing) return side.people.length > 0;
    const net = await this.network.scoped();
    const conversationId = side.existing._id;
    // Being started this very moment: its first member is the person starting it. Checked before
    // looking for a friend, or that first member could arrive between the two reads and be missed.
    if (!(await net.conversation_members.findOne({ conversationId })))
      return side.people.includes(side.existing.createdBy);
    return !!(await net.conversation_members.findOne({
      conversationId,
      userId: { $in: side.people },
    }));
  }

  async status(ctx: TenantContext, workConversationId: string): Promise<SocialSideStatus> {
    const side = await this.load(ctx, workConversationId);
    const base = {
      conversationId: side.mine ? side.existing!._id : null,
      people: side.people.length,
    };
    // Your own Social history always stays reachable, even after a disconnect or a switch-off.
    if (side.mine) return { ...base, available: true };
    if (!side.on) return { ...base, available: false, reason: 'off' };
    if (!(await this.knowsSomeone(side)))
      return { ...base, available: false, reason: 'not_connected' };
    return { ...base, available: true };
  }

  async open(ctx: TenantContext, body: unknown): Promise<Conversation> {
    const { workConversationId } = parse(OpenSocialSideSchema, body);
    const side = await this.load(ctx, workConversationId);
    if (side.mine) return this.conversations.toDto(ctx, side.existing!);
    if (!side.on) throw forbidden('Social mode is switched off for your workspace');
    if (!(await this.knowsSomeone(side)))
      throw forbidden(
        side.work.kind === 'dm'
          ? 'Social mode opens once you are connected in SampConnect Network'
          : 'Social mode opens once you are connected with someone in this group',
      );
    if (side.work.kind === 'dm')
      return this.conversations.create(ctx, { kind: 'dm', memberIds: [side.people[0]!] });
    if (side.existing) return this.conversations.joinSocialGroup(ctx, side.existing);
    return this.conversations.createSocialGroup(ctx, {
      name: side.work.name,
      // A picture belongs to the organization's storage; an emoji icon can come along.
      icon: side.work.icon?.kind === 'emoji' ? side.work.icon : null,
      socialOf: { tenantId: side.home.tenantId, conversationId: side.work._id },
      memberIds: side.people,
    });
  }
}
