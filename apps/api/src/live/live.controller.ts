import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  LIVE_COVER_MAX_BYTES,
  LIVE_PICTURE_MAX_BYTES,
  LIVE_THUMB_MAX_BYTES,
} from '@sampledge/contracts';
import type { Request, Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import { LiveActivitiesService } from './live-activities.service.js';
import { LiveChatService } from './live-chat.service.js';
import { LiveConsoleService } from './live-console.service.js';
import { LiveDoorService } from './live-door.service.js';
import { LiveEventsService } from './live-events.service.js';
import { LiveInsightsService } from './live-insights.service.js';
import { LiveRecordingsService } from './live-recordings.service.js';
import { LiveRoomsService } from './live-rooms.service.js';
import { LiveStageService } from './live-stage.service.js';
import { LiveService } from './live.service.js';

const picture = (res: Response, p: { data: Buffer; type: string }) =>
  res
    .set({
      'content-type': p.type,
      'cache-control': 'private, max-age=30',
      'x-content-type-options': 'nosniff',
    })
    .send(p.data);

type Id = string;

/** Planned broadcasts, community rooms, replays, Explore and numbers. Before `:id` below. */
@Controller('v1/network/live')
@UseGuards(AuthGuard)
export class LiveAroundController {
  constructor(
    private readonly events: LiveEventsService,
    private readonly rooms: LiveRoomsService,
    private readonly replays: LiveRecordingsService,
    private readonly insights: LiveInsightsService,
    private readonly door: LiveDoorService,
  ) {}

  @Get('explore')
  explore(@Ctx() ctx: TenantContext) {
    return this.insights.explore(ctx);
  }
  @Get('prefs')
  myPrefs(@Ctx() ctx: TenantContext) {
    return this.insights.myPrefs(ctx);
  }
  @Put('prefs')
  prefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.insights.setPrefs(ctx, body);
  }
  @Get('analytics')
  analytics(@Ctx() ctx: TenantContext, @Query('days') days?: string) {
    return this.insights.analytics(ctx, Number(days));
  }
  @Get('creators/:userId')
  creator(@Ctx() ctx: TenantContext, @Param('userId') userId: Id) {
    return this.insights.creator(ctx, userId);
  }
  @Put('creators/:userId/bell')
  bell(@Ctx() ctx: TenantContext, @Param('userId') userId: Id, @Body() body: unknown) {
    return this.door.setBell(ctx, userId, body);
  }
  @Get('open/:id')
  open(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.insights.open(ctx, id);
  }

  @Get('events')
  eventList(@Ctx() ctx: TenantContext, @Query('tab') tab?: string) {
    return this.events.list(ctx, tab);
  }
  @Post('events')
  plan(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.events.create(ctx, body);
  }
  @Get('events/:id')
  event(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.events.one(ctx, id);
  }
  @Patch('events/:id')
  changeEvent(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.events.update(ctx, id, body);
  }
  @Delete('events/:id')
  @HttpCode(204)
  cancelEvent(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.events.remove(ctx, id);
  }
  @Post('events/:id/me')
  @HttpCode(200)
  answerEvent(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.events.answer(ctx, id, body);
  }
  @Put('events/:id/cover')
  async setEventCover(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Req() req: Request) {
    return this.events.setCover(ctx, id, await readRawBody(req, LIVE_COVER_MAX_BYTES));
  }
  @Get('events/:id/cover')
  async eventCover(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Res() res: Response) {
    picture(res, await this.events.cover(ctx, id));
  }

  @Get('rooms')
  roomList(@Ctx() ctx: TenantContext) {
    return this.rooms.list(ctx);
  }
  @Post('rooms')
  makeRoom(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.rooms.create(ctx, body);
  }
  @Get('rooms/:id')
  room(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.rooms.one(ctx, id);
  }
  @Patch('rooms/:id')
  changeRoom(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.rooms.update(ctx, id, body);
  }
  @Delete('rooms/:id')
  @HttpCode(204)
  removeRoom(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.rooms.remove(ctx, id);
  }
  @Put('rooms/:id/follow')
  followRoom(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.rooms.follow(ctx, id, true);
  }
  @Delete('rooms/:id/follow')
  unfollowRoom(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.rooms.follow(ctx, id, false);
  }
  @Put('rooms/:id/moderators/:userId')
  roomModerator(
    @Ctx() ctx: TenantContext,
    @Param('id') id: Id,
    @Param('userId') userId: Id,
    @Body() body: unknown,
  ) {
    return this.rooms.setModerator(ctx, id, userId, body);
  }
  @Get('rooms/:id/past')
  roomPast(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.rooms.past(ctx, id);
  }
  @Get('rooms/:id/posts')
  posts(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Query('before') before?: string) {
    return this.rooms.posts(ctx, id, before);
  }
  @Post('rooms/:id/posts')
  post(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.rooms.post(ctx, id, body);
  }
  @Delete('rooms/:id/posts/:postId')
  @HttpCode(204)
  removePost(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Param('postId') postId: Id) {
    return this.rooms.removePost(ctx, id, postId);
  }

  @Get('replays')
  replayList(@Ctx() ctx: TenantContext) {
    return this.replays.mine(ctx);
  }
  @Get('replays/:id')
  replay(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.replays.one(ctx, id);
  }
  @Patch('replays/:id')
  changeReplay(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.replays.update(ctx, id, body);
  }
  @Delete('replays/:id')
  @HttpCode(204)
  removeReplay(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.replays.remove(ctx, id);
  }
  @Post('replays/:id/url')
  @HttpCode(200)
  replayUrl(
    @Ctx() ctx: TenantContext,
    @Param('id') id: Id,
    @Body() body: { download?: unknown } | undefined,
  ) {
    return this.replays.url(ctx, id, body?.download === true);
  }
  @Get('replays/:id/cover')
  async replayCover(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Res() res: Response) {
    picture(res, await this.replays.cover(ctx, id));
  }
}

/** Plays a recording. The signed link is the permission, so a video player can use it. */
@Controller('v1/live-replays')
export class LiveReplayFileController {
  constructor(private readonly replays: LiveRecordingsService) {}

  @Get(':tenantId/:id')
  async play(
    @Param('tenantId') tenantId: Id,
    @Param('id') id: Id,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Query('download') download: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const f = await this.replays.open(tenantId, id, exp, sig, download === '1');
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
    let range: { start: number; end: number } | undefined;
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, f.size - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), f.size - 1) : f.size - 1;
      if (start > end || start >= f.size) {
        res.status(416).setHeader('Content-Range', `bytes */${f.size}`).end();
        return;
      }
      range = { start, end };
    }
    res.set({
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Content-Length': String(range ? range.end - range.start + 1 : f.size),
      'Content-Disposition': `${download === '1' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    });
    if (range)
      res.status(206).setHeader('Content-Range', `bytes ${range.start}-${range.end}/${f.size}`);
    const stream = f.open(range);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  }
}

/** VibeLive on the Connect side (docs/vibelive.md). */
@Controller('v1/network/live')
@UseGuards(AuthGuard)
export class LiveController {
  constructor(
    private readonly live: LiveService,
    private readonly chat: LiveChatService,
    private readonly stage: LiveStageService,
    private readonly activities: LiveActivitiesService,
    private readonly recordings: LiveRecordingsService,
    private readonly insights: LiveInsightsService,
    private readonly door: LiveDoorService,
  ) {}

  @Get('setup')
  setup(@Ctx() ctx: TenantContext) {
    return this.live.setup(ctx);
  }
  @Get('mine')
  mine(@Ctx() ctx: TenantContext, @Query('before') before?: string) {
    return this.live.mine(ctx, before);
  }
  @Get()
  list(@Ctx() ctx: TenantContext, @Query() q: Record<string, unknown>) {
    return this.live.list(ctx, q);
  }
  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.live.create(ctx, body);
  }
  @Get(':id')
  one(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.view(ctx, id);
  }
  @Patch(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.live.update(ctx, id, body);
  }
  @Delete(':id')
  @HttpCode(204)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.remove(ctx, id);
  }
  @Post(':id/start')
  @HttpCode(200)
  start(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.start(ctx, id);
  }
  @Post(':id/join')
  @HttpCode(200)
  join(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.join(ctx, id);
  }
  @Post(':id/end')
  @HttpCode(200)
  async end(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return { summary: await this.live.end(ctx, id) };
  }
  @Get(':id/summary')
  summary(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.summary(ctx, id);
  }

  @Get(':id/comments')
  comments(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('before') before?: string) {
    return this.chat.page(ctx, id, before);
  }
  @Post(':id/comments')
  comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.chat.add(ctx, id, body);
  }
  @Delete(':id/comments/:commentId')
  @HttpCode(204)
  removeComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ) {
    return this.chat.remove(ctx, id, commentId);
  }

  @Put(':id/comments/:commentId/react')
  @HttpCode(204)
  reactToComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
    @Body() body: unknown,
  ) {
    return this.chat.reactTo(ctx, id, commentId, body);
  }
  @Put(':id/pictures')
  async addPicture(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Req() req: Request) {
    return this.live.addPicture(ctx, id, await readRawBody(req, LIVE_PICTURE_MAX_BYTES));
  }
  @Get(':id/pictures/:pictureId')
  async commentPicture(
    @Ctx() ctx: TenantContext,
    @Param('id') id: Id,
    @Param('pictureId') pictureId: Id,
    @Res() res: Response,
  ) {
    picture(res, await this.live.commentPicture(ctx, id, pictureId));
  }

  /** Asking to watch, and invitations while on air. */
  @Get(':id/door')
  look(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.door.look(ctx, id);
  }
  @Put(':id/door')
  knock(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.door.ask(ctx, id, true);
  }
  @Delete(':id/door')
  unknock(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.door.ask(ctx, id, false);
  }
  @Get(':id/door/asked')
  doorQueue(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.door.queue(ctx, id);
  }
  @Post(':id/door/:userId')
  @HttpCode(200)
  answerDoor(
    @Ctx() ctx: TenantContext,
    @Param('id') id: Id,
    @Param('userId') userId: Id,
    @Body() body: unknown,
  ) {
    return this.door.answer(ctx, id, userId, body);
  }
  @Post(':id/invite')
  @HttpCode(200)
  invitePeople(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.door.invite(ctx, id, body);
  }
  @Get(':id/pulse')
  pulse(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.insights.pulse(ctx, id);
  }

  @Get(':id/viewers')
  viewers(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.viewers(ctx, id);
  }
  @Post(':id/viewers/:userId')
  @HttpCode(200)
  viewer(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    return this.live.viewerAction(ctx, id, userId, body);
  }

  @Get(':id/report')
  report(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.insights.report(ctx, id);
  }

  @Get(':id/moderators')
  moderators(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.stage.moderators(ctx, id);
  }
  @Put(':id/moderators/:userId')
  setModerator(
    @Ctx() ctx: TenantContext,
    @Param('id') id: Id,
    @Param('userId') userId: Id,
    @Body() body: unknown,
  ) {
    return this.stage.setModerator(ctx, id, userId, body);
  }

  @Get(':id/stage')
  stageQueue(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.stage.queue(ctx, id);
  }
  @Put(':id/stage/request')
  askStage(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.stage.ask(ctx, id, true);
  }
  @Delete(':id/stage/request')
  unaskStage(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.stage.ask(ctx, id, false);
  }
  @Post(':id/stage/invite')
  @HttpCode(200)
  inviteStage(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.stage.invite(ctx, id, body);
  }
  @Post(':id/stage/decline')
  @HttpCode(200)
  declineStage(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.stage.decline(ctx, id);
  }
  @Post(':id/stage/join')
  @HttpCode(200)
  joinStage(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.stage.join(ctx, id, body);
  }
  @Post(':id/stage/leave')
  @HttpCode(200)
  leaveStage(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.stage.leave(ctx, id);
  }
  @Post(':id/stage/consent')
  @HttpCode(200)
  consent(
    @Ctx() ctx: TenantContext,
    @Param('id') id: Id,
    @Body() body: { yes?: unknown } | undefined,
  ) {
    return this.stage.consent(ctx, id, body?.yes === true);
  }
  @Put(':id/layout')
  layout(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.stage.layout(ctx, id, body);
  }
  @Post(':id/stage/:userId')
  @HttpCode(200)
  stageAction(
    @Ctx() ctx: TenantContext,
    @Param('id') id: Id,
    @Param('userId') userId: Id,
    @Body() body: unknown,
  ) {
    return this.stage.act(ctx, id, userId, body);
  }

  @Get(':id/questions')
  questions(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Query('sort') sort?: string) {
    return this.activities.questions(ctx, id, sort);
  }
  @Post(':id/questions')
  ask(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.activities.ask(ctx, id, body);
  }
  @Patch(':id/questions/:questionId')
  question(
    @Ctx() ctx: TenantContext,
    @Param('id') id: Id,
    @Param('questionId') questionId: Id,
    @Body() body: unknown,
  ) {
    return this.activities.manageQuestion(ctx, id, questionId, body);
  }
  @Put(':id/questions/:questionId/vote')
  upvote(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Param('questionId') q: Id) {
    return this.activities.upvote(ctx, id, q, true);
  }
  @Delete(':id/questions/:questionId/vote')
  unvote(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Param('questionId') q: Id) {
    return this.activities.upvote(ctx, id, q, false);
  }

  @Post(':id/polls')
  poll(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.activities.createPoll(ctx, id, body);
  }
  /** Closes the poll on screen; `clear=1` also takes it off. */
  @Delete(':id/polls')
  closePoll(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Query('clear') clear?: string) {
    return this.activities.stopPoll(ctx, id, clear === '1');
  }
  @Post(':id/polls/:pollId/vote')
  @HttpCode(200)
  votePoll(
    @Ctx() ctx: TenantContext,
    @Param('id') id: Id,
    @Param('pollId') pollId: Id,
    @Body() body: unknown,
  ) {
    return this.activities.votePoll(ctx, id, pollId, body);
  }

  @Post(':id/battle')
  battle(@Ctx() ctx: TenantContext, @Param('id') id: Id, @Body() body: unknown) {
    return this.activities.startBattle(ctx, id, body);
  }
  /** Ends it early; once it is over, takes it off the screen. */
  @Delete(':id/battle')
  stopBattle(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.activities.stopBattle(ctx, id);
  }
  @Post(':id/battle/:battleId/vote/:userId')
  @HttpCode(200)
  voteBattle(
    @Ctx() ctx: TenantContext,
    @Param('id') id: Id,
    @Param('battleId') battleId: Id,
    @Param('userId') userId: Id,
  ) {
    return this.activities.voteBattle(ctx, id, battleId, userId);
  }
  @Post(':id/battle/:battleId/answer')
  @HttpCode(200)
  answerBattle(
    @Ctx() ctx: TenantContext,
    @Param('id') id: Id,
    @Param('battleId') battleId: Id,
    @Body() body: { round?: unknown; choice?: unknown },
  ) {
    return this.activities.answerBattle(ctx, id, battleId, body);
  }

  @Post(':id/recording')
  @HttpCode(200)
  record(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.recordings.start(ctx, id);
  }
  @Delete(':id/recording')
  stopRecord(@Ctx() ctx: TenantContext, @Param('id') id: Id) {
    return this.recordings.stop(ctx, id);
  }

  @Put(':id/thumb')
  @HttpCode(204)
  async setThumb(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    await this.live.setThumb(ctx, id, await readRawBody(req, LIVE_THUMB_MAX_BYTES));
  }
  @Get(':id/thumb')
  async thumb(@Ctx() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    picture(res, await this.live.picture(ctx, id, 'thumb'));
  }
  @Put(':id/cover')
  async setCover(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.live.setCover(ctx, id, await readRawBody(req, LIVE_COVER_MAX_BYTES));
  }
  @Get(':id/cover')
  async cover(@Ctx() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    picture(res, await this.live.picture(ctx, id, 'cover'));
  }
}

/** Console → VibeLive. Every change is in the audit log. */
@Controller('v1/platform/live')
@UseGuards(AuthGuard)
export class LiveConsoleController {
  constructor(private readonly console: LiveConsoleService) {}

  @Get()
  view(@Ctx() ctx: TenantContext) {
    return this.console.view(ctx);
  }
  @Put('settings')
  settings(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.console.setSettings(ctx, body, req.ip ?? null);
  }
  @Get('report')
  async report(
    @Ctx() ctx: TenantContext,
    @Query('days') days: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const csv = await this.console.report(ctx, Number(days), req.ip ?? null);
    res
      .set({
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="vibelive.csv"',
        'cache-control': 'no-store',
      })
      .send(`\uFEFF${csv}`);
  }
  @Put('featured')
  feature(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.console.feature(ctx, body, req.ip ?? null);
  }
  @Post(':id/stop')
  @HttpCode(200)
  stop(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.console.stop(ctx, id, body, req.ip ?? null);
  }
  @Put('broadcasters/:userId')
  suspend(
    @Ctx() ctx: TenantContext,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.console.suspend(ctx, userId, body, req.ip ?? null);
  }
}
