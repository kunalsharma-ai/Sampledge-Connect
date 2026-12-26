import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { VoiceRoute } from '@sampledge/contracts';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { VoiceDeskService } from './voice-desk.service.js';
import { VoiceIdeasService } from './voice-ideas.service.js';
import { VoiceSettingsService } from './voice-settings.service.js';
import { VoiceService } from './voice.service.js';

type Q = Record<string, unknown>;

/** Your Voice for everyone: your submissions and IdeaSphere (docs/your-voice.md). */
@Controller('v1/voice')
@UseGuards(AuthGuard)
export class VoiceController {
  constructor(
    private readonly voice: VoiceService,
    private readonly ideas: VoiceIdeasService,
  ) {}

  @Get('me')
  home(@Ctx() ctx: TenantContext) {
    return this.voice.home(ctx);
  }
  @Put('me/prefs')
  prefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.voice.setPrefs(ctx, body);
  }

  @Post('uploads')
  upload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.voice.upload(ctx, body);
  }
  @Delete('uploads/:id')
  @HttpCode(204)
  dropUpload(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.voice.dropUpload(ctx, id);
  }

  @Get('submissions')
  mine(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.voice.mine(ctx, q);
  }
  @Post('submissions')
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.voice.create(ctx, body);
  }
  @Get('submissions/:id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.voice.get(ctx, id);
  }
  @Patch('submissions/:id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.voice.update(ctx, id, body);
  }
  @Post('submissions/:id/read')
  @HttpCode(200)
  read(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.voice.read(ctx, id);
  }
  @Post('submissions/:id/replies')
  reply(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.voice.reply(ctx, id, body);
  }
  @Put('submissions/:id/replies/:replyId/helpful')
  helpful(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('replyId') replyId: string,
    @Body() body: unknown,
  ) {
    return this.voice.markHelpful(ctx, id, replyId, body);
  }
  @Put('submissions/:id/rating')
  rate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.voice.rate(ctx, id, body);
  }

  @Get('ideas')
  list(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.ideas.list(ctx, q);
  }
  @Get('ideas/:id')
  idea(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.ideas.get(ctx, id);
  }
  @Put('ideas/:id/me')
  setMe(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.ideas.setMe(ctx, id, body);
  }
  @Get('ideas/:id/comments')
  comments(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('cursor') cursor: unknown) {
    return this.ideas.comments(ctx, id, cursor);
  }
  @Post('ideas/:id/comments')
  comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.ideas.addComment(ctx, id, body);
  }
  @Delete('ideas/:id/comments/:commentId')
  @HttpCode(204)
  removeComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ) {
    return this.ideas.removeComment(ctx, id, commentId);
  }
  @Post('ideas/:id/report')
  @HttpCode(200)
  report(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.ideas.report(ctx, id, body);
  }
}

/**
 * A team's desk. The same routes for a workspace (`/v1/voice-desk`, voice.manage or a chosen
 * member) and for SampConnect in the console (`/v1/platform/voice`, a platform role).
 */
abstract class DeskRoutes {
  protected abstract readonly scope: VoiceRoute;
  constructor(
    protected readonly voice: VoiceService,
    protected readonly desks: VoiceDeskService,
    protected readonly ideas: VoiceIdeasService,
    protected readonly settings: VoiceSettingsService,
  ) {}

  private answer(ctx: TenantContext) {
    return this.settings.desk(ctx, this.scope, 'answer');
  }
  private manage(ctx: TenantContext) {
    return this.settings.desk(ctx, this.scope, 'manage');
  }

  @Get('submissions')
  async list(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.desks.list(await this.answer(ctx), q);
  }
  @Get('team')
  async team(@Ctx() ctx: TenantContext) {
    return { items: await this.settings.assignable(await this.answer(ctx)) };
  }
  @Post('uploads')
  async upload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    const desk = await this.answer(ctx);
    return this.voice.upload(ctx, body, desk.scope);
  }
  @Delete('uploads/:id')
  @HttpCode(204)
  async dropUpload(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    await this.answer(ctx);
    return this.voice.dropUpload(ctx, id);
  }
  @Get('submissions/:id')
  async get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.desks.get(await this.answer(ctx), id);
  }
  @Patch('submissions/:id')
  async update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.desks.update(await this.answer(ctx), id, body);
  }
  @Post('submissions/:id/read')
  @HttpCode(200)
  async read(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.desks.read(await this.answer(ctx), id);
  }
  @Post('submissions/:id/replies')
  async reply(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.desks.reply(await this.answer(ctx), id, body);
  }
  @Post('submissions/:id/notes')
  async note(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.desks.note(await this.answer(ctx), id, body);
  }
  @Post('submissions/:id/merge')
  async merge(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.desks.merge(await this.answer(ctx), id, body);
  }

  @Get('ideas')
  async moderation(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.ideas.moderation(await this.manage(ctx), q);
  }
  @Patch('ideas/:id')
  async moderate(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const desk = await this.manage(ctx);
    const r = await this.ideas.moderate(desk, id, body, req.ip ?? null);
    if (r.before.state !== r.after.state)
      await this.desks.noteIdea(desk, r.after.submissionId, r.after.state === 'live');
    return r.item;
  }
  @Get('ideas/:id/comments')
  async comments(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Query('cursor') cursor: unknown,
  ) {
    return this.ideas.deskComments(await this.manage(ctx), id, cursor);
  }
  @Post('ideas/:id/comments')
  async comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    const desk = await this.manage(ctx);
    return this.ideas.deskComment(desk, id, body, await this.voice.nameOf(ctx, desk.scope));
  }
  @Delete('ideas/:id/comments/:commentId')
  @HttpCode(204)
  async removeComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ) {
    return this.ideas.deskRemoveComment(await this.manage(ctx), id, commentId);
  }

  @Get('analytics')
  async analytics(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.desks.analytics(await this.manage(ctx), q);
  }
  @Get('settings')
  async getSettings(@Ctx() ctx: TenantContext) {
    const desk = await this.manage(ctx);
    return this.settings.get(this.settings.key(desk.scope, ctx.tenantId));
  }
  @Put('settings')
  async saveSettings(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.settings.save(await this.manage(ctx), body, req.ip ?? null);
  }
}

@Controller('v1/voice-desk')
@UseGuards(AuthGuard)
export class VoiceDeskController extends DeskRoutes {
  protected readonly scope = 'org';
  constructor(
    voice: VoiceService,
    desks: VoiceDeskService,
    ideas: VoiceIdeasService,
    settings: VoiceSettingsService,
  ) {
    super(voice, desks, ideas, settings);
  }
}

@Controller('v1/platform/voice')
@UseGuards(AuthGuard)
export class VoicePlatformController extends DeskRoutes {
  protected readonly scope = 'platform';
  constructor(
    voice: VoiceService,
    desks: VoiceDeskService,
    ideas: VoiceIdeasService,
    settings: VoiceSettingsService,
  ) {
    super(voice, desks, ideas, settings);
  }
}
