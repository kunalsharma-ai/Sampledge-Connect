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
import { LiveNowService } from '../network/live-now.service.js';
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
    private readonly live: LiveNowService,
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
    const net = await this.network.isNetwork(ctx.tenantId);
    const s = this.presence.settingsOf(u, net);
    return net ? this.live.withLive(ctx.userId, s) : s;
  }

  /** Replaces the whole value (safe to retry from the offline queue). */
  @Put('me/presence-settings')
  async set(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<PresenceSettings> {
    const sent = parse(SetPresenceSettingsRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const u = await t.users.findOne({ _id: ctx.userId }, { projection: { presenceSettings: 1 } });
    // An app that doesn't know LIVE NOW yet leaves its lines out: what was chosen stays.
    const { liveNow, liveActivity } = u?.presenceSettings ?? {};
    const kept: PresenceSettings = {
      ...(liveNow === undefined ? {} : { liveNow }),
      ...(liveActivity === undefined ? {} : { liveActivity }),
      ...sent,
    };
    await t.users.updateOne({ _id: ctx.userId }, { $set: { presenceSettings: kept } });
    this.live.forget();
    const s = (await this.network.isNetwork(ctx.tenantId))
      ? await this.live.withLive(ctx.userId, kept)
      : kept;
    // Your other devices pick up the new settings; everyone else gets a re-filtered badge.
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'presence:settings', s);
    this.presence.forgetTypingAudience(ctx.tenantId, ctx.userId);
    forgetReceiptsSetting(ctx.tenantId, ctx.userId);
    await this.presence.refresh(ctx.tenantId, ctx.userId, { force: true });
    return s;
  }
}
