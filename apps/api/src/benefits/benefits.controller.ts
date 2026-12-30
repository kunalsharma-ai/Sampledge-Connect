import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Patch,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { BENEFIT_PICTURE_BYTES } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MadpKeyGuard, actor } from '../panel-network/panel-network.controller.js';
import { BenefitsAdminService } from './benefits-admin.service.js';
import { BenefitsService } from './benefits.service.js';

/** Logos and pictures of rewards, and what a partner's server reports. Nobody signs in for them. */
@Controller('v1/benefits')
export class BenefitsOpenController {
  constructor(private readonly svc: BenefitsAdminService) {}

  @Get('pictures/:id')
  async picture(@Param('id') id: string, @Res() res: Response) {
    const p = await this.svc.picture(id);
    res
      .set('Content-Type', p.type)
      .set('X-Content-Type-Options', 'nosniff')
      .set('Cross-Origin-Resource-Policy', 'cross-origin')
      .set('Content-Security-Policy', "default-src 'none'; sandbox")
      .set('Cache-Control', 'public, max-age=31536000, immutable')
      .send(p.bytes);
  }
  @Get('partner/:key')
  @HttpCode(204)
  partner(@Param('key') key: string, @Query('click') click?: string, @Query('ref') ref?: string) {
    return this.svc.partnerSaid(key, click, ref);
  }
}

/** Rewards & Benefits for members (docs/rewards-benefits.md). */
@Controller('v1/benefits')
@UseGuards(AuthGuard)
export class BenefitsController {
  constructor(private readonly svc: BenefitsService) {}

  @Get()
  home(@Ctx() ctx: TenantContext) {
    return this.svc.home(ctx);
  }
  @Post('agree')
  @HttpCode(200)
  agree(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.agree(ctx, body);
  }
  @Post('rewards/:id/take')
  @HttpCode(200)
  take(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.svc.take(ctx, id, body, { ip: req.ip ?? null });
  }
  @Post('games/:id/play')
  @HttpCode(200)
  play(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.svc.play(ctx, id, body, { ip: req.ip ?? null });
  }
  @Get('plays')
  plays(@Ctx() ctx: TenantContext) {
    return this.svc.plays(ctx);
  }
  @Post('plays/:id/scratch')
  @HttpCode(200)
  scratch(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.scratch(ctx, id);
  }
  @Get('mine')
  orders(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.svc.orders(ctx, q);
  }
  /** A POST: a code must never sit in a browser's history or cache. */
  @Post('mine/:id/open')
  @HttpCode(200)
  secret(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.set('Cache-Control', 'no-store');
    return this.svc.secret(ctx, id);
  }
  @Post('mine/:id/copied')
  @HttpCode(200)
  copied(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.copied(ctx, id);
  }
  @Post('mine/:id/help')
  @HttpCode(200)
  help(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.help(ctx, id, body);
  }
  @Put('mine/:id/used')
  used(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.used(ctx, id, body);
  }
}

/** MADP's side: everything that can be set. */
@Controller('v1/panel-network/admin/benefits')
@UseGuards(MadpKeyGuard)
export class BenefitsAdminController {
  constructor(private readonly svc: BenefitsAdminService) {}

  @Get()
  desk() {
    return this.svc.desk();
  }
  @Patch('settings')
  settings(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveSettings(body, actor(by));
  }
  @Put('earning')
  earning(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveEarning(body, actor(by));
  }
  @Get('rules')
  rules() {
    return this.svc.rules();
  }
  @Put('rules')
  saveRules(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveRules(body, actor(by));
  }
  @Post('rules/simulate')
  @HttpCode(200)
  simulate(@Body() body: unknown) {
    return this.svc.simulate(body);
  }
  @Get('ranks')
  ranks() {
    return this.svc.ranks();
  }
  @Put('ranks')
  saveRanks(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveRanks(body, actor(by));
  }
  @Post('pictures')
  @HttpCode(200)
  async picture(@Req() req: Request) {
    return this.svc.addPicture(await readRawBody(req, BENEFIT_PICTURE_BYTES));
  }

  @Post('categories')
  @HttpCode(200)
  addCategory(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveCategory(null, body, actor(by));
  }
  @Put('categories/order')
  orderCategories(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.order('categories', body, actor(by));
  }
  @Put('categories/:id')
  category(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveCategory(id, body, actor(by));
  }
  @Delete('categories/:id')
  dropCategory(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.dropCategory(id, actor(by));
  }
  @Post('brands')
  @HttpCode(200)
  addBrand(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveBrand(null, body, actor(by));
  }
  @Put('brands/:id')
  brand(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveBrand(id, body, actor(by));
  }
  @Delete('brands/:id')
  dropBrand(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.dropBrand(id, actor(by));
  }

  @Post('campaigns')
  @HttpCode(200)
  addCampaign(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveCampaign(null, body, actor(by));
  }
  @Put('campaigns/:id')
  campaign(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveCampaign(id, body, actor(by));
  }
  @Delete('campaigns/:id')
  dropCampaign(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.dropCampaign(id, actor(by));
  }

  @Post('rewards')
  @HttpCode(200)
  addReward(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveReward(null, body, actor(by));
  }
  @Put('rewards/order')
  orderRewards(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.order('rewards', body, actor(by));
  }
  @Put('rewards/:id')
  reward(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveReward(id, body, actor(by));
  }
  @Post('rewards/:id/archive')
  @HttpCode(200)
  archiveReward(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.archive('rewards', id, true, actor(by));
  }
  @Post('rewards/:id/restore')
  @HttpCode(200)
  restoreReward(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.archive('rewards', id, false, actor(by));
  }
  @Post('rewards/:id/tell')
  @HttpCode(200)
  tell(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.tellMembers(id, actor(by));
  }
  @Get('rewards/:id/codes')
  codes(@Param('id') id: string, @Query('page') page?: string) {
    return this.svc.codes(id, Math.max(1, Math.min(10_000, Math.floor(Number(page) || 1))));
  }
  @Post('rewards/:id/codes')
  @HttpCode(200)
  addCodes(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.addCodes(id, body, actor(by));
  }
  @Delete('rewards/:id/codes')
  dropCodes(
    @Param('id') id: string,
    @Query('codeId') codeId?: string,
    @Query('batch') batch?: string,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.svc.dropCodes(id, { codeId, batch }, actor(by));
  }

  @Post('games')
  @HttpCode(200)
  addGame(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveGame(null, body, actor(by));
  }
  @Put('games/:id')
  game(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveGame(id, body, actor(by));
  }
  @Post('games/:id/archive')
  @HttpCode(200)
  archiveGame(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.archive('games', id, true, actor(by));
  }
  @Post('games/:id/restore')
  @HttpCode(200)
  restoreGame(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.archive('games', id, false, actor(by));
  }

  @Get('orders')
  orders(@Query() q: unknown) {
    return this.svc.orders(q);
  }
  @Post('orders/:id/decide')
  @HttpCode(200)
  decide(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.decide(id, body, actor(by));
  }
  @Post('orders/:id/help')
  @HttpCode(200)
  answer(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.answer(id, body, actor(by));
  }
  @Post('confirm')
  @HttpCode(200)
  confirm(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.confirm(body, actor(by));
  }
  @Post('conversions')
  @HttpCode(200)
  conversions(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.conversions(body, actor(by));
  }
  @Get('partner')
  partner() {
    return this.svc.partnerPath();
  }
  @Get('stats')
  stats(@Query() q: unknown) {
    return this.svc.stats(q);
  }
  @Get('liability')
  liability(@Query('fresh') fresh?: string) {
    return this.svc.liability(fresh === 'yes');
  }
}
