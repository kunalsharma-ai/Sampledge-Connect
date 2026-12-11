import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { SetLanguageRequestSchema, isLanguageCode, type LanguageState } from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { LinkedIdentity } from '../network/linked-identity.js';

/**
 * The person's app language from the header's language picker. PUT replaces the value, so the
 * offline queue can retry it; every device of the person hears `language:changed`.
 * null means "follow each device's own language". A work account and its linked SampConnect
 * Network account share one language (kept on the organization user, mirrored to the other).
 */
@Controller('v1/me/language')
@UseGuards(AuthGuard)
export class LanguageController {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly linked: LinkedIdentity,
  ) {}

  @Get()
  async get(@Ctx() ctx: TenantContext): Promise<LanguageState> {
    let found = false;
    for (const id of await this.linked.of(ctx)) {
      const u = await this.db
        .for(id.tenantId)
        .users.findOne({ _id: id.userId }, { projection: { language: 1 } });
      if (!u) continue;
      found = true;
      if (isLanguageCode(u.language)) return { language: u.language };
    }
    if (!found) throw notFound('User');
    return { language: null };
  }

  @Put()
  async set(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<LanguageState> {
    const { language } = parse(SetLanguageRequestSchema, body);
    const r = await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: ctx.userId }, { $set: { language } });
    if (!r.matchedCount) throw notFound('User');
    for (const id of await this.linked.of(ctx)) {
      if (id.tenantId !== ctx.tenantId || id.userId !== ctx.userId)
        await this.db.for(id.tenantId).users.updateOne({ _id: id.userId }, { $set: { language } });
      this.realtime.toUser(id.tenantId, id.userId, 'language:changed', { language });
    }
    return { language };
  }
}
