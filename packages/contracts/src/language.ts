import { z } from 'zod';

/**
 * The languages SampConnect speaks. Each person picks one from the header (or the sign-in
 * page); it is saved to the account and follows them to every device (`language:changed`).
 * Codes are BCP 47 tags. `dir` is the writing direction the layout flips to.
 */
export interface LanguageInfo {
  code: string;
  /** Name in English, for search and for admins. */
  name: string;
  /** Name in the language itself, shown in the picker. */
  native: string;
  dir: 'ltr' | 'rtl';
  /** Where the language is mostly spoken, for grouping in the picker. */
  region: 'india' | 'world';
}

export const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English', dir: 'ltr', region: 'world' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', dir: 'ltr', region: 'india' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', dir: 'ltr', region: 'india' },
  { code: 'mr', name: 'Marathi', native: 'मराठी', dir: 'ltr', region: 'india' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', dir: 'ltr', region: 'india' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', dir: 'ltr', region: 'india' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', dir: 'ltr', region: 'india' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', dir: 'ltr', region: 'india' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം', dir: 'ltr', region: 'india' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', dir: 'ltr', region: 'india' },
  { code: 'or', name: 'Odia', native: 'ଓଡ଼ିଆ', dir: 'ltr', region: 'india' },
  { code: 'as', name: 'Assamese', native: 'অসমীয়া', dir: 'ltr', region: 'india' },
  { code: 'ur', name: 'Urdu', native: 'اردو', dir: 'rtl', region: 'india' },
  { code: 'ne', name: 'Nepali', native: 'नेपाली', dir: 'ltr', region: 'world' },
  { code: 'ar', name: 'Arabic', native: 'العربية', dir: 'rtl', region: 'world' },
  { code: 'he', name: 'Hebrew', native: 'עברית', dir: 'rtl', region: 'world' },
  { code: 'fa', name: 'Persian', native: 'فارسی', dir: 'rtl', region: 'world' },
  { code: 'es', name: 'Spanish', native: 'Español', dir: 'ltr', region: 'world' },
  { code: 'fr', name: 'French', native: 'Français', dir: 'ltr', region: 'world' },
  { code: 'de', name: 'German', native: 'Deutsch', dir: 'ltr', region: 'world' },
  { code: 'pt', name: 'Portuguese', native: 'Português', dir: 'ltr', region: 'world' },
  { code: 'it', name: 'Italian', native: 'Italiano', dir: 'ltr', region: 'world' },
  { code: 'nl', name: 'Dutch', native: 'Nederlands', dir: 'ltr', region: 'world' },
  { code: 'ru', name: 'Russian', native: 'Русский', dir: 'ltr', region: 'world' },
  { code: 'uk', name: 'Ukrainian', native: 'Українська', dir: 'ltr', region: 'world' },
  { code: 'pl', name: 'Polish', native: 'Polski', dir: 'ltr', region: 'world' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', dir: 'ltr', region: 'world' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', native: '简体中文', dir: 'ltr', region: 'world' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', native: '繁體中文', dir: 'ltr', region: 'world' },
  { code: 'ja', name: 'Japanese', native: '日本語', dir: 'ltr', region: 'world' },
  { code: 'ko', name: 'Korean', native: '한국어', dir: 'ltr', region: 'world' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia', dir: 'ltr', region: 'world' },
  { code: 'ms', name: 'Malay', native: 'Bahasa Melayu', dir: 'ltr', region: 'world' },
  { code: 'th', name: 'Thai', native: 'ไทย', dir: 'ltr', region: 'world' },
  { code: 'vi', name: 'Vietnamese', native: 'Tiếng Việt', dir: 'ltr', region: 'world' },
  { code: 'fil', name: 'Filipino', native: 'Filipino', dir: 'ltr', region: 'world' },
  { code: 'sw', name: 'Swahili', native: 'Kiswahili', dir: 'ltr', region: 'world' },
] as const satisfies readonly LanguageInfo[];

export type AppLanguage = (typeof LANGUAGES)[number];
export type LanguageCode = AppLanguage['code'];
export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code) as [LanguageCode, ...LanguageCode[]];
export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export const AppLanguageSchema = z.enum(LANGUAGE_CODES);

export function isLanguageCode(v: unknown): v is LanguageCode {
  return typeof v === 'string' && (LANGUAGE_CODES as string[]).includes(v);
}

export function languageInfo(code: LanguageCode): AppLanguage {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

export function isRtl(code: LanguageCode): boolean {
  return languageInfo(code).dir === 'rtl';
}

/**
 * The supported language closest to a list of preferred tags (navigator.languages, the phone's
 * locales): exact tag, then Chinese script/region, then the base language. English otherwise.
 */
export function matchLanguage(preferred: readonly string[]): LanguageCode {
  for (const raw of preferred) {
    const tag = raw.replace('_', '-');
    const exact = LANGUAGE_CODES.find((c) => c.toLowerCase() === tag.toLowerCase());
    if (exact) return exact;
    const [base = '', ...rest] = tag.toLowerCase().split('-');
    if (base === 'zh') {
      const traditional = rest.some((p) => p === 'hant' || p === 'tw' || p === 'hk' || p === 'mo');
      return traditional ? 'zh-TW' : 'zh-CN';
    }
    if (base === 'tl') return 'fil';
    if (base === 'iw') return 'he';
    if (base === 'in') return 'id';
    const b = LANGUAGE_CODES.find((c) => c === base);
    if (b) return b;
  }
  return DEFAULT_LANGUAGE;
}

/** PUT /v1/me/language body; null goes back to following the device's language. */
export const SetLanguageRequestSchema = z
  .object({ language: AppLanguageSchema.nullable() })
  .strict();
export type SetLanguageRequest = z.infer<typeof SetLanguageRequestSchema>;

/** GET/PUT /v1/me/language, and the `language:changed` event to the person's devices. */
export interface LanguageState {
  language: LanguageCode | null;
}
