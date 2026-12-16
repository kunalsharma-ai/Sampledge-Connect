import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { GamesService } from './games.service.js';

/** Games in chats (docs/games.md). Works in work and personal accounts alike. */
@Controller('v1')
@UseGuards(AuthGuard)
export class GamesController {
  constructor(private readonly games: GamesService) {}

  /** Invite the chat to a game (idempotent on clientMessageId). */
  @Post('conversations/:id/games')
  @HttpCode(200)
  create(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.games.create(ctx, id, body);
  }

  /** The chat's games and leaderboard. */
  @Get('conversations/:id/games')
  list(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.games.list(ctx, id);
  }

  /** Join, decline, start, cancel, move or resign. */
  @Post('messages/:id/game')
  @HttpCode(200)
  act(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.games.act(ctx, id, body);
  }
}
