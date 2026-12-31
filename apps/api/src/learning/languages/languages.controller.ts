import {
  Body,
  Controller,
  Delete,
  Get,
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
import { LU_AUDIO_BYTES } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import { readRawBody } from '../../common/raw-body.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { MadpKeyGuard, actor } from '../../panel-network/panel-network.controller.js';
import { LanguageDeskService } from './language-desk.service.js';
import { LanguageLearnService } from './language-learn.service.js';

function play(res: Response, a: { type: string; data: Buffer }, cache: string) {
  res
    .set('Content-Type', a.type)
    .set('Content-Length', String(a.data.length))
    .set('Cache-Control', cache)
    .set('X-Content-Type-Options', 'nosniff')
    .set('Content-Security-Policy', "default-src 'none'")
    .set('Cross-Origin-Resource-Policy', 'cross-origin')
    .end(a.data);
}

/** Approved voices, without a session, as an audio element asks for them. */
@Controller('v1/learning/universe/audio')
export class LanguageAudioController {
  constructor(private readonly desk: LanguageDeskService) {}
  @Get(':id')
  async one(@Param('id') id: string, @Res() res: Response) {
    // An hour: a voice that is stopped is gone soon.
    play(res, await this.desk.audio(id, true), 'public, max-age=3600');
  }
}

/** Language Universe for members (docs/language-universe.md → API). */
@Controller('v1/learning/universe')
@UseGuards(AuthGuard)
export class LanguagesController {
  constructor(private readonly learn: LanguageLearnService) {}

  @Get()
  home(@Ctx() ctx: TenantContext, @Query('day') day: unknown) {
    return this.learn.home(ctx, day);
  }
  @Patch('prefs')
  prefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.learn.setPrefs(ctx, body);
  }
  @Post('votes')
  @HttpCode(200)
  vote(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.learn.vote(ctx, body);
  }
  @Post('reports')
  @HttpCode(200)
  report(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.learn.report(ctx, body);
  }
  @Post('saved')
  @HttpCode(200)
  save(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.learn.save(ctx, body);
  }
  @Post('rounds')
  @HttpCode(200)
  start(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.learn.start(ctx, body);
  }
  @Post('rounds/:id/answers')
  @HttpCode(200)
  answer(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.learn.answer(ctx, id, body);
  }
  @Post('rounds/:id/finish')
  @HttpCode(200)
  finish(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.learn.finish(ctx, id);
  }
  @Post('cards/:item')
  @HttpCode(200)
  rate(@Ctx() ctx: TenantContext, @Param('item') item: string, @Body() body: unknown) {
    return this.learn.rate(ctx, item, body);
  }
  @Get('courses/:lang')
  course(
    @Ctx() ctx: TenantContext,
    @Param('lang') lang: string,
    @Query('base') base: unknown,
    @Query('level') level: unknown,
  ) {
    return this.learn.course(ctx, lang, { base, level });
  }
  @Get('courses/:lang/cards')
  cards(
    @Ctx() ctx: TenantContext,
    @Param('lang') lang: string,
    @Query('day') day: unknown,
    @Query('base') base: unknown,
  ) {
    return this.learn.cards(ctx, lang, { day, base });
  }
  @Get('courses/:lang/words')
  words(@Ctx() ctx: TenantContext, @Param('lang') lang: string, @Query() q: unknown) {
    return this.learn.words(ctx, lang, q);
  }
}

/** Language Universe run from MADP (docs/language-universe.md → MADP). MADP's key only. */
@Controller('v1/panel-network/admin/languages')
@UseGuards(MadpKeyGuard)
export class LanguageDeskController {
  constructor(private readonly desk: LanguageDeskService) {}

  @Get()
  overview() {
    return this.desk.desk();
  }
  @Put('policy')
  policy(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.desk.setPolicy(body, actor(by));
  }
  @Put('language')
  language(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.desk.saveLanguage(body, actor(by));
  }
  @Get('entries')
  list(@Query() q: unknown) {
    return this.desk.list(q);
  }
  @Get('entries/:id')
  one(@Param('id') id: string) {
    return this.desk.one(id);
  }
  @Put('entries')
  save(
    @Body() body: unknown,
    @Query('version') version: unknown,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.desk.save(body, version, actor(by));
  }
  @Delete('entries/:id')
  remove(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.desk.remove(id, actor(by));
  }
  @Post('move')
  @HttpCode(200)
  move(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.desk.move(body, actor(by));
  }
  @Post('publish')
  @HttpCode(200)
  publish(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.desk.publish(body, actor(by));
  }
  @Post('course')
  @HttpCode(200)
  step(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.desk.step(body, actor(by));
  }
  @Post('beta')
  @HttpCode(200)
  beta(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.desk.setBeta(body, actor(by));
  }
  @Post('take-off')
  @HttpCode(200)
  takeOff(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.desk.takeOff(body, actor(by));
  }
  @Post('import')
  @HttpCode(200)
  import(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.desk.import(body, actor(by));
  }
  @Get('export')
  export(@Query() q: unknown, @Headers('x-madp-actor') by?: string) {
    return this.desk.export(q, actor(by));
  }
  @Post('prepared/:lang')
  @HttpCode(200)
  prepared(@Param('lang') lang: string, @Headers('x-madp-actor') by?: string) {
    return this.desk.loadPrepared(lang, actor(by));
  }
  @Post('audio')
  @HttpCode(200)
  async addAudio(@Query() q: unknown, @Req() req: Request, @Headers('x-madp-actor') by?: string) {
    return this.desk.addAudio(q, await readRawBody(req, LU_AUDIO_BYTES), actor(by));
  }
  @Get('audio/:id')
  async audio(@Param('id') id: string, @Res() res: Response) {
    play(res, await this.desk.audio(id, false), 'no-store');
  }
  @Patch('audio/:id')
  setAudio(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.desk.setAudio(id, body, actor(by));
  }
  @Delete('audio/:id')
  dropAudio(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.desk.dropAudio(id, actor(by));
  }
  @Get('reports')
  reports(@Query('open') open: unknown) {
    return this.desk.reports(open);
  }
  @Patch('reports/:id')
  answer(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.desk.answer(id, body, actor(by));
  }
  @Get('history')
  history(@Query('lang') lang: unknown) {
    return this.desk.history(lang);
  }
}
