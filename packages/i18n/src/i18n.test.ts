import { describe, expect, it } from 'vitest';
import { LANGUAGES, matchLanguage } from '@sampledge/contracts';
import { createTranslator, format, placeholders, setProductName } from './translate.js';
import { createFormatters, intlLocaleFor } from './format.js';
import { CATALOG_LANGUAGES, loadCatalog } from './catalogs/index.js';
import { activate, getActive, t } from './runtime.js';
import keys from './keys.json' with { type: 'json' };

describe('format', () => {
  it('fills variables and plurals', () => {
    expect(format('Hello {name}', { name: 'Asha' }, 'en')).toBe('Hello Asha');
    const files = '{count, plural, =0 {No files} one {# file} other {# files}}';
    expect(format(files, { count: 0 }, 'en')).toBe('No files');
    expect(format(files, { count: 1 }, 'en')).toBe('1 file');
    expect(format(files, { count: 1200 }, 'en')).toBe('1,200 files');
    expect(format('{n} new', { n: 1234567 }, 'en-IN')).toBe('12,34,567 new');
    expect(format('{g, select, female {She} other {They}} replied', { g: 'x' }, 'en')).toBe(
      'They replied',
    );
  });

  it('uses each language’s plural rules', () => {
    const msg = '{n, plural, one {one} few {few} many {many} other {other}}';
    expect(format(msg, { n: 3 }, 'ru')).toBe('few');
    expect(format(msg, { n: 5 }, 'ru')).toBe('many');
    expect(format(msg, { n: 3 }, 'ar')).toBe('few');
  });

  it('falls back to English when a string is not translated', () => {
    const tr = createTranslator({ Send: 'भेजें' }, 'hi');
    expect(tr('Send')).toBe('भेजें');
    expect(tr('Archive')).toBe('Archive');
  });

  it('lists placeholders, including inside plurals', () => {
    expect(placeholders('{count, plural, one {# by {name}} other {# by {name}}}')).toEqual([
      'count',
      'name',
    ]);
  });
});

describe('languages', () => {
  it('matches device languages to supported ones', () => {
    expect(matchLanguage(['hi-IN', 'en-IN'])).toBe('hi');
    expect(matchLanguage(['zh-Hant-TW'])).toBe('zh-TW');
    expect(matchLanguage(['zh-CN'])).toBe('zh-CN');
    expect(matchLanguage(['zh'])).toBe('zh-CN');
    expect(matchLanguage(['pt-BR'])).toBe('pt');
    expect(matchLanguage(['tl-PH'])).toBe('fil');
    expect(matchLanguage(['xx', 'yy'])).toBe('en');
  });

  it('keeps the device region when it is the same language', () => {
    expect(intlLocaleFor('en', ['en-IN'])).toBe('en-IN');
    expect(intlLocaleFor('hi', ['en-IN'])).toBe('hi');
    expect(intlLocaleFor('zh-TW', ['zh-TW'])).toBe('zh-TW');
  });

  it('has a catalog for every language but English', () => {
    expect(new Set(CATALOG_LANGUAGES)).toEqual(
      new Set(LANGUAGES.filter((l) => l.code !== 'en').map((l) => l.code)),
    );
  });
});

describe('formatters', () => {
  it('writes dates and numbers the language’s way', () => {
    const d = new Date(Date.UTC(2026, 11, 10, 12));
    expect(createFormatters('en-IN').number(1234567)).toBe('12,34,567');
    expect(createFormatters('de').number(1234.5)).toBe('1.234,5');
    expect(createFormatters('ar').number(12)).toMatch(/١٢|12/);
    expect(createFormatters('ja').date(d, 'long')).toContain('2026');
    expect(createFormatters('en').relative(Date.now() - 5 * 60_000)).toBe('5 minutes ago');
    expect(createFormatters('en').duration(3909)).toBe('1:05:09');
  });
});

describe('catalogs', () => {
  it.each(CATALOG_LANGUAGES)('%s keeps every {placeholder} of the English text', async (code) => {
    const catalog = (await loadCatalog(code)) ?? {};
    const bad = Object.entries(catalog).filter(
      ([k, v]) => v && placeholders(k).join() !== placeholders(v).join(),
    );
    expect(bad).toEqual([]);
  });

  it('switches the active language for code outside React', async () => {
    await activate('hi');
    expect(getActive().language).toBe('hi');
    expect(getActive().dir).toBe('ltr');
    await activate('ar');
    expect(getActive().dir).toBe('rtl');
    await activate('en');
    expect(t('Send')).toBe('Send');
  });

  it('the key list is sorted and unique', () => {
    expect([...new Set(keys)].sort((a, b) => a.localeCompare(b, 'en'))).toEqual(keys);
  });
});

describe('product name', () => {
  it('is the one of the installation, also in sentences made before', () => {
    const t = createTranslator({ 'Welcome to SampConnect': 'SampConnect में आपका स्वागत है' }, 'hi');
    setProductName('SAM Connect');
    expect(t('Welcome to SampConnect')).toBe('SAM Connect में आपका स्वागत है');
    setProductName('SampConnect');
    expect(t('Welcome to SampConnect')).toBe('SampConnect में आपका स्वागत है');
  });
});
