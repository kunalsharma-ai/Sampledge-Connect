import { forgetReceiptsSetting } from '../messages/receipt-privacy.js';
import { Body, Controller, Get, Put, Query, UseGuards } from '@nestjs/common';
import {
  PRESENCE_LOOKUP_MAX,
  SetPresenceSettingsRequestSchema,
  type PresenceSettings,
  type PresenceView,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PresenceService } from './presence.service.js';

/**
 * Presence lookups and your presence privacy (docs/presence.md). Privacy is applied here, on
 * the server: a lookup never returns what the person hides from you.
 */
@Controller('v1')
@UseGuards(AuthGuard)
export class PresenceController {
  constructor(
    private readonly presence: PresenceService,
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly network: NetworkTenant,
  ) {}

  /** GET /v1/presence?userIds=a,b,c — people you can't see come back with status null. */
  @Get('presence')
  async lookup(
    @Ctx() ctx: TenantContext,
    @Query('userIds') raw?: string,
  ): Promise<{ items: PresenceView[] }> {
    const ids = (raw ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.length > PRESENCE_LOOKUP_MAX)
      throw new AppError('VALIDATION_FAILED', `Ask for at most ${PRESENCE_LOOKUP_MAX} people`);
    const views = await this.presence.viewsFor(ctx, ids);
    return { items: [...views.values()] };
  }

  @Get('me/presence-settings')
  async get(@Ctx() ctx: TenantContext): Promise<PresenceSettings> {
    const u = await this.db.for(ctx.tenantId).users.findOne({ _id: ctx.userId });
    if (!u) throw notFound('User');
    return this.presence.settingsOf(u, await this.network.isNetwork(ctx.tenantId));
  }

  /** Replaces the whole value (safe to retry from the offline queue). */
  @Put('me/presence-settings')
  async set(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<PresenceSettings> {
    const s = parse(SetPresenceSettingsRequestSchema, body);
    await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: ctx.userId }, { $set: { presenceSettings: s } });
    // Your other devices pick up the new settings; everyone else gets a re-filtered badge.
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'presence:settings', s);
    this.presence.forgetTypingAudience(ctx.tenantId, ctx.userId);
    forgetReceiptsSetting(ctx.tenantId, ctx.userId);
    await this.presence.refresh(ctx.tenantId, ctx.userId, { force: true });
    return s;
  }
}
