import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { CallsService } from './calls.service.js';
import { CallLogService } from './call-log.service.js';
import { CAPTION_CLIP_MAX_BYTES, CaptionsService } from './captions.service.js';
import { readRawBody } from '../common/raw-body.js';
import { CALL_MODERATION_ACTIONS, type CallModerationAction } from '@sampledge/contracts';

@Controller('v1')
export class CallsController {
  constructor(
    private readonly calls: CallsService,
    private readonly captions: CaptionsService,
    private readonly log: CallLogService,
  ) {}

  /** Call history ("Calls"): your voice and video calls, newest first. Before calls/:callId. */
  @Get('calls/history')
  @UseGuards(AuthGuard)
  history(@Ctx() ctx: TenantContext, @Query() query: Record<string, unknown>) {
    return this.log.list(ctx, query);
  }

  /** The missed-calls badge. */
  @Get('calls/history/summary')
  @UseGuards(AuthGuard)
  historySummary(@Ctx() ctx: TenantContext) {
    return this.log.summary(ctx);
  }

  /** You opened Calls: clears the missed-calls badge on all of your devices. */
  @Post('calls/history/seen')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  historySeen(@Ctx() ctx: TenantContext) {
    return this.log.markSeen(ctx);
  }

  /** Remove calls from your own history. */
  @Post('calls/history/remove')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  historyRemove(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.log.remove(ctx, body);
  }

  /** Clear your whole call history. */
  @Post('calls/history/clear')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  historyClear(@Ctx() ctx: TenantContext) {
    return this.log.clear(ctx);
  }

  /** Live captions: a few seconds of the caller's own microphone (raw audio body). */
  @Post('calls/:callId/captions')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  async caption(@Ctx() ctx: TenantContext, @Param('callId') callId: string, @Req() req: Request) {
    const audio = await readRawBody(req, CAPTION_CLIP_MAX_BYTES, { scan: false });
    const forId = typeof req.query.for === 'string' ? req.query.for.slice(0, 80) : undefined;
    return this.captions.member(ctx, callId, audio, req.headers['content-type'], forId);
  }

  /** Whether calls are available on this deployment. Clients hide call buttons when disabled. */
  @Get('calls/config')
  @UseGuards(AuthGuard)
  config(@Ctx() ctx: TenantContext) {
    return this.calls.config(ctx);
  }

  /** Live calls in the caller's conversations. */
  @Get('calls/active')
  @UseGuards(AuthGuard)
  listActive(@Ctx() ctx: TenantContext) {
    return this.calls.listActive(ctx);
  }

  /** Calls ringing for the caller right now (asked on every connect, so none is missed). */
  @Get('calls/ringing')
  @UseGuards(AuthGuard)
  listRinging(@Ctx() ctx: TenantContext) {
    return this.calls.listRinging(ctx);
  }

  /** Start a call (or join the one already live) in a conversation. */
  @Post('conversations/:id/calls')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  start(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.calls.start(ctx, id, body);
  }

  @Get('conversations/:id/calls/active')
  @UseGuards(AuthGuard)
  active(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.calls.active(ctx, id).then((call) => ({ call }));
  }

  @Get('calls/:callId')
  @UseGuards(AuthGuard)
  get(@Ctx() ctx: TenantContext, @Param('callId') callId: string) {
    return this.calls.get(ctx, callId);
  }

  /** The call's activity history for its details page (docs/call-records.md). */
  @Get('calls/:callId/timeline')
  @UseGuards(AuthGuard)
  timeline(@Ctx() ctx: TenantContext, @Param('callId') callId: string) {
    return this.calls.timeline(ctx, callId);
  }

  @Post('calls/:callId/join')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  join(@Ctx() ctx: TenantContext, @Param('callId') callId: string, @Body() body: unknown) {
    return this.calls.join(ctx, callId, body);
  }

  @Post('calls/:callId/leave')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  leave(@Ctx() ctx: TenantContext, @Param('callId') callId: string, @Body() body: unknown) {
    return this.calls.leave(ctx, callId, body);
  }

  /** Jitsi calls: "still here", every JITSI_PRESENCE_EVERY_SECONDS while in the call. */
  @Post('calls/:callId/presence')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  presence(@Ctx() ctx: TenantContext, @Param('callId') callId: string) {
    return this.calls.presence(ctx, callId);
  }

  /** A device of yours shows this incoming call (the caller's screen says "Ringing…"). */
  @Post('calls/:callId/ringing')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  ringing(@Ctx() ctx: TenantContext, @Param('callId') callId: string) {
    return this.calls.ringing(ctx.tenantId, callId, ctx.userId);
  }

  /**
   * The same confirmation from a browser's service worker, which has no sign-in: it sends the
   * signed token that came with the call's push notification (docs/call-status.md).
   */
  @Post('calls/ring-ack')
  @HttpCode(200)
  async ringAck(@Body() body: { ack?: unknown } | undefined) {
    await this.calls.ringAck(body?.ack);
    return { ok: true };
  }

  /** Decline pressed on a browser notification (same signed token, no sign-in there). */
  @Post('calls/ring-decline')
  @HttpCode(200)
  async ringDecline(@Body() body: { ack?: unknown } | undefined) {
    await this.calls.declineByToken(body?.ack);
    return { ok: true };
  }

  /** Whether a browser's call notification should keep ringing (same signed token). */
  @Post('calls/ring-state')
  @HttpCode(200)
  ringState(@Body() body: { ack?: unknown } | undefined) {
    return this.calls.ringState(body?.ack);
  }

  /** Leave a voice message after an unanswered one-to-one call (docs/call-status.md). */
  @Post('calls/:callId/voicemail')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  leaveVoicemail(
    @Ctx() ctx: TenantContext,
    @Param('callId') callId: string,
    @Body() body: unknown,
  ) {
    return this.calls.leaveVoicemail(ctx, callId, body);
  }

  @Post('calls/:callId/voicemail/listened')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  voicemailListened(@Ctx() ctx: TenantContext, @Param('callId') callId: string) {
    return this.calls.voicemailListened(ctx, callId);
  }

  @Post('calls/:callId/decline')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  decline(@Ctx() ctx: TenantContext, @Param('callId') callId: string) {
    return this.calls.decline(ctx, callId);
  }

  /** End the call for everyone (caller or moderators). */
  @Post('calls/:callId/end')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  end(@Ctx() ctx: TenantContext, @Param('callId') callId: string) {
    return this.calls.end(ctx, callId);
  }

  /** Switch a voice call to video, or a video call to voice (anyone in the call). */
  @Post('calls/:callId/media')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  switchMedia(@Ctx() ctx: TenantContext, @Param('callId') callId: string, @Body() body: unknown) {
    return this.calls.switchMedia(ctx, callId, body);
  }

  /** "Add people": ring more people into the call you are in. */
  @Post('calls/:callId/invite')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  invite(@Ctx() ctx: TenantContext, @Param('callId') callId: string, @Body() body: unknown) {
    return this.calls.invite(ctx, callId, body);
  }

  /** Mute someone or take them out of the call (caller, conversation owners and moderators). */
  @Post('calls/:callId/participants/:userId/:action')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  moderate(
    @Ctx() ctx: TenantContext,
    @Param('callId') callId: string,
    @Param('userId') userId: string,
    @Param('action') action: string,
  ) {
    if (!(CALL_MODERATION_ACTIONS as readonly string[]).includes(action))
      throw new AppError('NOT_FOUND', 'Unknown action');
    return this.calls.moderate(ctx, callId, userId, action as CallModerationAction);
  }

  /** Start recording the call (anyone in it). Everyone sees the recording indicator. */
  @Post('calls/:callId/recording/start')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  startRecording(@Ctx() ctx: TenantContext, @Param('callId') callId: string) {
    return this.calls.startRecording(ctx, callId);
  }

  @Post('calls/:callId/recording/stop')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  stopRecording(@Ctx() ctx: TenantContext, @Param('callId') callId: string) {
    return this.calls.stopRecording(ctx, callId);
  }

  /** Let a guest in from the lobby (anyone in the call). */
  @Post('calls/:callId/lobby/:guestId/admit')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  admit(
    @Ctx() ctx: TenantContext,
    @Param('callId') callId: string,
    @Param('guestId') guestId: string,
  ) {
    return this.calls.decideGuest(ctx, callId, guestId, true);
  }

  @Post('calls/:callId/lobby/:guestId/deny')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  deny(
    @Ctx() ctx: TenantContext,
    @Param('callId') callId: string,
    @Param('guestId') guestId: string,
  ) {
    return this.calls.decideGuest(ctx, callId, guestId, false);
  }

  /**
   * LiveKit webhook receiver (configure it in livekit.yaml). Authenticated by the signed JWT
   * LiveKit sends, not by a user token. The body arrives raw so its hash can be checked.
   */
  @Post('calls/livekit/webhook')
  @HttpCode(200)
  async webhook(@Req() req: Request, @Headers('authorization') auth: string | undefined) {
    const raw = req.body;
    if (!Buffer.isBuffer(raw))
      throw new AppError('VALIDATION_FAILED', 'Expected a LiveKit webhook');
    await this.calls.handleWebhook(raw, auth);
    return { ok: true };
  }
}
