import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MadpKeyGuard, actor } from '../panel-network/panel-network.controller.js';
import { ReadyLinesService } from './ready-lines.service.js';

@Controller('v1/me/ready-lines')
@UseGuards(AuthGuard)
export class ReadyLinesController {
  constructor(private readonly ready: ReadyLinesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  mine(@Ctx() ctx: TenantContext) {
    return this.ready.forPerson(ctx.userId);
  }
}

/** The library, run from MADP (docs/ready-messages.md). */
@Controller('v1/panel-network/admin/ready-lines')
@UseGuards(MadpKeyGuard)
export class ReadyLinesAdminController {
  constructor(private readonly ready: ReadyLinesService) {}

  @Get()
  list() {
    return this.ready.list();
  }
  @Post()
  @HttpCode(200)
  add(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.ready.save(null, body, actor(by));
  }
  @Put(':id')
  edit(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.ready.save(id, body, actor(by));
  }
  @Patch(':id')
  switch(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.ready.switch(id, body, actor(by));
  }
  @Delete(':id')
  remove(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.ready.remove(id, actor(by));
  }
}
