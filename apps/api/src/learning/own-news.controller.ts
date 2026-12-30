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
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { LEARN_OWN_PICTURE_BYTES } from '@sampledge/contracts';
import { readRawBody } from '../common/raw-body.js';
import { MadpKeyGuard, actor } from '../panel-network/panel-network.controller.js';
import { LearnNewsService } from './news.service.js';
import { OwnNewsService } from './own-news.service.js';

/** Daily News, run from MADP: our own stories and the sources (docs/learning-hub.md → News). */
@Controller('v1/panel-network/admin/news')
@UseGuards(MadpKeyGuard)
export class OwnNewsController {
  constructor(
    private readonly own: OwnNewsService,
    private readonly news: LearnNewsService,
  ) {}

  @Get()
  control() {
    return this.news.control();
  }
  @Post('run')
  @HttpCode(200)
  run(@Headers('x-madp-actor') by?: string) {
    return this.news.runFor(actor(by));
  }
  @Post('try')
  @HttpCode(200)
  try(@Body() body: unknown) {
    return this.news.tryFor(body);
  }
  @Post('sources')
  @HttpCode(200)
  add(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.news.addSource(body, actor(by));
  }
  @Patch('sources/:id')
  switch(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.news.switchSource(id, body, actor(by));
  }
  @Delete('sources/:id')
  drop(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.news.removeSource(id, actor(by));
  }
  /** Stories of the publishers, as this server holds them now. */
  @Get('stories')
  @Header('Cache-Control', 'no-store')
  stories(@Query('q') q: unknown, @Query('page') page: unknown) {
    return this.news.itemsFor(String(q ?? ''), Math.min(200, Math.max(0, Math.trunc(Number(page) || 0)))); // prettier-ignore
  }
  @Patch('stories/:id')
  mark(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.news.markFor(id, body, actor(by));
  }

  @Get('own')
  list(@Query() q: unknown) {
    return this.own.list(q);
  }
  @Post('own')
  @HttpCode(200)
  write(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.own.save(null, body, actor(by));
  }
  /** One small picture, checked like every other upload (docs/security.md). */
  @Post('own/pictures')
  @HttpCode(200)
  async addPicture(@Query('w') w: unknown, @Query('h') h: unknown, @Req() req: Request) {
    return this.own.addPicture(await readRawBody(req, LEARN_OWN_PICTURE_BYTES), w, h);
  }
  @Get('own/pictures/:id')
  async picture(@Param('id') id: string, @Res() res: Response) {
    const p = await this.own.picture(id);
    res
      .set('Content-Type', p.type)
      .set('Content-Length', String(p.data.length))
      .set('Cache-Control', 'no-store')
      .set('X-Content-Type-Options', 'nosniff')
      .end(p.data);
  }
  @Get('own/:id')
  one(@Param('id') id: string) {
    return this.own.one(id);
  }
  @Put('own/:id')
  edit(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.own.save(id, body, actor(by));
  }
  @Patch('own/:id')
  change(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.own.change(id, body, actor(by));
  }
  @Delete('own/:id')
  remove(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.own.remove(id, actor(by));
  }
}
