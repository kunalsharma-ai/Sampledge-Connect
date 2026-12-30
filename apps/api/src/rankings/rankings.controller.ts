import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RankingsService } from './rankings.service.js';

/** Rankings in every section (docs/rankings.md). */
@Controller('v1/rankings')
@UseGuards(AuthGuard)
export class RankingsController {
  constructor(private readonly svc: RankingsService) {}

  @Get()
  home(@Ctx() ctx: TenantContext) {
    return this.svc.home(ctx);
  }
  @Get('board')
  board(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.svc.board(ctx, q);
  }
  /** The card on top of a section. */
  @Get('card')
  card(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.svc.card(ctx, q);
  }
  @Get('league')
  league(@Ctx() ctx: TenantContext) {
    return this.svc.league(ctx);
  }
  @Get('daily')
  daily(@Ctx() ctx: TenantContext) {
    return this.svc.daily(ctx);
  }
  @Get('following')
  followed(@Ctx() ctx: TenantContext) {
    return this.svc.followed(ctx);
  }
  @Put('prefs')
  setPrefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.setPrefs(ctx, body);
  }
  @Get('people/:id')
  growth(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.growth(ctx, id);
  }
  @Put('people/:id/follow')
  follow(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.follow(ctx, id, body);
  }
  @Post('people/:id/cheer')
  @HttpCode(200)
  cheer(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.cheer(ctx, id);
  }
}
