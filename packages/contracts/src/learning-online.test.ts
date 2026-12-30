import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LEARN_NEWS_POLICY as policy,
  LEARN_NEWS_CATS,
  LEARN_NEWS_DAY_MS,
  LEARN_NEWS_WINDOW_MS,
  learnLooksFrench,
  learnNewsToday,
  LEARN_NEWS_MAIN,
  LEARN_NEWS_SOURCES,
  LEARN_LICENCE_IDS,
  LearnBookQuerySchema,
  LearnNewsPolicySchema,
  LearnNewsQuerySchema,
  LearnNewsSourceSchema,
  learnBookBarred,
  learnBookRules,
  learnLangOf,
  learnNewsBlocked,
  learnLooksEnglish,
  learnNewsCats,
  learnNewsHard,
  learnNewsHost,
  learnNewsLangs,
  learnNewsSources,
  learnPublicDomain,
  learnSuggestLangs,
  type LearnFilePhoto,
} from './index.js';

describe('language to start with', () => {
  it('follows the country, with the browser’s own language first', () => {
    expect(learnSuggestLangs('IN', ['hi-IN', 'en'], policy).slice(0, 2)).toEqual(['hi', 'en']);
    expect(learnSuggestLangs('FR', ['en-US'], policy)[0]).toBe('fr');
    expect(learnSuggestLangs('BR', [], policy)).toEqual(['pt']);
  });
  it('works without a country, and never offers what is switched off', () => {
    expect(learnSuggestLangs(null, ['de-DE'], policy)).toEqual(['de', 'en']);
    expect(learnSuggestLangs(null, [], policy)).toEqual(['en']);
    expect(learnSuggestLangs('FR', ['fr'], { ...policy, langs: ['en'] })).toEqual(['en']);
    expect(learnSuggestLangs('IN', [], { ...policy, countryLangs: { IN: ['bn'] } })).toEqual(['bn']); // prettier-ignore
  });
  it('is only a suggestion: a choice always wins, with English added when wanted', () => {
    const start = { suggested: ['fr' as const], chosen: { langs: ['hi' as const], english: true } };
    expect(learnNewsLangs(start)).toEqual(['hi', 'en']);
    expect(learnNewsLangs({ ...start, chosen: { langs: ['hi'], english: false } })).toEqual(['hi']);
  });
  it('knows the many ways to write a language', () => {
    expect(['en-GB', 'zh-TW', 'zh-CN', 'pt_BR', 'ger', 'tlh'].map(learnLangOf)).toEqual(['en', 'zh-Hant', 'zh', 'pt', 'de', null]); // prettier-ignore
  });
});

describe('news', () => {
  it('has sources that are each complete and named once', () => {
    expect(new Set(LEARN_NEWS_SOURCES.map((s) => s.id)).size).toBe(LEARN_NEWS_SOURCES.length);
    for (const s of LEARN_NEWS_SOURCES) {
      expect(s.feed).toMatch(/^https:\/\//);
      expect(s.licence).toBeTruthy();
      expect(LearnNewsSourceSchema.parse(s)).toEqual(s);
      // Somebody read what the publisher allows, and nobody has to be asked.
      expect(s.checked, s.id).toBeTruthy();
      expect(`${s.feed} ${s.licence}`).not.toMatch(/pib\.gov|mongabay|agenciabrasil|non-?commercial|\bNC\b/i); // prettier-ignore
    }
  });
  it('is read only from the hosts of its publisher', () => {
    const s = LEARN_NEWS_SOURCES.find((x) => x.id === 'nasa')!;
    expect(learnNewsHost(s, 'www.nasa.gov')).toBe(true);
    expect(learnNewsHost(s, 'assets.science.nasa.gov')).toBe(true);
    expect(learnNewsHost(s, 'nasa.gov.example.org')).toBe(false);
    expect(learnNewsHost(s, 'notnasa.gov')).toBe(false);
  });
  it('has the categories asked for, and a country in its question', () => {
    expect(LEARN_NEWS_MAIN.map((c) => LEARN_NEWS_CATS[c])).toEqual(['Politics', 'Business', 'Finance', 'Technology', 'Science', 'Education', 'Sports', 'Entertainment', 'Health', 'World Affairs', 'Environment', 'Lifestyle']); // prettier-ignore
    expect(LearnNewsQuerySchema.parse({ country: 'IN', cat: 'breaking' })).toMatchObject({ country: 'IN', cat: 'breaking' }); // prettier-ignore
    expect(LearnNewsQuerySchema.safeParse({ country: 'India' }).success).toBe(false);
  });
  it('never puts a photo of a sight beside a sad matter', () => {
    expect(learnNewsHard('Six killed as a bridge falls')).toBe(true);
    expect(learnNewsHard('A video of a man being beaten is not real')).toBe(true);
    expect(learnNewsHard('A new library opens by the river')).toBe(false);
  });
  it('comes with file photos that each name their maker and a free licence', () => {
    const file = new URL('../../../apps/web/public/learn/data/news-photos.json', import.meta.url);
    const all = JSON.parse(readFileSync(file, 'utf8')) as Record<string, LearnFilePhoto[]>;
    expect(all.IN!.length).toBeGreaterThan(0);
    for (const [c, list] of Object.entries(all))
      for (const [, name, by, licence] of list) {
        expect(c).toMatch(/^[A-Z]{2}$/);
        expect(name && by, c).toBeTruthy();
        expect(licence, c).toMatch(/^(CC0|CC BY(-SA)?|Public domain|PDM|No restrictions|FAL|Attribution|GFDL|KOGL|OGL)/i); // prettier-ignore
      }
  });
  it('holds a week, with the last day on top', () => {
    const at = (h: number) => ({ publishedAt: new Date(Date.now() - h * 3_600_000).toISOString() });
    expect(LEARN_NEWS_WINDOW_MS).toBe(7 * LEARN_NEWS_DAY_MS);
    expect([learnNewsToday(at(23)), learnNewsToday(at(25))]).toEqual([true, false]);
  });
  it('tells English and French apart by their small words', () => {
    const fr = 'Les défis de la musique dans les villes';
    const en = 'How the cities of the south were built';
    expect([learnLooksFrench(fr), learnLooksEnglish(fr)]).toEqual([true, false]);
    expect([learnLooksFrench(en), learnLooksEnglish(en)]).toEqual([false, true]);
  });
  it('is sorted by its words', () => {
    expect(learnNewsCats('world', 'New telescope finds a galaxy', ['Astronomy'])).toContain(
      'space',
    );
    expect(learnNewsCats('world', 'Activists defend civic space', ['Politics'])).not.toContain('space'); // prettier-ignore
  });
  it('can be switched off by source and by word', () => {
    const p = LearnNewsPolicySchema.parse({ offSources: ['nasa'], blockedWords: ['casino'] });
    expect(learnNewsSources(p).find((s) => s.id === 'nasa')?.on).toBe(false);
    expect(learnNewsBlocked('The best Casino in town', p.blockedWords)).toBe(true);
    expect(learnNewsBlocked('Rain in the north', p.blockedWords)).toBe(false);
  });
  it('reads its questions from an address', () => {
    expect(LearnNewsQuerySchema.parse({ langs: 'hi,en', page: '2' })).toMatchObject({ langs: ['hi', 'en'], page: 2 }); // prettier-ignore
    expect(LearnNewsQuerySchema.safeParse({ langs: 'xx' }).success).toBe(false);
  });
});

describe('books', () => {
  it('limits copying only where the licence allows a limit', () => {
    const inside = ['pd', 'cc0', 'cc-by', 'cc-by-sa', 'cc-by-nd', 'owner'];
    for (const l of LEARN_LICENCE_IDS) {
      const r = learnBookRules(l);
      expect(r.read, l).toBe(inside.includes(l) ? 'here' : 'there');
      // Creative Commons forbids technical locks, also on a book that is read here.
      if (l.startsWith('cc-')) expect([r.copy, r.print], l).toEqual([true, true]);
      expect(learnBookRules(l, false).read, l).toBe('there');
    }
    expect(learnBookRules('pd').copy).toBe(false);
  });
  it('are free only 80 years after the last of their makers', () => {
    expect(learnPublicDomain([1870, 1945], 2026)).toBe(true);
    expect(learnPublicDomain([1946], 2026)).toBe(false);
    expect(learnPublicDomain([1870, null], 2026)).toBe(false);
    expect(learnPublicDomain([], 2026)).toBe(false);
  });
  it('leave out what is sexual or hateful, not what is medical', () => {
    expect(learnBookBarred({ title: 'Erotic tales', authors: [] })).toBe(true);
    expect(learnBookBarred({ title: 'X', authors: ['Hitler, Adolf, 1889-1945'] })).toBe(true);
    expect(learnBookBarred({ title: 'Sex Hormones in Neurodegenerative Diseases', authors: [], subjects: ['medicine'] })).toBe(false); // prettier-ignore
  });
  it('can be asked for by year, also before our era', () => {
    expect(LearnBookQuerySchema.parse({ from: '-400', to: '1900' })).toMatchObject({ from: -400, to: 1900 }); // prettier-ignore
  });
});

it('knows an English article in the feed of another language', () => {
  expect(learnLooksEnglish('20 years after Saddam Hussein’s execution, Iraq is still fighting the militias that filled the void')).toBe(true);
  for (const t of ['¿Es Cuba una amenaza para EE. UU.? Por qué los riesgos de ayer no son el peligro de hoy', 'De nouvelles écoles ouvrent en montagne', 'Hoe de oorlog de was van het land veranderde', 'Die Frage, was war und was bleibt', 'पहाड़ों में नए स्कूल खुले'])
    expect(learnLooksEnglish(t), t).toBe(false);
}); // prettier-ignore
