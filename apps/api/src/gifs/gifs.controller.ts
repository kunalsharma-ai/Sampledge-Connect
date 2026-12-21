import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { notFound } from '../common/errors.js';
import { GifsService } from './gifs.service.js';
import { GIF_MEDIA_MAX_BYTES, openProviderMedia } from './gif-media.js';

/** GIFs in chats (docs/gifs.md). */
@Controller('v1')
export class GifsController {
  constructor(private readonly gifs: GifsService) {}

  @Get('gifs/config')
  @UseGuards(AuthGuard)
  config(@Ctx() ctx: TenantContext) {
    return this.gifs.config(ctx);
  }

  @Get('gifs/search')
  @UseGuards(AuthGuard)
  search(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.gifs.search(ctx, q, 'search');
  }

  @Get('gifs/trending')
  @UseGuards(AuthGuard)
  trending(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.gifs.search(ctx, q, 'trending');
  }

  @Get('gifs/suggestions')
  @UseGuards(AuthGuard)
  suggestions(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.gifs.suggestions(ctx, q);
  }

  /** One picture per category for the picker's category tiles. */
  @Get('gifs/categories')
  @UseGuards(AuthGuard)
  categories(@Ctx() ctx: TenantContext) {
    return this.gifs.categoryPreviews(ctx);
  }

  /** What the workspace sends most, then the provider's popular reactions. */
  @Get('gifs/popular')
  @UseGuards(AuthGuard)
  popular(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.gifs.popular(ctx, q);
  }

  /** Report a GIF (admins review reports in Administration → GIFs). */
  @Post('gifs/reports')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  report(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.gifs.report(ctx, body);
  }

  /** The workspace's own GIFs (everyone in the workspace can see and send them). */
  @Get('gifs/library')
  @UseGuards(AuthGuard)
  library(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.gifs.search(ctx, q, 'library');
  }

  @Get('me/gifs')
  @UseGuards(AuthGuard)
  prefs(@Ctx() ctx: TenantContext) {
    return this.gifs.prefs(ctx);
  }

  @Post('me/gifs/changes')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  change(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.gifs.change(ctx, body);
  }

  // ─── admin ──────────────────────────────────────────────────────────────────────────────

  @Get('admin/gifs')
  @UseGuards(AuthGuard)
  policy(@Ctx() ctx: TenantContext) {
    return this.gifs.adminView(ctx);
  }

  @Put('admin/gifs')
  @UseGuards(AuthGuard)
  setPolicy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.gifs.setPolicy(ctx, body);
  }

  /** A real search with the connected provider, explained in plain words. */
  @Post('admin/gifs/test')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  test(@Ctx() ctx: TenantContext) {
    return this.gifs.testProvider(ctx);
  }

  @Post('admin/gifs/reports/:gifId/:action')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  resolveReport(
    @Ctx() ctx: TenantContext,
    @Param('gifId') gifId: string,
    @Param('action') action: string,
  ) {
    return this.gifs.resolveReport(ctx, gifId, action);
  }

  @Post('admin/gifs/blocks')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  block(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.gifs.setBlocked(ctx, body, true);
  }

  @Delete('admin/gifs/blocks/:gifId')
  @UseGuards(AuthGuard)
  unblock(@Ctx() ctx: TenantContext, @Param('gifId') gifId: string) {
    return this.gifs.setBlocked(ctx, { gifId }, false);
  }

  @Post('admin/gifs/library/uploads')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  libraryUpload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.gifs.libraryUpload(ctx, body);
  }

  @Post('admin/gifs/library')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  libraryAdd(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.gifs.libraryAdd(ctx, body);
  }

  @Delete('admin/gifs/library/:id')
  @UseGuards(AuthGuard)
  libraryRemove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.gifs.libraryRemove(ctx, id);
  }

  /**
   * A provider picture, streamed through (the signed link is the capability, like link
   * preview pictures). Nothing is buffered: the bytes go straight to the viewer, who caches
   * them for a week (the link never changes).
   */
  @Get('gifs/media/:sig/:payload')
  async media(
    @Param('sig') sig: string,
    @Param('payload') payload: string,
    @Query('download') download: string | undefined,
    @Res() res: Response,
  ) {
    const target = this.gifs.signer.open(sig, payload);
    if (!target) throw notFound('GIF');
    let upstream;
    try {
      upstream = await openProviderMedia(target.url);
    } catch {
      throw notFound('GIF');
    }
    res.status(200);
    res.setHeader('Content-Type', upstream.type);
    if (upstream.length !== null) res.setHeader('Content-Length', String(upstream.length));
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (download === '1')
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${target.provider}-gif.${upstream.type === 'video/mp4' ? 'mp4' : upstream.type.split('/')[1]}"`,
      );
    let sent = 0;
    upstream.body.on('data', (c: Buffer) => {
      sent += c.length;
      if (sent > GIF_MEDIA_MAX_BYTES) upstream.body.destroy();
    });
    upstream.body.on('error', () => res.destroy());
    res.on('close', () => upstream.body.destroy());
    upstream.body.pipe(res);
  }
}
