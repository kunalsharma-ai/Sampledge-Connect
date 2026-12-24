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
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { InsightsHubService } from './hub.service.js';

const TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
};

/** Analytics & Insights hub: sections, goals, reports and the workspace's rules (docs/insights.md). */
@Controller('v1/network/insights/hub')
@UseGuards(AuthGuard)
export class InsightsHubController {
  constructor(private readonly hub: InsightsHubService) {}

  @Get('access')
  @Header('Cache-Control', 'no-store')
  access(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.hub.access(ctx, q);
  }

  @Put('policy')
  policy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.hub.setPolicy(ctx, body);
  }

  @Get('sections/:id')
  @Header('Cache-Control', 'no-store')
  section(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: unknown) {
    return this.hub.section(ctx, id, q);
  }

  @Get('content')
  @Header('Cache-Control', 'no-store')
  content(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.hub.content(ctx, q);
  }

  @Get('content/:type/:id')
  @Header('Cache-Control', 'no-store')
  item(
    @Ctx() ctx: TenantContext,
    @Param('type') type: string,
    @Param('id') id: string,
    @Query() q: unknown,
  ) {
    return this.hub.contentItem(ctx, type, id, q);
  }

  @Get('groups/:conversationId')
  @Header('Cache-Control', 'no-store')
  group(@Ctx() ctx: TenantContext, @Param('conversationId') id: string, @Query() q: unknown) {
    return this.hub.groupReport(ctx, id, q);
  }

  @Get('goals')
  @Header('Cache-Control', 'no-store')
  goals(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.hub.goals(ctx, q);
  }
  @Post('goals')
  addGoal(@Ctx() ctx: TenantContext, @Body() body: unknown, @Query() q: unknown) {
    return this.hub.addGoal(ctx, body, q);
  }
  @Patch('goals/:id')
  editGoal(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Query() q: unknown,
  ) {
    return this.hub.editGoal(ctx, id, body, q);
  }
  @Post('goals/:id/pause')
  @HttpCode(200)
  pause(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: unknown) {
    return this.hub.pauseGoal(ctx, id, true, q);
  }
  @Post('goals/:id/resume')
  @HttpCode(200)
  resume(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: unknown) {
    return this.hub.pauseGoal(ctx, id, false, q);
  }
  @Delete('goals/:id')
  deleteGoal(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.hub.deleteGoal(ctx, id);
  }

  @Get('reports')
  @Header('Cache-Control', 'no-store')
  reports(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.hub.reports(ctx, q);
  }
  @Post('reports')
  saveReport(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.hub.saveReport(ctx, body);
  }
  @Put('reports/:id')
  updateReport(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.hub.saveReport(ctx, body, id);
  }
  @Delete('reports/:id')
  deleteReport(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.hub.deleteReport(ctx, id);
  }

  @Post('preview')
  @HttpCode(200)
  preview(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.hub.preview(ctx, body);
  }

  /** Made in the background: ask `runs/:id` until it is ready, then get its file. */
  @Post('runs')
  @HttpCode(202)
  run(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.hub.run(ctx, body);
  }
  @Get('runs/:id')
  @Header('Cache-Control', 'no-store')
  runState(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.hub.runState(ctx, id);
  }
  @Get('runs/:id/file')
  @Header('Cache-Control', 'no-store')
  async file(@Ctx() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    const f = await this.hub.file(ctx, id);
    res.status(200).type(TYPES[f.name.split('.').at(-1)!]!).attachment(f.name).send(f.body);
  }
}
