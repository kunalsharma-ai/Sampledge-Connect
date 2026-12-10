import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
import type { CardInsights, MyCard, PublicCard, ScannedCard } from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { RateLimitService } from '../redis/redis.module.js';
import { ScanProfileService, type VisitMeta } from './scan-profile.service.js';

const header = (req: Request, name: string) => {
  const v = req.headers[name];
  return (Array.isArray(v) ? v[0] : v) ?? null;
};

export function visitMeta(req: Request): VisitMeta {
  return {
    ip: req.ip ?? null,
    userAgent: header(req, 'user-agent'),
    visitorId: header(req, 'x-visitor-id'),
    doNotTrack: header(req, 'dnt') === '1' || header(req, 'sec-gpc') === '1',
    // Only set by a proxy the operator runs (Cloudflare, or their own geo lookup).
    country: header(req, 'cf-ipcountry') ?? header(req, 'x-country-code'),
    acceptLanguage: header(req, 'accept-language'),
  };
}

/** Your own card: design, link, privacy and insights. Network and work sessions alike. */
@Controller('v1/me/scan-card')
@UseGuards(AuthGuard)
export class ScanCardController {
  constructor(private readonly scan: ScanProfileService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  mine(@Ctx() ctx: TenantContext): Promise<MyCard> {
    return this.scan.myCard(ctx);
  }

  @Patch()
  update(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<MyCard> {
    return this.scan.update(ctx, body);
  }

  /** New link and QR code; the old ones stop working. */
  @Post('link')
  @HttpCode(200)
  newLink(@Ctx() ctx: TenantContext): Promise<MyCard> {
    return this.scan.newLink(ctx);
  }

  @Post('shares')
  @HttpCode(204)
  share(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<void> {
    return this.scan.recordShare(ctx, body);
  }

  @Get('insights')
  @Header('Cache-Control', 'no-store')
  insights(@Ctx() ctx: TenantContext, @Query('range') range: unknown): Promise<CardInsights> {
    return this.scan.insights(ctx, range);
  }

  @Delete('insights')
  @HttpCode(204)
  clear(@Ctx() ctx: TenantContext): Promise<void> {
    return this.scan.clearInsights(ctx);
  }
}

/** Cards you scanned: history, saved (bookmarked) cards, revisit. Synced across devices. */
@Controller('v1/me/scanned')
@UseGuards(AuthGuard)
export class ScannedCardsController {
  constructor(private readonly scan: ScanProfileService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Ctx() ctx: TenantContext): Promise<{ items: ScannedCard[] }> {
    return this.scan.scanned(ctx);
  }

  @Put(':code')
  save(
    @Ctx() ctx: TenantContext,
    @Param('code') code: string,
    @Body() body: unknown,
  ): Promise<{ items: ScannedCard[] }> {
    return this.scan.setSaved(ctx, code, body);
  }

  @Delete(':code')
  @HttpCode(204)
  forget(@Ctx() ctx: TenantContext, @Param('code') code: string): Promise<void> {
    return this.scan.forget(ctx, code);
  }
}

/** Opening someone's card inside the app (scanner, pasted link, history). */
@Controller('v1/scan')
@UseGuards(AuthGuard)
export class ScanController {
  constructor(private readonly scan: ScanProfileService) {}

  @Get('cards/:code')
  @Header('Cache-Control', 'no-store')
  card(@Ctx() ctx: TenantContext, @Param('code') code: string): Promise<PublicCard> {
    return this.scan.viewCard(ctx, code.toLowerCase());
  }

  @Get('cards/:code/vcard')
  async vcard(@Ctx() ctx: TenantContext, @Param('code') code: string, @Res() res: Response) {
    const v = await this.scan.vcardSignedIn(ctx, code.toLowerCase());
    res.status(200).attachment(v.fileName);
    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.send(v.body);
  }
}

/** No session: the public card behind the QR code and its vCard. */
@Controller('v1/scan/public')
export class ScanPublicController {
  constructor(
    private readonly scan: ScanProfileService,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** `s`: q = came from the QR code, l = the link, m = page metadata (not counted). */
  @Get(':code')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  async card(
    @Param('code') code: string,
    @Query('s') s: string | undefined,
    @Req() req: Request,
  ): Promise<PublicCard> {
    await this.rateLimit.consume('guest_link', `scan:${req.ip ?? 'unknown'}`);
    const source = s === 'q' ? 'qr' : s === 'm' ? null : 'link';
    return this.scan.publicCard(code.toLowerCase(), source, visitMeta(req));
  }

  @Get(':code/vcard')
  async vcard(@Param('code') code: string, @Req() req: Request, @Res() res: Response) {
    await this.rateLimit.consume('guest_link', `scan:${req.ip ?? 'unknown'}`);
    const v = await this.scan.vcard(code.toLowerCase(), visitMeta(req));
    res.status(200).attachment(v.fileName);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.send(v.body);
  }
}
