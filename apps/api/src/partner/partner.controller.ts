import {
  Body,
  Controller,
  createParamDecorator,
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Param,
  Patch,
  Post,
  Query,
  Put,
  Req,
  Res,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import type { Redis } from 'ioredis';
import {
  CreateLaunchRequestSchema,
  LaunchExchangeRequestSchema,
  isPartnerAppKey,
  moduleDef,
  partnerApps,
  type LaunchTicket,
  type PartnerMe,
  type PartnerOpenIdentity,
  type PartnerProduct,
  type PartnerSafetyStatus,
  type WorkplaceActivity,
  type Session,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { AuthService } from '../auth/auth.service.js';
import { meta } from '../auth/auth.controller.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { AuditService } from '../audit/audit.service.js';
import { WorkplaceService } from './workplace.service.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import {
  ModuleCaller,
  ModuleKeyGuard,
  type ModulePrincipal,
} from '../integrations/module-keys.service.js';
import { WorkStore } from '../integrations/collections.js';
import { CompanyDoublesService } from './company-doubles.service.js';
import { PartnerService, type PartnerPrincipal } from './partner.service.js';
import { PlanExpiryService } from '../plan-expiry/plan-expiry.service.js';
import { AppLayoutsService } from './app-layouts.service.js';
import { SampAppsService } from './samp-apps.service.js';
import { PartnerSafetyService } from './partner-safety.service.js';
import { PartnerSupportService } from './partner-support.service.js';
import { PanelNetworkService } from '../panel-network/panel-network.service.js';

type PartnerRequest = Request & { partnerPrincipal?: PartnerPrincipal };
const ip = (req: Request) => req.ip ?? null;
const LAUNCH_TTL_S = 60;
/** "SampCrew", "SampForce"... for the device list; any other module by its id. */
/** The name people know the app by; modules that are not chat apps (Talk2Tax…) have only a catalogue name. */
const moduleName = (module: string) =>
  partnerApps().find((a) => a.key === module)?.name ?? moduleDef(module).name;

@Injectable()
export class PartnerKeyGuard implements CanActivate {
  constructor(private readonly partners: PartnerService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<PartnerRequest>();
    req.partnerPrincipal = await this.partners.authenticate(req.headers.authorization);
    return true;
  }
}

const PartnerCaller = createParamDecorator((_d: unknown, context: ExecutionContext) => {
  const req = context.switchToHttp().getRequest<PartnerRequest>();
  if (!req.partnerPrincipal) throw new AppError('UNAUTHENTICATED', 'Not authenticated');
  return req.partnerPrincipal;
});

/** The partner provisioning API (docs/sampforce-partner.md). Partner key only. */
@Controller('v1/partner')
@UseGuards(PartnerKeyGuard)
export class PartnerApiController {
  constructor(
    private readonly partners: PartnerService,
    private readonly support: PartnerSupportService,
    private readonly safety: PartnerSafetyService,
    private readonly planExpiry: PlanExpiryService,
    private readonly rateLimit: RateLimitService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private limit(p: PartnerPrincipal) {
    return this.rateLimit.consume('module_api', `partner:${p.partnerId}`);
  }

  @Get('me')
  async me(@PartnerCaller() p: PartnerPrincipal): Promise<PartnerMe> {
    // The web app's address: the partner allows it to be framed (its own Content Security Policy).
    const webUrl = (this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '') || null;
    return { ...(await this.partners.me(p)), webUrl };
  }

  /** The app names the web addresses it shows SampConnect in (docs/connecting-apps.md). */
  @Put('me/origins')
  async origins(@PartnerCaller() p: PartnerPrincipal, @Body() body: unknown) {
    await this.limit(p);
    return { origins: await this.partners.addOwnOrigins(p, body) };
  }

  /** One-click opening from My Applications (docs/applications.md): where this app takes the code. */
  @Put('me/open')
  async open(@PartnerCaller() p: PartnerPrincipal, @Body() body: unknown) {
    await this.limit(p);
    return this.partners.setOpenUrl(p, body);
  }

  @Post('open/exchange')
  @HttpCode(200)
  async exchangeOpen(
    @PartnerCaller() p: PartnerPrincipal,
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PartnerOpenIdentity> {
    await this.limit(p);
    res.setHeader('Cache-Control', 'no-store');
    return this.partners.exchangeOpen(p, body, ip(req));
  }

  @Put('orgs/:externalOrgId')
  async upsertOrg(
    @PartnerCaller() p: PartnerPrincipal,
    @Param('externalOrgId') id: string,
    @Body() body: unknown,
  ) {
    await this.limit(p);
    return this.partners.upsertOrg(p, id, body);
  }

  /** SampForce's plan dates for one organization (docs/plan-expiry.md → SampForce organizations). */
  @Put('orgs/:externalOrgId/plan')
  async setPlan(
    @PartnerCaller() p: PartnerPrincipal,
    @Param('externalOrgId') id: string,
    @Body() body: unknown,
  ) {
    await this.limit(p);
    return this.planExpiry.setPartnerPlan(p.partnerId, id, body);
  }

  @Get('orgs/:externalOrgId')
  getOrg(@PartnerCaller() p: PartnerPrincipal, @Param('externalOrgId') id: string) {
    return this.partners.getOrg(p, id);
  }

  @Put('orgs/:externalOrgId/people')
  async upsertPeople(
    @PartnerCaller() p: PartnerPrincipal,
    @Param('externalOrgId') id: string,
    @Body() body: unknown,
  ) {
    await this.limit(p);
    return this.partners.upsertPeople(p, id, body);
  }

  @Post('orgs/:externalOrgId/people/:externalUserId/sign-out')
  @HttpCode(200)
  async signOut(
    @PartnerCaller() p: PartnerPrincipal,
    @Param('externalOrgId') id: string,
    @Param('externalUserId') person: string,
  ) {
    await this.limit(p);
    return this.partners.signOutPerson(p, id, person);
  }

  /** The conversation for one support question (docs/sampcrew-partner.md → Support conversations). */
  @Put('orgs/:externalOrgId/support-conversations/:ref')
  async supportConversation(
    @PartnerCaller() p: PartnerPrincipal,
    @Param('externalOrgId') id: string,
    @Param('ref') ref: string,
    @Body() body: unknown,
  ) {
    await this.limit(p);
    return this.support.upsertConversation(p, id, ref, body);
  }

  @Post('orgs/:externalOrgId/support-conversations/:ref/messages')
  @HttpCode(200)
  async supportMessage(
    @PartnerCaller() p: PartnerPrincipal,
    @Param('externalOrgId') id: string,
    @Param('ref') ref: string,
    @Body() body: unknown,
  ) {
    await this.limit(p);
    return this.support.postMessage(p, id, ref, body);
  }

  /**
   * Workplace activity for one person (docs/sampcrew-partner.md → Workplace mode): unread chats, ringing calls and
   * meetings from verified colleagues only. `preview=1` adds the last message's text.
   */
  @Get('orgs/:externalOrgId/people/:externalUserId/workplace-activity')
  async workplaceActivity(
    @PartnerCaller() p: PartnerPrincipal,
    @Param('externalOrgId') id: string,
    @Param('externalUserId') person: string,
    @Query('preview') preview?: string,
  ): Promise<WorkplaceActivity> {
    await this.limit(p);
    return this.partners.workplaceActivity(p, id, person, preview === '1');
  }

  /** Whether platform safety lets one person in now (docs/safety.md → Connected apps). */
  @Get('orgs/:externalOrgId/people/:externalUserId/safety')
  async personSafety(
    @PartnerCaller() p: PartnerPrincipal,
    @Param('externalOrgId') id: string,
    @Param('externalUserId') person: string,
  ): Promise<PartnerSafetyStatus> {
    await this.limit(p);
    return this.safety.person(await this.partners.tenantOf(p, id, false), p.product, person);
  }

  /** Everyone of one organization who is suspended or banned now. */
  @Get('orgs/:externalOrgId/safety')
  async orgSafety(
    @PartnerCaller() p: PartnerPrincipal,
    @Param('externalOrgId') id: string,
  ): Promise<{ locked: PartnerSafetyStatus[] }> {
    await this.limit(p);
    return {
      locked: await this.safety.locked(await this.partners.tenantOf(p, id, false), p.product),
    };
  }
}

/** SampConnect Console: partner keys and the addresses allowed to show SampConnect. */
@Controller('v1/platform/partners')
@UseGuards(AuthGuard)
export class PartnerConsoleController {
  constructor(
    private readonly partners: PartnerService,
    private readonly safety: PartnerSafetyService,
    private readonly doubles: CompanyDoublesService,
  ) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.partners.list(ctx);
  }

  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.partners.create(ctx, body, ip(req));
  }

  @Patch(':id')
  update(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.partners.update(ctx, id, body, ip(req));
  }

  @Post(':id/key')
  @HttpCode(200)
  renew(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.partners.renew(ctx, id, ip(req));
  }

  /** Where the app hears about suspended and reinstated people (docs/safety.md → Connected apps). */
  @Put(':id/safety-notice')
  safetyNotice(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.safety.save(ctx, id, body, ip(req));
  }

  @Post(':id/safety-notice/secret')
  safetySecret(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.safety.renewSecret(ctx, id, ip(req));
  }

  @Post(':id/safety-notice/test')
  @HttpCode(200)
  safetyTest(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.safety.test(ctx, id);
  }

  @Delete(':id/key')
  revoke(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.partners.revoke(ctx, id, ip(req));
  }

  @Get(':id/orgs')
  orgs(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.partners.listOrgs(ctx, id);
  }

  /** New clients that may be a company another Samp app already has here (docs/company-chat.md). */
  @Get('company-matches')
  companyMatches(@Ctx() ctx: TenantContext) {
    return this.partners.companyMatches(ctx);
  }

  @Post('company-matches/:requestId')
  @HttpCode(200)
  decideCompany(
    @Ctx() ctx: TenantContext,
    @Param('requestId') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.partners.decideCompany(ctx, id, body, ip(req));
  }

  /** Companies that are here twice, and putting them together (docs/company-chat.md → Here twice). */
  @Get('company-doubles')
  companyDoubles(@Ctx() ctx: TenantContext) {
    return this.doubles.list(ctx);
  }

  @Post('company-doubles')
  @HttpCode(200)
  decideDouble(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.doubles.decide(ctx, body, ip(req));
  }

  /** Link an organization that already used SampConnect to this partner (nothing in it changes). */
  @Post(':id/orgs')
  adopt(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.partners.adoptOrg(ctx, id, body, ip(req));
  }
}

/** SampConnect Console: the Samp apps, with their name, logo, colour and sound (docs/app-chats.md → Adding an app). */
@Controller('v1/platform/samp-apps')
@UseGuards(AuthGuard)
export class SampAppsConsoleController {
  constructor(private readonly apps: SampAppsService) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.apps.list(ctx);
  }

  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.apps.create(ctx, body, ip(req));
  }

  @Patch(':key')
  update(
    @Ctx() ctx: TenantContext,
    @Param('key') key: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.apps.update(ctx, key, body, ip(req));
  }

  @Delete(':key')
  remove(@Ctx() ctx: TenantContext, @Param('key') key: string, @Req() req: Request) {
    return this.apps.remove(ctx, key, ip(req));
  }
}

/** The apps this person's company can chat in, for the switch, the list and notifications. */
@Controller('v1/me/samp-apps')
@UseGuards(AuthGuard)
export class SampAppsController {
  constructor(private readonly apps: SampAppsService) {}
  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.apps.forTenant(ctx.tenantId);
  }
}

/** Public: an app's uploaded logo. With the current `v` it is kept for a year (a new logo has a new `v`). */
@Controller('v1/public/samp-apps')
export class SampAppLogoController {
  constructor(private readonly apps: SampAppsService) {}
  @Get(':key/logo')
  async logo(@Param('key') key: string, @Query('v') v: string | undefined, @Res() res: Response) {
    if (!isPartnerAppKey(key)) throw notFound('Logo');
    const img = await this.apps.logo(key);
    res
      .set('Content-Type', img.type)
      .set('X-Content-Type-Options', 'nosniff')
      .set('Content-Security-Policy', "default-src 'none'; sandbox")
      .set('Cross-Origin-Resource-Policy', 'cross-origin')
      .set(
        'Cache-Control',
        v === img.version ? 'public, max-age=31536000, immutable' : 'public, no-cache',
      )
      .end(img.bytes);
  }
}

/** Public: the addresses that may frame the web app (read by the web server, cached a minute). */
@Controller('v1/public/embed-origins')
export class EmbedOriginsController {
  constructor(
    private readonly partners: PartnerService,
    private readonly panels: PanelNetworkService,
  ) {}
  @Get()
  async get() {
    return { origins: [...(await this.partners.embedOrigins()), ...(await this.panels.origins())] };
  }
}

/** Your SampForce circle: who SampConnect notifies you about inside SampForce. */
@Controller('v1/me/partner-circle')
@UseGuards(AuthGuard)
export class PartnerCircleController {
  constructor(private readonly partners: PartnerService) {}
  @Get()
  get(@Ctx() ctx: TenantContext) {
    return this.partners.circle(ctx);
  }
}

interface PendingLaunch {
  tenantId: string;
  userId: string;
  deviceName: string;
  module: string;
  /** A workplace session (docs/sampcrew-partner.md → Workplace mode). */
  context?: 'workplace' | 'panel';
  /** Shown inside this Samp app (docs/app-chats.md). */
  viaApp?: PartnerProduct;
}

/**
 * Signed hand-off from a module to the SampConnect app (docs/sampforce-partner.md → Launch): the
 * module's server asks for a one-minute, one-use code for one of its linked people; the browser opens
 * `{web}/launch#code=…` and the page swaps the code for a normal device session. No password, token
 * or permanent credential ever travels in an address.
 */
@Controller()
export class LaunchController {
  constructor(
    private readonly store: WorkStore,
    private readonly db: TenantDb,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly workplace: WorkplaceService,
    private readonly partners: PartnerService,
    private readonly conversations: ConversationsService,
    private readonly sampApps: SampAppsService,
    private readonly layouts: AppLayoutsService,
  ) {}

  @Post('v1/integration/launch')
  @UseGuards(ModuleKeyGuard)
  async create(@ModuleCaller() p: ModulePrincipal, @Body() body: unknown): Promise<LaunchTicket> {
    await this.rateLimit.consume('module_api', `${p.tenantId}:${p.module}`);
    const req = parse(CreateLaunchRequestSchema, body);
    const link = await this.store
      .for(p.tenantId)
      .identity_links.findOne({ module: p.module, externalUserId: req.user.externalUserId });
    // An app reaches its own people only while it has them, and the company, active (docs/company-chat.md).
    if (
      !link ||
      link.partnerStatus === 'inactive' ||
      !(await this.partners.mayLaunch(p.tenantId, p.module))
    )
      throw notFound('Connect user for this person');
    const user = await this.db
      .for(p.tenantId)
      .users.findOne({ _id: link.userId, status: 'active' });
    if (!user) throw notFound('Connect user for this person');
    // Full SampConnect only when the partner leaves it on (both for the organization and the person).
    const mode = req.mode ?? 'full';
    if (
      mode === 'full' &&
      (!(await this.workplace.fullAllowed(p.tenantId, p.module, req.user.externalUserId)) ||
        // Switched off for this app in the SampConnect Console (docs/app-layout.md).
        !(await this.layouts.resolve(p.module, p.tenantId)).open)
    )
      throw new AppError(
        'FORBIDDEN',
        'Full SampConnect is switched off for you here. Your workplace chat still opens.',
      );
    // A chat button on a person in the partner's app: their direct chat (made if needed) opens.
    let conversationId = req.conversationId;
    if (!conversationId && req.withUser) {
      conversationId =
        (await this.partners.directChatId(
          p.module,
          p.tenantId,
          user._id,
          req.withUser.externalUserId,
        )) ?? undefined;
      if (!conversationId) throw notFound('Connect user for that person');
    }
    if (req.conversationId) {
      const member = await this.db
        .for(p.tenantId)
        .conversation_members.findOne({ conversationId: req.conversationId, userId: user._id });
      if (!member) throw notFound('Conversation');
    }
    const viaApp =
      req.view === 'embed' || mode !== 'full'
        ? (await this.sampApps.exists(p.module))
          ? p.module
          : undefined
        : undefined;
    // The app can't open a chat that belongs to another app (docs/app-chats.md).
    if (req.conversationId && viaApp) {
      const c = await this.db.for(p.tenantId).conversations.findOne({ _id: req.conversationId });
      if (!c || (await this.conversations.hiddenHere({ tenantId: p.tenantId, viaApp }, c)))
        throw notFound('Conversation');
    }
    const code = randomBytes(32).toString('base64url');
    const pending: PendingLaunch = {
      tenantId: p.tenantId,
      userId: user._id,
      module: p.module,
      deviceName:
        req.deviceName ??
        (req.view === 'embed' ? `${moduleName(p.module)} (inside the app)` : moduleName(p.module)),
      ...(mode === 'workplace' || mode === 'communication'
        ? { context: 'workplace' as const }
        : {}),
      ...(viaApp ? { viaApp } : {}),
    };
    await this.redis.set(`launch:x:${code}`, JSON.stringify(pending), 'EX', LAUNCH_TTL_S);
    const web = (this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '');
    const hash = new URLSearchParams({
      code,
      u: user._id,
      ...(conversationId ? { c: conversationId } : {}),
      ...(req.section ? { s: req.section } : {}),
      ...(req.view === 'embed' ? { embed: '1' } : {}),
      ...(req.mode ? { mode } : {}),
      ...(viaApp ? { app: viaApp } : {}),
      // The tab shows what the Console chose for this app (docs/app-layout.md).
      ...(mode === 'full' && !viaApp ? { from: p.module } : {}),
    });
    return {
      code,
      expiresAt: new Date(Date.now() + LAUNCH_TTL_S * 1000).toISOString(),
      userId: user._id,
      url: `${web}/launch#${hash.toString()}`,
    };
  }

  /** The launch page swaps the code for a session (once). */
  @Post('v1/auth/launch/exchange')
  @HttpCode(200)
  async exchange(@Body() body: unknown, @Req() req: Request): Promise<Session> {
    await this.rateLimit.consume('login_ip', req.ip ?? 'unknown');
    const x = parse(LaunchExchangeRequestSchema, body);
    const raw = await this.redis.getdel(`launch:x:${x.code}`);
    if (!raw)
      throw new AppError(
        'UNAUTHENTICATED',
        'This link expired. Open SampConnect again from the app you came from.',
      );
    const p = JSON.parse(raw) as PendingLaunch;
    const session = await this.auth.finishLogin(
      p.tenantId,
      p.userId,
      { deviceId: x.device.deviceId, name: p.deviceName, platform: x.device.platform },
      meta(req),
      'launch',
      {
        ...(p.context ? { context: p.context } : {}),
        ...(p.viaApp ? { viaApp: p.viaApp } : {}),
      },
    );
    await this.audit.record({
      tenantId: p.tenantId,
      actorId: p.userId,
      action: 'integration.launch',
      target: { type: 'integration', id: p.module },
    });
    return session;
  }
}
