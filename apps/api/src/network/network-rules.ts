import { Injectable } from '@nestjs/common';
import { AppError, forbidden } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { ConversationDoc } from '../database/documents.js';
import { ContactRules } from './contact-rules.js';
import { NetworkTenant } from './network-tenant.js';
import { PanelAccess } from '../panel-network/panel-access.js';

/**
 * Rules the shared conversation code enforces. Personal blocks and My Safety & Privacy
 * (contact-rules.ts) count everywhere; the rest is only for the network tenant, where a DM needs no block and a connection or a follow (issue #199):
 *  - starting one: you're connected, or they follow you (your followers can be messaged, like
 *    on X/Instagram), or you follow each other;
 *  - sending in one: connected, or either of you follows the other (so whoever was messaged
 *    can always answer);
 * and members can only be added to community groups if they are in that community.
 * For members of MADP's panels only an accepted connection counts (docs/panel-network.md).
 */
@Injectable()
export class NetworkRules {
  constructor(
    private readonly network: NetworkTenant,
    readonly contacts: ContactRules,
    private readonly panel: PanelAccess,
  ) {}

  async isNetwork(tenantId: string) {
    return this.network.isNetwork(tenantId);
  }

  async blockedBetween(a: string, b: string): Promise<boolean> {
    const net = await this.network.scoped();
    return !!(await net.network_blocks.findOne({
      $or: [
        { userId: a, blockedUserId: b },
        { userId: b, blockedUserId: a },
      ],
    }));
  }

  async connected(a: string, b: string): Promise<boolean> {
    const net = await this.network.scoped();
    return !!(await net.network_connections.findOne({ userId: a, otherUserId: b }));
  }

  /** `follower` follows `target` (an accepted follow; pending requests don't count). */
  async follows(follower: string, target: string): Promise<boolean> {
    const net = await this.network.scoped();
    return !!(await net.network_follows.findOne({
      followerId: follower,
      targetType: 'user',
      targetId: target,
    }));
  }

  /**
   * Their work user id when both network users are linked from the same organization: they are
   * colleagues, and their one chat is the work chat (docs/unified-app.md → One chat per
   * person). Null for anyone else, and for personal Network accounts (never matched by name
   * or email: a sign-up email isn't proof of who someone is).
   */
  async colleagueWorkId(me: string, otherId: string): Promise<string | null> {
    const net = await this.network.scoped();
    const rows = await net.network_profiles
      .find(
        { userId: { $in: [me, otherId] } },
        { projection: { userId: 1, homeTenantId: 1, homeUserId: 1 } },
      )
      .toArray();
    const mine = rows.find((r) => r.userId === me);
    const theirs = rows.find((r) => r.userId === otherId);
    if (!mine?.homeTenantId || !theirs?.homeTenantId || !theirs.homeUserId) return null;
    return mine.homeTenantId === theirs.homeTenantId ? theirs.homeUserId : null;
  }

  /**
   * Before someone starts a DM from the app in the network tenant: a colleague is messaged in
   * the work chat, so the same person never ends up with two chats (one Internal, one
   * External). The 409 carries their work user id so the app opens that chat instead.
   */
  async assertNotColleagueDm(ctx: TenantContext, otherId: string): Promise<void> {
    if (!(await this.isNetwork(ctx.tenantId))) return;
    const workUserId = await this.colleagueWorkId(ctx.userId, otherId);
    if (workUserId)
      throw new AppError(
        'CONFLICT',
        'You work together, so your chat with this person is in your organization',
        { reason: 'colleague', workUserId },
      );
  }

  /** The business account of a workspace (docs/broadcasts.md → SampConnect): anyone may write to it. */
  private async isBusiness(userId: string): Promise<boolean> {
    const net = await this.network.scoped();
    return !!(await net.users.findOne(
      { _id: userId, businessOf: { $type: 'string' } },
      { projection: { _id: 1 } },
    ));
  }

  /** Before creating a DM. */
  async assertCanDm(ctx: TenantContext, otherId: string): Promise<void> {
    await this.contacts.assertCanMessage(ctx.tenantId, ctx.userId, otherId);
    if (!(await this.isNetwork(ctx.tenantId))) return;
    if (await this.panel.assertMayWrite(ctx.userId, otherId)) return;
    if (await this.connected(ctx.userId, otherId)) return;
    if (await this.follows(otherId, ctx.userId)) return;
    if (await this.isBusiness(otherId)) return;
    throw new AppError(
      'FORBIDDEN',
      'Connect with this person, or wait for them to follow you, before messaging them',
    );
  }

  /** Before sending (and calling). */
  async assertCanSend(ctx: TenantContext, c: ConversationDoc, memberIds: () => Promise<string[]>) {
    if (c.kind !== 'dm') return;
    const other = (await memberIds()).find((id) => id !== ctx.userId);
    if (!other) return;
    await this.contacts.assertCanMessage(ctx.tenantId, ctx.userId, other);
    if (!(await this.isNetwork(ctx.tenantId))) return;
    if (await this.panel.assertMayWrite(ctx.userId, other)) return;
    if (await this.connected(ctx.userId, other)) return;
    if ((await this.follows(other, ctx.userId)) || (await this.follows(ctx.userId, other))) return;
    if (c.business || (await this.isBusiness(other))) return;
    throw forbidden('You are no longer connected with this person');
  }

  /** Before adding people to a conversation. */
  async assertCanAdd(ctx: TenantContext, c: ConversationDoc, userIds: string[]) {
    if (c.kind === 'group') await this.contacts.assertCanAdd(ctx.tenantId, ctx.userId, userIds);
    if (!(await this.isNetwork(ctx.tenantId))) return;
    const net = await this.network.scoped();
    if (c.socialOf)
      throw forbidden('People in the work group join its Social side by switching to Social');
    if (!c.communityId) throw forbidden('Add people through the community');
    const active = await net.community_members.countDocuments({
      communityId: c.communityId,
      userId: { $in: userIds },
      status: 'active',
    });
    if (active !== new Set(userIds).size)
      throw new AppError('VALIDATION_FAILED', 'Only community members can join its groups');
  }
}
