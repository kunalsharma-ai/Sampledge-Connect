import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessGuard, BusinessModule } from '../business.guard.js';
import { CampaignsService } from './campaigns.service.js';

/** Business → Campaigns (docs/campaigns.md). */
@Controller('v1/business/campaigns')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('campaigns')
export class CampaignsController {
  constructor(private readonly svc: CampaignsService) {}

  @Get('options')
  options(@Ctx() ctx: TenantContext) {
    return this.svc.options(ctx);
  }

  @Get('calendar')
  calendar(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.svc.calendar(ctx, q);
  }

  @Get('links')
  links(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.svc.links(ctx, q);
  }

  @Post('links')
  createLink(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.createLink(ctx, body);
  }

  @Patch('links/:id')
  updateLink(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.updateLink(ctx, id, body);
  }

  @Delete('links/:id')
  removeLink(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.removeLink(ctx, id);
  }

  @Get()
  list(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.svc.list(ctx, q);
  }

  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.create(ctx, body);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.get(ctx, id);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.update(ctx, id, body);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.remove(ctx, id);
  }

  @Post(':id/items')
  @HttpCode(200)
  addItem(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.addItem(ctx, id, body);
  }

  @Delete(':id/items/:kind/:itemId')
  removeItem(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('kind') kind: string,
    @Param('itemId') itemId: string,
  ) {
    return this.svc.removeItem(ctx, id, kind, itemId);
  }

  @Post(':id/duplicate')
  duplicate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.duplicate(ctx, id, body);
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
}

/** Public tracked short links: `/v1/m/l/<code>` (QR codes add `?via=qr`). */
@Controller('v1/m')
export class TrackedLinkPublicController {
  constructor(private readonly svc: CampaignsService) {}

  @Get('l/:code')
  async follow(
    @Param('code') code: string,
    @Query('via') via: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const url = await this.svc.follow(code, via, req.get('user-agent'));
    res.set('cache-control', 'no-store').set('referrer-policy', 'no-referrer');
    if (!url)
      return res
        .status(404)
        .type('html')
        .send(
          '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Link not found</title><h1 style="font-family:sans-serif;text-align:center;margin-top:20vh">This link doesn’t exist</h1>',
        );
    return res.redirect(302, url);
  }
}
