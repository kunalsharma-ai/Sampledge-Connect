import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
import { JOURNEY_FILE_MAX_BYTES } from '@sampledge/contracts';
import type { Request, Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import { JourneyPolicyService } from './journey-policy.service.js';
import { JourneyReports } from './journey-reports.service.js';
import { JourneySocial } from './journey-social.service.js';
import { JourneyService } from './journey.service.js';

type Q = Record<string, unknown>;
const zone = (tz: unknown) => (typeof tz === 'string' ? tz.slice(0, 64) : undefined);
function download(res: Response, name: string, type: string, how = 'attachment') {
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Disposition', `${how}; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', 'private, no-store');
}

/** My Journey (docs/my-journey.md): only ever the caller's own records. */
@Controller('v1/journey')
@UseGuards(AuthGuard)
export class JourneyController {
  constructor(
    private readonly journey: JourneyService,
    private readonly reports: JourneyReports,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  state(@Ctx() ctx: TenantContext, @Query('tz') tz?: string) {
    return this.journey.state(ctx, zone(tz));
  }
  @Patch('prefs')
  prefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.journey.setPrefs(ctx, body);
  }
  @Post('seen')
  @HttpCode(204)
  seen(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.journey.seen(ctx, body);
  }

  // Habits
  @Post('habits')
  createHabit(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.journey.createHabit(ctx, body);
  }
  @Put('habits/order')
  @HttpCode(204)
  order(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.journey.orderHabits(ctx, body);
  }
  @Patch('habits/:id')
  updateHabit(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.journey.updateHabit(ctx, id, body);
  }
  @Delete('habits/:id')
  @HttpCode(204)
  removeHabit(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.journey.removeHabit(ctx, id);
  }
  @Get('habits/:id/days')
  @Header('Cache-Control', 'no-store')
  history(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: Q) {
    return this.journey.history(ctx, id, q);
  }
  @Put('habits/:id/days/:date')
  log(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('date') date: string,
    @Body() body: unknown,
  ) {
    return this.journey.log(ctx, id, date, body);
  }
  @Put('habits/:id/marks/:date')
  @HttpCode(204)
  mark(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('date') date: string,
    @Body() body: unknown,
  ) {
    return this.journey.mark(ctx, id, date, body);
  }
  @Post('habits/:id/move')
  @HttpCode(204)
  move(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.journey.move(ctx, id, body);
  }
  @Post('habits/:id/snooze')
  @HttpCode(204)
  snooze(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.journey.snooze(ctx, id, body);
  }
  @Put('rest/:date')
  @HttpCode(204)
  rest(@Ctx() ctx: TenantContext, @Param('date') date: string, @Body() body: unknown) {
    return this.journey.rest(ctx, date, body);
  }
  @Get('days')
  @Header('Cache-Control', 'no-store')
  days(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.journey.days(ctx, q);
  }

  // Goals
  @Post('goals')
  createGoal(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.journey.createGoal(ctx, body);
  }
  @Patch('goals/:id')
  updateGoal(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.journey.updateGoal(ctx, id, body);
  }
  @Delete('goals/:id')
  @HttpCode(204)
  removeGoal(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.journey.removeGoal(ctx, id);
  }
  @Post('goals/:id/tick')
  @HttpCode(200)
  tick(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.journey.tick(ctx, id, body);
  }
  @Get('goals/:id/log')
  @Header('Cache-Control', 'no-store')
  goalLog(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: Q) {
    return this.journey.goalLog(ctx, id, q);
  }
  @Post('goals/:id/notes')
  @HttpCode(204)
  addNote(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.journey.addNote(ctx, id, body);
  }
  @Get('goals/:id/files')
  @Header('Cache-Control', 'no-store')
  goalFiles(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.journey.goalFiles(ctx, id);
  }

  // Plans, reviews, journal, balance, future
  @Get('plans/:date')
  @Header('Cache-Control', 'no-store')
  plan(@Ctx() ctx: TenantContext, @Param('date') date: string) {
    return this.journey.plan(ctx, date);
  }
  @Put('plans/:date')
  setPlan(@Ctx() ctx: TenantContext, @Param('date') date: string, @Body() body: unknown) {
    return this.journey.setPlan(ctx, date, body);
  }
  @Get('reviews/:key')
  @Header('Cache-Control', 'no-store')
  review(@Ctx() ctx: TenantContext, @Param('key') key: string) {
    return this.journey.review(ctx, key);
  }
  @Put('reviews/:key')
  setReview(@Ctx() ctx: TenantContext, @Param('key') key: string, @Body() body: unknown) {
    return this.journey.setReview(ctx, key, body);
  }
  @Get('journal')
  @Header('Cache-Control', 'no-store')
  journal(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.journey.journal(ctx, q);
  }
  @Put('journal/:date')
  async setJournal(@Ctx() ctx: TenantContext, @Param('date') date: string, @Body() body: unknown) {
    return { entry: await this.journey.setJournal(ctx, date, body) };
  }
  @Get('balance')
  @Header('Cache-Control', 'no-store')
  balance(@Ctx() ctx: TenantContext) {
    return this.journey.balance(ctx);
  }
  @Put('balance/:date')
  setBalance(@Ctx() ctx: TenantContext, @Param('date') date: string, @Body() body: unknown) {
    return this.journey.setBalance(ctx, date, body);
  }
  @Put('future/:horizon')
  @HttpCode(204)
  setFuture(@Ctx() ctx: TenantContext, @Param('horizon') h: string, @Body() body: unknown) {
    return this.journey.setFuture(ctx, h, body);
  }

  // Focus
  @Get('focus')
  @Header('Cache-Control', 'no-store')
  focus(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.journey.focusHistory(ctx, q);
  }
  @Post('focus')
  startFocus(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.journey.startFocus(ctx, body);
  }
  @Post('focus/:id/:action')
  @HttpCode(200)
  changeFocus(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('action') action: string,
  ) {
    return this.journey.changeFocus(ctx, id, action);
  }

  // Vision boards
  @Get('boards')
  @Header('Cache-Control', 'no-store')
  boards(@Ctx() ctx: TenantContext) {
    return this.journey.boards(ctx);
  }
  @Put('boards/:id')
  setBoard(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.journey.setBoard(ctx, id, body);
  }
  @Delete('boards/:id')
  @HttpCode(204)
  removeBoard(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.journey.removeBoard(ctx, id);
  }

  // Reports
  @Get('analytics')
  @Header('Cache-Control', 'no-store')
  analytics(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.reports.analytics(ctx, q);
  }
  @Get('wrapped/:year')
  @Header('Cache-Control', 'no-store')
  wrapped(@Ctx() ctx: TenantContext, @Param('year') year: string) {
    return this.reports.wrapped(ctx, year);
  }
  @Get('report')
  async report(@Ctx() ctx: TenantContext, @Query() q: Q, @Res() res: Response) {
    const r = await this.reports.report(ctx, q);
    download(res, r.name, r.type);
    res.setHeader('Content-Length', String(r.body.length));
    res.end(r.body);
  }

  // Files: raw body, file name in X-File-Name (URL-encoded)
  @Post('files')
  async upload(@Ctx() ctx: TenantContext, @Req() req: Request) {
    const body = await readRawBody(req, JOURNEY_FILE_MAX_BYTES);
    let name = String(req.headers['x-file-name'] ?? '');
    try {
      name = decodeURIComponent(name);
    } catch {
      /* keep as sent */
    }
    const type = String(req.headers['content-type'] ?? 'application/octet-stream');
    return this.journey.upload(ctx, body, name, type);
  }
  @Get('files/:id')
  async file(@Ctx() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    const { file, stream } = await this.journey.file(ctx, id);
    download(res, file.fileName, 'application/octet-stream');
    res.setHeader('Content-Length', String(file.sizeBytes));
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  // The person's own data
  @Get('data')
  async takeOut(@Ctx() ctx: TenantContext, @Res() res: Response) {
    const data = await this.journey.takeOut(ctx);
    download(res, 'my-journey.json', 'application/json; charset=utf-8');
    res.end(JSON.stringify(data, null, 1));
  }
  @Post('data/delete')
  @HttpCode(204)
  erase(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.journey.erase(ctx, body);
  }
}

/** What people chose to share, challenges and accountability groups. */
@Controller('v1/journey')
@UseGuards(AuthGuard)
export class JourneySocialController {
  constructor(
    private readonly journey: JourneyService,
    private readonly social: JourneySocial,
  ) {}

  @Get('people')
  @Header('Cache-Control', 'no-store')
  people(@Ctx() ctx: TenantContext) {
    return this.social.circleOf(ctx);
  }

  @Get('challenges')
  @Header('Cache-Control', 'no-store')
  challenges(@Ctx() ctx: TenantContext) {
    return this.social.challenges(ctx);
  }
  @Post('challenges')
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.journey.createChallenge(ctx, body);
  }
  @Post('challenges/:id/invite')
  @HttpCode(200)
  invite(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.social.invite(ctx, id, body);
  }
  @Put('challenges/:id/me')
  async answer(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return { challenge: await this.journey.answerChallenge(ctx, id, body) };
  }
  @Delete('challenges/:id')
  @HttpCode(204)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.removeChallenge(ctx, id);
  }

  @Get('circles')
  @Header('Cache-Control', 'no-store')
  circles(@Ctx() ctx: TenantContext) {
    return this.social.circles(ctx);
  }
  @Post('circles')
  createCircle(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.saveCircle(ctx, null, body);
  }
  @Put('circles/:id')
  saveCircle(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.social.saveCircle(ctx, id, body);
  }
  @Post('circles/:id/join')
  @HttpCode(204)
  joinCircle(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.answerCircle(ctx, id, true);
  }
  /** Leaves it; its owner closes it for everyone. */
  @Delete('circles/:id')
  @HttpCode(204)
  leaveCircle(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.answerCircle(ctx, id, false);
  }

  @Get('shares')
  @Header('Cache-Control', 'no-store')
  shares(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.social.shares(ctx, q);
  }
  @Post('shares')
  share(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.share(ctx, body);
  }
  @Get('shares/:id')
  @Header('Cache-Control', 'no-store')
  open(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.open(ctx, id);
  }
  @Put('shares/:id/cheer')
  cheer(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.social.cheer(ctx, id, body);
  }
  @Delete('shares/:id')
  @HttpCode(204)
  unshare(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.unshare(ctx, id);
  }
}

/** Console → My Journey: limits and totals, never a person's records. */
@Controller('v1/platform/journey')
@UseGuards(AuthGuard)
export class JourneyAdminController {
  constructor(private readonly policy: JourneyPolicyService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  view(@Ctx() ctx: TenantContext) {
    return this.policy.view(ctx);
  }
  @Put()
  set(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.policy.set(ctx, body, req.ip ?? null);
  }
}
