import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { SetLanguageRequestSchema, isLanguageCode, type LanguageState } from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

/**
 * The person's app language from the header's language picker. PUT replaces the value, so the
 * offline queue can retry it; every device of the person hears `language:changed`.
 * null means "follow each device's own language".
 */
@Controller('v1/me/language')
@UseGuards(AuthGuard)
export class LanguageController {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
  ) {}

  @Get()
  async get(@Ctx() ctx: TenantContext): Promise<LanguageState> {
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { language: 1 } });
    if (!u) throw notFound('User');
    return { language: isLanguageCode(u.language) ? u.language : null };
  }

  @Put()
  async set(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<LanguageState> {
    const { language } = parse(SetLanguageRequestSchema, body);
    const r = await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: ctx.userId }, { $set: { language } });
    if (!r.matchedCount) throw notFound('User');
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'language:changed', { language });
    return { language };
  }
}
