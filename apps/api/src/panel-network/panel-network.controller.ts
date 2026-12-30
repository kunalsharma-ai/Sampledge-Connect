import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Injectable,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { PanelAlertsService } from './panel-alerts.service.js';
import { PanelNetworkService } from './panel-network.service.js';

@Injectable()
export class MadpKeyGuard implements CanActivate {
  constructor(private readonly svc: PanelNetworkService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    await this.svc.assertMadp(context.switchToHttp().getRequest<Request>().headers.authorization);
    return true;
  }
}

/** The MADP admin who did it, for the audit log. MADP checks who they are and what they may do. */
export const actor = (h: string | undefined) => `madp:${(h ?? 'system').slice(0, 80)}`;

/** Everything MADP runs Connect with (docs/panel-network.md). MADP's key only. */
@Controller('v1/panel-network/admin')
@UseGuards(MadpKeyGuard)
export class PanelNetworkAdminController {
  constructor(private readonly svc: PanelNetworkService) {}

  @Get('settings')
  settings() {
    return this.svc.settings();
  }
  @Patch('settings')
  update(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.updateSettings(body, actor(by));
  }
  @Get('text-guard')
  textGuard() {
    return this.svc.textGuardReport();
  }
  @Get('counts')
  counts() {
    return this.svc.counts();
  }
  @Get('panels')
  panels() {
    return this.svc.panels();
  }
  @Put('panels/:panel')
  panel(
    @Param('panel') panel: string,
    @Body() body: unknown,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.svc.upsertPanel(panel, body, actor(by));
  }
  @Post('panels/:panel/key')
  @HttpCode(200)
  key(@Param('panel') panel: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.renewPanelKey(panel, actor(by));
  }
  @Post('people')
  @HttpCode(200)
  people(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.provision(body, actor(by));
  }
  @Get('knocks')
  knocks() {
    return this.svc.knocks();
  }
  @Post('knocks/answers')
  @HttpCode(200)
  answerKnocks(@Body() body: unknown) {
    return this.svc.answerKnocks(body);
  }
  /** Who joined and still waits for the answers of their panel's basic profile. */
  @Get('basics/wanted')
  basicsWanted() {
    return this.svc.basicsWanted();
  }
  @Post('basics')
  @HttpCode(200)
  basics(@Body() body: unknown) {
    return this.svc.takeBasics(body);
  }
  @Get('country-checks')
  countryChecks(@Query() query: unknown) {
    return this.svc.countryChecks(query);
  }
  @Post('people/:personId/suspend')
  @HttpCode(200)
  suspend(
    @Param('personId') id: string,
    @Body() body: unknown,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.svc.suspend(id, body, actor(by));
  }
  @Post('people/:personId/restore')
  @HttpCode(200)
  restore(@Param('personId') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.restore(id, actor(by));
  }
}

/** A panel's server opens Connect for its signed-in member. The panel's own key. */
@Controller('v1/panel-network/launch')
export class PanelLaunchController {
  constructor(private readonly svc: PanelNetworkService) {}
  @Post()
  @HttpCode(200)
  async launch(@Headers('authorization') key: string | undefined, @Body() body: unknown) {
    return this.svc.launch(await this.svc.panelOf(key), body);
  }
}

/** What a panel's dashboard tells its signed-in member: the bell, the pop-ups and the browser's notifications. */
@Controller('v1/panel-network')
export class PanelNewsController {
  constructor(
    private readonly svc: PanelNetworkService,
    private readonly alerts: PanelAlertsService,
  ) {}
  @Post('news')
  @HttpCode(200)
  async news(@Headers('authorization') key: string | undefined, @Body() body: unknown) {
    return this.alerts.news(await this.svc.panelOf(key), body);
  }
  @Post('push')
  @HttpCode(200)
  async push(@Headers('authorization') key: string | undefined, @Body() body: unknown) {
    return this.alerts.push(await this.svc.panelOf(key), body);
  }
}

/** The member's own side: what is open for them, joining and leaving. */
@Controller('v1/panel-network/me')
@UseGuards(AuthGuard)
export class MyConnectController {
  constructor(private readonly svc: PanelNetworkService) {}
  @Get()
  me(@Ctx() ctx: TenantContext, @Req() req: Request) {
    void this.svc.cameFrom(ctx.userId, req.ip).catch(() => undefined);
    return this.svc.me(ctx);
  }
  @Post('join')
  @HttpCode(200)
  join(@Ctx() ctx: TenantContext) {
    return this.svc.join(ctx);
  }
  @Post('leave')
  @HttpCode(200)
  leave(@Ctx() ctx: TenantContext) {
    return this.svc.leave(ctx);
  }
  @Post('terms')
  @HttpCode(200)
  terms(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.acceptTerms(ctx, body);
  }
  @Post('delete')
  @HttpCode(200)
  remove(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.deleteMine(ctx, body);
  }
}
