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
import { CALENDY_FILE_MAX_BYTES } from '@sampledge/contracts';
import type { Request, Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { CelebrationsService } from '../celebrations/celebrations.service.js';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { CalendarFilesService } from './calendar-files.service.js';
import { CalendarPolicyService } from './calendar-policy.service.js';
import { HolidaysService } from './holidays.service.js';
import { WorldEventsService } from './world-events.service.js';
import { WorldModerationService } from './world-moderation.service.js';

type Q = Record<string, unknown>;

/** Shared events (docs/global-calendar.md). */
@Controller('v1/calendy/world')
@UseGuards(AuthGuard)
export class WorldEventsController {
  constructor(
    private readonly world: WorldEventsService,
    private readonly policy: CalendarPolicyService,
    private readonly holidays: HolidaysService,
    private readonly pictures: CelebrationsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Get('feed')
  @Header('Cache-Control', 'no-store')
  feed(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.world.feed(ctx, q);
  }

  @Get('home')
  @Header('Cache-Control', 'no-store')
  home(@Ctx() ctx: TenantContext) {
    return this.world.home(ctx);
  }

  @Get('discover')
  @Header('Cache-Control', 'no-store')
  discover(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.world.discover(ctx, q);
  }

  @Get('holidays')
  @Header('Cache-Control', 'private, max-age=3600')
  holidayList(@Query() q: Q) {
    return this.holidays.list(
      String(q.country ?? '').split(','),
      String(q.from ?? ''),
      String(q.to ?? ''),
    );
  }

  @Get('options')
  @Header('Cache-Control', 'no-store')
  options(@Ctx() ctx: TenantContext) {
    return this.world.options(ctx);
  }

  @Put('policy')
  setPolicy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.policy.setOrganization(ctx, body);
  }

  /** A banner picture, used by its address in the event. */
  @Post('images')
  async image(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    await this.rateLimit.consume('calendar_publish', `image:${ctx.userId}`);
    return this.pictures.saveImage(ctx, body);
  }

  @Post('events')
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.world.create(ctx, body);
  }

  @Get('events/:id')
  @Header('Cache-Control', 'no-store')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.world.get(ctx, id);
  }

  @Patch('events/:id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.world.update(ctx, id, body);
  }

  @Delete('events/:id')
  @HttpCode(204)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.world.remove(ctx, id);
  }

  @Post('events/:id/cancel')
  @HttpCode(200)
  cancel(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.world.cancel(ctx, id, body);
  }

  @Put('events/:id/me')
  mine(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.world.setMine(ctx, id, body);
  }

  @Get('events/:id/people')
  @Header('Cache-Control', 'no-store')
  people(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: Q) {
    return this.world.participants(ctx, id, q);
  }

  @Post('events/:id/invite')
  @HttpCode(200)
  invite(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.world.invite(ctx, id, body);
  }

  @Get('events/:id/comments')
  @Header('Cache-Control', 'no-store')
  comments(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('cursor') cursor?: string) {
    return this.world.comments(ctx, id, cursor);
  }

  @Post('events/:id/comments')
  comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.world.comment(ctx, id, body);
  }

  @Delete('events/:id/comments/:commentId')
  @HttpCode(204)
  removeComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ) {
    return this.world.removeComment(ctx, id, commentId);
  }

  @Post('events/:id/report')
  @HttpCode(204)
  report(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.world.report(ctx, id, body);
  }

  @Put('follows/:organizerId')
  @HttpCode(204)
  follow(@Ctx() ctx: TenantContext, @Param('organizerId') id: string) {
    return this.world.follow(ctx, id, true);
  }

  @Delete('follows/:organizerId')
  @HttpCode(204)
  unfollow(@Ctx() ctx: TenantContext, @Param('organizerId') id: string) {
    return this.world.follow(ctx, id, false);
  }
}

/** A public event's page for somebody who isn't signed in. */
@Controller('v1/calendy/world/public')
export class PublicWorldEventController {
  constructor(
    private readonly world: WorldEventsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  async card(@Param('id') id: string, @Req() req: Request) {
    await this.rateLimit.consume('calendar_public', req.ip ?? 'unknown');
    return this.world.publicCard(id);
  }
}

/** Documents on personal and shared events. */
@Controller('v1/calendy/files')
@UseGuards(AuthGuard)
export class CalendarFilesController {
  constructor(
    private readonly files: CalendarFilesService,
    private readonly world: WorldEventsService,
  ) {}

  /** Raw body, file name in X-File-Name (URL-encoded). */
  @Post()
  async upload(@Ctx() ctx: TenantContext, @Req() req: Request) {
    const body = await readRawBody(req, CALENDY_FILE_MAX_BYTES);
    let name = String(req.headers['x-file-name'] ?? '');
    try {
      name = decodeURIComponent(name);
    } catch {
      /* keep as sent */
    }
    return this.files.upload(
      ctx,
      body,
      name,
      String(req.headers['content-type'] ?? 'application/octet-stream'),
    );
  }

  @Get(':id')
  async download(@Ctx() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    const file = await this.world.file(ctx, id);
    const stream = this.files.stream(file);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }
}

/** Console → Global calendar: public events only. */
@Controller('v1/platform/calendar')
@UseGuards(AuthGuard)
export class GlobalCalendarAdminController {
  constructor(
    private readonly moderation: WorldModerationService,
    private readonly policy: CalendarPolicyService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  overview(@Ctx() ctx: TenantContext) {
    return this.moderation.overview(ctx);
  }

  @Put()
  setPolicy(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.policy.setPlatform(ctx, body, req.ip ?? null);
  }

  @Get('events')
  @Header('Cache-Control', 'no-store')
  list(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.moderation.list(ctx, q);
  }

  @Post('events/:id')
  @HttpCode(200)
  decide(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.moderation.decide(ctx, id, body, req.ip ?? null);
  }
}
