import type { TranslationEngine } from '@sampledge/contracts';
import { ModelEngine, type AiModelSettings } from '../ai/model.js';
import { assertSafeModelUrl } from '../ai/settings.js';

/** The engine could not answer (down, timeout, bad reply). The person sees a friendly Retry. */
export class TranslationUnavailableError extends Error {}
/** The engine answered but cannot translate into this language. */
export class TranslationUnsupportedError extends Error {}

export interface TranslatorImpl {
  readonly kind: TranslationEngine;
  /** One translation per piece, same order. Source is detected per piece (mixed messages). */
  translate(pieces: string[], target: string): Promise<{ texts: string[]; detected: string[] }>;
  /** The language of a text, when the engine can tell (null: can't). */
  detect(text: string): Promise<string | null>;
  test(): Promise<{ ok: boolean; message: string }>;
}

export interface LibreTranslateSettings {
  baseUrl: string;
  apiKey: string | null;
  timeoutMs: number;
}

/**
 * LibreTranslate (https://github.com/LibreTranslate/LibreTranslate): free, open source,
 * self-hosted (Argos models, runs on CPU). Messages go only to the organization's own server.
 */
export class LibreTranslateEngine implements TranslatorImpl {
  readonly kind = 'libretranslate' as const;
  private readonly base: string;
  private languages: { at: number; codes: Set<string> } | null = null;

  constructor(
    private readonly s: LibreTranslateSettings,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    assertSafeModelUrl(s.baseUrl);
    this.base = s.baseUrl.replace(/\/+$/, '');
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: object): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.base}${path}`, {
        method,
        headers: body ? { 'content-type': 'application/json' } : {},
        body: body
          ? JSON.stringify(this.s.apiKey ? { ...body, api_key: this.s.apiKey } : body)
          : undefined,
        signal: AbortSignal.timeout(this.s.timeoutMs),
      });
    } catch (e) {
      const name = (e as Error).name;
      throw new TranslationUnavailableError(
        name === 'TimeoutError' || name === 'AbortError'
          ? 'The translation server took too long to answer'
          : 'Cannot reach the translation server',
      );
    }
    if (!res.ok) {
      // The server's own message can name an unsupported language; never echo bodies otherwise.
      let detail = '';
      try {
        detail = String(((await res.json()) as { error?: unknown }).error ?? '');
      } catch {
        /* not JSON */
      }
      if (res.status === 400 && /language|not supported/i.test(detail))
        throw new TranslationUnsupportedError(detail.slice(0, 160));
      throw new TranslationUnavailableError(`Translation server returned HTTP ${res.status}`);
    }
    try {
      return (await res.json()) as T;
    } catch {
      throw new TranslationUnavailableError('The translation server sent an unreadable answer');
    }
  }

  private async codes(): Promise<Set<string>> {
    if (this.languages && Date.now() - this.languages.at < 10 * 60_000) return this.languages.codes;
    const list = await this.call<{ code: string }[]>('GET', '/languages');
    const codes = new Set(list.map((l) => l.code));
    this.languages = { at: Date.now(), codes };
    return codes;
  }

  /** Our tag → the server's code (zh-CN → zh-Hans or zh, fil → tl, pt-BR → pt-BR or pt). */
  async engineCode(tag: string): Promise<string> {
    const codes = await this.codes();
    const lower = tag.toLowerCase();
    const candidates = lower.startsWith('zh')
      ? /tw|hk|hant/.test(lower)
        ? ['zh-Hant', 'zt', 'zh-TW', 'zh']
        : ['zh-Hans', 'zh', 'zh-CN']
      : lower === 'fil'
        ? ['tl', 'fil']
        : [tag, lower, lower.split('-')[0]!];
    const hit = candidates.find((c) => codes.has(c));
    if (!hit) throw new TranslationUnsupportedError(`The translation server has no ${tag}`);
    return hit;
  }

  async translate(pieces: string[], target: string) {
    if (!pieces.length) return { texts: [], detected: [] };
    const r = await this.call<{
      translatedText: string | string[];
      detectedLanguage?: { language: string } | { language: string }[];
    }>('POST', '/translate', {
      q: pieces,
      source: 'auto',
      target: await this.engineCode(target),
      format: 'text',
    });
    const texts = Array.isArray(r.translatedText) ? r.translatedText : [r.translatedText];
    if (texts.length !== pieces.length || texts.some((t) => typeof t !== 'string'))
      throw new TranslationUnavailableError('The translation server sent an incomplete answer');
    const d = r.detectedLanguage;
    const detected = (Array.isArray(d) ? d : d ? [d] : []).map((x) => fromEngine(x.language));
    return { texts, detected };
  }

  async detect(text: string): Promise<string | null> {
    const r = await this.call<{ language: string; confidence: number }[]>('POST', '/detect', {
      q: text.slice(0, 2000),
    });
    const top = r[0];
    return top && top.confidence >= 50 ? fromEngine(top.language) : null;
  }

  async test() {
    try {
      const n = (await this.call<unknown[]>('GET', '/languages')).length;
      this.languages = null;
      return { ok: true, message: `Connected. The server knows ${n} languages.` };
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }
  }
}

/** Server codes back to ours. */
function fromEngine(code: string): string {
  if (code === 'zh-Hans' || code === 'zh') return 'zh-CN';
  if (code === 'zh-Hant' || code === 'zt') return 'zh-TW';
  if (code === 'tl') return 'fil';
  return code;
}

/**
 * The organization's own AI model server (Administration › Integrations › AI model server),
 * used for translation when an admin picks it here. Detection is left to SampConnect.
 */
export class ModelTranslator implements TranslatorImpl {
  readonly kind = 'model' as const;
  private readonly model: ModelEngine;
  constructor(settings: AiModelSettings, fetchImpl: typeof fetch = fetch) {
    this.model = new ModelEngine(settings, fetchImpl);
  }
  async translate(pieces: string[], target: string) {
    if (!pieces.length) return { texts: [], detected: [] };
    try {
      const texts =
        pieces.length === 1
          ? [(await this.model.translate(pieces[0]!, target)) ?? '']
          : await this.model.translateLines(pieces, target);
      return { texts, detected: [] };
    } catch (e) {
      throw new TranslationUnavailableError((e as Error).message);
    }
  }
  async detect() {
    return null;
  }
  test() {
    return this.model.test();
  }
}
