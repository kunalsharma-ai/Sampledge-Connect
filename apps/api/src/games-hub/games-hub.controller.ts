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
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { PlayerRanksService } from './player-ranks.service.js';
import { CompetitionService } from './competition.service.js';
import { GameRanksService } from './game-ranks.service.js';
import { MissionsService } from './missions.service.js';
import { notFound } from '../common/errors.js';
import { TeamsService } from './teams.service.js';
import { TournamentsService } from './tournaments.service.js';
import { OpenCupsService } from './open-cups.service.js';
import { FameService } from './fame.service.js';
import { GamesControlService } from './control.service.js';
import { StrangersInterceptor } from './strangers.interceptor.js';
import { GamesHubService } from './games-hub.service.js';

/**
 * Games hub (docs/games-hub.md). Solo and computer games run on the device and
 * are replayed once at the end; rooms are small records with no server loop.
 */
@Controller('v1/games')
@UseGuards(AuthGuard)
@UseInterceptors(StrangersInterceptor)
export class GamesHubController {
  constructor(
    private readonly games: GamesHubService,
    private readonly competition: CompetitionService,
    private readonly ranks: GameRanksService,
    private readonly missions: MissionsService,
    private readonly teams: TeamsService,
    private readonly tournaments: TournamentsService,
    private readonly cups: OpenCupsService,
    private readonly fame: FameService,
    private readonly control: GamesControlService,
    private readonly playerRanks: PlayerRanksService,
  ) {}

  // ---- Teams and team battles (docs/game-teams.md)
  @Get('teams')
  teamList(@Ctx() ctx: TenantContext, @Query('q') q?: string) {
    return this.teams.list(ctx, q);
  }

  @Post('teams')
  @HttpCode(200)
  createTeam(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.teams.create(ctx, body);
  }

  @Get('teams/board')
  teamBoard(@Ctx() ctx: TenantContext, @Query('period') period?: string) {
    return this.teams.board(ctx, period);
  }

  @Get('teams/battles')
  battles(@Ctx() ctx: TenantContext) {
    return this.teams.battles(ctx);
  }

  @Post('teams/battles')
  @HttpCode(200)
  challengeTeam(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.teams.challenge(ctx, body);
  }

  @Get('teams/battles/:id')
  battle(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.teams.battle(ctx, id);
  }

  @Post('teams/battles/:id/:action')
  @HttpCode(200)
  answerBattle(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('action') action: string,
  ) {
    if (action !== 'accept' && action !== 'decline' && action !== 'cancel')
      throw notFound('Unknown action');
    return this.teams.answer(ctx, id, action);
  }

  @Get('teams/:id')
  team(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.teams.view(ctx, id);
  }

  @Put('teams/:id')
  updateTeam(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.teams.update(ctx, id, body);
  }

  @Delete('teams/:id')
  closeTeam(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.teams.remove(ctx, id);
  }

  @Post('teams/:id/join')
  @HttpCode(200)
  joinTeam(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.teams.join(ctx, id);
  }

  @Post('teams/:id/leave')
  @HttpCode(200)
  leaveTeam(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.teams.leave(ctx, id);
  }

  @Post('teams/:id/decline')
  @HttpCode(200)
  declineTeam(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.teams.declineInvite(ctx, id);
  }

  @Post('teams/:id/invite')
  @HttpCode(200)
  inviteToTeam(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.teams.invite(ctx, id, body);
  }

  @Post('teams/:id/remove')
  @HttpCode(200)
  removeFromTeam(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.teams.removePerson(ctx, id, body);
  }

  @Post('teams/:id/captain')
  @HttpCode(200)
  teamCaptain(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.teams.makeCaptain(ctx, id, body);
  }

  @Post('teams/:id/chat')
  @HttpCode(200)
  teamChat(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.teams.chat(ctx, id);
  }

  @Get('admin/teams')
  teamSettings(@Ctx() ctx: TenantContext) {
    return this.teams.adminView(ctx);
  }

  @Put('admin/teams')
  setTeamSettings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.teams.setSettings(ctx, body);
  }

  // ---- Tournaments and seasons (docs/game-tournaments.md)
  @Get('tournaments')
  tournamentList(@Ctx() ctx: TenantContext) {
    return this.cups.list(ctx);
  }

  @Post('tournaments')
  @HttpCode(200)
  createTournament(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.cups.create(ctx, body);
  }

  @Get('seasons/current')
  season(@Ctx() ctx: TenantContext) {
    return this.cups.season(ctx);
  }

  @Get('tournaments/:id')
  tournament(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.cups.view(ctx, id);
  }

  @Post('tournaments/:id/:action')
  @HttpCode(200)
  async tournamentAction(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('action') action: string,
  ) {
    const r = await this.cups.act(ctx, id, action);
    if (!r) throw notFound('Unknown action');
    return r;
  }

  @Get('admin/tournaments')
  tournamentSettings(@Ctx() ctx: TenantContext) {
    return this.tournaments.adminView(ctx);
  }

  @Put('admin/tournaments')
  setTournamentSettings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.tournaments.setSettings(ctx, body);
  }

  // ---- Owner control centre and analytics (docs/game-control.md)
  @Get('admin/overview')
  gamesOverview(@Ctx() ctx: TenantContext) {
    return this.control.overview(ctx);
  }

  @Get('admin/insights')
  gamesInsights(@Ctx() ctx: TenantContext) {
    return this.control.insights(ctx);
  }

  // ---- Trophy room, mystery box, feed, Hall of Fame (docs/game-fame.md)
  @Get('trophies/:userId')
  trophies(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.fame.trophies(ctx, userId);
  }

  @Put('trophies/showcase')
  setShowcase(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.fame.setShowcase(ctx, body);
  }

  @Get('mystery')
  mystery(@Ctx() ctx: TenantContext) {
    return this.fame.mystery(ctx);
  }

  @Post('mystery/open')
  @HttpCode(200)
  openMystery(@Ctx() ctx: TenantContext) {
    return this.fame.openMystery(ctx);
  }

  @Get('feed')
  feed(@Ctx() ctx: TenantContext) {
    return this.fame.feed(ctx);
  }

  @Post('feed/:itemId/cheer')
  @HttpCode(200)
  cheer(@Ctx() ctx: TenantContext, @Param('itemId') itemId: string) {
    return this.fame.cheer(ctx, itemId);
  }

  @Get('hall-of-fame')
  hallOfFame(@Ctx() ctx: TenantContext) {
    return this.fame.hallOfFame(ctx);
  }

  @Get('admin/fame')
  fameSettings(@Ctx() ctx: TenantContext) {
    return this.fame.adminView(ctx);
  }

  @Put('admin/fame')
  setFameSettings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.fame.setSettings(ctx, body);
  }

  // ---- Missions, Game of the Day, dashboard (docs/game-missions.md)
  @Get('missions')
  missionList(@Ctx() ctx: TenantContext) {
    return this.missions.list(ctx);
  }

  @Post('missions/claim')
  @HttpCode(200)
  claimMission(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.missions.claim(ctx, body);
  }

  @Get('game-of-the-day')
  featured(@Ctx() ctx: TenantContext) {
    return this.missions.gameOfTheDay(ctx);
  }

  /** Your Games and Brain Arena rank, and the two ladders (docs/player-ranks.md). */
  @Get('my-ranks')
  myRanks(@Ctx() ctx: TenantContext) {
    return this.playerRanks.mine(ctx.tenantId, ctx.userId);
  }

  @Get('dashboard')
  dashboard(@Ctx() ctx: TenantContext) {
    return this.missions.dashboard(ctx);
  }

  @Get('admin/missions')
  missionSettings(@Ctx() ctx: TenantContext) {
    return this.missions.adminView(ctx);
  }

  @Put('admin/missions')
  setMissionSettings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.missions.setSettings(ctx, body);
  }

  @Post('admin/game-of-the-day')
  @HttpCode(200)
  pinGame(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.missions.pin(ctx, body);
  }

  // ---- Competitive play: challenges, results, records (docs/game-competition.md)
  @Get('competition/rules')
  rules(@Ctx() ctx: TenantContext) {
    return this.competition.publicConfig(ctx);
  }

  @Get('competition/standings')
  standings(@Ctx() ctx: TenantContext, @Query('period') period?: string) {
    return this.competition.standings(ctx, period ?? 'month');
  }

  @Get('challenges')
  challenges(@Ctx() ctx: TenantContext) {
    return this.games.listChallenges(ctx);
  }

  @Post('challenges')
  @HttpCode(200)
  challenge(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.games.createChallenge(ctx, body);
  }

  @Get('opponents')
  async opponents(@Ctx() ctx: TenantContext, @Query('game') game: string) {
    return this.competition.opponents(ctx, game, await this.games.challengeCandidates(ctx));
  }

  @Get('records')
  records(@Ctx() ctx: TenantContext, @Query('userId') userId?: string) {
    return this.competition.records(ctx, userId);
  }

  @Get('head-to-head/:userId')
  headToHead(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.competition.headToHead(ctx, userId);
  }

  @Get('matches/:id')
  match(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.competition.match(ctx, id);
  }

  @Get('rooms/:id/match')
  roomMatch(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.competition.matchForRoom(ctx, id);
  }

  @Post('matches/:id/dispute')
  @HttpCode(200)
  dispute(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.competition.dispute(ctx, id, body);
  }

  @Put('admin/competition')
  setRules(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.competition.setConfig(ctx, body);
  }

  @Get('admin/competition/history')
  rulesHistory(@Ctx() ctx: TenantContext) {
    return this.competition.configHistory(ctx);
  }

  @Get('admin/matches')
  adminMatches(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.competition.adminMatches(ctx, q);
  }

  @Post('admin/matches/:id/decision')
  @HttpCode(200)
  decide(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.competition.decide(ctx, id, body);
  }

  @Post('admin/matches/:id/reverse')
  @HttpCode(200)
  reverse(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.competition.reverse(ctx, id, body);
  }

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

  /** The chat inside a room (and your team's chat): players only. */
  @Post('rooms/:id/chat')
  @HttpCode(200)
  openRoomChat(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.games.openRoomChat(ctx, id);
  }

  @Put('rooms/:id/chat/mute')
  muteInRoomChat(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.games.muteInRoomChat(ctx, id, body);
  }

  @Post('rooms/:id/chat/report')
  @HttpCode(200)
  reportRoomChat(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.games.reportRoomChat(ctx, id, body);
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

  /** Star or unstar a game ({ game, on }); returns your favourites. */
  @Put('me/favourites')
  favourite(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.games.setFavourite(ctx, body);
  }

  /** Everyone's gaming names here, and yours (docs/games-hub.md → Player names). */
  @Get('names')
  names(@Ctx() ctx: TenantContext) {
    return this.games.gamerNames(ctx);
  }

  /** Set ({ name }) or clear ({ name: null }) your gaming name. */
  @Put('me/name')
  setName(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.games.setGamerName(ctx, body);
  }

  /** Owner: remove someone's gaming name. */
  @Delete('admin/names/:userId')
  clearName(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.games.clearGamerName(ctx, userId);
  }

  @Get('leaderboard')
  leaderboard(@Ctx() ctx: TenantContext, @Query() query: Record<string, string>) {
    return this.games.leaderboard(ctx, query);
  }

  /** People you can invite in this account (optionally matching a name, @ID or title). */
  @Get('invitable')
  invitable(@Ctx() ctx: TenantContext, @Query('q') q?: string) {
    return this.games.invitable(ctx, q);
  }

  // ---- Rooms
  @Get('rooms')
  rooms(@Ctx() ctx: TenantContext) {
    return this.games.listRooms(ctx);
  }

  @Post('quick')
  @HttpCode(200)
  quickMatch(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.games.quickMatch(ctx, body);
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

  @Get('rooms/:id/reward')
  roomReward(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.games.roomReward(ctx, id);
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
