import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { GameGuestsService } from './game-guests.service.js';

/** The host's side of a room's guest link (docs/game-guests.md). */
@Controller('v1/games/rooms/:id')
@UseGuards(AuthGuard)
export class GameGuestLinksController {
  constructor(private readonly guests: GameGuestsService) {}

  @Post('guest-link')
  @HttpCode(200)
  link(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.guests.link(ctx, id, body);
  }

  @Delete('guest-link')
  revoke(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.guests.revoke(ctx, id);
  }

  @Post('guest-chat')
  @HttpCode(200)
  say(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.guests.say(ctx, id, body);
  }
}

/**
 * The public side, used by the /g/<token> page. No account: the link (then the guest's own key)
 * is the credential, and it opens one room only. Rate-limited per address.
 */
@Controller('v1/game-guest')
export class GameGuestsController {
  constructor(
    private readonly guests: GameGuestsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  private limit(req: Request) {
    return this.rateLimit.consume('game_guest', req.ip ?? 'unknown');
  }

  @Get('play/:key')
  async room(@Param('key') key: string, @Req() req: Request, @Query('known') known?: string) {
    await this.limit(req);
    return this.guests.room(key, known);
  }

  @Post('play/:key/actions')
  @HttpCode(200)
  async act(@Param('key') key: string, @Body() body: unknown, @Req() req: Request) {
    await this.limit(req);
    return this.guests.act(key, body);
  }

  @Post('play/:key/chat')
  @HttpCode(200)
  async chat(@Param('key') key: string, @Body() body: unknown, @Req() req: Request) {
    await this.limit(req);
    return this.guests.chat(key, body);
  }

  @Get(':token')
  async invite(@Param('token') token: string, @Req() req: Request) {
    await this.limit(req);
    return this.guests.invite(token);
  }

  @Post(':token/join')
  @HttpCode(200)
  async join(@Param('token') token: string, @Body() body: unknown, @Req() req: Request) {
    await this.rateLimit.consume('game_guest_join', req.ip ?? 'unknown');
    return this.guests.join(token, body);
  }
}
