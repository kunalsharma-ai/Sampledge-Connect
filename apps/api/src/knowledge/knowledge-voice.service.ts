import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import {
  KH_VOICE_TRANSLATE_MAX,
  khVoiceBase,
  type KhVoiceStatus,
  type KhVoiceText,
} from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { TranscriptsService } from '../ai/transcripts.service.js';
import { SttClient, SttUnavailableError } from '../ai/transcription.js';
import { CLIP_AUDIO, cleanCaption, clipFileName } from '../calls/captions.service.js';
import { TranslationService } from '../translation/translation.service.js';
import { KnowledgeService } from './knowledge.service.js';

const TranslateSchema = z.object({
  text: z.string().trim().min(1).max(KH_VOICE_TRANSLATE_MAX),
  target: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/),
});
/** A person waits for it: longer than this and the app offers to try again. */
const CLIP_TIMEOUT_MS = 90_000;
const CLIP_TEXT_MAX = 4000;

/**
 * Voice notes (docs/knowledge-hub.md → Voice notes). The apps turn speech into text themselves
 * with the browser's or phone's recogniser. When an admin has set up the organization's own
 * Whisper server (Integrations → Speech-to-text), people can use that instead, and it finds the
 * language by itself; the translation server set up for messages can write the notes in English.
 * Sound and text pass through: neither is stored or logged here.
 */
@Injectable()
export class KnowledgeVoiceService {
  private readonly log = new Logger('KnowledgeVoice');

  constructor(
    private readonly kh: KnowledgeService,
    private readonly transcripts: TranscriptsService,
    private readonly translation: TranslationService,
    private readonly rateLimit: RateLimitService,
  ) {}

  async status(ctx: TenantContext): Promise<KhVoiceStatus> {
    const [stt, tr] = await Promise.all([
      this.transcripts.settings(ctx.tenantId),
      this.translation.status(ctx),
    ]);
    return { speechServer: !!stt, translation: tr.available };
  }

  async transcribe(
    ctx: TenantContext,
    audio: Buffer,
    mimeType: string | undefined,
    language: string | undefined,
    toEnglish: boolean,
  ): Promise<KhVoiceText> {
    await this.kh.canWrite(ctx);
    const type = (mimeType ?? '').toLowerCase();
    if (!CLIP_AUDIO.test(type) || !audio.length)
      throw new AppError('VALIDATION_FAILED', 'Send a short audio clip (audio/webm, ogg or mp4)');
    const s = await this.transcripts.settings(ctx.tenantId);
    if (!s)
      throw new AppError(
        'UNAVAILABLE',
        'Your workspace has no speech server. An administrator can add one in Integrations.',
        { reason: 'not_configured' },
      );
    await this.rateLimit.consume('voice_note', `${ctx.tenantId}:${ctx.userId}`);
    const spoken =
      language && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(language) ? khVoiceBase(language) : null;
    const client = new SttClient(
      // No language: the server finds out by itself.
      { ...s, language: spoken, timeoutMs: Math.min(s.timeoutMs, CLIP_TIMEOUT_MS) },
      this.transcripts.fetchImpl,
    );
    const args = [audio, clipFileName(type), type.split(';')[0]!] as const;
    try {
      const r =
        toEnglish && spoken !== 'en'
          ? await client.translateToEnglish(...args)
          : await client.transcribe(...args);
      return { text: cleanCaption(r.text, CLIP_TEXT_MAX), language: r.language };
    } catch (e) {
      if (!(e instanceof SttUnavailableError)) throw e;
      this.log.warn(`voice note clip failed: ${e.message}`);
      throw new AppError('UNAVAILABLE', 'The speech server didn’t answer.', { reason: 'engine' });
    }
  }

  async translate(ctx: TenantContext, body: unknown): Promise<{ text: string }> {
    await this.kh.canWrite(ctx);
    const { text, target } = parse(TranslateSchema, body);
    await this.rateLimit.consume('voice_note', `${ctx.tenantId}:${ctx.userId}`);
    return { text: await this.translation.translateOwnText(ctx, text, target) };
  }
}
