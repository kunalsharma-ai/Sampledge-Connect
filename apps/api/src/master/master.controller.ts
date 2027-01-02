import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { notFound, parse } from '../common/errors.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { LISTS, manifest } from './manifest.js';
import { MasterCommands, commandOf } from './master-commands.service.js';
import { ControlsChange, MasterControls } from './master-controls.service.js';
import { EmailSave, EmailTest, MasterEmail } from './master-email.service.js';
import { IdentityFind, IdentityState, MasterIdentity } from './master-identity.service.js';
import { MasterLaunch } from './master-launch.service.js';
import { MasterOidc, OidcSave } from './master-oidc.service.js';
import { MasterPlans, PlansSave } from './master-plans.service.js';
import { MasterGuard, type MasterRequest } from './master.guard.js';
import { MasterService } from './master.service.js';
import { MasterTrial, TrialSave, TrialStart } from './master-trial.service.js';

const ListQuery = z.object({
  q: z.string().trim().max(200).optional(),
  after: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  parent: z.string().min(1).max(200).optional(),
});
const CommandBody = z.object({
  id: z.string().min(8).max(100),
  mode: z.enum(['preview', 'execute']),
  type: z.string().max(64),
  targetId: z.string().min(1).max(200).nullable(),
  params: z.record(
    z.string().max(64),
    z.union([z.string().max(20_000), z.number(), z.boolean(), z.null()]),
  ),
  baseVersion: z.string().max(200).nullable(),
});
const LaunchBody = z.object({ admin: z.string().min(1).max(200) });

const listOf = (name: string) => {
  const list = LISTS.find((l) => l.resource === name);
  if (!list) throw notFound('List');
  return list;
};

/**
 * The connection to the Master Samp Console (docs/master-console.md). Off unless
 * MASTER_CONSOLE_KEYS is set. "No" from SampConnect's rules is an answer, so it is a 200 too.
 */
@Controller('v1/master/v1')
@UseGuards(MasterGuard)
export class MasterController {
  constructor(
    private readonly master: MasterService,
    private readonly commands: MasterCommands,
    private readonly email: MasterEmail,
    private readonly oidc: MasterOidc,
    private readonly launches: MasterLaunch,
    private readonly trials: MasterTrial,
    private readonly identity: MasterIdentity,
    private readonly plans: MasterPlans,
    private readonly controls: MasterControls,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  @Get('manifest')
  @Header('Cache-Control', 'no-store')
  manifest() {
    return manifest(this.cfg.NODE_ENV, this.identity.addresses());
  }

  @Get('health')
  @Header('Cache-Control', 'no-store')
  health() {
    return this.master.health();
  }

  @Get('stats')
  @Header('Cache-Control', 'no-store')
  stats() {
    return this.master.stats();
  }

  @Get('email')
  @Header('Cache-Control', 'no-store')
  emailStatus(@Req() req: MasterRequest) {
    return this.email.status(req.master!);
  }

  @Post('email')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  saveEmail(@Body() body: unknown, @Req() req: MasterRequest) {
    return this.email.save(req.master!, parse(EmailSave, body));
  }

  @Post('email/test')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  testEmail(@Body() body: unknown, @Req() req: MasterRequest) {
    return this.email.test(req.master!, parse(EmailTest, body));
  }

  @Get('oidc')
  @Header('Cache-Control', 'no-store')
  oidcStatus(@Req() req: MasterRequest) {
    return this.oidc.status(req.master!);
  }

  @Post('oidc')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  saveOidc(@Body() body: unknown, @Req() req: MasterRequest) {
    return this.oidc.save(req.master!, parse(OidcSave, body));
  }

  @Post('oidc/test')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  testOidc(@Req() req: MasterRequest) {
    return this.oidc.test(req.master!);
  }

  @Get('trial')
  @Header('Cache-Control', 'no-store')
  trialStatus() {
    return this.trials.status();
  }

  @Post('trial')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  saveTrial(@Body() body: unknown, @Req() req: MasterRequest) {
    return this.trials.save(req.master!, parse(TrialSave, body));
  }

  @Post('trial/start')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  startTrial(@Body() body: unknown, @Req() req: MasterRequest) {
    return this.trials.start(req.master!, parse(TrialStart, body));
  }

  @Get('plan-catalogue')
  @Header('Cache-Control', 'no-store')
  planCatalogue() {
    return this.plans.status();
  }

  @Post('plan-catalogue')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  savePlans(@Body() body: unknown, @Req() req: MasterRequest) {
    return this.plans.save(req.master!, parse(PlansSave, body));
  }

  @Get('controls')
  @Header('Cache-Control', 'no-store')
  controlsStatus() {
    return this.controls.status();
  }

  @Post('controls')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  setControl(@Body() body: unknown, @Req() req: MasterRequest) {
    return this.controls.change(req.master!, parse(ControlsChange, body));
  }

  @Post('identity/find')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  findPerson(@Body() body: unknown) {
    return this.identity.find(parse(IdentityFind, body));
  }

  @Post('identity/state')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  setPerson(@Body() body: unknown, @Req() req: MasterRequest) {
    return this.identity.state(req.master!, parse(IdentityState, body));
  }

  @Post('launch')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  launch(@Body() body: unknown, @Req() req: MasterRequest) {
    return this.launches.start(req.master!, parse(LaunchBody, body).admin);
  }

  @Post('commands')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  command(@Body() body: unknown, @Req() req: MasterRequest) {
    const c = parse(CommandBody, body);
    return this.commands.handle(commandOf(c.type), req.master!, c);
  }

  @Get(':list')
  @Header('Cache-Control', 'no-store')
  list(@Param('list') name: string, @Query() query: unknown, @Req() req: MasterRequest) {
    return this.master.list(listOf(name).resource, req.master!, parse(ListQuery, query));
  }

  @Get(':list/:id')
  @Header('Cache-Control', 'no-store')
  one(@Param('list') name: string, @Param('id') id: string, @Req() req: MasterRequest) {
    return this.master.details(listOf(name).resource, req.master!, id);
  }
}
