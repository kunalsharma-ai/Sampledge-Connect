import {
  Body,
  Controller,
  Get,
  Headers,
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
import { PANEL_MAX_FILE_BYTES } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MadpKeyGuard, actor } from './panel-network.controller.js';
import { PanelBroadcastService } from './panel-broadcast.service.js';
import { PanelGrievanceService } from './panel-grievance.service.js';
import { PanelSupportService } from './panel-support.service.js';

/** A file as the sender gave it: shown when it is a picture, saved when it is anything else. */
function give(res: Response, f: { name: string; mimeType: string; bytes: Buffer }) {
  const kind = f.mimeType.startsWith('image/') ? 'inline' : 'attachment';
  res
    .set('Content-Type', f.mimeType)
    .set('Content-Disposition', `${kind}; filename*=UTF-8''${encodeURIComponent(f.name)}`)
    .set('X-Content-Type-Options', 'nosniff')
    .set('Content-Security-Policy', "default-src 'none'; sandbox")
    .set('Cache-Control', 'private, no-store')
    .end(f.bytes);
}

/** The member's chat with their panel's team (docs/panel-network.md → Support chat). */
@Controller('v1/connect/support')
@UseGuards(AuthGuard)
export class ConnectSupportController {
  constructor(private readonly svc: PanelSupportService) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.svc.list(ctx);
  }
  @Get(':panel')
  open(@Ctx() ctx: TenantContext, @Param('panel') panel: string, @Query('before') before?: string) {
    return this.svc.open(ctx, panel, before);
  }
  @Post(':panel')
  @HttpCode(200)
  send(@Ctx() ctx: TenantContext, @Param('panel') panel: string, @Body() body: unknown) {
    return this.svc.send(ctx, panel, body);
  }
  /** The bytes themselves, the name beside them. They pass the security check (docs/security.md). */
  @Post(':panel/files')
  @HttpCode(200)
  async add(
    @Ctx() ctx: TenantContext,
    @Param('panel') panel: string,
    @Query('name') name: unknown,
    @Req() req: Request,
  ) {
    return this.svc.addFile(ctx, panel, name, await readRawBody(req, PANEL_MAX_FILE_BYTES));
  }
  @Put(':panel/messages/:id/reaction')
  react(
    @Ctx() ctx: TenantContext,
    @Param('panel') panel: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.svc.react(ctx, panel, id, body);
  }
  @Put(':panel/messages/:id/vote')
  vote(
    @Ctx() ctx: TenantContext,
    @Param('panel') panel: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.svc.vote(ctx, panel, id, body);
  }
  @Get(':panel/files/:id')
  async file(
    @Ctx() ctx: TenantContext,
    @Param('panel') panel: string,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    give(res, await this.svc.myFile(ctx, panel, id));
  }
}

/** The team's side, from MADP only. */
@Controller('v1/panel-network/admin/support')
@UseGuards(MadpKeyGuard)
export class PanelSupportAdminController {
  constructor(private readonly svc: PanelSupportService) {}

  @Get()
  list(@Query() q: unknown) {
    return this.svc.adminList(q);
  }
  @Get(':id')
  open(@Param('id') id: string, @Query('before') before?: string) {
    return this.svc.adminOpen(id, before);
  }
  @Post(':id/messages')
  @HttpCode(200)
  reply(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.adminReply(id, body, actor(by));
  }
  @Patch(':id')
  state(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.adminState(id, body, actor(by));
  }
  @Post(':id/files')
  @HttpCode(200)
  async add(@Param('id') id: string, @Query('name') name: unknown, @Req() req: Request) {
    return this.svc.adminAddFile(id, name, await readRawBody(req, PANEL_MAX_FILE_BYTES));
  }
  @Get(':id/files/:file')
  async file(@Param('id') id: string, @Param('file') file: string, @Res() res: Response) {
    give(res, await this.svc.adminFile(id, file));
  }
  @Put(':id/messages/:message/reaction')
  react(@Param('id') id: string, @Param('message') message: string, @Body() body: unknown) {
    return this.svc.adminReact(id, message, body);
  }
  @Put(':id/messages/:message/vote')
  vote(@Param('id') id: string, @Param('message') message: string, @Body() body: unknown) {
    return this.svc.adminVote(id, message, body);
  }
}

/** One message to all members of a panel, from MADP only (docs/panel-network.md → To everybody). */
@Controller('v1/panel-network/admin/support-broadcasts')
@UseGuards(MadpKeyGuard)
export class PanelBroadcastAdminController {
  constructor(private readonly svc: PanelBroadcastService) {}

  @Get()
  list(@Query() q: unknown) {
    return this.svc.list(q);
  }
  /** How many members it would reach. */
  @Post('audience')
  @HttpCode(200)
  audience(@Body() body: unknown) {
    return this.svc.audience(body);
  }
  @Post('files')
  @HttpCode(200)
  async add(@Query('name') name: unknown, @Req() req: Request) {
    return this.svc.addFile(name, await readRawBody(req, PANEL_MAX_FILE_BYTES));
  }
  @Post()
  @HttpCode(200)
  send(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.send(body, actor(by));
  }
  @Get(':id')
  one(@Param('id') id: string) {
    return this.svc.one(id);
  }
  @Get(':id/file')
  async file(@Param('id') id: string, @Res() res: Response) {
    give(res, await this.svc.file(id));
  }
  // Not "withdraw": the rewards policy refuses every address with that word.
  @Post(':id/take-back')
  @HttpCode(200)
  withdraw(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.withdraw(id, actor(by));
  }
}

/** The member's complaints to the Grievance Officer (docs/panel-network.md → Complaints). */
@Controller('v1/connect/grievances')
@UseGuards(AuthGuard)
export class ConnectGrievanceController {
  constructor(private readonly svc: PanelGrievanceService) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.svc.list(ctx);
  }
  @Post()
  @HttpCode(200)
  send(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.send(ctx, body);
  }
}

/** The Grievance Officer's side, from MADP only. */
@Controller('v1/panel-network/admin/grievances')
@UseGuards(MadpKeyGuard)
export class PanelGrievanceAdminController {
  constructor(private readonly svc: PanelGrievanceService) {}

  @Get()
  list(@Query() q: unknown) {
    return this.svc.adminList(q);
  }
  @Get(':ticket')
  open(@Param('ticket') ticket: string) {
    return this.svc.adminOpen(ticket);
  }
  @Post(':ticket/answers')
  @HttpCode(200)
  answer(
    @Param('ticket') ticket: string,
    @Body() body: unknown,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.svc.adminAnswer(ticket, body, actor(by));
  }
}
