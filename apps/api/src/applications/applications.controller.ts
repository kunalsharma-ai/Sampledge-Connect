import {
  Body,
  Controller,
  Delete,
  Get,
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
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AppError, toApiError } from '../common/errors.js';
import { ApplicationsService } from './applications.service.js';
import { HANDOFF_COOKIE, HANDOFF_COOKIE_TTL_S, OAuthError, OidcService } from './oidc.service.js';

const ip = (req: Request) => req.ip ?? null;

/** Work → My Applications: what I may open (docs/applications.md). */
@Controller('v1/apps')
@UseGuards(AuthGuard)
export class MyApplicationsController {
  constructor(private readonly apps: ApplicationsService) {}

  @Get()
  mine(@Ctx() ctx: TenantContext) {
    return this.apps.mine(ctx);
  }

  @Put('prefs')
  prefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.apps.savePrefs(ctx, body);
  }

  @Post('sign-out')
  signOutAll(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.apps.signOut(ctx, null, ip(req));
  }

  @Post(':id/launch')
  launch(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.apps.launch(ctx, id, body, ip(req));
  }

  @Post(':id/sign-out')
  signOut(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.apps.signOut(ctx, id, ip(req));
  }
}

/** Settings → My Applications (owner, or super admins with “Integrations & connected apps”). */
@Controller('v1/admin/apps')
@UseGuards(AuthGuard)
export class ApplicationsAdminController {
  constructor(private readonly apps: ApplicationsService) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.apps.adminList(ctx);
  }

  /** The details an app needs, as a PDF to hand to its team (docs/applications.md). */
  @Get('guides/:key/checklist')
  async checklist(@Ctx() ctx: TenantContext, @Param('key') key: string, @Res() res: Response) {
    const f = await this.apps.checklist(ctx, key);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${f.fileName}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.setHeader('Cache-Control', 'no-store');
    res.end(f.body);
  }

  @Get('activity')
  activity(
    @Ctx() ctx: TenantContext,
    @Query('appId') appId?: string,
    @Query('userId') userId?: string,
    @Query('kind') kind?: string,
  ) {
    return this.apps.activity(ctx, { appId, userId, kind });
  }

  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.apps.create(ctx, body);
  }

  @Post('categories')
  createCategory(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.apps.createCategory(ctx, body);
  }

  @Patch('categories/:id')
  updateCategory(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.apps.updateCategory(ctx, id, body);
  }

  @Delete('categories/:id')
  removeCategory(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.apps.removeCategory(ctx, id);
  }

  @Put(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.apps.update(ctx, id, body);
  }

  @Put(':id/access')
  access(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.apps.saveAccess(ctx, id, body);
  }

  @Post(':id/test')
  test(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.apps.test(ctx, id);
  }

  @Post(':id/oidc/secret')
  secret(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.apps.newSecret(ctx, id);
  }

  @Post(':id/disconnect')
  disconnect(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.apps.disconnect(ctx, id);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.apps.remove(ctx, id);
  }
}

/** The /oidc/continue page: what it is signing in to, and the person's approval. */
@Controller('v1/oidc/requests')
@UseGuards(AuthGuard)
export class OidcRequestsController {
  constructor(private readonly oidc: OidcService) {}

  @Get(':rid')
  info(@Ctx() ctx: TenantContext, @Param('rid') rid: string) {
    return this.oidc.requestInfo(ctx, rid);
  }

  @Post(':rid/approve')
  approve(@Ctx() ctx: TenantContext, @Param('rid') rid: string, @Req() req: Request) {
    return this.oidc.approve(ctx, rid, ip(req));
  }

  @Post(':rid/cancel')
  cancel(@Ctx() ctx: TenantContext, @Param('rid') rid: string) {
    return this.oidc.cancel(ctx, rid);
  }
}

const noStore = (res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
};

function cookieOf(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name)
      return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

/**
 * SampConnect's OpenID Connect endpoints at /api/oidc (docs/applications.md → For app teams).
 * Answers are written directly in OAuth's own formats, not SampConnect's error envelope.
 */
@Controller('oidc')
export class OidcController {
  constructor(private readonly oidc: OidcService) {}

  private send(res: Response, fn: () => Promise<unknown>, status = 200) {
    noStore(res);
    fn().then(
      (body) => (body === undefined ? res.status(200).end() : res.status(status).json(body)),
      (e: unknown) => {
        if (e instanceof OAuthError) {
          if (e.status === 401) res.setHeader('WWW-Authenticate', `Bearer error="${e.error}"`);
          res.status(e.status).json({ error: e.error, error_description: e.description });
        } else if (e instanceof AppError) res.status(e.status).json({ error: toApiError(e) });
        else
          res
            .status(500)
            .json({ error: 'server_error', error_description: 'Something went wrong.' });
      },
    );
  }

  @Get('.well-known/openid-configuration')
  discovery(@Res() res: Response) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(this.oidc.discovery());
  }

  @Get('jwks')
  async jwks(@Res() res: Response) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(await this.oidc.jwks());
  }

  @Get('authorize')
  async authorize(@Query() q: Record<string, string | undefined>, @Res() res: Response) {
    noStore(res);
    res.redirect(302, await this.oidc.authorize(flat(q)));
  }

  @Post('token')
  token(@Req() req: Request, @Res() res: Response) {
    this.send(res, () => this.oidc.token(req.headers.authorization, flat(req.body), ip(req)));
  }

  @Get('userinfo')
  userinfoGet(@Req() req: Request, @Res() res: Response) {
    this.send(res, () => this.oidc.userinfo(req.headers.authorization));
  }

  @Post('userinfo')
  userinfoPost(@Req() req: Request, @Res() res: Response) {
    this.send(res, () => this.oidc.userinfo(req.headers.authorization));
  }

  @Post('revoke')
  revoke(@Req() req: Request, @Res() res: Response) {
    this.send(res, () => this.oidc.revoke(req.headers.authorization, flat(req.body), ip(req)));
  }

  @Get('logout')
  async logout(
    @Query() q: Record<string, string | undefined>,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    noStore(res);
    res.redirect(302, await this.oidc.logout(flat(q), ip(req)));
  }

  /** Phone hand-off: one-time code → httpOnly cookie read only by these endpoints. */
  @Post('handoff')
  handoff(@Req() req: Request, @Res() res: Response) {
    this.send(res, async () => {
      const r = await this.oidc.redeemHandoff(String((req.body as { h?: unknown })?.h ?? ''));
      res.cookie(HANDOFF_COOKIE, r.cookie, {
        httpOnly: true,
        secure: req.secure || this.oidc.issuer().startsWith('https:'),
        sameSite: 'lax',
        path: '/api/oidc',
        maxAge: HANDOFF_COOKIE_TTL_S * 1000,
      });
      return { redirect: r.redirect };
    });
  }

  /** Signed launch: the launch page swaps its one-minute ticket for the token it POSTs on. */
  @Post('launch')
  launch(@Req() req: Request, @Res() res: Response) {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'invalid_request', error_description: 'Send JSON.' });
      return;
    }
    this.send(res, () =>
      this.oidc.signedLaunch(String((req.body as { t?: unknown })?.t ?? ''), ip(req)),
    );
  }

  /** Signed launch: the app confirms a token once (form or JSON body: token=…). */
  @Post('launch/verify')
  verifyLaunch(@Req() req: Request, @Res() res: Response) {
    this.send(res, () => this.oidc.verifyLaunch(flat(req.body).token, ip(req)));
  }

  @Post('requests/:rid/approve')
  approveWithHandoff(@Param('rid') rid: string, @Req() req: Request, @Res() res: Response) {
    // JSON only: a cross-site form can't send it, and SameSite=Lax keeps the cookie off
    // cross-site POSTs anyway.
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'invalid_request', error_description: 'Send JSON.' });
      return;
    }
    this.send(res, async () => {
      const r = await this.oidc.approveWithHandoff(cookieOf(req, HANDOFF_COOKIE), rid, ip(req));
      res.clearCookie(HANDOFF_COOKIE, { path: '/api/oidc' });
      return r;
    });
  }
}

/** Repeated query/body keys are an error in OAuth; keep the first string only. */
function flat(o: unknown): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  if (!o || typeof o !== 'object') return out;
  for (const [k, v] of Object.entries(o as Record<string, unknown>))
    out[k] = typeof v === 'string' ? v : undefined;
  return out;
}
