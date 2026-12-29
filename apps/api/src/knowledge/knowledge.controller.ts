import {
  Body,
  Controller,
  Delete,
  Get,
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
import {
  KH_KINDS,
  KH_VOICE_CLIP_MAX_BYTES,
  type KhKind,
  type KhListView,
} from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { KnowledgeExportService } from './knowledge-export.service.js';
import { KnowledgeSharingService } from './knowledge-sharing.service.js';
import { KnowledgeService } from './knowledge.service.js';
import { KnowledgeVoiceService } from './knowledge-voice.service.js';
import { readRawBody } from '../common/raw-body.js';

const VIEWS: KhListView[] = [
  'all',
  'pinned',
  'favorites',
  'archived',
  'trash',
  'recent',
  'shared',
  'shared_by_me',
];
const kindOf = (k?: string) => (KH_KINDS.includes(k as KhKind) ? (k as KhKind) : undefined);

/** Knowledge Hub (docs/knowledge-hub.md). Every route works on items the caller owns or that were
 * shared with them; the services decide what each role may do. */
@Controller('v1/knowledge')
@UseGuards(AuthGuard)
export class KnowledgeController {
  constructor(
    private readonly kh: KnowledgeService,
    private readonly sharing: KnowledgeSharingService,
    private readonly exporter: KnowledgeExportService,
    private readonly voice: KnowledgeVoiceService,
  ) {}

  @Get('overview')
  overview(@Ctx() ctx: TenantContext) {
    return this.kh.overview(ctx);
  }

  @Get('tree')
  tree(@Ctx() ctx: TenantContext) {
    return this.kh.tree(ctx);
  }

  @Get('items')
  list(@Ctx() ctx: TenantContext, @Query('view') view?: string, @Query('kind') kind?: string) {
    const v = VIEWS.includes(view as KhListView) ? (view as KhListView) : 'all';
    return this.kh.list(ctx, v, kindOf(kind));
  }

  @Get('search')
  search(@Ctx() ctx: TenantContext, @Query('q') q = '', @Query('kind') kind?: string) {
    return this.kh.search(ctx, String(q), kindOf(kind));
  }

  /** Voice notes: what the organization's own servers add to the browser's speech recognition. */
  @Get('voice')
  voiceStatus(@Ctx() ctx: TenantContext) {
    return this.voice.status(ctx);
  }

  /** A stretch of speech in, its text out. The sound is never stored. */
  @Post('voice/transcribe')
  @HttpCode(200)
  async voiceText(
    @Ctx() ctx: TenantContext,
    @Req() req: Request,
    @Query('language') language?: string,
    @Query('to') to?: string,
  ) {
    // Never stored or passed to anyone, so not scanned (security/coverage.test.ts).
    const audio = await readRawBody(req, KH_VOICE_CLIP_MAX_BYTES, { scan: false });
    return this.voice.transcribe(ctx, audio, req.headers['content-type'], language, to === 'en');
  }

  @Post('voice/translate')
  @HttpCode(200)
  voiceTranslate(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.voice.translate(ctx, body);
  }

  @Get('items/:id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.get(ctx, id);
  }

  @Put('items/:id')
  save(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.save(ctx, id, body);
  }

  @Post('items/:id/move')
  move(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.move(ctx, id, body);
  }

  @Post('items/:id/duplicate')
  duplicate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.duplicate(ctx, id, body);
  }

  @Put('items/:id/mark')
  mark(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.mark(ctx, id, body);
  }

  @Put('items/:id/archive')
  archive(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: { archived?: unknown },
  ) {
    return this.kh.archive(ctx, id, body?.archived !== false);
  }

  @Delete('items/:id')
  @HttpCode(204)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.remove(ctx, id);
  }

  @Post('items/:id/restore')
  restore(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.restore(ctx, id);
  }

  @Delete('items/:id/permanent')
  @HttpCode(204)
  erase(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.erase(ctx, id);
  }

  @Delete('trash')
  emptyTrash(@Ctx() ctx: TenantContext) {
    return this.kh.emptyTrash(ctx);
  }

  @Get('items/:id/versions')
  versions(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.versions(ctx, id);
  }

  @Get('items/:id/versions/:versionId')
  version(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('versionId') v: string) {
    return this.kh.version(ctx, id, v);
  }

  @Post('items/:id/versions/:versionId/restore')
  restoreVersion(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('versionId') v: string,
  ) {
    return this.kh.restoreVersion(ctx, id, v);
  }

  @Get('items/:id/files')
  files(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.fileUrls(ctx, id);
  }

  @Post('items/:id/files/upload')
  upload(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.uploadTicket(ctx, id, body);
  }

  @Post('items/:id/files')
  addFile(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.addFile(ctx, id, body);
  }

  @Delete('items/:id/files/:fileId')
  @HttpCode(204)
  removeFile(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('fileId') fileId: string) {
    return this.kh.removeFile(ctx, id, fileId);
  }

  @Get('share-targets')
  targets(@Ctx() ctx: TenantContext, @Query('q') q = '') {
    return this.sharing.targets(ctx, String(q));
  }

  @Get('items/:id/shares')
  shares(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.sharing.shares(ctx, id);
  }

  @Put('items/:id/shares')
  setShares(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.sharing.setShares(ctx, id, body);
  }

  @Delete('items/:id/shares/me')
  @HttpCode(204)
  leave(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.sharing.leave(ctx, id);
  }

  @Get('items/:id/comments')
  comments(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.sharing.comments(ctx, id);
  }

  @Post('items/:id/comments')
  addComment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.sharing.addComment(ctx, id, body);
  }

  @Put('items/:id/comments/:commentId')
  editComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
    @Body() body: unknown,
  ) {
    return this.sharing.editComment(ctx, id, commentId, body);
  }

  @Delete('items/:id/comments/:commentId')
  @HttpCode(204)
  removeComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ) {
    return this.sharing.removeComment(ctx, id, commentId);
  }

  @Get('templates')
  templates(@Ctx() ctx: TenantContext) {
    return this.sharing.templates(ctx);
  }

  @Put('templates/:id')
  saveTemplate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.sharing.saveTemplate(ctx, id, body);
  }

  @Delete('templates/:id')
  @HttpCode(204)
  removeTemplate(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.sharing.removeTemplate(ctx, id);
  }

  @Put('templates/:id/favorite')
  @HttpCode(204)
  markTemplate(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: { favorite?: unknown },
  ) {
    return this.sharing.markTemplate(ctx, id, body?.favorite !== false);
  }

  @Post('templates/:id/use')
  useTemplate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.sharing.useTemplate(ctx, id, body);
  }

  /** PDF, Word, HTML, Markdown or text, with the pictures in it. */
  @Get('items/:id/export')
  async export(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Query('format') format: string,
    @Res() res: Response,
  ) {
    const f = await this.exporter.export(ctx, id, format);
    res
      .status(200)
      .set({
        'Content-Type': f.mimeType,
        'Content-Disposition': `attachment; filename="${f.fileName.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      .send(f.data);
  }

  @Get('policy')
  async policy(@Ctx() ctx: TenantContext) {
    return this.kh.policy(ctx.tenantId);
  }

  @Put('policy')
  setPolicy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.kh.setPolicy(ctx, body);
  }
}
