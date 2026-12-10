import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { AppearanceSchema, type Appearance, type AppearanceState } from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

/**
 * The person's app appearance (palette and light/dark mode) from the header switcher.
 * PUT replaces the whole value, so the offline queue can retry it; every device of the
 * person hears `appearance:changed`.
 */
@Controller('v1/me/appearance')
@UseGuards(AuthGuard)
export class AppearanceController {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
  ) {}

  @Get()
  async get(@Ctx() ctx: TenantContext): Promise<AppearanceState> {
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { appearance: 1 } });
    if (!u) throw notFound('User');
    const r = AppearanceSchema.safeParse(u.appearance);
    return { appearance: r.success ? r.data : null };
  }

  @Put()
  async set(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<AppearanceState> {
    const appearance: Appearance = parse(AppearanceSchema, body);
    const r = await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: ctx.userId }, { $set: { appearance } });
    if (!r.matchedCount) throw notFound('User');
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'appearance:changed', { appearance });
    return { appearance };
  }
}
