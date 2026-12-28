import type { Request, Response } from 'express';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { CreativeLibraryService } from './creative-library.service.js';
import { CreativeLinksService } from './creative-links.service.js';
import { CreativeService } from './creative.service.js';

/** Creative Studio (docs/creative-studio.md). */
@Controller('v1/creative')
export class CreativeController {
  constructor(
    private readonly creative: CreativeService,
    private readonly links: CreativeLinksService,
    private readonly library: CreativeLibraryService,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** What the Console added for everyone; unchanged answers cost nothing (ETag). */
  @Get('library')
  @UseGuards(AuthGuard)
  @Header('Cache-Control', 'private, no-cache')
  added() {
    return this.library.current();
  }

  @Get('brand')
  @UseGuards(AuthGuard)
  brand(@Ctx() ctx: TenantContext) {
    return this.creative.brandState(ctx);
  }

  @Get('sent')
  @UseGuards(AuthGuard)
  sent(@Ctx() ctx: TenantContext) {
    return this.creative.sent(ctx);
  }

  @Get('links')
  @UseGuards(AuthGuard)
  shared(@Ctx() ctx: TenantContext) {
    return this.links.list(ctx);
  }

  @Post('links')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  share(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.links.create(ctx, body);
  }

  @Post('emails')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  email(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.links.email(ctx, body);
  }

  /** Turns a link off, and cancels its email when that hasn't gone yet. */
  @Delete('links/:code')
  @UseGuards(AuthGuard)
  close(@Ctx() ctx: TenantContext, @Param('code') code: string) {
    return this.links.close(ctx, code);
  }

  /** The card behind a link. Public, read only. */
  @Get('open/:code')
  async open(@Param('code') code: string, @Req() req: Request, @Query('peek') peek?: string) {
    await this.rateLimit.consume('card_open', req.ip ?? 'unknown');
    return this.links.open(code, !peek);
  }

  @Get('items')
  @UseGuards(AuthGuard)
  list(@Ctx() ctx: TenantContext) {
    return this.creative.list(ctx);
  }

  @Post('items')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.creative.create(ctx, body);
  }

  @Put('items/:id')
  @UseGuards(AuthGuard)
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.creative.update(ctx, id, body);
  }

  @Delete('items/:id')
  @UseGuards(AuthGuard)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.creative.remove(ctx, id);
  }

  @Post('uploads')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  upload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.creative.upload(ctx, body);
  }

  @Post('uploads/:id/done')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  uploaded(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.creative.uploaded(ctx, id);
  }

  /** A picture from the studio; pictures only, never run as a page. */
  @Get('media/:sig/:target')
  async media(@Param('sig') sig: string, @Param('target') target: string, @Res() res: Response) {
    const file = await this.creative.media(sig, target);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.size));
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    const body = file.open();
    body.on('error', () => res.destroy());
    res.on('close', () => body.destroy());
    body.pipe(res);
  }
}
