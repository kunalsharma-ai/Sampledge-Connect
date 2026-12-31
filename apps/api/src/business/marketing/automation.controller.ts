import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessGuard, BusinessModule } from '../business.guard.js';
import { AutomationService } from './automation.service.js';

/** Business → Automation (docs/automation.md). */
@Controller('v1/business/automation')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('automation')
export class AutomationController {
  constructor(private readonly svc: AutomationService) {}

  @Get('options')
  options(@Ctx() ctx: TenantContext) {
    return this.svc.options(ctx);
  }

  @Get('contacts')
  contacts(@Ctx() ctx: TenantContext, @Query('q') q = '') {
    return this.svc.contacts(ctx, String(q));
  }

  @Get('contact/:contactId')
  forContact(@Ctx() ctx: TenantContext, @Param('contactId') contactId: string) {
    return this.svc.forContact(ctx, contactId);
  }

  @Get('workflows')
  list(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.svc.list(ctx, q);
  }

  @Post('workflows')
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.create(ctx, body);
  }

  @Get('workflows/:id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.get(ctx, id);
  }

  @Patch('workflows/:id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.update(ctx, id, body);
  }

  @Delete('workflows/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.remove(ctx, id);
  }

  @Post('workflows/:id/duplicate')
  duplicate(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.duplicate(ctx, id);
  }

  @Post('workflows/:id/activate')
  @HttpCode(200)
  activate(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.activate(ctx, id);
  }

  @Get('workflows/:id/versions')
  versions(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.versions(ctx, id);
  }

  @Post('workflows/:id/versions/:version/restore')
  @HttpCode(200)
  restore(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    return this.svc.restore(ctx, id, version);
  }

  @Post('workflows/:id/pause')
  @HttpCode(200)
  pause(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.pause(ctx, id);
  }

  @Post('workflows/:id/test')
  @HttpCode(200)
  test(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.test(ctx, id, body);
  }

  @Post('workflows/:id/enrol')
  @HttpCode(200)
  enrol(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.enrol(ctx, id, body);
  }

  @Get('workflows/:id/runs')
  runs(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: Record<string, string>) {
    return this.svc.runs(ctx, id, q);
  }

  @Post('workflows/:id/runs/:runId/stop')
  @HttpCode(200)
  stopRun(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('runId') runId: string) {
    return this.svc.stopRun(ctx, id, runId);
  }

  @Get('workflows/:id/log')
  logs(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: Record<string, string>) {
    return this.svc.logs(ctx, id, q);
  }
}
