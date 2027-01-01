import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { MadpKeyGuard, actor } from '../panel-network/panel-network.controller.js';
import { LegalTextsService } from './legal-texts.service.js';

/** No account needed: the sign-up and login pages, /terms, and apps with SampConnect inside. */
@Controller('v1/legal')
export class LegalTextsController {
  constructor(private readonly legal: LegalTextsService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  live() {
    return this.legal.live();
  }
}

/** Written and published from MADP (docs/legal-texts.md). */
@Controller('v1/panel-network/admin/legal')
@UseGuards(MadpKeyGuard)
export class LegalTextsAdminController {
  constructor(private readonly legal: LegalTextsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  view() {
    return this.legal.admin();
  }
  @Get('versions/:version')
  version(@Param('version') version: string) {
    return this.legal.version(version);
  }
  @Put('draft')
  save(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.legal.saveDraft(body, actor(by));
  }
  @Delete('draft')
  drop(@Headers('x-madp-actor') by?: string) {
    return this.legal.dropDraft(actor(by));
  }
  @Post('publish')
  @HttpCode(200)
  publish(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.legal.publish(body, actor(by));
  }
}
