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
import type { Request, Response } from 'express';
import { SocialExchangeRequestSchema } from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { AuthGuard, Ctx } from './auth.guard.js';
import { meta } from './auth.controller.js';
import { SampledgeAccounts } from './sampledge-accounts.service.js';
import { SocialService } from './social.service.js';

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const origin = (req: Request) => `${req.protocol}://${req.get('host')}`;

/** Social sign-in through the platform's OIDC server (docs/social-login.md). No account needed. */
@Controller('v1/auth/social')
export class SocialAuthController {
  constructor(
    private readonly social: SocialService,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** The "Continue with …" buttons the sign-in screens show right now. */
  @Get('providers')
  providers() {
    return this.social.publicProviders();
  }

  /** Redirects the browser to the OIDC server, straight to the chosen provider. */
  @Get('start')
  async start(@Query() q: Record<string, unknown>, @Req() req: Request, @Res() res: Response) {
    await this.rateLimit.consume('login_ip', req.ip ?? 'unknown');
    const url = await this.social.start(
      {
        provider: str(q.provider),
        intent: str(q.intent),
        returnTo: str(q.returnTo),
        deviceId: str(q.deviceId),
        deviceName: str(q.deviceName),
        platform: str(q.platform),
        codeChallenge: str(q.codeChallenge),
      },
      origin(req),
    );
    res.redirect(302, url);
  }

  @Get('callback')
  async callback(@Query() q: Record<string, unknown>, @Req() req: Request, @Res() res: Response) {
    const to = await this.social.callback(
      {
        code: str(q.code),
        state: str(q.state),
        error: str(q.error),
        error_description: str(q.error_description),
      },
      meta(req),
    );
    res.redirect(302, to);
  }

  @Post('exchange')
  @HttpCode(200)
  async exchange(@Body() body: unknown, @Req() req: Request) {
    await this.rateLimit.consume('login_ip', req.ip ?? 'unknown');
    const x = parse(SocialExchangeRequestSchema, body);
    return this.social.exchange(x.code, x.codeVerifier);
  }

  @Post('choose')
  @HttpCode(200)
  async choose(@Body() body: unknown, @Req() req: Request) {
    await this.rateLimit.consume('login_ip', req.ip ?? 'unknown');
    return this.social.choose(body, meta(req));
  }

  @Post('email-code')
  @HttpCode(200)
  emailCode(@Body() body: unknown, @Req() req: Request) {
    return this.social.sendEmailCode(body, meta(req));
  }

  @Post('register')
  register(@Body() body: unknown, @Req() req: Request) {
    return this.social.register(body, meta(req));
  }

  @Get('logout-url')
  logoutUrl() {
    return this.social.logoutUrl();
  }
}

/** One Sampledge account for every Samp app (docs/sampledge-account.md). */
@Controller('v1/auth/sampledge')
export class SampledgeAuthController {
  constructor(
    private readonly social: SocialService,
    private readonly sampledge: SampledgeAccounts,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** Starts at once. The person comes back to the web page /sampledge with a one-time code. */
  @Get('start')
  async start(@Query() q: Record<string, unknown>, @Req() req: Request, @Res() res: Response) {
    await this.rateLimit.consume('login_ip', req.ip ?? 'unknown');
    const url = await this.social.startSampledge(
      {
        device: { deviceId: str(q.deviceId), name: str(q.deviceName) },
        codeChallenge: str(q.codeChallenge),
        provider: str(q.provider),
        loginHint: str(q.login_hint)?.slice(0, 254),
      },
      origin(req),
    );
    res.redirect(302, url);
  }

  @Post('choose')
  @HttpCode(200)
  async choose(@Body() body: unknown, @Req() req: Request) {
    await this.rateLimit.consume('login_ip', req.ip ?? 'unknown');
    return this.sampledge.choose(body, meta(req));
  }

  @Post('confirm')
  @HttpCode(200)
  async confirm(@Body() body: unknown, @Req() req: Request) {
    await this.rateLimit.consume('login_ip', req.ip ?? 'unknown');
    return this.sampledge.confirm(body, meta(req));
  }

  @Post('invitation')
  @HttpCode(200)
  async invitation(@Body() body: unknown, @Req() req: Request) {
    await this.rateLimit.consume('invitation_ip', req.ip ?? 'unknown');
    return this.social.startInvitation(body, origin(req));
  }

  /** Called by the identity server itself, with a signed message and no session. */
  @Post('backchannel-logout')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async backchannel(@Body() body: { logout_token?: unknown } | undefined) {
    await this.sampledge.backchannel(body?.logout_token);
  }
}

/** Settings → Sign-in methods: linked social accounts, password, recent activity. */
@Controller('v1/me/identities')
@UseGuards(AuthGuard)
export class MyIdentitiesController {
  constructor(
    private readonly social: SocialService,
    private readonly sampledge: SampledgeAccounts,
  ) {}

  /** After "no access": signed in the old way, connect the waiting Sampledge account. */
  @Post('sampledge/claim')
  @HttpCode(200)
  claimSampledge(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.sampledge.claim(ctx, body, meta(req));
  }

  /** Asked just before signing out: the identity server's own log-out page, if they came from it. */
  @Get('sampledge/logout-url')
  sampledgeLogout(@Ctx() ctx: TenantContext) {
    return this.sampledge.logoutUrl(ctx);
  }

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.social.mine(ctx);
  }

  /** Returns the URL to open; the OIDC server sends the person back to `returnTo`. */
  @Post('link')
  @HttpCode(200)
  link(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.social.linkStart(ctx, body, origin(req));
  }

  /** After "I already have an account": sign in, then link the pending social sign-in. */
  @Post('claim')
  @HttpCode(200)
  claim(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.social.claim(ctx, body, meta(req));
  }

  @Put('primary')
  primary(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.setPrimary(ctx, body);
  }

  @Delete(':id')
  unlink(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.social.unlink(ctx, id, meta(req));
  }
}

/** Console → Social sign-in: what the OIDC server offers, health, hide and order. */
@Controller('v1/platform/social')
@UseGuards(AuthGuard)
export class PlatformSocialController {
  constructor(private readonly social: SocialService) {}

  @Get()
  overview(@Ctx() ctx: TenantContext, @Query('fresh') fresh?: string) {
    return this.social.overview(ctx, fresh === '1');
  }

  /** Sign-in log: ?provider=&result=&q=<name or email>&before=<ISO>&limit= */
  @Get('events')
  events(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.social.platformEvents(ctx, q);
  }

  /** Linked accounts: ?provider=&q=<name or email>&skip=&limit= */
  @Get('identities')
  identities(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.social.platformIdentities(ctx, q);
  }

  @Put('overrides')
  overrides(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.social.setOverrides(ctx, body, req.ip ?? null);
  }
}
