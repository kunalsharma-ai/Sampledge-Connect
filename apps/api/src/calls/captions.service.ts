import { Injectable, Logger } from '@nestjs/common';
import type { CallCaptionResponse } from '@sampledge/contracts';
import { AppError, forbidden } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { TranscriptsService } from '../ai/transcripts.service.js';
import { SttClient, SttUnavailableError } from '../ai/transcription.js';
import { CallsService } from './calls.service.js';
import { TenantDb } from '../database/tenant-db.js';
import { DEFAULT_MINUTES_SETTINGS } from '@sampledge/contracts';
import { CallRecordsService } from '../call-records/call-records.service.js';

/** Audio formats browsers record (MediaRecorder): WebM/Opus, Ogg/Opus, MP4/AAC (Safari), WAV. */
export const CLIP_AUDIO = /^audio\/(webm|ogg|mp4|mpeg|wav|x-wav|aac)(;|$)/i;
export const CAPTION_CLIP_MAX_BYTES = 512 * 1024;

/**
 * Live captions. Each person's own app sends short clips of their microphone (only while
 * someone in the call has captions on and they are speaking) to the organization's own
 * speech-to-text server; the text comes back to them and their app shares it with the call
 * over the media server's data channel. Audio is never stored. Text is kept only when an admin
 * keeps captions for minutes, or while a recording session with a live transcript runs (then
 * each line goes, encrypted, to the call's record: docs/call-records.md → Live transcript).
 */
@Injectable()
export class CaptionsService {
  private readonly log = new Logger('Captions');

  constructor(
    private readonly transcripts: TranscriptsService,
    private readonly calls: CallsService,
    private readonly rateLimit: RateLimitService,
    private readonly db: TenantDb,
    private readonly records: CallRecordsService,
  ) {}

  async available(tenantId: string): Promise<boolean> {
    return !!(await this.transcripts.settings(tenantId));
  }

  /**
   * Whether caption text is kept (with the speaker's name) for the call's minutes. Off unless
   * an admin turned it on; everyone in the call sees that it is.
   */
  async saved(tenantId: string): Promise<{ keep: boolean; days: number }> {
    const s = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { minutes: 1 } });
    const m = { ...DEFAULT_MINUTES_SETTINGS, ...(s?.minutes ?? {}) };
    return { keep: m.keepCaptions, days: m.captionRetentionDays };
  }

  private async keep(
    tenantId: string,
    line: {
      callId: string;
      conversationId: string;
      userId: string | null;
      speaker: string;
      text: string;
    },
  ) {
    if (!line.text) return;
    const { keep, days } = await this.saved(tenantId);
    if (!keep) return;
    const at = new Date();
    await this.db
      .for(tenantId)
      .call_captions.insertOne({
        ...line,
        speaker: line.speaker.slice(0, 120),
        at,
        expiresAt: new Date(at.getTime() + days * 86_400_000),
      })
      .catch((e: unknown) => this.log.warn(`caption line not kept: ${String(e)}`));
  }

  /**
   * A member's clip: they must be in the live call. `forIdentity` is set when their app
   * transcribes someone whose app can't send clips (a phone): that person must be in the call
   * too, and the line is kept as theirs (noting whose app sent it).
   */
  async member(
    ctx: TenantContext,
    callId: string,
    audio: unknown,
    mimeType: string | undefined,
    forIdentity?: string,
  ): Promise<CallCaptionResponse> {
    const call = await this.calls.get(ctx, callId);
    const me = call.participants.find((p) => p.userId === ctx.userId);
    if (call.status !== 'live' || me?.state !== 'joined')
      throw forbidden('Join the call to use captions');
    let speakerId: string = ctx.userId;
    let guestName: string | null = null;
    if (forIdentity && forIdentity !== ctx.userId) {
      if (forIdentity.startsWith('guest:')) {
        const g = (
          await this.db
            .for(ctx.tenantId)
            .calls.findOne({ _id: callId }, { projection: { guests: 1 } })
        )?.guests?.find((x) => x.guestId === forIdentity.slice(6) && x.state === 'joined');
        if (!g) throw forbidden('That person is not in the call');
        guestName = `${g.name} (guest)`;
      } else if (!call.participants.some((p) => p.userId === forIdentity && p.state === 'joined'))
        throw forbidden('That person is not in the call');
      speakerId = forIdentity;
    }
    await this.rateLimit.consume('caption_clip', `${ctx.tenantId}:${ctx.userId}`);
    const r = await this.transcribe(ctx.tenantId, audio, mimeType);
    if (r.text) {
      const u = guestName
        ? null
        : await this.db
            .for(ctx.tenantId)
            .users.findOne({ _id: speakerId }, { projection: { displayName: 1 } });
      const speaker = guestName ?? u?.displayName ?? 'Someone';
      await this.keep(ctx.tenantId, {
        callId,
        conversationId: call.conversationId,
        userId: guestName ? null : speakerId,
        speaker,
        text: r.text,
      });
      await this.records
        .addLiveLine(ctx.tenantId, callId, {
          speakerId,
          speakerName: speaker,
          viaId: speakerId === ctx.userId ? null : ctx.userId,
          text: r.text,
        })
        .catch((e: unknown) => this.log.warn(`live transcript line not kept: ${String(e)}`));
    }
    return r;
  }

  /** An admitted guest's clip (the guest link's call checks happen in GuestsService). */
  async guest(
    tenantId: string,
    guestId: string,
    audio: unknown,
    mimeType: string | undefined,
    call?: { callId: string; conversationId: string; name: string },
  ): Promise<CallCaptionResponse> {
    await this.rateLimit.consume('caption_clip', `${tenantId}:guest:${guestId}`);
    const r = await this.transcribe(tenantId, audio, mimeType);
    if (call && r.text) {
      await this.keep(tenantId, {
        callId: call.callId,
        conversationId: call.conversationId,
        userId: null,
        speaker: `${call.name} (guest)`,
        text: r.text,
      });
      await this.records
        .addLiveLine(tenantId, call.callId, {
          speakerId: `guest:${guestId}`,
          speakerName: `${call.name} (guest)`,
          viaId: null,
          text: r.text,
        })
        .catch((e: unknown) => this.log.warn(`live transcript line not kept: ${String(e)}`));
    }
    return r;
  }

  private async transcribe(
    tenantId: string,
    audio: unknown,
    mimeType: string | undefined,
  ): Promise<CallCaptionResponse> {
    const type = (mimeType ?? '').toLowerCase();
    if (!CLIP_AUDIO.test(type) || !Buffer.isBuffer(audio) || audio.length === 0)
      throw new AppError('VALIDATION_FAILED', 'Send a short audio clip (audio/webm, ogg or mp4)');
    if (audio.length > CAPTION_CLIP_MAX_BYTES)
      throw new AppError('VALIDATION_FAILED', 'Audio clip is too long');
    const s = await this.transcripts.settings(tenantId);
    if (!s)
      throw new AppError(
        'UNAVAILABLE',
        'Captions need a speech-to-text server. An administrator can add one in Integrations.',
      );
    try {
      const r = await new SttClient(s, this.transcripts.fetchImpl).transcribe(
        audio,
        clipFileName(type),
        type.split(';')[0]!,
      );
      return { text: cleanCaption(r.text) };
    } catch (e) {
      if (e instanceof SttUnavailableError) {
        this.log.warn(`caption clip failed: ${e.message}`);
        throw new AppError('UNAVAILABLE', e.message);
      }
      throw e;
    }
  }
}

/** Speech servers go by the file name's ending. */
export function clipFileName(type: string): string {
  const ext = type.includes('ogg')
    ? 'ogg'
    : type.includes('mp4') || type.includes('aac')
      ? 'm4a'
      : type.includes('wav')
        ? 'wav'
        : type.includes('mpeg')
          ? 'mp3'
          : 'webm';
  return `clip.${ext}`;
}

/** Whisper-style models invent these on silence or noise; never show them as speech. */
const NOISE = new Set([
  '',
  'you',
  'thank you.',
  'thanks for watching!',
  '.',
  '...',
  '[music]',
  '[silence]',
  '(silence)',
  '[blank_audio]',
]);

export function cleanCaption(text: string, max = 500): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return NOISE.has(t.toLowerCase()) || !/[\p{L}\p{N}]/u.test(t) ? '' : t.slice(0, max);
}
