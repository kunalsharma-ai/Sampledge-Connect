import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { InsightReportQuerySchema } from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { InsightsService } from './insights.service.js';
import { sheetsOf, toCsv, toPdf, toXlsx } from './report.js';

/** Analytics & Insights for the signed-in person (network sessions; docs/insights.md). */
@Controller('v1/network/insights')
@UseGuards(AuthGuard)
export class InsightsController {
  constructor(
    private readonly insights: InsightsService,
    private readonly network: NetworkTenant,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  dashboard(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.insights.dashboard(ctx, q);
  }

  /** Impressions, views, watch time and link clicks seen on a device (batched). */
  @Post('events')
  @HttpCode(202)
  events(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.insights.recordClient(ctx, body);
  }

  @Get('content/:type/:id')
  @Header('Cache-Control', 'no-store')
  content(
    @Ctx() ctx: TenantContext,
    @Param('type') type: string,
    @Param('id') id: string,
    @Query() q: unknown,
  ) {
    return this.insights.content(ctx, type, id, q);
  }

  @Get('report')
  @Header('Cache-Control', 'no-store')
  async report(@Ctx() ctx: TenantContext, @Query() q: unknown, @Res() res: Response) {
    const { format } = parse(InsightReportQuerySchema, q);
    const d = await this.insights.dashboard(ctx, q);
    const net = await this.network.scoped();
    const me = await net.network_profiles.findOne({ userId: ctx.userId });
    const name = me ? `${me.displayName} (@${me.handle})` : 'Me';
    const base = `sampconnect-insights-${d.range.from}-to-${d.range.to}`;
    if (format === 'csv')
      return res
        .status(200)
        .type('text/csv; charset=utf-8')
        .attachment(`${base}.csv`)
        .send(toCsv(sheetsOf(d, name)));
    if (format === 'xlsx')
      return res
        .status(200)
        .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        .attachment(`${base}.xlsx`)
        .send(toXlsx(sheetsOf(d, name)));
    return res
      .status(200)
      .type('application/pdf')
      .attachment(`${base}.pdf`)
      .send(await toPdf(d, name));
  }
}
