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
import { LinkedIdentity } from '../network/linked-identity.js';
import { ZoneThemesService } from '../zone-themes/zone-themes.controller.js';
import { IconsService } from '../icons/icons.service.js';

/**
 * The person's app appearance: palette and light/dark mode from the header switcher, plus the
 * rest of Settings → Appearance & Personalisation (schedule, custom colours, density, text
 * size, bubbles, motion, app icon…). PUT merges the fields it carries into the saved value
 * (null clears an optional field), so an older app that only sends palette and mode keeps the
 * rest, and the offline queue can retry it. Every device of the person hears
 * `appearance:changed`.
 *
 * A work account and its linked SampConnect Network account are one person with one look:
 * the value is kept on the organization user and mirrored to the network one, so switching
 * between Work and Network never changes the theme.
 */
@Controller('v1/me/appearance')
@UseGuards(AuthGuard)
export class AppearanceController {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly linked: LinkedIdentity,
    private readonly zones: ZoneThemesService,
    private readonly icons: IconsService,
  ) {}

  /** The saved look: the organization user's, else (never set there) the linked one's. */
  private async saved(ctx: TenantContext) {
    const ids = await this.linked.of(ctx);
    let found = false;
    for (const id of ids) {
      const u = await this.db
        .for(id.tenantId)
        .users.findOne({ _id: id.userId }, { projection: { appearance: 1 } });
      if (!u) continue;
      found = true;
      const r = AppearanceSchema.safeParse(u.appearance);
      if (r.success) return { ids, appearance: r.data as Appearance };
    }
    if (!found) throw notFound('User');
    return { ids, appearance: null };
  }

  @Get()
  async get(@Ctx() ctx: TenantContext): Promise<AppearanceState> {
    return { appearance: (await this.saved(ctx)).appearance };
  }

  @Put()
  async set(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<AppearanceState> {
    const patch = parse(AppearancePatchSchema, body);
    const { ids, appearance: saved } = await this.saved(ctx);
    if (patch.icons) await this.icons.assertMayUse(ctx, patch.icons, saved?.icons);
    const merged: Record<string, unknown> = {
      ...(saved ?? DEFAULT_APPEARANCE),
      ...patch,
    };
    // The organization's Theme Studio rules (docs/trinity-themes.md).
    if (patch.trinity !== undefined)
      merged.trinity = await this.zones.limit(ids[0]!, patch.trinity, saved?.trinity);
    for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
    const appearance: Appearance = parse(AppearanceSchema, merged);
    for (const id of ids) {
      await this.db.for(id.tenantId).users.updateOne({ _id: id.userId }, { $set: { appearance } });
      this.realtime.toUser(id.tenantId, id.userId, 'appearance:changed', { appearance });
    }
    return { appearance };
  }
}
