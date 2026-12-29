import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  DEFAULT_TRANSLATION_PREFS,
  TRANSLATION_INTEGRATION_ID,
  TranslateMessageRequestSchema,
  TranslationPrefsSchema,
  baseTag,
  detectLanguages,
  joinTranslation,
  piecesToTranslate,
  sameLanguage,
  splitForTranslation,
  translationLanguageName,
  translationTarget,
  type IntegrationProviderDef,
  type IntegrationValues,
  type MessageTranslation,
  type TranslationStatus,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { decryptSecret, encryptSecret } from '../integration-settings/cipher.js';
import { RateLimitService } from '../redis/redis.module.js';
import { AI_SETTINGS_SOURCE, type AiSettingsSource } from '../ai/settings.js';
import {
  LibreTranslateEngine,
  ModelTranslator,
  TranslationUnsupportedError,
  type TranslatorImpl,
} from './engines.js';

/** Administration › Integrations › Message translation. Stored in the database, never env. */
export const TRANSLATION_PROVIDER: IntegrationProviderDef = {
  id: TRANSLATION_INTEGRATION_ID,
  label: 'Message translation',
  description:
    'Translate chat messages for each person (Translate under a message). Messages go only to your own server: LibreTranslate (free, open source, self-hosted) or your AI model server. Translations are never sent to anyone and never change the message.',
  category: 'ai',
  scopes: ['tenant', 'platform'],
  testable: true,
  fields: [
    {
      key: 'engine',
      label: 'Engine',
      type: 'select',
      default: 'libretranslate',
      options: [
        { value: 'libretranslate', label: 'LibreTranslate (self-hosted)' },
        { value: 'model', label: 'My AI model server (Integrations › AI model server)' },
      ],
    },
    {
      key: 'baseUrl',
      label: 'LibreTranslate URL',
      type: 'url',
      placeholder: 'http://libretranslate:5000',
      help: 'Your LibreTranslate server (docs/translation.md has the one-line Docker setup). Not needed for the AI model server.',
    },
    {
      key: 'apiKey',
      label: 'API key',
      type: 'secret',
      help: 'Only if your LibreTranslate server requires keys. Stored encrypted.',
    },
    {
      key: 'timeoutMs',
      label: 'Timeout (ms)',
      type: 'number',
      default: 15000,
      min: 1000,
      max: 120000,
    },
    {
      key: 'cacheDays',
      label: 'Keep translations for (days)',
      type: 'number',
      default: 7,
      min: 0,
      max: 30,
      help: 'Saves repeat work: a translated message is stored encrypted and reused for people who can read it. 0 keeps nothing.',
    },
  ],
};

const DAY = 86_400_000;
const MAX_CHARS = 8000;

type Setup =
  { ok: true; engine: TranslatorImpl; cacheDays: number } | { ok: false; reason: string };

/**
 * Translates one message for the person asking (docs/translation.md). Only people who can read
 * the message can translate it; deleted and temporary messages can't be. A translation is a
 * view: it is never stored as a message, never sent to the sender, and the original is untouched.
 * Same message + same text + same target = one engine call (in-flight requests are shared and
 * the result is cached encrypted for the admin's chosen days).
 */
@Injectable()
export class TranslationService implements OnModuleInit {
  private readonly log = new Logger('TranslationService');
  private readonly setups = new Map<string, { at: number; setup: Setup }>();
  private readonly inflight = new Map<string, Promise<MessageTranslation>>();

  constructor(
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly store: IntegrationSettingsService,
    private readonly rateLimit: RateLimitService,
    @Inject(AI_SETTINGS_SOURCE) private readonly aiSettings: AiSettingsSource,
  ) {}

  onModuleInit() {
    this.store.register(TRANSLATION_PROVIDER, {
      test: async (values, tenantId) => {
        const s = await this.build(values, tenantId);
        return s.ok ? s.engine.test() : { ok: false, message: s.reason };
      },
    });
    this.store.onChange(TRANSLATION_INTEGRATION_ID, () => this.setups.clear());
    this.aiSettings.onChange?.(() => this.setups.clear());
  }

  /** Test hook: swap the HTTP client the engines use. */
  fetchImpl: typeof fetch = (...a) => fetch(...a);

  private async build(values: IntegrationValues, tenantId: string | null): Promise<Setup> {
    const cacheDays = Math.max(0, Math.min(30, Number(values.cacheDays ?? 7) || 0));
    const timeoutMs = Math.max(1000, Math.min(120000, Number(values.timeoutMs ?? 15000) || 15000));
    try {
      if (values.engine === 'model') {
        const s = tenantId ? await this.aiSettings.get(tenantId) : null;
        if (!s)
          return {
            ok: false,
            reason: 'Translation uses the AI model server, which is not set up.',
          };
        return { ok: true, engine: new ModelTranslator(s, this.fetchImpl), cacheDays };
      }
      const baseUrl = typeof values.baseUrl === 'string' ? values.baseUrl.trim() : '';
      if (!baseUrl) return { ok: false, reason: 'The LibreTranslate URL is missing.' };
      const apiKey = typeof values.apiKey === 'string' && values.apiKey ? values.apiKey : null;
      return {
        ok: true,
        engine: new LibreTranslateEngine({ baseUrl, apiKey, timeoutMs }, this.fetchImpl),
        cacheDays,
      };
    } catch (e) {
      return { ok: false, reason: (e as Error).message };
    }
  }

  private async setup(tenantId: string): Promise<Setup> {
    const hit = this.setups.get(tenantId);
    if (hit && Date.now() - hit.at < 60_000) return hit.setup;
    const r = await this.store.get(tenantId, TRANSLATION_INTEGRATION_ID);
    const setup: Setup = r?.enabled
      ? await this.build(r.values, tenantId)
      : {
          ok: false,
          reason:
            'Translation is not set up for your organization. An admin can turn it on in Settings › Integrations.',
        };
    this.setups.set(tenantId, { at: Date.now(), setup });
    return setup;
  }

  async status(ctx: TenantContext): Promise<TranslationStatus> {
    const s = await this.setup(ctx.tenantId);
    return s.ok
      ? { available: true, engine: s.engine.kind, reason: null }
      : { available: false, engine: null, reason: s.reason };
  }

  /**
   * Translates text the person wrote or dictated themselves (Knowledge Hub voice notes). Goes to
   * the organization's own engine only; nothing is cached or stored.
   */
  async translateOwnText(ctx: TenantContext, text: string, target: string): Promise<string> {
    const setup = await this.setup(ctx.tenantId);
    if (!setup.ok) throw new AppError('UNAVAILABLE', setup.reason, { reason: 'not_configured' });
    const segments = splitForTranslation(text);
    const { texts } = await setup.engine
      .translate(piecesToTranslate(segments), target)
      .catch((e: unknown) => {
        this.log.warn(`voice note translation failed: ${(e as Error).message}`);
        throw new AppError('UNAVAILABLE', 'Translation isn’t available right now.', {
          reason: e instanceof TranslationUnsupportedError ? 'language' : 'engine',
        });
      });
    return joinTranslation(segments, texts);
  }

  async translateMessage(
    ctx: TenantContext,
    messageId: string,
    input: unknown,
  ): Promise<MessageTranslation> {
    const req = parse(TranslateMessageRequestSchema, input ?? {});
    const t = this.db.for(ctx.tenantId);
    const m = await t.messages.findOne({ _id: messageId });
    if (!m || m.deletedAt) throw notFound('Message');
    await this.conversations.authorize(ctx, m.conversationId, 'conversation.read').catch(() => {
      throw notFound('Message');
    });
    if (m.metadata?.temporary)
      throw new AppError('FORBIDDEN', 'Temporary messages are not translated.');
    let target = req.targetLanguage;
    if (!target) {
      const u = await t.users.findOne(
        { _id: ctx.userId },
        { projection: { translation: 1, language: 1 } },
      );
      const p = TranslationPrefsSchema.safeParse(u?.translation ?? {});
      target = translationTarget(
        p.success ? p.data : DEFAULT_TRANSLATION_PREFS,
        typeof u?.language === 'string' ? u.language : 'en',
      );
    }
    const text = m.content?.text ?? '';
    if (!text.trim())
      throw new AppError('VALIDATION_FAILED', 'This message has no text to translate.');
    if (text.length > MAX_CHARS)
      throw new AppError('PAYLOAD_TOO_LARGE', 'This message is too long to translate.');

    const setup = await this.setup(ctx.tenantId);
    if (!setup.ok) throw new AppError('UNAVAILABLE', setup.reason, { reason: 'not_configured' });
    await this.rateLimit.consume('translate', `${ctx.tenantId}:${ctx.userId}`);

    const textHash = createHash('sha256').update(text).digest('hex');
    const key = createHash('sha256')
      .update(`${m._id}|${textHash}|${target}|${setup.engine.kind}`)
      .digest('hex');
    const base = { messageId: m._id, targetLanguage: target, engine: setup.engine.kind };

    // Already in your language: nothing to translate (no engine call).
    const local = detectLanguages(text);
    if (local.length && local.every((l) => sameLanguage(l, target!)))
      return {
        ...base,
        sourceLanguage: local[0]!,
        sourceLanguages: local,
        text: null,
        cached: false,
      };

    if (setup.cacheDays > 0) {
      const hit = await t.message_translations.findOne({ key });
      if (hit && hit.expiresAt > new Date()) {
        try {
          return {
            ...base,
            sourceLanguage: hit.sourceLanguage,
            sourceLanguages: hit.sourceLanguages,
            text: hit.text === null ? null : decryptSecret(hit.text),
            cached: true,
          };
        } catch {
          /* key rotated: translate again */
        }
      }
    }

    const running = this.inflight.get(key);
    if (running) return running;
    const job = this.run(setup.engine, text, target, local)
      .then(async (r) => {
        if (setup.cacheDays > 0)
          await t.message_translations
            .updateOne(
              { key },
              {
                $set: {
                  messageId: m._id,
                  conversationId: m.conversationId,
                  targetLanguage: target!,
                  sourceLanguage: r.sourceLanguage,
                  sourceLanguages: r.sourceLanguages,
                  text: r.text === null ? null : encryptSecret(r.text),
                  engine: setup.engine.kind,
                  createdAt: new Date(),
                  expiresAt: new Date(Date.now() + setup.cacheDays * DAY),
                },
              },
              { upsert: true },
            )
            .catch((e: Error) => this.log.warn(`translation cache write failed: ${e.message}`));
        return { ...base, ...r, cached: false };
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, job);
    return job;
  }

  private async run(
    engine: TranslatorImpl,
    text: string,
    target: string,
    local: string[],
  ): Promise<{ sourceLanguage: string | null; sourceLanguages: string[]; text: string | null }> {
    try {
      let languages = local;
      if (!languages.length) {
        const d = await engine.detect(text).catch(() => null);
        if (d) languages = [d];
      }
      if (languages.length && languages.every((l) => sameLanguage(l, target)))
        return { sourceLanguage: languages[0]!, sourceLanguages: languages, text: null };
      const pieces = splitForTranslation(text);
      const send = piecesToTranslate(pieces);
      if (!send.length)
        throw new AppError('VALIDATION_FAILED', 'There are no words in this message to translate.');
      const r = await engine.translate(send, target);
      const out = joinTranslation(pieces, r.texts);
      if (!languages.length) {
        const seen = [...new Set(r.detected.map(baseTag))].filter((l) => l !== 'auto');
        languages = seen
          .filter((l) => !sameLanguage(l, target))
          .concat(seen.filter((l) => sameLanguage(l, target)));
      }
      // The engine changed nothing: the text was already in your language.
      if (out.trim() === text.trim() && languages.every((l) => sameLanguage(l, target)))
        return { sourceLanguage: languages[0] ?? null, sourceLanguages: languages, text: null };
      return { sourceLanguage: languages[0] ?? null, sourceLanguages: languages, text: out };
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (e instanceof TranslationUnsupportedError)
        throw new AppError(
          'VALIDATION_FAILED',
          `Your organization's translation server can't translate into ${translationLanguageName(target)} yet.`,
        );
      this.log.warn(`translation failed: ${(e as Error).message}`);
      throw new AppError(
        'UNAVAILABLE',
        'Translation isn’t available right now. Check your connection and try again.',
        { reason: 'engine' },
      );
    }
  }
}
