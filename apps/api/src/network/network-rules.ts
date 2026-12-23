import { Injectable } from '@nestjs/common';
import { AppError, forbidden } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { ConversationDoc } from '../database/documents.js';
import { NetworkTenant } from './network-tenant.js';

/**
 * Network rules the shared conversation code enforces. Organization tenants are unaffected;
 * in the network tenant a DM needs no block and a connection or a follow (issue #199):
 *  - starting one: you're connected, or they follow you (your followers can be messaged, like
 *    on X/Instagram), or you follow each other;
 *  - sending in one: connected, or either of you follows the other (so whoever was messaged
 *    can always answer);
 * and members can only be added to community groups if they are in that community.
 */
@Injectable()
export class NetworkRules {
  constructor(private readonly network: NetworkTenant) {}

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

  /** Before creating a DM in the network tenant. */
  async assertCanDm(ctx: TenantContext, otherId: string): Promise<void> {
    if (!(await this.isNetwork(ctx.tenantId))) return;
    if (await this.blockedBetween(ctx.userId, otherId))
      throw forbidden("You can't message this person");
    if (await this.connected(ctx.userId, otherId)) return;
    if (await this.follows(otherId, ctx.userId)) return;
    throw new AppError(
      'FORBIDDEN',
      'Connect with this person, or wait for them to follow you, before messaging them',
    );
  }

  /** Before sending (and calling) in a network conversation. */
  async assertCanSend(ctx: TenantContext, c: ConversationDoc, memberIds: () => Promise<string[]>) {
    if (!(await this.isNetwork(ctx.tenantId))) return;
    if (c.kind !== 'dm') return;
    const other = (await memberIds()).find((id) => id !== ctx.userId);
    if (!other) return;
    if (await this.blockedBetween(ctx.userId, other))
      throw forbidden("You can't message this person");
    if (await this.connected(ctx.userId, other)) return;
    if ((await this.follows(other, ctx.userId)) || (await this.follows(ctx.userId, other))) return;
    throw forbidden('You are no longer connected with this person');
  }

  /** Before adding people to a network conversation. */
  async assertCanAdd(ctx: TenantContext, c: ConversationDoc, userIds: string[]) {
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
