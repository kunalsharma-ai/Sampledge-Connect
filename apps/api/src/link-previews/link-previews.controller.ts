import { Controller, Get, HttpCode, Param, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { LinkPreviewQuerySchema } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { notFound, parse } from '../common/errors.js';
import { LinkPreviewsService } from './link-previews.service.js';

@Controller('v1/link-preview')
export class LinkPreviewsController {
  constructor(private readonly previews: LinkPreviewsService) {}

  /** The card for a link in a message: `{ preview }`, null when the page has nothing to show. */
  @Get()
  @UseGuards(AuthGuard)
  async get(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    const { url } = parse(LinkPreviewQuerySchema, q);
    return { preview: await this.previews.preview(ctx, url) };
  }

  /** A preview's picture, served from our origin (ids are unguessable, like avatar keys). */
  @Get('images/:id')
  @HttpCode(200)
  async image(@Param('id') id: string, @Res() res: Response) {
    const img = await this.previews.image(id);
    if (!img) throw notFound('Picture');
    res.setHeader('Content-Type', img.type);
    res.setHeader('Content-Length', String(img.data.length));
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.end(img.data);
  }
}
