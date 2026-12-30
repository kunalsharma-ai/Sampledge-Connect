import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LEARN_NEWS_POLICY as policy,
  LEARN_NEWS_SOURCES,
  LEARN_LICENCE_IDS,
  LearnBookQuerySchema,
  LearnNewsPolicySchema,
  LearnNewsQuerySchema,
  learnBookBarred,
  learnBookRules,
  learnLangOf,
  learnNewsBlocked,
  learnLooksEnglish,
  learnNewsCats,
  learnNewsLangs,
  learnNewsSources,
  learnPublicDomain,
  learnSuggestLangs,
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
    }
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
