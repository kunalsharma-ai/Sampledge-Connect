import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { ClientAppsService } from './client-apps.service.js';

const ip = (req: Request) => req.ip ?? null;

/** Console: the apps one client uses the chat in (docs/client-apps.md). */
@Controller('v1/platform/orgs/:tenantId/apps')
@UseGuards(AuthGuard)
export class ClientAppsConsoleController {
  constructor(private readonly apps: ClientAppsService) {}

  @Get()
  list(@Ctx() ctx: TenantContext, @Param('tenantId') tenantId: string) {
    return this.apps.list(ctx, tenantId);
  }

  @Post()
  connect(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.apps.connect(ctx, tenantId, body, ip(req));
  }

  @Patch(':id')
  update(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.apps.update(ctx, tenantId, id, body, ip(req));
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.apps.remove(ctx, tenantId, id, ip(req));
  }

  @Post(':id/key')
  makeKey(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.apps.makeKey(ctx, tenantId, id, ip(req));
  }

  @Delete(':id/key')
  removeKey(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.apps.removeKey(ctx, tenantId, id, ip(req));
  }

  @Post(':id/email')
  @HttpCode(204)
  email(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.apps.email(ctx, tenantId, id, body, ip(req));
  }
}

/** Public: the frame in the client's page, before anyone signed in. */
@Controller('v1/public/client-apps')
export class ClientAppFrameController {
  constructor(
    private readonly apps: ClientAppsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Post(':publicId/open')
  @HttpCode(200)
  async open(@Param('publicId') publicId: string, @Body() body: unknown, @Req() req: Request) {
    await this.rateLimit.consume('client_app_open', req.ip ?? 'unknown');
    return this.apps.open(publicId, body);
  }
}

@Controller('v1/client-apps')
export class ClientAppSignInController {
  constructor(
    private readonly apps: ClientAppsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** The client's own server signs its people in (Bearer ck_…). */
  @Post('launch')
  async launch(@Headers('authorization') key: string | undefined, @Body() body: unknown) {
    await this.rateLimit.consume('module_api', `client-app:${(key ?? '').slice(0, 20)}`);
    return this.apps.signIn(key, body);
  }

  /** The sign-in window: the signed-in person opens the chat in the app that asked. */
  @Post(':publicId/approve')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  approve(@Ctx() ctx: TenantContext, @Param('publicId') publicId: string) {
    return this.apps.approve(ctx, publicId);
  }
}
