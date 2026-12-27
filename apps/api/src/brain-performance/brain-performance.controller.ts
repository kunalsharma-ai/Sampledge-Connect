import { Body, Controller, Get, Header, Put, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { BrainPerformanceService } from './brain-performance.service.js';

/**
 * Brain Performance Center (docs/brain-performance.md). Work accounts get everything; personal
 * accounts a private dashboard (no boards/rules/reports). There is deliberately no route that accepts a score: runs come from the games
 * hub's server replay.
 */
@Controller('v1/brain/performance')
@UseGuards(AuthGuard)
export class BrainPerformanceController {
  constructor(private readonly perf: BrainPerformanceService) {}

  /** My dashboard: snapshot, history, my rank, readable rules. `tz` = minutes east of UTC. */
  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@Ctx() ctx: TenantContext, @Query('tz') tz?: string) {
    return this.perf.me(ctx, Number(tz ?? 0));
  }

  /** Gaming & Brain Performance Dashboard: all games plus the arena, own numbers only. */
  @Get('overview')
  @Header('Cache-Control', 'no-store')
  overview(@Ctx() ctx: TenantContext) {
    return this.perf.overview(ctx);
  }

  /** Leaderboard opt-in (off by default). */
  @Put('prefs')
  prefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.perf.setPrefs(ctx, body);
  }

  /** ?board=overall|typing|…&period=week|month|all&scope=team|department|org&department=&team= */
  @Get('leaderboard')
  @Header('Cache-Control', 'no-store')
  leaderboard(@Ctx() ctx: TenantContext, @Query() q: Record<string, unknown>) {
    return this.perf.leaderboard(ctx, q);
  }

  /** Owner: rules (tracking on/off, timers, levels, leaderboard, manager view) + history. */
  @Get('settings')
  @Header('Cache-Control', 'no-store')
  settings(@Ctx() ctx: TenantContext) {
    return this.perf.adminSettings(ctx);
  }

  @Put('settings')
  setSettings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.perf.setSettings(ctx, body);
  }

  /** Owner / organization analytics: aggregate report (small groups folded). */
  @Get('report')
  @Header('Cache-Control', 'no-store')
  report(@Ctx() ctx: TenantContext) {
    return this.perf.report(ctx);
  }

  @Get('report/export')
  @Header('Cache-Control', 'no-store')
  async export(@Ctx() ctx: TenantContext, @Res() res: Response) {
    const csv = await this.perf.reportCsv(ctx);
    res
      .status(200)
      .type('text/csv; charset=utf-8')
      .attachment(`brain-performance-${new Date().toISOString().slice(0, 10)}.csv`)
      .send('\ufeff' + csv);
  }
}
