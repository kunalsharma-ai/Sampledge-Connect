import { Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import {
  TranslationPrefsSchema,
  type MessageTranslation,
  type TranslationPrefsState,
  type TranslationStatus,
} from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { LinkedIdentity } from '../network/linked-identity.js';
import { TranslationService } from './translation.service.js';

/** Translate one message for yourself (docs/translation.md). Open to everyone who can read it. */
@Controller('v1/translation')
@UseGuards(AuthGuard)
export class TranslationController {
  constructor(private readonly translation: TranslationService) {}

  @Get('status')
  status(@Ctx() ctx: TenantContext): Promise<TranslationStatus> {
    return this.translation.status(ctx);
  }

  @Post('messages/:messageId')
  @HttpCode(200)
  translate(
    @Ctx() ctx: TenantContext,
    @Param('messageId') messageId: string,
    @Body() body: unknown,
  ): Promise<MessageTranslation> {
    return this.translation.translateMessage(ctx, messageId, body);
  }
}

/**
 * Your translation preferences (Settings → Translation): target language, suggestions on/off,
 * manual or automatic, never-translate languages. Yours only, never the organization's. PUT
 * replaces the whole value (the offline queue can retry it); every device of yours hears
 * `translation:changed`. A work account and its linked SampConnect Network account share them.
 */
@Controller('v1/me/translation')
@UseGuards(AuthGuard)
export class TranslationPrefsController {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly linked: LinkedIdentity,
  ) {}

  @Get()
  async get(@Ctx() ctx: TenantContext): Promise<TranslationPrefsState> {
    let found = false;
    for (const id of await this.linked.of(ctx)) {
      const u = await this.db
        .for(id.tenantId)
        .users.findOne({ _id: id.userId }, { projection: { translation: 1 } });
      if (!u) continue;
      found = true;
      if (!u.translation) continue;
      const r = TranslationPrefsSchema.safeParse(u.translation);
      if (r.success) return { prefs: r.data };
    }
    if (!found) throw notFound('User');
    return { prefs: TranslationPrefsSchema.parse({}) };
  }

  @Put()
  async set(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<TranslationPrefsState> {
    const prefs = parse(TranslationPrefsSchema, body);
    const ids = await this.linked.of(ctx);
    const r = await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: ctx.userId }, { $set: { translation: prefs } });
    if (!r.matchedCount) throw notFound('User');
    for (const id of ids) {
      if (id.tenantId !== ctx.tenantId || id.userId !== ctx.userId)
        await this.db
          .for(id.tenantId)
          .users.updateOne({ _id: id.userId }, { $set: { translation: prefs } });
      this.realtime.toUser(id.tenantId, id.userId, 'translation:changed', { prefs });
    }
    return { prefs };
  }
}
