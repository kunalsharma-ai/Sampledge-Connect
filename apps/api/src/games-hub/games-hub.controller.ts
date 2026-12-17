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
import { GameRanksService } from './game-ranks.service.js';
import { GamesHubService } from './games-hub.service.js';

/**
 * Games hub (docs/games-hub.md). Solo and computer games run on the device and
 * are replayed once at the end; rooms are small records with no server loop.
 */
@Controller('v1/games')
@UseGuards(AuthGuard)
export class GamesHubController {
  constructor(
    private readonly games: GamesHubService,
    private readonly ranks: GameRanksService,
  ) {}

  /** Company leaderboard: period, measure, game, difficulty and earlier periods (`ago`). */
  @Get('ranks')
  rankBoard(@Ctx() ctx: TenantContext, @Query() query: Record<string, string>) {
    return this.ranks.board(ctx, query);
  }

  /** A player's gaming profile: ranks, titles, badges, best games, recent results. */
  @Get('players/:id')
  player(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.ranks.profile(ctx, id);
  }

  /** What a game pays on Easy / Medium / Hard (Console → Game rewards). */
  @Get('rewards/:gameId')
  rewardTable(@Ctx() ctx: TenantContext, @Param('gameId') gameId: string) {
    return this.games.rewardTable(ctx, gameId);
  }

  /** Open (and join) the game's own chat room. */
  @Post('chat/:gameId')
  @HttpCode(200)
  openChat(@Ctx() ctx: TenantContext, @Param('gameId') gameId: string) {
    return this.games.openChat(ctx, gameId);
  }

  @Put('chat/:gameId/mute')
  muteInChat(@Ctx() ctx: TenantContext, @Param('gameId') gameId: string, @Body() body: unknown) {
    return this.games.muteInChat(ctx, gameId, body);
  }

  @Post('chat/:gameId/report')
  @HttpCode(200)
  reportChat(@Ctx() ctx: TenantContext, @Param('gameId') gameId: string, @Body() body: unknown) {
    return this.games.reportChat(ctx, gameId, body);
  }

  @Get('hub')
  hub(@Ctx() ctx: TenantContext, @Query('day') day?: string) {
    return this.games.hub(ctx, day);
  }

  @Get('me')
  me(@Ctx() ctx: TenantContext) {
    return this.games.me(ctx);
  }

  @Put('me/prefs')
  prefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.games.setPrefs(ctx, body);
  }

  @Get('leaderboard')
  leaderboard(@Ctx() ctx: TenantContext, @Query() query: Record<string, string>) {
    return this.games.leaderboard(ctx, query);
  }

  // ---- Rooms
  @Get('rooms')
  rooms(@Ctx() ctx: TenantContext) {
    return this.games.listRooms(ctx);
  }

  @Post('rooms')
  @HttpCode(200)
  createRoom(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.games.createRoom(ctx, body);
  }

  @Get('rooms/:id')
  room(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.games.getRoom(ctx, id);
  }

  @Post('rooms/:id/actions')
  @HttpCode(200)
  act(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.games.act(ctx, id, body);
  }

  @Post('rooms/:id/draw')
  @HttpCode(200)
  draw(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.games.draw(ctx, id, body);
  }

  @Get('rooms/:id/strokes')
  strokes(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('round') round?: string) {
    return this.games.strokes(ctx, id, Number(round ?? 0) || 0);
  }

  @Post('rooms/:id/report')
  @HttpCode(200)
  report(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.games.report(ctx, id, body);
  }

  // ---- Solo and vs computer
  @Post('solo')
  @HttpCode(200)
  startSolo(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.games.startSolo(ctx, body);
  }

  @Get('solo')
  unfinished(@Ctx() ctx: TenantContext) {
    return this.games.unfinished(ctx);
  }

  @Post('solo/:id/restart')
  @HttpCode(200)
  restartSolo(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.games.restartSolo(ctx, id, body);
  }

  @Get('solo/:id')
  solo(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.games.getSolo(ctx, id);
  }

  @Put('solo/:id')
  saveSolo(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.games.saveSolo(ctx, id, body);
  }

  @Post('solo/:id/finish')
  @HttpCode(200)
  finishSolo(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.games.finishSolo(ctx, id, body);
  }

  // ---- Owner / admin
  @Get('admin/settings')
  adminSettings(@Ctx() ctx: TenantContext) {
    return this.games.adminSettings(ctx);
  }

  @Put('admin/settings')
  setAdminSettings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.games.setAdminSettings(ctx, body);
  }

  @Get('admin/activity')
  activity(@Ctx() ctx: TenantContext) {
    return this.games.activity(ctx);
  }

  @Post('admin/reports/:id')
  @HttpCode(200)
  handleReport(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.games.handleReport(ctx, id, body);
  }
}
