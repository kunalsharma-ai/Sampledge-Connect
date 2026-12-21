import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRANSLATION_PREFS as D,
  TranslationPrefsSchema,
  baseTag,
  detectLanguages,
  isNeverTranslated,
  joinTranslation,
  piecesToTranslate,
  splitForTranslation,
  translationLanguageName,
  translationSuggestion,
  translationTarget,
} from './index.js';

/** A fake engine: upper-cases each piece so we can see what was sent. */
const roundTrip = (text: string) => {
  const pieces = splitForTranslation(text);
  return joinTranslation(
    pieces,
    piecesToTranslate(pieces).map((p) => p.toUpperCase()),
  );
};

describe('translation preferences', () => {
  it('defaults, dedupes never-translate languages to base tags and refuses extras', () => {
    expect(TranslationPrefsSchema.parse({})).toEqual(D);
    expect(
      TranslationPrefsSchema.parse({ never: ['hi', 'HI-in', 'pt-BR', 'zh-TW'] }).never,
    ).toEqual(['hi', 'pt', 'zh-TW']);
    expect(TranslationPrefsSchema.safeParse({ extra: 1 }).success).toBe(false);
    expect(TranslationPrefsSchema.safeParse({ never: ['not a tag'] }).success).toBe(false);
    expect(TranslationPrefsSchema.safeParse({ show: 'always' }).success).toBe(false);
  });

  it('targets your pick, else your app language', () => {
    expect(translationTarget(D, 'hi')).toBe('hi');
    expect(translationTarget({ ...D, language: 'pt-BR' }, 'hi')).toBe('pt-BR');
  });

  it('keeps Chinese scripts apart and drops other regions', () => {
    expect(baseTag('zh-Hant')).toBe('zh-TW');
    expect(baseTag('zh')).toBe('zh-CN');
    expect(baseTag('es-419')).toBe('es');
  });
});

describe('translation suggestion (detection + never translate)', () => {
  const hindi = 'नमस्ते, आज की मीटिंग कितने बजे है?';
  it('suggests for another language than yours', () => {
    expect(translationSuggestion(hindi, D, 'en')).toBe('hi');
    expect(translationSuggestion('¿Dónde está la reunión de hoy? Gracias por todo', D, 'en')).toBe(
      'es',
    );
  });
  it('stays quiet in your own language, when unsure, or with suggestions off', () => {
    expect(translationSuggestion(hindi, D, 'hi')).toBeNull();
    expect(translationSuggestion(hindi, { ...D, language: 'hi' }, 'en')).toBeNull();
    expect(translationSuggestion('ok 👍', D, 'en')).toBeNull();
    expect(translationSuggestion(hindi, { ...D, suggest: false }, 'en')).toBeNull();
  });
  it('never translate applies to every message in that language and its regions', () => {
    const p = TranslationPrefsSchema.parse({ never: ['hi'] });
    expect(translationSuggestion(hindi, p, 'en')).toBeNull();
    expect(isNeverTranslated(p, 'hi-IN')).toBe(true);
    expect(translationSuggestion('Это очень хорошая идея, давайте сделаем это', p, 'en')).toBe(
      'ru',
    );
  });
  it('finds every language in a mixed message', () => {
    expect(
      detectLanguages('Hello team, the report is ready for review.\nकल की मीटिंग में हम इसे देखेंगे।'),
    ).toEqual(['en', 'hi']);
    expect(detectLanguages('🙂')).toEqual([]);
  });
  it('names languages, including ones outside the app list', () => {
    expect(translationLanguageName('zh-TW')).toBe('Chinese (Traditional)');
    expect(translationLanguageName('pt-BR')).toBe('Portuguese (Brazil)');
    expect(translationLanguageName('ckb')).toBe('Kurdish (Central)');
    expect(translationLanguageName('hi-IN')).toBe('Hindi');
  });
});

describe('keeping formatting through a translation', () => {
  it('keeps line breaks, emoji, links, mentions, list markers and numbers-only lines', () => {
    const text =
      'Hola equipo 👋\n\n1. Revisar el informe https://x.io/r?id=4\n- Llamar a @Ravi Kumar mañana 🎉\n12/05/2026 10:30';
    expect(roundTrip(text)).toBe(
      'HOLA EQUIPO 👋\n\n1. REVISAR EL INFORME https://x.io/r?id=4\n- LLAMAR A @Ravi Kumar MAÑANA 🎉\n12/05/2026 10:30',
    );
  });
  it('never sends code snippets to the engine', () => {
    const text = 'Prueba esto:\n```js\nconst hola = 1\n```\nGracias';
    expect(piecesToTranslate(splitForTranslation(text))).toEqual(['Prueba esto:', 'Gracias']);
    expect(roundTrip(text)).toBe('PRUEBA ESTO:\n```js\nconst hola = 1\n```\nGRACIAS');
  });
  it('handles empty, emoji-only and very long messages', () => {
    expect(piecesToTranslate(splitForTranslation(''))).toEqual([]);
    expect(piecesToTranslate(splitForTranslation('🎉🎉 👍'))).toEqual([]);
    const long = Array.from({ length: 40 }, (_, i) => `Párrafo ${i} con texto.`).join('\n\n');
    expect(roundTrip(long).split('\n\n')).toHaveLength(40);
  });
  it('refuses an engine reply with the wrong number of pieces', () => {
    const pieces = splitForTranslation('Uno\nDos');
    expect(() => joinTranslation(pieces, ['One'])).toThrow(/incomplete/);
    expect(() => joinTranslation(pieces, ['One', 'Two', 'Three'])).toThrow(/extra/);
  });
});
