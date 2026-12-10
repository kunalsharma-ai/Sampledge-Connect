import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import {
  AppearancePatchSchema,
  AppearanceSchema,
  DEFAULT_APPEARANCE,
  type Appearance,
  type AppearanceState,
} from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

/**
 * The person's app appearance: palette and light/dark mode from the header switcher, plus the
 * rest of Settings → Appearance & Personalisation (schedule, custom colours, density, text
 * size, bubbles, motion, app icon…). PUT merges the fields it carries into the saved value
 * (null clears an optional field), so an older app that only sends palette and mode keeps the
 * rest, and the offline queue can retry it. Every device of the person hears
 * `appearance:changed`.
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
    const patch = parse(AppearancePatchSchema, body);
    const t = this.db.for(ctx.tenantId);
    const u = await t.users.findOne({ _id: ctx.userId }, { projection: { appearance: 1 } });
    if (!u) throw notFound('User');
    const before = AppearanceSchema.safeParse(u.appearance);
    const merged: Record<string, unknown> = {
      ...(before.success ? before.data : DEFAULT_APPEARANCE),
      ...patch,
    };
    for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
    const appearance: Appearance = parse(AppearanceSchema, merged);
    await t.users.updateOne({ _id: ctx.userId }, { $set: { appearance } });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'appearance:changed', { appearance });
    return { appearance };
  }
}
