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
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessGuard, BusinessModule } from '../business.guard.js';
import { BusinessReportsService } from './business-reports.service.js';

/** Business → Analytics & Reports (docs/business-reports.md). */
@Controller('v1/business/reports')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('analytics')
export class BusinessReportsController {
  constructor(private readonly reports: BusinessReportsService) {}

  @Get('home')
  home(@Ctx() ctx: TenantContext) {
    return this.reports.home(ctx);
  }
  @Get()
  report(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.reports.report(ctx, q);
  }
  @Get('file/:format')
  async file(
    @Ctx() ctx: TenantContext,
    @Param('format') format: string,
    @Query() q: Record<string, string>,
    @Res() res: Response,
  ) {
    const f = await this.reports.file(ctx, format, q);
    res
      .setHeader('Content-Type', f.type)
      .setHeader(
        'Content-Disposition',
        `attachment; filename="report.${format}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      )
      .setHeader('Cache-Control', 'no-store')
      .send(f.body);
  }
  @Post('saved')
  add(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.reports.save(ctx, null, body);
  }
  @Put('saved/:id')
  save(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.reports.save(ctx, id, body);
  }
  @Delete('saved/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.reports.remove(ctx, id);
  }
  @Post('saved/:id/send')
  @HttpCode(200)
  send(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.reports.sendNow(ctx, id);
  }
}
