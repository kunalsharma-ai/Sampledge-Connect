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
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Readable } from 'node:stream';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { CallRecordsService } from './call-records.service.js';
import { CallTranscriptsService } from './call-transcripts.service.js';
import { CallNotesService } from './call-notes.service.js';

/** Call Recordings & Transcripts (docs/call-records.md). */
@Controller('v1')
export class CallRecordsController {
  constructor(
    private readonly records: CallRecordsService,
    private readonly transcripts: CallTranscriptsService,
    private readonly notes: CallNotesService,
  ) {}

  // ----- during a call -----

  /** What I may do in this call and the recording in progress. */
  @Get('calls/:callId/record')
  @UseGuards(AuthGuard)
  state(@Ctx() ctx: TenantContext, @Param('callId') callId: string) {
    return this.records.state(ctx, callId);
  }

  /** Ask to record (audio / video / transcript); starts once everyone agreed (or at once). */
  @Post('calls/:callId/record')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  start(@Ctx() ctx: TenantContext, @Param('callId') callId: string, @Body() body: unknown) {
    return this.records.start(ctx, callId, body);
  }

  @Post('call-records/:id/consent')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  consent(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.records.answerConsent(ctx, id, body);
  }

  @Post('call-records/:id/stop')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  stop(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.records.stop(ctx, id, body);
  }

  /** Share a record with people who weren't in the call / take a share back. */
  @Post('call-records/:id/share')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  share(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.records.share(ctx, id, body);
  }

  @Delete('call-records/:id/share/:userId')
  @UseGuards(AuthGuard)
  unshare(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('userId') userId: string) {
    return this.records.unshare(ctx, id, userId);
  }

  /** Pause / resume recording and live transcription (everyone in the call sees it). */
  @Post('call-records/:id/pause')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  pause(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.records.pause(ctx, id);
  }

  @Post('call-records/:id/resume')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  resume(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.records.resume(ctx, id);
  }

  /** The live transcript so far (the panel in the call loads it, then follows the call). */
  @Get('calls/:callId/live-transcript')
  @UseGuards(AuthGuard)
  liveTranscript(@Ctx() ctx: TenantContext, @Param('callId') callId: string) {
    return this.records.liveTranscript(ctx, callId);
  }

  /** The recorder's app: a file it is about to upload in pieces. */
  @Post('call-records/:id/files')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  createFile(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.records.createFile(ctx, id, body);
  }

  /** One piece (raw bytes, at most 8 MB), numbered from 0. Streams to disk. */
  @Put('call-records/:id/files/:fileId/chunks/:seq')
  @UseGuards(AuthGuard)
  chunk(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('fileId') fileId: string,
    @Param('seq') seq: string,
    @Req() req: Request,
  ) {
    return this.records.putChunk(ctx, id, fileId, seq, req);
  }

  @Post('call-records/:id/files/:fileId/complete')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  complete(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('fileId') fileId: string,
    @Body() body: unknown,
  ) {
    return this.records.completeFile(ctx, id, fileId, body);
  }

  @Post('call-records/:id/speakers')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  speakers(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.records.addSpeakers(ctx, id, body);
  }

  // ----- library -----

  @Get('call-records')
  @UseGuards(AuthGuard)
  list(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.records.list(ctx, q);
  }

  /** Signed downloads (transcript, notes, ZIP). Before call-records/:id. */
  @Get('call-records/download/:tenantId/:id')
  async download(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Query() q: Record<string, string>,
    @Res() res: Response,
  ) {
    const out = await this.records.openExport(tenantId, id, q);
    res.setHeader('Content-Type', out.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(out.fileName)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (Buffer.isBuffer(out.body)) {
      res.end(out.body);
      return;
    }
    const body = out.body as Readable;
    body.on('error', () => res.destroy());
    body.pipe(res);
  }

  @Get('call-records/:id')
  @UseGuards(AuthGuard)
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.records.get(ctx, id);
  }

  @Delete('call-records/:id')
  @UseGuards(AuthGuard)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.records.remove(ctx, id);
  }

  @Delete('call-records/:id/files/:fileId')
  @UseGuards(AuthGuard)
  removeFile(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('fileId') fileId: string) {
    return this.records.remove(ctx, id, fileId);
  }

  @Get('call-records/:id/files/:fileId/url')
  @UseGuards(AuthGuard)
  fileUrl(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('fileId') fileId: string,
    @Query('download') download?: string,
  ) {
    return this.records.fileUrl(ctx, id, fileId, download === '1' || download === 'true');
  }

  @Post('call-records/:id/export')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  exportLink(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.records.exportLink(ctx, id, body);
  }

  @Get('call-records/:id/activity')
  @UseGuards(AuthGuard)
  activity(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.records.activity(ctx, id);
  }

  // ----- transcript -----

  @Get('call-records/:id/transcript')
  @UseGuards(AuthGuard)
  transcript(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.transcripts.get(ctx, id);
  }

  @Patch('call-records/:id/transcript')
  @UseGuards(AuthGuard)
  editTranscript(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.transcripts.edit(ctx, id, body);
  }

  /** Transcribe now / try again. */
  @Post('call-records/:id/transcript')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  requestTranscript(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.transcripts.request(ctx, id);
  }

  // ----- notes -----

  @Get('call-notes')
  @UseGuards(AuthGuard)
  listNotes(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.notes.list(ctx, q);
  }

  @Post('call-notes')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  createNote(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.notes.create(ctx, body);
  }

  /** A note's earlier versions (who changed it and when). */
  @Get('call-notes/:id/history')
  @UseGuards(AuthGuard)
  noteHistory(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.notes.history(ctx, id);
  }

  @Patch('call-notes/:id')
  @UseGuards(AuthGuard)
  updateNote(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.notes.update(ctx, id, body);
  }

  @Delete('call-notes/:id')
  @UseGuards(AuthGuard)
  removeNote(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.notes.remove(ctx, id);
  }

  // ----- workspace rules (Settings → Recording & transcripts) -----

  @Get('admin/call-recording-rules')
  @UseGuards(AuthGuard)
  rules(@Ctx() ctx: TenantContext) {
    return this.records.rulesView(ctx);
  }

  @Put('admin/call-recording-rules')
  @UseGuards(AuthGuard)
  setRules(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.records.setRules(ctx, body);
  }
}
