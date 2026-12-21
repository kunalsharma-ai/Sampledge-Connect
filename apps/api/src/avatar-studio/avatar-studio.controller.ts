import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AvatarStudioService } from './avatar-studio.service.js';

/** Avatar Studio (docs/avatar-studio.md). Works in work and personal accounts alike. */
@Controller('v1/avatar-studio')
@UseGuards(AuthGuard)
export class AvatarStudioController {
  constructor(private readonly studio: AvatarStudioService) {}

  @Get('me')
  me(@Ctx() ctx: TenantContext) {
    return this.studio.me(ctx);
  }

  @Put('me')
  save(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.studio.save(ctx, body);
  }

  /** `?stickers=remove` also takes your avatar out of stickers you sent. */
  @Delete('me')
  reset(@Ctx() ctx: TenantContext, @Query('stickers') stickers?: string) {
    return this.studio.reset(ctx, { removeSent: stickers === 'remove' });
  }

  /** The profile picture was set from (or replaced away from) the avatar on this account. */
  @Put('me/photo')
  photo(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    const { used } = parse(z.object({ used: z.boolean() }), body);
    return this.studio.setUsedAsPhoto(ctx, used);
  }

  @Get('me/export')
  export(@Ctx() ctx: TenantContext) {
    return this.studio.export(ctx);
  }

  @Put('me/status')
  status(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.studio.setStatus(ctx, body);
  }

  @Put('privacy')
  privacy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.studio.setPrivacy(ctx, body);
  }

  @Post('looks')
  addLook(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.studio.addLook(ctx, body);
  }

  @Put('looks/:id')
  updateLook(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.studio.updateLook(ctx, id, body);
  }

  @Delete('looks/:id')
  deleteLook(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.studio.deleteLook(ctx, id);
  }

  @Post('looks/:id/wear')
  @HttpCode(200)
  wear(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.studio.wearLook(ctx, id);
  }

  @Post('versions/:id/restore')
  @HttpCode(200)
  restore(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.studio.restoreVersion(ctx, id);
  }

  @Delete('versions/:id')
  deleteVersion(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.studio.deleteVersion(ctx, id);
  }

  @Delete('versions')
  clearVersions(@Ctx() ctx: TenantContext) {
    return this.studio.clearVersions(ctx);
  }

  @Get('trending')
  trending(@Ctx() ctx: TenantContext) {
    return this.studio.trending(ctx);
  }

  @Post('users/lookup')
  @HttpCode(200)
  lookup(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.studio.lookup(ctx, body);
  }

  @Get('users/:userId')
  user(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.studio.forUser(ctx, userId);
  }
}
