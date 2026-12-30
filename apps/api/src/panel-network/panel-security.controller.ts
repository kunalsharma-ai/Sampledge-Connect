import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { SecurityAdmin } from '../security/security-admin.service.js';
import { MadpKeyGuard, actor } from './panel-network.controller.js';

/** Link security for MADP: the dashboard, its records and its settings (docs/panel-network.md). */
@Controller('v1/panel-network/admin/security')
@UseGuards(MadpKeyGuard)
export class PanelSecurityController {
  constructor(private readonly admin: SecurityAdmin) {}

  @Get()
  overview() {
    return this.admin.madpOverview();
  }
  @Patch()
  save(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.admin.madpSave(body, actor(by));
  }
  @Post('websites')
  @HttpCode(200)
  website(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.admin.madpWebsite(body, actor(by));
  }
  @Get('links')
  @Header('Cache-Control', 'no-store')
  links(@Query() q: unknown) {
    return this.admin.madpList(q);
  }
  @Get('links/:id')
  @Header('Cache-Control', 'no-store')
  link(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.admin.madpOne(id, actor(by));
  }
  @Post('links/:id/decision')
  @HttpCode(200)
  decide(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.admin.madpDecide(id, body, actor(by));
  }
}
