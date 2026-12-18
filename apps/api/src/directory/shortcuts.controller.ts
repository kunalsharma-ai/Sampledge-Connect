import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import {
  DEFAULT_SHORTCUT_PREFS,
  ShortcutPrefsSchema,
  type ShortcutPrefsState,
} from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { LinkedIdentity } from '../network/linked-identity.js';

/**
 * The person's keyboard shortcuts (Settings → Keyboard shortcuts, docs/shortcuts.md): only their
 * changes from the defaults are kept. PUT replaces the whole value (the offline queue can retry
 * it) after checking every key is valid and not one the browser, computer or a screen reader
 * needs. Every device of the person hears `shortcuts:changed`. A work account and its linked
 * SampConnect Network account are one person with one set of keys (kept on the organization
 * user, mirrored to the other).
 */
@Controller('v1/me/shortcuts')
@UseGuards(AuthGuard)
export class ShortcutsController {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly linked: LinkedIdentity,
  ) {}

  @Get()
  async get(@Ctx() ctx: TenantContext): Promise<ShortcutPrefsState> {
    let found = false;
    for (const id of await this.linked.of(ctx)) {
      const u = await this.db
        .for(id.tenantId)
        .users.findOne({ _id: id.userId }, { projection: { shortcuts: 1 } });
      if (!u) continue;
      found = true;
      if (!u.shortcuts) continue;
      const r = ShortcutPrefsSchema.safeParse(u.shortcuts);
      if (r.success) return { prefs: r.data };
    }
    if (!found) throw notFound('User');
    return { prefs: DEFAULT_SHORTCUT_PREFS };
  }

  @Put()
  async set(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<ShortcutPrefsState> {
    const prefs = parse(ShortcutPrefsSchema, body);
    const ids = await this.linked.of(ctx);
    const r = await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: ctx.userId }, { $set: { shortcuts: prefs } });
    if (!r.matchedCount) throw notFound('User');
    for (const id of ids) {
      if (id.tenantId !== ctx.tenantId || id.userId !== ctx.userId)
        await this.db
          .for(id.tenantId)
          .users.updateOne({ _id: id.userId }, { $set: { shortcuts: prefs } });
      this.realtime.toUser(id.tenantId, id.userId, 'shortcuts:changed', { prefs });
    }
    return { prefs };
  }
}
