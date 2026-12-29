import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { PeopleDirectoryService } from '../network/people-directory.service.js';
import { MadpKeyGuard, actor } from './panel-network.controller.js';
import { PanelOversightService } from './panel-oversight.service.js';

/** The Network directory (docs/panel-network.md → Directory). */
@Controller('v1/connect/people')
@UseGuards(AuthGuard)
export class ConnectPeopleController {
  constructor(private readonly svc: PeopleDirectoryService) {}
  @Get()
  people(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.svc.people(ctx, q);
  }
  @Get('setup')
  setup(@Ctx() ctx: TenantContext) {
    return this.svc.setup(ctx);
  }
  @Get('options')
  options(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.svc.options(ctx, q);
  }
}

/** Reports, the log and the numbers, for MADP only. */
@Controller('v1/panel-network/admin')
@UseGuards(MadpKeyGuard)
export class PanelOversightController {
  constructor(private readonly svc: PanelOversightService) {}
  @Get('reports')
  reports(@Query() q: unknown) {
    return this.svc.reports(q);
  }
  @Post('reports/:id/action')
  @HttpCode(200)
  act(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.act(id, body, actor(by));
  }
  @Get('audit')
  audit(@Query('before') before?: string) {
    return this.svc.auditLog(before);
  }
  @Get('analytics')
  analytics() {
    return this.svc.analytics();
  }
}
