import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { TestIntegrationRequestSchema, isOffByDefault, tenantCan } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { PlatformAdmins } from '../common/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { IntegrationSettingsService } from './integration-settings.service.js';
import { WorkspaceLimitsService } from '../workspace-admins/workspace-limits.service.js';

/**
 * Tenant-level integrations: the primary super admin and anyone they gave `integrations.manage`
 * (docs/workspace-admins.md), within the integrations SampConnect's console allows.
 */
@Controller('v1/admin/integrations')
@UseGuards(AuthGuard)
export class TenantIntegrationsController {
  constructor(
    private readonly settings: IntegrationSettingsService,
    private readonly limits: WorkspaceLimitsService,
  ) {}

  private guard(ctx: TenantContext) {
    if (!tenantCan(ctx, 'integrations.manage')) throw forbidden();
    return { tenantId: ctx.tenantId };
  }

  @Get()
  async list(@Ctx() ctx: TenantContext) {
    const views = await this.settings.list(this.guard(ctx));
    // Off-by-default integrations (SampForce) stay hidden until SampConnect's console turns them on.
    const limits = await this.limits.get(ctx.tenantId);
    return views.filter(
      (v) =>
        !isOffByDefault(v.provider.id) || this.limits.isIntegrationAllowed(limits, v.provider.id),
    );
  }

  @Put(':providerId')
  async save(@Ctx() ctx: TenantContext, @Param('providerId') id: string, @Body() body: unknown) {
    const scope = this.guard(ctx);
    const enabling = !!(body as { enabled?: unknown } | null)?.enabled;
    await this.limits.assertIntegration(ctx.tenantId, id, enabling);
    return this.settings.save(scope, id, body, ctx.userId);
  }

  @Post(':providerId/test')
  @HttpCode(200)
  async test(@Ctx() ctx: TenantContext, @Param('providerId') id: string, @Body() body: unknown) {
    const scope = this.guard(ctx);
    await this.limits.assertIntegration(ctx.tenantId, id, false);
    const { values } = parse(TestIntegrationRequestSchema, body ?? {});
    return this.settings.test(scope, id, values, ctx.userId);
  }

  @Delete(':providerId')
  reset(@Ctx() ctx: TenantContext, @Param('providerId') id: string) {
    return this.settings.reset(this.guard(ctx), id, ctx.userId);
  }
}

/** Platform-wide defaults: Console Admins with the integrations permission (docs/console-admin.md). */
@Controller('v1/platform/integrations')
@UseGuards(AuthGuard)
export class PlatformIntegrationsController {
  constructor(
    private readonly settings: IntegrationSettingsService,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
  ) {}

  private async guard(ctx: TenantContext) {
    await this.operators.assert(ctx, 'integrations.manage');
    return { tenantId: null };
  }

  @Get()
  async list(@Ctx() ctx: TenantContext) {
    return this.settings.list(await this.guard(ctx));
  }

  @Put(':providerId')
  async save(@Ctx() ctx: TenantContext, @Param('providerId') id: string, @Body() body: unknown) {
    const r = await this.settings.save(await this.guard(ctx), id, body, ctx.userId);
    await this.platformAudit.record({
      ctx,
      action: 'platform.integration_saved',
      target: { type: 'integration', id, label: r.provider.label },
      metadata: { enabled: r.enabled },
    });
    return r;
  }

  @Post(':providerId/test')
  @HttpCode(200)
  async test(@Ctx() ctx: TenantContext, @Param('providerId') id: string, @Body() body: unknown) {
    const { values } = parse(TestIntegrationRequestSchema, body ?? {});
    return this.settings.test(await this.guard(ctx), id, values, ctx.userId);
  }

  @Delete(':providerId')
  async reset(@Ctx() ctx: TenantContext, @Param('providerId') id: string) {
    const r = await this.settings.reset(await this.guard(ctx), id, ctx.userId);
    await this.platformAudit.record({
      ctx,
      action: 'platform.integration_saved',
      target: { type: 'integration', id, label: id },
      metadata: { reset: true },
    });
    return r;
  }
}
