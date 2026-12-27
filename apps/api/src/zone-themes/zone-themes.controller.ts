import { Body, Controller, Delete, Get, Injectable, Param, Put, UseGuards } from '@nestjs/common';
import {
  DEFAULT_ZONE_THEME_POLICY,
  MY_ZONE_THEMES_MAX,
  ORG_ZONE_THEMES_MAX,
  SaveZoneThemeSchema,
  SavedZoneThemeSchema,
  SetZoneThemeMarksSchema,
  ZONE_THEME_ID,
  ZoneThemePolicySchema,
  keepAllowedTrinity,
  tenantCan,
  type SavedZoneTheme,
  type Trinity,
  type ZoneThemePolicy,
  type ZoneThemeState,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { LinkedIdentity } from '../network/linked-identity.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

export const THEME_STUDIO_FEATURE = 'personalisation.theme_studio';

/** Saved themes that still pass the schema; anything older or damaged is left out, never fatal. */
const readable = (list: unknown): SavedZoneTheme[] =>
  (Array.isArray(list) ? list : []).flatMap((t) => {
    const r = SavedZoneThemeSchema.safeParse(t);
    return r.success ? [r.data] : [];
  });

/**
 * Trinity Theme Studio (docs/trinity-themes.md): a person's saved zone themes, favourites and
 * recently used ones, plus the organization's own themes and rules. What is applied where is part
 * of the appearance record (AppearanceController), which asks `limit` what may be saved.
 *
 * A work account and its linked Network account are one person: the library is kept on the
 * organization user, and that organization's rules count on both. Every PUT/DELETE is idempotent,
 * so the offline queue can retry it.
 */
@Injectable()
export class ZoneThemesService {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly linked: LinkedIdentity,
    private readonly entitlements: EntitlementsService,
  ) {}

  private async org(tenantId: string) {
    const t = await this.db.tenants.findOne(
      { _id: tenantId },
      { projection: { zoneThemePolicy: 1, zoneThemes: 1 } },
    );
    const p = ZoneThemePolicySchema.safeParse(t?.zoneThemePolicy ?? {});
    return {
      policy: p.success ? p.data : DEFAULT_ZONE_THEME_POLICY,
      themes: readable(t?.zoneThemes),
    };
  }

  /** The rules in force for someone: their organization's, and the console's feature switch. */
  private async policyFor(home: { tenantId: string; userId: string }) {
    const [org, on] = await Promise.all([
      this.org(home.tenantId),
      this.entitlements.canUser(home.tenantId, home.userId, THEME_STUDIO_FEATURE),
    ]);
    return { ...org, policy: { ...org.policy, enabled: org.policy.enabled && on } };
  }

  async state(ctx: TenantContext): Promise<ZoneThemeState> {
    const home = (await this.linked.of(ctx))[0]!;
    const [u, org] = await Promise.all([
      this.db
        .for(home.tenantId)
        .users.findOne({ _id: home.userId }, { projection: { zoneThemes: 1 } }),
      this.policyFor(home),
    ]);
    if (!u) throw notFound('User');
    return {
      mine: readable(u.zoneThemes?.mine),
      favourites: u.zoneThemes?.favourites ?? [],
      recent: u.zoneThemes?.recent ?? [],
      colors: u.zoneThemes?.colors ?? [],
      org: org.themes,
      policy: org.policy,
      canManage: home.tenantId === ctx.tenantId && tenantCan(ctx, 'themes.manage'),
    };
  }

  /** What of a new choice may be saved under the organization's rules. */
  async limit(
    home: { tenantId: string; userId: string },
    next: Trinity | null | undefined,
    saved: Trinity | null | undefined,
  ): Promise<Trinity | null | undefined> {
    // Every appearance change carries the whole record: nothing to check when this part is the same.
    if (JSON.stringify(next ?? null) === JSON.stringify(saved ?? null)) return next;
    const { policy } = await this.policyFor(home);
    return keepAllowedTrinity(next, saved, policy);
  }

  private async changed(ctx: TenantContext) {
    for (const id of await this.linked.of(ctx))
      this.realtime.toUser(id.tenantId, id.userId, 'zone-themes:changed', {});
  }

  async saveMine(ctx: TenantContext, id: string, body: unknown): Promise<ZoneThemeState> {
    if (!ZONE_THEME_ID.test(id)) throw new AppError('VALIDATION_FAILED', 'Invalid theme id');
    const input = parse(SaveZoneThemeSchema, body);
    const home = (await this.linked.of(ctx))[0]!;
    const { policy } = await this.policyFor(home);
    if (!policy.enabled || policy.personal !== 'full')
      throw forbidden('Your organization has turned off making your own themes');
    const users = this.db.for(home.tenantId).users;
    const now = new Date().toISOString();
    const r = await users.updateOne(
      { _id: home.userId, 'zoneThemes.mine.id': id } as never,
      {
        $set: {
          'zoneThemes.mine.$.name': input.name,
          'zoneThemes.mine.$.zones': input.zones,
          'zoneThemes.mine.$.updatedAt': now,
        },
      } as never,
    );
    if (!r.matchedCount) {
      const theme: SavedZoneTheme = { ...input, id, createdAt: now, updatedAt: now };
      const added = await users.updateOne(
        {
          _id: home.userId,
          'zoneThemes.mine.id': { $ne: id },
          [`zoneThemes.mine.${MY_ZONE_THEMES_MAX - 1}`]: { $exists: false },
        } as never,
        { $push: { 'zoneThemes.mine': theme } } as never,
      );
      if (!added.matchedCount)
        throw new AppError(
          'VALIDATION_FAILED',
          `You can keep up to ${MY_ZONE_THEMES_MAX} themes. Delete one to save another.`,
        );
    }
    await this.changed(ctx);
    return this.state(ctx);
  }

  async deleteMine(ctx: TenantContext, id: string): Promise<ZoneThemeState> {
    const home = (await this.linked.of(ctx))[0]!;
    await this.db.for(home.tenantId).users.updateOne({ _id: home.userId }, {
      $pull: {
        'zoneThemes.mine': { id },
        'zoneThemes.favourites': `my:${id}`,
        'zoneThemes.recent': `my:${id}`,
      },
    } as never);
    await this.changed(ctx);
    return this.state(ctx);
  }

  async setMarks(ctx: TenantContext, body: unknown): Promise<ZoneThemeState> {
    const marks = parse(SetZoneThemeMarksSchema, body);
    const home = (await this.linked.of(ctx))[0]!;
    const set: Record<string, string[]> = {};
    if (marks.favourites) set['zoneThemes.favourites'] = [...new Set(marks.favourites)];
    if (marks.recent) set['zoneThemes.recent'] = [...new Set(marks.recent)];
    if (marks.colors) set['zoneThemes.colors'] = [...new Set(marks.colors)];
    if (Object.keys(set).length) {
      await this.db
        .for(home.tenantId)
        .users.updateOne({ _id: home.userId }, { $set: set } as never);
      await this.changed(ctx);
    }
    return this.state(ctx);
  }

  private assertManager(ctx: TenantContext) {
    if (!tenantCan(ctx, 'themes.manage'))
      throw forbidden('You can’t change the organization’s themes');
  }

  private async orgChanged(ctx: TenantContext, action: string, metadata: Record<string, unknown>) {
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action,
      metadata,
    } as never);
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'zone_themes' });
    return this.state(ctx);
  }

  async saveOrg(ctx: TenantContext, id: string, body: unknown): Promise<ZoneThemeState> {
    this.assertManager(ctx);
    if (!ZONE_THEME_ID.test(id)) throw new AppError('VALIDATION_FAILED', 'Invalid theme id');
    const input = parse(SaveZoneThemeSchema, body);
    const now = new Date().toISOString();
    const r = await this.db.tenants.updateOne(
      { _id: ctx.tenantId, 'zoneThemes.id': id } as never,
      {
        $set: {
          'zoneThemes.$.name': input.name,
          'zoneThemes.$.zones': input.zones,
          'zoneThemes.$.updatedAt': now,
        },
      } as never,
    );
    if (!r.matchedCount) {
      const theme: SavedZoneTheme = { ...input, id, createdAt: now, updatedAt: now };
      const added = await this.db.tenants.updateOne(
        {
          _id: ctx.tenantId,
          'zoneThemes.id': { $ne: id },
          [`zoneThemes.${ORG_ZONE_THEMES_MAX - 1}`]: { $exists: false },
        } as never,
        { $push: { zoneThemes: theme } } as never,
      );
      if (!added.matchedCount)
        throw new AppError(
          'VALIDATION_FAILED',
          `An organization can keep up to ${ORG_ZONE_THEMES_MAX} themes`,
        );
    }
    return this.orgChanged(ctx, 'tenant.zone_theme_saved', { name: input.name });
  }

  /** People using it keep the look they have; as the default it is cleared. */
  async deleteOrg(ctx: TenantContext, id: string): Promise<ZoneThemeState> {
    this.assertManager(ctx);
    const { policy, themes } = await this.org(ctx.tenantId);
    const theme = themes.find((t) => t.id === id);
    if (!theme) return this.state(ctx);
    if (policy.personal === 'locked' && policy.defaultThemeId === id)
      throw new AppError(
        'VALIDATION_FAILED',
        'Everyone is using this theme. Choose another default first.',
      );
    await this.db.tenants.updateOne({ _id: ctx.tenantId }, {
      $pull: { zoneThemes: { id } },
      ...(policy.defaultThemeId === id ? { $set: { 'zoneThemePolicy.defaultThemeId': null } } : {}),
    } as never);
    return this.orgChanged(ctx, 'tenant.zone_theme_deleted', { name: theme.name });
  }

  async setPolicy(ctx: TenantContext, body: unknown): Promise<ZoneThemeState> {
    this.assertManager(ctx);
    const policy: ZoneThemePolicy = parse(ZoneThemePolicySchema, body);
    const { themes } = await this.org(ctx.tenantId);
    if (policy.defaultThemeId && !themes.some((t) => t.id === policy.defaultThemeId))
      throw new AppError('VALIDATION_FAILED', 'Choose one of your organization’s themes');
    await this.db.tenants.updateOne({ _id: ctx.tenantId }, {
      $set: { zoneThemePolicy: policy },
    } as never);
    return this.orgChanged(ctx, 'tenant.zone_themes_updated', {
      enabled: policy.enabled,
      personal: policy.personal,
      collections: policy.collections?.length ?? 'all',
      defaultTheme: themes.find((t) => t.id === policy.defaultThemeId)?.name ?? null,
    });
  }
}

@Controller('v1')
@UseGuards(AuthGuard)
export class ZoneThemesController {
  constructor(private readonly themes: ZoneThemesService) {}

  @Get('me/zone-themes')
  get(@Ctx() ctx: TenantContext) {
    return this.themes.state(ctx);
  }

  /** Favourites and recently used. */
  @Put('me/zone-themes')
  marks(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.themes.setMarks(ctx, body);
  }

  @Put('me/zone-themes/:id')
  save(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.themes.saveMine(ctx, id, body);
  }

  @Delete('me/zone-themes/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.themes.deleteMine(ctx, id);
  }

  @Put('admin/zone-themes')
  policy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.themes.setPolicy(ctx, body);
  }

  @Put('admin/zone-themes/:id')
  saveOrg(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.themes.saveOrg(ctx, id, body);
  }

  @Delete('admin/zone-themes/:id')
  removeOrg(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.themes.deleteOrg(ctx, id);
  }
}
