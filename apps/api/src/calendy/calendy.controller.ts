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
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { CalendyService } from './calendy.service.js';
import { SeasonsService } from './seasons.service.js';

const zone = (tz: unknown) => (typeof tz === 'string' ? tz.slice(0, 64) : undefined);

/** My Calendar (docs/my-calendy.md): the caller's own events and the ones they're invited to. */
@Controller('v1/calendy')
@UseGuards(AuthGuard)
export class CalendyController {
  constructor(private readonly calendy: CalendyService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  state(@Ctx() ctx: TenantContext, @Query('tz') tz?: string) {
    return this.calendy.state(ctx, zone(tz));
  }

  /** The occasion theme rules, asked for when an app opens. */
  @Get('seasons')
  seasons(@Ctx() ctx: TenantContext, @Query('tz') tz?: string) {
    return this.calendy.seasonsFor(ctx, zone(tz));
  }

  @Put('prefs')
  setPrefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.calendy.setPrefs(ctx, body);
  }

  @Post('events')
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.calendy.create(ctx, body);
  }

  @Patch('events/:id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.calendy.update(ctx, id, body);
  }

  @Delete('events/:id')
  @HttpCode(204)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.calendy.remove(ctx, id);
  }

  /** Remove one day of a repeating event. */
  @Post('events/:id/skip')
  @HttpCode(200)
  skip(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.calendy.skip(ctx, id, body);
  }

  /** Tick off one day of an event. */
  @Put('events/:id/done')
  done(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.calendy.done(ctx, id, body);
  }

  @Put('events/:id/rsvp')
  rsvp(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.calendy.rsvp(ctx, id, body);
  }
}

/** Console → Occasion themes. */
@Controller('v1/platform/seasons')
@UseGuards(AuthGuard)
export class SeasonsAdminController {
  constructor(private readonly seasons: SeasonsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  view(@Ctx() ctx: TenantContext) {
    return this.seasons.view(ctx);
  }

  @Put()
  set(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.seasons.set(ctx, body, req.ip ?? null);
  }
}
