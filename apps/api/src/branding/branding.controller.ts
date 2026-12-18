import { Body, Controller, Get, Param, Put, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { TenantSlugSchema } from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { BrandingService } from './branding.service.js';

@Controller('v1/branding')
export class BrandingController {
  constructor(private readonly branding: BrandingService) {}

  @Get()
  @UseGuards(AuthGuard)
  get(@Ctx() ctx: TenantContext) {
    return this.branding.get(ctx);
  }

  @Put()
  @UseGuards(AuthGuard)
  save(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.branding.save(ctx, body);
  }

  /**
   * The logo as an image, for emails, guest pages and the console (places that can't use the
   * stored data URL). Public like the sign-in page's brand. With the current `v` it is cached
   * for a year (a new logo has a new `v`); anything else is revalidated every time.
   */
  @Get('logo/:tenantId')
  async logo(
    @Param('tenantId') tenantId: string,
    @Query('v') v: string | undefined,
    @Res() res: Response,
  ) {
    const img = await this.branding.logoImage(String(tenantId).slice(0, 64));
    res
      .set('Content-Type', img.type)
      .set('X-Content-Type-Options', 'nosniff')
      // SVG logos are checked for scripts on save; this keeps an opened SVG inert anyway.
      .set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      .set('Cross-Origin-Resource-Policy', 'cross-origin')
      .set('ETag', `"${img.version}"`)
      .set(
        'Cache-Control',
        v === img.version ? 'public, max-age=31536000, immutable' : 'public, no-cache',
      )
      .end(img.bytes);
  }

  /** Sign-in page: logo, name and colors once the workspace is typed. */
  @Get('public/:slug')
  publicFor(@Param('slug') slug: string) {
    return this.branding.publicFor(parse(TenantSlugSchema, slug));
  }
}
