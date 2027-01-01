import { describe, expect, it } from 'vitest';
import { DEFAULT_LEGAL_TEXTS, LEGAL_DOCS, LEGAL_LANGS, LegalTextsSchema } from './legal-texts.js';
import { GRIEVANCE_OFFICER } from './sam-terms.js';

const all = (lang: 'en' | 'hinglish', doc: (typeof LEGAL_DOCS)[number]) =>
  DEFAULT_LEGAL_TEXTS[lang][doc].sections.flatMap((s) => s.points).join(' ');

describe('the terms, offers and privacy texts', () => {
  it('the text that comes with SampConnect passes its own rules', () => {
    expect(LegalTextsSchema.safeParse(DEFAULT_LEGAL_TEXTS).error).toBeUndefined();
  });
  it('both languages have the same parts and points', () => {
    for (const d of LEGAL_DOCS)
      expect(DEFAULT_LEGAL_TEXTS.hinglish[d].sections.map((s) => s.points.length)).toEqual(
        DEFAULT_LEGAL_TEXTS.en[d].sections.map((s) => s.points.length),
      );
  });
  it('says what the offers really do', () => {
    const offers = all('en', 'offers');
    for (const said of [
      'only after you said yes to that business',
      'after 90 days at the earliest',
      'Write STOP',
      'numbers, not names',
      'only when that was confirmed',
    ])
      expect(offers).toContain(said);
    expect(all('en', 'privacy')).toContain('not end-to-end encrypted');
    for (const l of LEGAL_LANGS) expect(all(l, 'terms')).toContain(GRIEVANCE_OFFICER.email);
  });
  it('refuses a box without its links', () => {
    const t = structuredClone(DEFAULT_LEGAL_TEXTS);
    t.en.consent.signup = 'I agree to the {terms} and the {privacy}.';
    expect(LegalTextsSchema.safeParse(t).success).toBe(false);
  });
});
