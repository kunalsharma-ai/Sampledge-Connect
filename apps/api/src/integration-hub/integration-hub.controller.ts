import { Body, Controller, Delete, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { IntegrationHubService } from './integration-hub.service.js';

/** Administration → Integrations hub (docs/integration-hub.md). */
@Controller('v1/admin/integration-hub')
@UseGuards(AuthGuard)
export class IntegrationHubController {
  constructor(private readonly hub: IntegrationHubService) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.hub.hub(ctx);
  }

  @Put(':id/access')
  access(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.hub.saveAccess(ctx, id, body);
  }

  @Get(':id/activity')
  activity(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.hub.activity(ctx, id);
  }
}

/**
 * Console → Platform configuration → Workspace integrations: every workspace's connections,
 * sync status and errors (docs/integration-hub.md → Console health). Read-only.
 */
@Controller('v1/platform/integration-health')
@UseGuards(AuthGuard)
export class PlatformIntegrationHealthController {
  constructor(
    private readonly hub: IntegrationHubService,
    private readonly operators: PlatformAdmins,
  ) {}

  @Get()
  async list(@Ctx() ctx: TenantContext) {
    await this.operators.assert(ctx, 'orgs.view');
    return this.hub.platformHealth();
  }
}

/** Member groups (used to give integrations to whole teams). */
@Controller('v1/admin/groups')
@UseGuards(AuthGuard)
export class MemberGroupsController {
  constructor(private readonly hub: IntegrationHubService) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.hub.groups(ctx);
  }

  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.hub.saveGroup(ctx, null, body);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.hub.saveGroup(ctx, id, body);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.hub.deleteGroup(ctx, id);
  }
}

/** Settings → My integrations: what I may use and my own connections. */
@Controller('v1/me/integrations')
@UseGuards(AuthGuard)
export class MyIntegrationsController {
  constructor(private readonly hub: IntegrationHubService) {}

  @Get()
  mine(@Ctx() ctx: TenantContext) {
    return this.hub.mine(ctx);
  }

  @Post('sampforce/keys')
  issue(@Ctx() ctx: TenantContext) {
    return this.hub.issueMyKey(ctx);
  }

  @Delete('sampforce/keys/:id')
  revoke(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.hub.revokeMyKey(ctx, id);
  }
}
