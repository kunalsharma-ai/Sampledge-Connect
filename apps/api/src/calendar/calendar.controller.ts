import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
  createParamDecorator,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { tenantCan } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { forbidden } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { CalendarFeedsService } from './calendar-feeds.service.js';
import { CalendarService } from './calendar.service.js';
import { SampforceSyncService, type CalendarCaller } from './sampforce-sync.service.js';

type CalendarRequest = Request & { calendarCaller?: CalendarCaller };

/** SampForce's Bearer API key (issued in Admin → Integrations → SampForce calendar). */
@Injectable()
export class CalendarKeyGuard implements CanActivate {
  constructor(private readonly sync: SampforceSyncService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<CalendarRequest>();
    req.calendarCaller = await this.sync.authenticate(req.headers.authorization);
    return true;
  }
}

const Caller = createParamDecorator(
  (_d: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<CalendarRequest>().calendarCaller!,
);

/**
 * The calendar API SampForce calls (SampForce contract version 2, section 5 A and C).
 * Base address: <web address>/api. Answers within SampForce's 8-second budget.
 */
@Controller('v1/calendar')
@UseGuards(CalendarKeyGuard)
export class SampforceCalendarController {
  constructor(private readonly sync: SampforceSyncService) {}

  @Get('health')
  health(@Caller() c: CalendarCaller) {
    return this.sync.health(c);
  }

  /** Free times only (no meeting details), for SampForce's calendar views. */
  @Get('availability')
  availability(@Caller() c: CalendarCaller, @Query() q: Record<string, string>) {
    return this.sync.availability(c, q);
  }

  @Get('busy')
  busy(@Caller() c: CalendarCaller, @Query() query: Record<string, string>) {
    return this.sync.busy(c, query);
  }

  @Put('events/:sampforceId')
  @HttpCode(200)
  putEvent(@Caller() c: CalendarCaller, @Param('sampforceId') id: string, @Body() body: unknown) {
    return this.sync.putEvent(c, id, body);
  }

  @Delete('events/:sampforceId')
  @HttpCode(204)
  async deleteEvent(
    @Caller() c: CalendarCaller,
    @Param('sampforceId') id: string,
    @Query('eventId') eventId?: string,
  ) {
    await this.sync.deleteEvent(c, id, eventId);
  }

  @Put('blocks/:blockId')
  @HttpCode(200)
  putBlock(@Caller() c: CalendarCaller, @Param('blockId') id: string, @Body() body: unknown) {
    return this.sync.putBlock(c, id, body);
  }

  @Delete('blocks/:blockId')
  @HttpCode(204)
  async deleteBlock(@Caller() c: CalendarCaller, @Param('blockId') id: string) {
    await this.sync.deleteBlock(c, id);
  }
}

/** Calendar & Meetings in the app (signed-in people). */
@Controller('v1/schedule')
@UseGuards(AuthGuard)
export class ScheduleController {
  constructor(
    private readonly calendar: CalendarService,
    private readonly sync: SampforceSyncService,
    private readonly feeds: CalendarFeedsService,
  ) {}

  /** Outside calendars (Google, Outlook, Apple) read through their private iCal address. */
  @Get('calendars')
  calendars(@Ctx() ctx: TenantContext) {
    return this.feeds.list(ctx);
  }

  @Post('calendars')
  addCalendar(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.feeds.add(ctx, body);
  }

  @Post('calendars/:id/refresh')
  refreshCalendar(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.feeds.refresh(ctx, id);
  }

  @Delete('calendars/:id')
  removeCalendar(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.feeds.remove(ctx, id);
  }

  @Get('feed')
  feed(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.calendar.feed(ctx, q);
  }

  @Get('stats')
  stats(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.calendar.stats(ctx, q);
  }

  @Get('prefs')
  prefs(@Ctx() ctx: TenantContext) {
    return this.calendar.prefs(ctx);
  }

  @Put('prefs')
  setPrefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.calendar.setPrefs(ctx, body);
  }

  @Patch('events/:id')
  updateEvent(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.calendar.updateEvent(ctx, id, body);
  }

  @Get('history')
  history(
    @Ctx() ctx: TenantContext,
    @Query('email') email: string,
    @Query('except') except?: string,
  ) {
    return this.calendar.history(ctx, email, except);
  }

  @Post('blocks')
  createBlock(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.calendar.createBlock(ctx, body);
  }

  @Patch('blocks/:id')
  updateBlock(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.calendar.updateBlock(ctx, id, body);
  }

  @Delete('blocks/:id')
  deleteBlock(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.calendar.deleteBlock(ctx, id);
  }

  @Get('export.ics')
  async ics(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>, @Res() res: Response) {
    const body = await this.calendar.exportIcs(ctx, q);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sampconnect-calendar.ics"');
    res.end(body);
  }

  @Get('export.csv')
  async csv(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>, @Res() res: Response) {
    const body = await this.calendar.exportCsv(ctx, q);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sampconnect-calendar.csv"');
    res.end('﻿' + body);
  }

  /** Sync status for the calendar header. */
  @Get('sync')
  syncStatus(@Ctx() ctx: TenantContext) {
    return this.sync.summary(ctx.tenantId);
  }

  /** My own SampForce sync: on/off, last sync, waiting and failed (Calendar header). */
  @Get('sampforce')
  mySampforce(@Ctx() ctx: TenantContext) {
    return this.sync.mine(ctx);
  }

  @Patch('sampforce')
  setMySampforce(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.sync.setMine(ctx, body);
  }

  /** Sync now: send all my meetings and blocks (yesterday to 90 days ahead) again. */
  @Post('sampforce/sync')
  @HttpCode(200)
  syncMySampforce(@Ctx() ctx: TenantContext) {
    return this.sync.syncNow(ctx);
  }

  /** Retry sending one of my meetings to SampForce. */
  @Post('sync/retry/:meetingId')
  @HttpCode(200)
  retry(@Ctx() ctx: TenantContext, @Param('meetingId') id: string) {
    return this.calendar.retrySync(ctx, id);
  }
}

/** Admin → Integrations → SampForce calendar (integrations.manage). */
@Controller('v1/admin/calendar')
@UseGuards(AuthGuard)
export class CalendarAdminController {
  constructor(private readonly sync: SampforceSyncService) {}

  /** Integrations managers only, and only once SampConnect's console turned SampForce on. */
  private async guard(ctx: TenantContext) {
    if (!tenantCan(ctx, 'integrations.manage')) throw forbidden();
    await this.sync.assertWorkspaceGranted(ctx.tenantId);
  }

  @Get()
  async overview(@Ctx() ctx: TenantContext) {
    await this.guard(ctx);
    return this.sync.overview(ctx.tenantId);
  }

  @Post('keys')
  async issue(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    await this.guard(ctx);
    return this.sync.issueKey(ctx, body);
  }

  @Delete('keys/:id')
  async revoke(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    await this.guard(ctx);
    return this.sync.revokeKey(ctx, id);
  }

  @Post('retry')
  @HttpCode(200)
  async retryAll(@Ctx() ctx: TenantContext) {
    await this.guard(ctx);
    return this.sync.retry(ctx.tenantId);
  }

  @Post('ping')
  @HttpCode(200)
  async ping(@Ctx() ctx: TenantContext) {
    await this.guard(ctx);
    return this.sync.ping(ctx.tenantId);
  }
}
