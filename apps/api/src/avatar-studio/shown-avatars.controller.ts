import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common'; // prettier-ignore
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { ShownAvatarsService } from './shown-avatars.service.js';

/** Avatars you show to others, and theirs (docs/avatar-cover-studio.md → Showing your avatars). */
@Controller('v1/shown-avatars')
@UseGuards(AuthGuard)
export class ShownAvatarsController {
  constructor(private readonly shown: ShownAvatarsService) {}

  @Get()
  mine(@Ctx() ctx: TenantContext) {
    return this.shown.mine(ctx);
  }
  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.shown.create(ctx, body);
  }
  @Get('gallery')
  gallery(@Ctx() ctx: TenantContext, @Query() query: unknown) {
    return this.shown.gallery(ctx, query);
  }
  @Get('of/:userId')
  showcase(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.shown.showcase(ctx, userId);
  }
  @Patch(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.shown.update(ctx, id, body);
  }
  @Delete(':id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.shown.remove(ctx, id);
  }
  @Put(':id/like')
  like(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.shown.like(ctx, id, true);
  }
  @Delete(':id/like')
  unlike(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.shown.like(ctx, id, false);
  }
}

/** The avatar behind a shared link. Public, read only. */
@Controller('v1/avatar-share')
export class AvatarSharePublicController {
  constructor(
    private readonly shown: ShownAvatarsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Get(':code')
  async open(@Param('code') code: string, @Req() req: Request) {
    await this.rateLimit.consume('game_guest', req.ip ?? 'unknown');
    return this.shown.open(code);
  }
}
