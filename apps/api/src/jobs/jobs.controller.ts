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
import { JOB_LOGO_MAX_BYTES, OnSchema } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { parse } from '../common/errors.js';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MadpKeyGuard, actor } from '../panel-network/panel-network.controller.js';
import { JobApplicationsService } from './job-applications.service.js';
import { JobCommentsService } from './job-comments.service.js';
import { JobCompaniesService } from './job-companies.service.js';
import { JobsService } from './jobs.service.js';

/** The logo of a company, by an address nobody can guess, like a profile photo. */
@Controller('v1/jobs/logos')
export class JobLogosController {
  constructor(private readonly companies: JobCompaniesService) {}

  @Get(':key')
  async logo(@Param('key') key: string, @Res() res: Response) {
    const l = await this.companies.logo(key);
    res
      .set('Content-Type', l.mimeType)
      .set('Cache-Control', 'public, max-age=604800, immutable')
      .set('X-Content-Type-Options', 'nosniff')
      .set('Content-Security-Policy', "default-src 'none'")
      .set('Cross-Origin-Resource-Policy', 'cross-origin')
      .end(l.bytes);
  }
}

/** Jobs (docs/jobs.md). */
@Controller('v1/jobs')
@UseGuards(AuthGuard)
export class JobsController {
  constructor(
    private readonly svc: JobsService,
    private readonly companies: JobCompaniesService,
    private readonly sent: JobApplicationsService,
    private readonly talk: JobCommentsService,
  ) {}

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
  @Get('home')
  home(@Ctx() ctx: TenantContext) {
    return this.svc.home(ctx);
  }
  @Get('recommended')
  recommended(@Ctx() ctx: TenantContext) {
    return this.svc.recommended(ctx);
  }
  @Get('wishes')
  wishes(@Ctx() ctx: TenantContext) {
    return this.svc.wishes(ctx);
  }
  @Put('wishes')
  saveWishes(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.saveWishes(ctx, body);
  }
  @Get('options')
  options(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.svc.options(ctx, q);
  }
  @Get('mine')
  mine(@Ctx() ctx: TenantContext) {
    return this.sent.mine(ctx);
  }

  // What somebody who hires keeps.
  @Get('companies')
  myCompanies(@Ctx() ctx: TenantContext) {
    return this.companies.list(ctx);
  }
  @Post('companies')
  @HttpCode(200)
  addCompany(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.companies.save(ctx, null, body);
  }
  @Post('companies/look')
  @HttpCode(200)
  look(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.companies.look(ctx, body);
  }
  @Post('companies/logo')
  @HttpCode(200)
  async addLogo(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.companies.upload(ctx, await readRawBody(req, JOB_LOGO_MAX_BYTES));
  }
  @Put('companies/:id')
  saveCompany(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.companies.save(ctx, id, body);
  }
  @Delete('companies/:id')
  @HttpCode(204)
  removeCompany(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.companies.remove(ctx, id);
  }
  @Get('drafts')
  drafts(@Ctx() ctx: TenantContext) {
    return this.companies.drafts(ctx);
  }
  @Put('drafts')
  saveDraft(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.companies.saveDraft(ctx, body);
  }
  @Delete('drafts/:id')
  @HttpCode(204)
  dropDraft(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.companies.dropDraft(ctx, id);
  }

  // Applications, for the two people they are between.
  @Get('applications')
  applications(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.sent.list(ctx, q);
  }
  @Patch('applications')
  answerMany(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.sent.answerMany(ctx, body);
  }
  @Get('applications/:id')
  application(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.sent.get(ctx, id);
  }
  @Patch('applications/:id')
  answer(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.sent.answer(ctx, id, body);
  }
  @Post('applications/:id/messages')
  @HttpCode(200)
  write(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.sent.write(ctx, id, body);
  }
  @Put('applications/:id/tags')
  tags(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.sent.setTags(ctx, id, body);
  }
  @Post('applications/:id/notes')
  @HttpCode(200)
  addNote(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.sent.addNote(ctx, id, body);
  }
  @Delete('applications/:id/notes/:note')
  dropNote(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('note') note: string) {
    return this.sent.dropNote(ctx, id, note);
  }
  @Post('applications/:id/interviews')
  @HttpCode(200)
  invite(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.sent.invite(ctx, id, body);
  }
  @Patch('applications/:id/interviews/:interview')
  replyInvite(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('interview') interview: string,
    @Body() body: unknown,
  ) {
    return this.sent.replyInvite(ctx, id, interview, body);
  }
  @Delete('applications/:id/interviews/:interview')
  cancelInvite(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('interview') interview: string,
  ) {
    return this.sent.cancelInvite(ctx, id, interview);
  }

  @Post('comments/:id/like')
  @HttpCode(200)
  like(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.talk.like(ctx, id, body);
  }
  @Patch('comments/:id')
  moderate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.talk.moderate(ctx, id, body);
  }
  @Delete('comments/:id')
  @HttpCode(204)
  dropComment(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.talk.drop(ctx, id);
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
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.remove(ctx, id);
  }
  @Post(':id/state')
  @HttpCode(200)
  state(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.setState(ctx, id, body);
  }
  @Post(':id/save')
  @HttpCode(204)
  save(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.save(ctx, id, parse(OnSchema, body).on);
  }
  @Post(':id/share')
  @HttpCode(200)
  share(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.share(ctx, id, body);
  }
  @Post(':id/apply')
  @HttpCode(200)
  apply(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.sent.apply(ctx, id, body);
  }
  @Delete(':id/apply')
  @HttpCode(204)
  withdraw(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.sent.withdraw(ctx, id);
  }
  @Get(':id/comments')
  comments(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('before') before?: string) {
    return this.talk.list(ctx, id, before);
  }
  @Post(':id/comments')
  @HttpCode(200)
  comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.talk.write(ctx, id, body);
  }
  @Post(':id/comments/open')
  @HttpCode(200)
  openComments(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.talk.setOpen(ctx, id, body);
  }
}

/** MADP's side: the switches and limits, every job and company, and taking a job down. */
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
  @Get('companies')
  companies(@Query() q: unknown) {
    return this.svc.adminCompanies(q);
  }
  @Post('companies/:id/verify')
  @HttpCode(204)
  verify(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.adminVerify(id, body, actor(by));
  }
  @Post(':id/release')
  @HttpCode(204)
  release(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.adminRelease(id, actor(by));
  }
  @Post(':id/feature')
  @HttpCode(204)
  feature(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.adminFeature(id, body, actor(by));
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
