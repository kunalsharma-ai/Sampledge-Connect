import { z } from 'zod';
import { detectTextLanguage, sameLanguage } from './chat-display.js';
import { LANGUAGES, type LanguageCode } from './language.js';
import { ServerIdSchema } from './ids.js';

/**
 * Inline message translation (docs/translation.md), Teams-style: "Hindi · Translate · Never
 * translate Hindi" under a message, the translation shown in place of the text with
 * "Show original" and "Hide translation". A translation is only a view for the person who asked:
 * it never becomes a message, never reaches the sender and never changes the original.
 */

/** A BCP 47 tag such as "hi", "pt-BR" or "ckb" (detected languages can be outside our list). */
export const LanguageTagSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8}){0,2}$/, 'must be a language tag like "es" or "pt-BR"');

/** Languages you can translate into: every app language plus common regional variants. */
export const TRANSLATION_LANGUAGES: { code: string; name: string; native: string }[] = [
  ...LANGUAGES.map((l) => ({ code: l.code as string, name: l.name, native: l.native })),
  { code: 'en-GB', name: 'English (UK)', native: 'English (UK)' },
  { code: 'es-419', name: 'Spanish (Latin America)', native: 'Español (Latinoamérica)' },
  { code: 'fr-CA', name: 'French (Canada)', native: 'Français (Canada)' },
  { code: 'pt-BR', name: 'Portuguese (Brazil)', native: 'Português (Brasil)' },
].sort((a, b) => (a.code === 'en' ? -1 : b.code === 'en' ? 1 : a.name.localeCompare(b.name)));

const EXTRA_NAMES: Record<string, string> = {
  ckb: 'Kurdish (Central)',
  ku: 'Kurdish',
  kmr: 'Kurdish (Northern)',
  zh: 'Chinese',
  tl: 'Filipino',
  'zh-Hans': 'Chinese (Simplified)',
  'zh-Hant': 'Chinese (Traditional)',
};

/**
 * "Hindi", "Chinese (Traditional)", "Kurdish (Central)": English names for the label, the
 * "Never translate …" button and Settings. Unknown tags fall back to Intl, then the tag.
 */
export function translationLanguageName(tag: string | null | undefined): string {
  if (!tag) return 'Unknown language';
  const hit =
    TRANSLATION_LANGUAGES.find((l) => l.code.toLowerCase() === tag.toLowerCase()) ??
    TRANSLATION_LANGUAGES.find((l) => l.code.toLowerCase() === tag.toLowerCase().split('-')[0]);
  if (hit) return hit.name;
  if (EXTRA_NAMES[tag]) return EXTRA_NAMES[tag]!;
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

// ---------- your preferences ----------

export const TRANSLATION_SHOW_MODES = ['manual', 'auto'] as const;

export const TranslationPrefsSchema = z
  .object({
    /** Translate into this language; null = follow your app language. */
    language: LanguageTagSchema.nullable().default(null),
    /** Offer "Translate" under messages in other languages. Off keeps Translate in the menu. */
    suggest: z.boolean().default(true),
    /** manual: only after you press Translate; auto: translate as messages appear. */
    show: z.enum(TRANSLATION_SHOW_MODES).default('manual'),
    /** Languages never offered (or auto-translated). Base tags, e.g. "hi", "ckb". */
    never: z
      .array(LanguageTagSchema)
      .max(60)
      .default([])
      .transform((l) => [...new Set(l.map(baseTag))]),
  })
  .strict();
export type TranslationPrefs = z.output<typeof TranslationPrefsSchema>;
export type TranslationPrefsInput = z.input<typeof TranslationPrefsSchema>;

export const DEFAULT_TRANSLATION_PREFS: TranslationPrefs = {
  language: null,
  suggest: true,
  show: 'manual',
  never: [],
};

/** GET/PUT /v1/me/translation; every device hears `translation:changed`. */
export interface TranslationPrefsState {
  prefs: TranslationPrefs;
}

/** "zh-TW" stays itself (a different script); everything else drops its region: "pt-BR" → "pt". */
export function baseTag(tag: string): string {
  const t = tag.trim();
  if (/^zh/i.test(t)) return /tw|hk|hant/i.test(t) ? 'zh-TW' : 'zh-CN';
  return t.split('-')[0]!.toLowerCase();
}

/** The language translations go into: your pick, else your app language. */
export function translationTarget(prefs: TranslationPrefs, appLanguage: string): string {
  return prefs.language ?? appLanguage ?? 'en';
}

export function isNeverTranslated(prefs: TranslationPrefs, lang: string): boolean {
  const b = baseTag(lang);
  return prefs.never.some((n) => n === b);
}

/**
 * Whether a message shows "Hindi · Translate · Never translate Hindi" (and, with show 'auto',
 * is translated by itself): it is someone else's, its language is clear, it differs from your
 * target, you didn't turn suggestions off and you didn't say "Never translate" for it.
 * Returns the detected language, or null.
 */
export function translationSuggestion(
  text: string,
  prefs: TranslationPrefs,
  appLanguage: string,
): string | null {
  if (!prefs.suggest) return null;
  const lang = detectTextLanguage(text);
  if (!lang) return null;
  if (sameLanguage(lang, translationTarget(prefs, appLanguage))) return null;
  if (isNeverTranslated(prefs, lang)) return null;
  return lang;
}

/**
 * The languages of a mixed message ("Hindi + English"), line by line and sentence by sentence,
 * most used first. One entry for a single-language message; empty when unclear.
 */
export function detectLanguages(text: string): LanguageCode[] {
  const counts = new Map<LanguageCode, number>();
  const chunks = text
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/\n+|(?<=[.!?।؟。！？])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const c of chunks) {
    const l = detectTextLanguage(c);
    if (l) counts.set(l, (counts.get(l) ?? 0) + c.length);
  }
  const whole = detectTextLanguage(text);
  if (whole && !counts.size) counts.set(whole, 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([l]) => l);
}

// ---------- keeping formatting through a translation ----------

/**
 * A message split into what a translation engine should see ("text") and what must come back
 * exactly as written ("keep"): code snippets, links, @mentions, emoji, line breaks and the
 * spaces around them. Each line is translated on its own, so paragraphs, lists and mixed
 * languages (one per line) survive, and joinTranslation puts it back together.
 */
export type TranslationPiece = { kind: 'text' | 'keep'; value: string };

const KEEP_INLINE =
  /(https?:\/\/\S+|www\.\S+|@[\p{L}\p{N}_.-]+(?: [\p{Lu}][\p{L}'-]+)?|[\p{Extended_Pictographic}\u200d\ufe0f\u{1F3FB}-\u{1F3FF}]+|[*_~`>#-]+(?=\s)|^\s*(?:\d+[.)]|[-*•])\s+)/gmu;

export function splitForTranslation(text: string): TranslationPiece[] {
  const out: TranslationPiece[] = [];
  const push = (kind: TranslationPiece['kind'], value: string) => {
    if (!value) return;
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind === 'keep') last.value += value;
    else out.push({ kind, value });
  };
  // Code snippets stay as they are.
  const blocks = text.split(/(```[\s\S]*?```)/g);
  for (const block of blocks) {
    if (block.startsWith('```') && block.endsWith('```') && block.length >= 6) {
      push('keep', block);
      continue;
    }
    const lines = block.split(/(\r?\n)/);
    for (const line of lines) {
      if (/^\r?\n$/.test(line)) {
        push('keep', line);
        continue;
      }
      let at = 0;
      for (const m of line.matchAll(KEEP_INLINE)) {
        const i = m.index ?? 0;
        pushText(line.slice(at, i));
        push('keep', m[0]);
        at = i + m[0].length;
      }
      pushText(line.slice(at));
    }
  }
  return out;

  // Leading/trailing spaces and lines with no letters (numbers, dates, punctuation) are kept.
  function pushText(s: string) {
    if (!s) return;
    if (!/\p{L}/u.test(s)) return push('keep', s);
    const lead = s.match(/^\s*/)![0];
    const trail = s.match(/\s*$/)![0];
    push('keep', lead);
    push('text', s.slice(lead.length, s.length - trail.length));
    push('keep', trail);
  }
}

/** The pieces to send to the engine, in order. */
export const piecesToTranslate = (pieces: TranslationPiece[]) =>
  pieces.filter((p) => p.kind === 'text').map((p) => p.value);

/** Puts the translated pieces back between the kept ones. Wrong count = engine error. */
export function joinTranslation(pieces: TranslationPiece[], translated: string[]): string {
  let i = 0;
  const out = pieces.map((p) => {
    if (p.kind === 'keep') return p.value;
    const t = translated[i++];
    if (t === undefined) throw new Error('Translation came back incomplete');
    return t.replace(/\s*\n\s*/g, ' ').trim() || p.value;
  });
  if (i !== translated.length) throw new Error('Translation came back with extra lines');
  return out.join('');
}

// ---------- API ----------

/** POST /v1/translation/messages/:messageId */
export const TranslateMessageRequestSchema = z
  .object({
    /** Defaults to your translation language (Settings → Translation). */
    targetLanguage: LanguageTagSchema.optional(),
  })
  .strict();
export type TranslateMessageRequest = z.infer<typeof TranslateMessageRequestSchema>;

export const TRANSLATION_ENGINES = ['libretranslate', 'model'] as const;
export type TranslationEngine = (typeof TRANSLATION_ENGINES)[number];

export const MessageTranslationSchema = z.object({
  messageId: ServerIdSchema,
  /** Detected language of the original (null: could not tell). */
  sourceLanguage: z.string().nullable(),
  /** Every language found in a mixed message, most used first. */
  sourceLanguages: z.array(z.string()),
  targetLanguage: z.string(),
  /** null when the message is already in the target language (nothing to translate). */
  text: z.string().nullable(),
  engine: z.enum(TRANSLATION_ENGINES),
  /** Served from the cache (no engine call). */
  cached: z.boolean(),
});
export type MessageTranslation = z.infer<typeof MessageTranslationSchema>;

/** GET /v1/translation/status: whether Translate can work here (an admin set up a server). */
export interface TranslationStatus {
  available: boolean;
  engine: TranslationEngine | null;
  /** Shown to people when it isn't available. */
  reason: string | null;
}

export const TRANSLATION_INTEGRATION_ID = 'translation.server';
