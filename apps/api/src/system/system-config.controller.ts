import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { SystemConfigService } from './system-config.service.js';

const ip = (req: Request) => req.ip ?? null;

/** Drafts, preview, saved versions and rollback (docs/configuration.md); console admins only. */
@Controller('v1/platform/config')
@UseGuards(AuthGuard)
export class SystemConfigController {
  constructor(private readonly config: SystemConfigService) {}

  @Get()
  view(@Ctx() ctx: TenantContext) {
    return this.config.view(ctx);
  }

  @Get('preview')
  preview(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.config.preview(ctx, q);
  }

  @Post('draft')
  @HttpCode(200)
  addToDraft(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.config.addToDraft(ctx, body, ip(req));
  }

  @Post('draft/publish')
  @HttpCode(200)
  publish(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.config.publish(ctx, body, ip(req));
  }

  /** The live setting changed meanwhile, and the draft's version should win. */
  @Post('draft/:id/keep')
  @HttpCode(200)
  keep(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.config.keepDraft(ctx, id);
  }

  @Delete('draft')
  clear(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.config.removeDraft(ctx, null, ip(req));
  }

  @Delete('draft/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.config.removeDraft(ctx, id, ip(req));
  }

  @Post('versions')
  save(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.config.saveVersion(ctx, body, ip(req));
  }

  @Get('versions/:id')
  compare(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.config.compare(ctx, id);
  }

  @Post('versions/:id/restore')
  @HttpCode(200)
  restore(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.config.restore(ctx, id, body, ip(req));
  }

  @Delete('versions/:id')
  deleteVersion(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.config.deleteVersion(ctx, id, ip(req));
  }
}
