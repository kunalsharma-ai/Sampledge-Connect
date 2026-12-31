import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { GameBattleService } from './game-battle.service.js';
import { GameChallengeService } from './game-challenge.service.js';
import { MatchOnline } from './match-online.js';
import { GameMatchService } from './game-match.service.js';
import { GamePartyService } from './game-party.service.js';
import { GameWatchService } from './game-watch.service.js';
import { PlayerBoardsService } from './player-boards.service.js';
import { GamingProfileService } from './gaming-profile.service.js';

/** Find an Opponent, the Gaming Arena and what happens inside a match (docs/multiplayer.md). */
@Controller('v1/games/match')
@UseGuards(AuthGuard)
export class GameMatchController {
  constructor(
    private readonly match: GameMatchService,
    private readonly online: MatchOnline,
    private readonly challenges: GameChallengeService,
    private readonly battles: GameBattleService,
    private readonly parties: GamePartyService,
    private readonly watching: GameWatchService,
    private readonly profiles: GamingProfileService,
    private readonly boards: PlayerBoardsService,
  ) {}

  @Get()
  state(@Ctx() ctx: TenantContext) {
    return this.match.state(ctx);
  }
  @Post('find')
  @HttpCode(200)
  find(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.match.find(ctx, body);
  }
  @Post('beat')
  @HttpCode(200)
  beat(@Ctx() ctx: TenantContext) {
    return this.match.beat(ctx);
  }
  @Post('cancel')
  @HttpCode(200)
  cancel(@Ctx() ctx: TenantContext) {
    return this.match.cancel(ctx);
  }
  @Post('offer')
  @HttpCode(200)
  answer(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.match.answer(ctx, body);
  }

  @Post('ping')
  @HttpCode(200)
  ping(@Ctx() ctx: TenantContext, @Body() body: { game?: unknown } | undefined) {
    return this.match.ping(ctx, body?.game);
  }
  @Get('arena')
  arena(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.match.arena(ctx, q);
  }
  /** Who is online now, or players by name with `q`. */
  @Get('players')
  players(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.online.list(ctx, q);
  }
  @Get('challenges')
  mine(@Ctx() ctx: TenantContext) {
    return this.challenges.mine(ctx);
  }
  @Post('challenges')
  @HttpCode(200)
  challenge(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.challenges.send(ctx, body);
  }
  @Post('challenges/answer')
  @HttpCode(200)
  answerChallenge(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.challenges.answer(ctx, body);
  }
  @Get('friends')
  friends(@Ctx() ctx: TenantContext) {
    return this.match.friends(ctx);
  }
  @Get('history')
  history(@Ctx() ctx: TenantContext) {
    return this.match.history(ctx);
  }
  @Get('top/:game')
  top(@Ctx() ctx: TenantContext, @Param('game') game: string) {
    return this.match.top(ctx, game);
  }

  @Get('profile')
  profile(@Ctx() ctx: TenantContext) {
    return this.profiles.mine(ctx);
  }
  @Get('profile/:key')
  player(@Ctx() ctx: TenantContext, @Param('key') key: string) {
    return this.profiles.player(ctx, key);
  }

  /** Your Gaming Party and invitations to others. */
  @Get('party')
  party(@Ctx() ctx: TenantContext) {
    return this.parties.mine(ctx);
  }
  // ---- My Gaming Profile (docs/gaming-profile.md)
  @Get('me')
  me(@Ctx() ctx: TenantContext) {
    return this.profiles.whole(ctx);
  }
  @Get('me/name')
  nameCheck(@Ctx() ctx: TenantContext, @Query('name') name?: string) {
    return this.profiles.checkName(ctx, name);
  }
  @Post('me/card')
  @HttpCode(200)
  saveCard(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.profiles.saveCard(ctx, body);
  }
  @Get('me/log')
  log(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.profiles.log(ctx, q);
  }
  @Get('me/progress')
  progress(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.profiles.progress(ctx, q);
  }
  @Get('boards')
  board(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.boards.board(ctx, q);
  }

  @Post('party')
  @HttpCode(200)
  createParty(@Ctx() ctx: TenantContext) {
    return this.parties.create(ctx);
  }
  @Post('party/invite')
  @HttpCode(200)
  partyInvite(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.parties.invite(ctx, body);
  }
  @Post('party/answer')
  @HttpCode(200)
  partyAnswer(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.parties.answer(ctx, body);
  }
  @Post('party/join')
  @HttpCode(200)
  partyJoin(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.parties.join(ctx, body);
  }
  @Post('party/leave')
  @HttpCode(200)
  partyLeave(@Ctx() ctx: TenantContext) {
    return this.parties.leave(ctx);
  }
  @Post('party/member')
  @HttpCode(200)
  partyMember(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.parties.member(ctx, body);
  }
  @Post('party/play')
  @HttpCode(200)
  partyPlay(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.parties.play(ctx, body);
  }
  @Post('party/enter')
  @HttpCode(200)
  partyEnter(@Ctx() ctx: TenantContext) {
    return this.parties.enter(ctx);
  }

  /** Matches you may watch: all their players said yes. */
  @Get('watch')
  watchList(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.watching.list(ctx, q);
  }
  @Get('watch/:id')
  watch(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.watching.view(ctx, id);
  }
  @Post('watch/:id/cheer')
  @HttpCode(200)
  cheer(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.watching.cheer(ctx, id, body);
  }

  /** A place in a room for three or more, or in a team. */
  @Post('battle')
  @HttpCode(200)
  battle(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.battles.quick(ctx, body);
  }
  @Post('rooms')
  @HttpCode(200)
  open(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.match.open(ctx, body);
  }
  @Post('join')
  @HttpCode(200)
  join(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.match.join(ctx, body);
  }
  @Post('rooms/:id/here')
  @HttpCode(200)
  here(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.battles.here(ctx, id);
  }
  /** Free places of a private room go to other players. */
  @Post('rooms/:id/fill')
  @HttpCode(200)
  fill(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.battles.fill(ctx, id);
  }
  /** The room straight to a player: one press here, one press there. */
  @Post('rooms/:id/invite')
  @HttpCode(200)
  inviteToRoom(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.challenges.invite(ctx, id, body);
  }
  @Post('rooms/:id/chat')
  @HttpCode(200)
  chat(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.match.chat(ctx, id, body);
  }
  @Post('rooms/:id/vote')
  @HttpCode(200)
  vote(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.battles.vote(ctx, id, body);
  }
  @Post('rooms/:id/block')
  @HttpCode(200)
  block(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.match.blockPlayer(ctx, id, body);
  }
  @Post('rooms/:id/report')
  @HttpCode(200)
  report(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.match.reportPlayer(ctx, id, body);
  }
}
