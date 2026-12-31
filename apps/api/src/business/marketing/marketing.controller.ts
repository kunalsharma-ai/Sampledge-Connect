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
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessGuard, BusinessModule } from '../business.guard.js';
import { MarketingService } from './marketing.service.js';
import { MarketingSender } from './marketing.sender.js';

/** Business → Broadcasts (docs/broadcasts.md). */
@Controller('v1/business/broadcasts')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('broadcasts')
export class BroadcastsController {
  constructor(
    private readonly svc: MarketingService,
    private readonly sender: MarketingSender,
  ) {}

  @Get('overview')
  overview(@Ctx() ctx: TenantContext) {
    return this.svc.overview(ctx);
  }

  @Get('channels')
  channels(@Ctx() ctx: TenantContext) {
    return this.svc.channels(ctx.tenantId);
  }

  @Get('settings')
  settings(@Ctx() ctx: TenantContext) {
    return this.svc.settingsView(ctx);
  }

  @Put('settings')
  setSettings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.setSettings(ctx, body);
  }

  /** What an audience of people on SampConnect can be made of (counts only). */
  @Get('network')
  network(@Ctx() ctx: TenantContext) {
    return this.svc.networkOptions(ctx);
  }

  // audiences
  @Get('audiences')
  audiences(@Ctx() ctx: TenantContext) {
    return this.svc.audiences(ctx);
  }

  @Post('audiences')
  createAudience(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.createAudience(ctx, body);
  }

  @Post('audiences/import')
  @HttpCode(200)
  importContacts(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.importContacts(ctx, body);
  }

  @Get('audiences/:id')
  audience(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.audience(ctx, id);
  }

  @Patch('audiences/:id')
  updateAudience(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.updateAudience(ctx, id, body);
  }

  @Put('audiences/:id/members')
  members(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.setMembers(ctx, id, body);
  }

  @Delete('audiences/:id')
  deleteAudience(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.deleteAudience(ctx, id);
  }

  // opt-outs
  @Get('suppressions')
  suppressions(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.svc.suppressions(ctx, q);
  }

  @Post('suppressions')
  suppress(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.addSuppression(ctx, body);
  }

  @Delete('suppressions/:id')
  unsuppress(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.removeSuppression(ctx, id);
  }

  // templates
  @Get('templates')
  templates(@Ctx() ctx: TenantContext) {
    return this.svc.templates(ctx);
  }

  @Post('templates')
  createTemplate(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.createTemplate(ctx, body);
  }

  @Post('templates/sync')
  @HttpCode(200)
  syncTemplates(@Ctx() ctx: TenantContext) {
    return this.svc.syncTemplates(ctx);
  }

  @Patch('templates/:id')
  updateTemplate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.updateTemplate(ctx, id, body);
  }

  @Delete('templates/:id')
  deleteTemplate(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.deleteTemplate(ctx, id);
  }

  @Post('templates/:id/submit')
  @HttpCode(200)
  submitTemplate(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.submitTemplate(ctx, id);
  }

  @Post('templates/:id/test')
  @HttpCode(200)
  testTemplate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.sender.testSend(ctx, id, body);
  }

  // broadcasts
  @Get()
  list(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.svc.broadcasts(ctx, q);
  }

  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.createBroadcast(ctx, body);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.broadcast(ctx, id);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.updateBroadcast(ctx, id, body);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.deleteBroadcast(ctx, id);
  }

  @Get(':id/estimate')
  estimate(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.estimate(ctx, id);
  }

  @Get(':id/recipients')
  recipients(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Query() q: Record<string, string>,
  ) {
    return this.svc.recipients(ctx, id, q);
  }

  @Post(':id/duplicate')
  duplicate(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.duplicateBroadcast(ctx, id);
  }

  @Post(':id/submit')
  @HttpCode(200)
  submit(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.submit(ctx, id);
  }

  @Post(':id/review')
  @HttpCode(200)
  review(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.review(ctx, id, body);
  }

  @Post(':id/pause')
  @HttpCode(200)
  pause(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.control(ctx, id, 'pause');
  }

  @Post(':id/resume')
  @HttpCode(200)
  resume(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.control(ctx, id, 'resume');
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.control(ctx, id, 'cancel');
  }
}

const page = (
  title: string,
  body: string,
) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${title}</title></head><body style="font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;background:#f4f5f7;margin:0">
<main style="max-width:440px;margin:12vh auto;background:#fff;border-radius:14px;padding:28px;color:#1f2933;text-align:center">${body}</main></body></html>`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

/**
 * Public routes of Broadcasts: each one authenticates by an HMAC-signed token (tracked links,
 * unsubscribe, open picture) or by Meta's signature (WhatsApp webhook).
 */
@Controller('v1/m')
export class MarketingPublicController {
  constructor(private readonly sender: MarketingSender) {}

  @Get('c/:token')
  async click(@Param('token') token: string, @Res() res: Response) {
    const url = await this.sender.click(token);
    if (!url)
      return res
        .status(404)
        .type('html')
        .send(page('Link not found', '<h1>This link has expired</h1>'));
    return res.redirect(302, url);
  }

  @Get('o/:token')
  async open(@Param('token') token: string, @Res() res: Response) {
    await this.sender.open(token.replace(/\.gif$/, '')).catch(() => null);
    res.set('cache-control', 'no-store').type('gif').send(GIF);
  }

  /** Where a survey sends people who finished it (docs/broadcasts.md → Finished). */
  @Get('d/:token')
  async done(@Param('token') token: string, @Res() res: Response) {
    const ok = await this.sender.finished(token);
    res.set('cache-control', 'no-store');
    if (!ok)
      return res.status(404).type('html').send(page('Not found', '<h1>This link has expired</h1>'));
    res
      .type('html')
      .send(page('Thank you', '<h1>Thank you</h1><p>You are done. You can close this page.</p>'));
  }

  @Get('u/:token')
  async unsubscribePage(@Param('token') token: string, @Res() res: Response) {
    const info = await this.sender.unsubscribeInfo(token);
    if (!info)
      return res.status(404).type('html').send(page('Not found', '<h1>This link has expired</h1>'));
    if (info.done)
      return res
        .type('html')
        .send(
          page(
            'Unsubscribed',
            `<h1>You are unsubscribed</h1><p>${esc(info.address)} will not get ${esc(info.channel)} marketing from ${esc(info.business)} again.</p>`,
          ),
        );
    res.type('html').send(
      page(
        'Unsubscribe',
        `<h1 style="font-size:22px">Unsubscribe?</h1><p>Stop ${esc(info.channel)} marketing from <b>${esc(info.business)}</b> to ${esc(info.address)}.</p>
<form method="post"><button type="submit" style="font-size:16px;padding:10px 22px;border-radius:8px;border:0;background:#0f766e;color:#fff;cursor:pointer">Unsubscribe</button></form>`,
      ),
    );
  }

  /** The page's button and mail apps' one-click unsubscribe (RFC 8058) both post here. */
  @Post('u/:token')
  @HttpCode(200)
  async unsubscribe(@Param('token') token: string, @Res() res: Response) {
    const ok = await this.sender.unsubscribe(token);
    if (!ok)
      return res.status(404).type('html').send(page('Not found', '<h1>This link has expired</h1>'));
    res
      .type('html')
      .send(
        page(
          'Unsubscribed',
          '<h1>You are unsubscribed</h1><p>You will not get these messages again.</p>',
        ),
      );
  }

  @Get('whatsapp/:key')
  async verify(
    @Param('key') key: string,
    @Query() q: Record<string, string>,
    @Res() res: Response,
  ) {
    const challenge = await this.sender.verifyWebhook(key, q);
    if (challenge === null) return res.status(403).send('Forbidden');
    res.type('text').send(challenge);
  }

  @Post('whatsapp/:key')
  async webhook(
    @Param('key') key: string,
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-hub-signature-256') sig: string | undefined,
    @Res() res: Response,
  ) {
    const ok = await this.sender.webhook(key, req.rawBody, sig);
    res.status(ok ? 200 : 401).send(ok ? 'OK' : 'Bad signature');
  }
}
