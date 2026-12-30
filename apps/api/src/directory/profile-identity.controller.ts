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
  Put,
  UseGuards,
} from '@nestjs/common';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { MadpKeyGuard, actor } from '../panel-network/panel-network.controller.js';
import { ProfileIdentityService } from './profile-identity.service.js';

/** Your own basic information, attributes and status badge (docs/profiles.md). */
@Controller('v1/me')
@UseGuards(AuthGuard)
export class ProfileIdentityController {
  constructor(private readonly svc: ProfileIdentityService) {}

  @Get('basics')
  basics(@Ctx() ctx: TenantContext) {
    return this.svc.basics(ctx);
  }
  @Patch('basics')
  updateBasics(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.updateBasics(ctx, body);
  }
  @Get('basics/history')
  history(@Ctx() ctx: TenantContext) {
    return this.svc.basicHistory(ctx);
  }

  @Get('profile/identity')
  identity(@Ctx() ctx: TenantContext) {
    return this.svc.mine(ctx);
  }
  @Put('profile/attributes')
  attributes(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.setAttributes(ctx, body);
  }
  @Post('profile/attributes/:id/verify')
  @HttpCode(200)
  verify(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.askVerification(ctx, id, body);
  }
  @Put('profile/badge')
  badge(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.setBadge(ctx, body);
  }
  @Delete('profile/badge')
  dropBadge(@Ctx() ctx: TenantContext) {
    return this.svc.dropBadge(ctx);
  }
}

/** What MADP decides about profiles: the lists, and whether a title is real. */
@Controller('v1/panel-network/admin')
@UseGuards(MadpKeyGuard)
export class ProfileOptionsAdminController {
  constructor(private readonly svc: ProfileIdentityService) {}

  @Get('profile-options')
  options() {
    return this.svc.options();
  }
  @Patch('profile-options')
  save(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveOptions(body, actor(by));
  }
  @Get('verifications')
  verifications() {
    return this.svc.verifications();
  }
  @Post('verifications/:id')
  @HttpCode(200)
  decide(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.decideVerification(id, body, actor(by));
  }
}
