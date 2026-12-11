import { Injectable } from '@nestjs/common';
import { NetworkTenant } from './network-tenant.js';

export interface Identity {
  tenantId: string;
  userId: string;
}

/**
 * A work account that opened SampConnect Network has two users: the one in its organization
 * and the linked one in the network tenant. They are one person, so personal app settings
 * (appearance, language) must be one value for both, or switching between Work and Network
 * swaps the look and language under the person's feet.
 *
 * `of(ctx)` lists both identities, the organization one first (it is where the setting is
 * kept); a personal network account or an unlinked work account has just one.
 */
@Injectable()
export class LinkedIdentity {
  constructor(private readonly network: NetworkTenant) {}

  async of(ctx: Identity): Promise<Identity[]> {
    const self = { tenantId: ctx.tenantId, userId: ctx.userId };
    try {
      const net = await this.network.scoped();
      const netId = await this.network.id();
      if (ctx.tenantId === netId) {
        const p = await net.network_profiles.findOne(
          { userId: ctx.userId },
          { projection: { homeTenantId: 1, homeUserId: 1 } },
        );
        return p?.homeTenantId && p.homeUserId
          ? [{ tenantId: p.homeTenantId, userId: p.homeUserId }, self]
          : [self];
      }
      const p = await net.network_profiles.findOne(
        { homeTenantId: ctx.tenantId, homeUserId: ctx.userId },
        { projection: { userId: 1 } },
      );
      return p ? [self, { tenantId: netId, userId: p.userId }] : [self];
    } catch {
      // No network tenant (yet): the account stands alone.
      return [self];
    }
  }
}
