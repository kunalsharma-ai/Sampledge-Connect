import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { GameSharesService } from './game-shares.service.js';

/** Your links to scores and achievements (docs/game-sharing.md). */
@Controller('v1/games/shares')
@UseGuards(AuthGuard)
export class GameSharesController {
  constructor(private readonly shares: GameSharesService) {}

  @Get()
  mine(@Ctx() ctx: TenantContext) {
    return this.shares.mine(ctx);
  }

  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.shares.create(ctx, body);
  }

  @Delete(':code')
  remove(@Ctx() ctx: TenantContext, @Param('code') code: string) {
    return this.shares.remove(ctx, code);
  }
}

/** The card behind a shared link. Public, read only. */
@Controller('v1/game-share')
export class GameSharePublicController {
  constructor(
    private readonly shares: GameSharesService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Get(':code')
  async open(@Param('code') code: string, @Req() req: Request) {
    await this.rateLimit.consume('game_guest', req.ip ?? 'unknown');
    return this.shares.open(code);
  }
}
