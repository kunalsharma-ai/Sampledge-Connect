import {
  Body,
  Controller,
  Delete,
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
import { JOB_FILE_MAX_BYTES } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MadpKeyGuard, actor } from '../panel-network/panel-network.controller.js';
import { JobsService } from './jobs.service.js';

/** Shown on the page that asked for it, never kept by a browser or a proxy on the way. */
function show(res: Response, f: { name: string; mimeType: string; bytes: Buffer }) {
  const bytes = Buffer.isBuffer(f.bytes)
    ? f.bytes
    : Buffer.from((f.bytes as never as { buffer: Buffer }).buffer);
  res
    .set('Content-Type', f.mimeType)
    .set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`)
    .set('X-Content-Type-Options', 'nosniff')
    .set('Content-Security-Policy', "default-src 'none'; sandbox")
    .set('Cache-Control', 'private, no-store')
    .end(bytes);
}

/** Jobs (docs/jobs.md). */
@Controller('v1/jobs')
@UseGuards(AuthGuard)
export class JobsController {
  constructor(private readonly svc: JobsService) {}

  @Get()
  list(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.svc.list(ctx, q);
  }
  @Post()
  @HttpCode(200)
  post(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.post(ctx, body);
  }
  @Get('setup')
  setup(@Ctx() ctx: TenantContext) {
    return this.svc.setup(ctx);
  }
  @Get('options')
  options(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.svc.options(ctx, q);
  }
  @Get('mine')
  mine(@Ctx() ctx: TenantContext) {
    return this.svc.mine(ctx);
  }

  @Post('cv')
  @HttpCode(200)
  async addCv(@Ctx() ctx: TenantContext, @Query('name') name: unknown, @Req() req: Request) {
    return this.svc.addCv(ctx, name, await readRawBody(req, JOB_FILE_MAX_BYTES));
  }
  @Get('applications/:id')
  application(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.openApplication(ctx, id);
  }
  @Patch('applications/:id')
  answer(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.answer(ctx, id, body);
  }
  @Post('applications/:id/messages')
  @HttpCode(200)
  write(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.write(ctx, id, body);
  }
  @Get('applications/:id/cv')
  async cv(@Ctx() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    show(res, await this.svc.cv(ctx, id));
  }
  @Delete('comments/:id')
  @HttpCode(204)
  dropComment(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.dropComment(ctx, id);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.get(ctx, id);
  }
  @Put(':id')
  edit(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.edit(ctx, id, body);
  }
  @Delete(':id')
  @HttpCode(204)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.remove(ctx, id);
  }
  @Post(':id/close')
  @HttpCode(200)
  close(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.setOpen(ctx, id, false);
  }
  @Post(':id/reopen')
  @HttpCode(200)
  reopen(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.setOpen(ctx, id, true);
  }
  @Post(':id/documents')
  @HttpCode(200)
  async addDocument(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Query('name') name: unknown,
    @Req() req: Request,
  ) {
    return this.svc.addDocument(ctx, id, name, await readRawBody(req, JOB_FILE_MAX_BYTES));
  }
  @Get(':id/documents/:file')
  async document(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('file') file: string,
    @Res() res: Response,
  ) {
    show(res, await this.svc.document(ctx, id, file));
  }
  @Delete(':id/documents/:file')
  dropDocument(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('file') file: string) {
    return this.svc.dropDocument(ctx, id, file);
  }
  @Post(':id/apply')
  @HttpCode(200)
  apply(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.apply(ctx, id, body);
  }
  @Delete(':id/apply')
  @HttpCode(204)
  withdraw(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.withdraw(ctx, id);
  }
  @Get(':id/applications')
  applications(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.applications(ctx, id);
  }
  @Get(':id/comments')
  comments(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('before') before?: string) {
    return this.svc.comments(ctx, id, before);
  }
  @Post(':id/comments')
  @HttpCode(200)
  comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.comment(ctx, id, body);
  }
}

/** MADP's side: the switches and limits, every job, and taking one down. */
@Controller('v1/panel-network/admin/jobs')
@UseGuards(MadpKeyGuard)
export class JobsAdminController {
  constructor(private readonly svc: JobsService) {}

  @Get()
  list(@Query() q: unknown) {
    return this.svc.adminList(q);
  }
  @Get('settings')
  settings() {
    return this.svc.settings();
  }
  @Patch('settings')
  save(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveSettings(body, actor(by));
  }
  @Post(':id/remove')
  @HttpCode(204)
  remove(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.adminRemove(id, body, actor(by));
  }
  @Post(':id/restore')
  @HttpCode(204)
  restore(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.adminRestore(id, actor(by));
  }
}
