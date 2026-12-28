import { describe, expect, it } from 'vitest';
import { SEED_ALLOW, seedRules, seedTerms } from '../seed/index.js';
import { defaultSafetySettings } from './defaults.js';
import { compile, type EngineRule, type EngineTerm } from './matcher.js';

/** An invented word, so every disguise is tested without real abuse. */
const invented: EngineTerm = {
  id: 'zorgblat',
  kind: 'term',
  label: 'zorgblat',
  words: ['zorgblat'],
  category: 'harassment',
  severity: 3,
  language: 'en',
  contextSensitive: true,
  targeted: false,
  exact: false,
  support: false,
};
const settings = defaultSafetySettings();
const small = compile({ terms: [invented], rules: [], allow: [], settings });
const stopped = (text: string) =>
  ['block', 'block_review', 'hold'].includes(small.check({ text, surface: 'other' }).decision);

describe('disguised words', () => {
  it.each([
    'you zorgblat',
    'you ZoRgBlAt',
    'you z o r g b l a t',
    'you z-o-r-g-b-l-a-t',
    'you z_o_r_g_b_l_a_t',
    'you z.o.r.g.b.l.a.t',
    'you zorg-blat',
    'you zorg_blat',
    'you #zorgblat',
    '#ZorgBlatEveryone',
    '#zorgblat_you',
    'you zorrrgblaaat',
    'you z0rgbl4t',
    'such a #z0rg-bl@@t person',
    'you zorgblaat',
    'you zörgblát',
    'you zоrgblаt', // Cyrillic о and а
    'you ᴢᴏʀɢʙʟᴀᴛ',
    'you 🆉🅾🆁🅶🅱🅻🅰🆃',
    'you 🇿 🇴 🇷 🇬 🇧 🇱 🇦 🇹',
    'you z🔥o🔥r🔥g🔥b🔥l🔥a🔥t',
    'you zorg\u200bblat',
    'youzorgblat and zorgblatzorgblat',
  ])('stops %s', (text) => expect(stopped(text)).toBe(true));
});

describe('everyday words stay allowed', () => {
  const rules: EngineRule[] = seedRules().map((r) => ({
    id: r._id,
    kind: 'rule',
    ruleKind: r.kind,
    label: r.name,
    category: r.category,
    severity: r.severity,
    language: 'any',
    contextSensitive: r.contextSensitive ?? false,
    targeted: r.targeted ?? false,
    exact: false,
    support: r.support ?? false,
    ambiguous: r.ambiguous ?? false,
    groups: r.groups ?? [],
    within: r.within ?? null,
    pattern: r.pattern ?? '',
    surfaces: r.surfaces ?? [],
  }));
  const full = compile({
    terms: seedTerms()
      .filter((t) => t.enabled)
      .map((t) => ({ ...t, id: t._id, kind: 'term', label: t.term, words: [t.term] })),
    rules,
    allow: SEED_ALLOW,
    settings,
  });
  it.each([
    'Please review the sales report for Scunthorpe and Essex before Monday.',
    'The class assessment is at 10, bring your assignment and a pass.',
    'follow-up on the co-operation agreement and the re-signed contract',
    'state-of-the-art well-being programme, e-mail the on-boarding list',
    '#MondayMotivation #TeamWork #GrowthMindset #WorkLifeBalance',
    '#hiring #analytics #ProductLaunch2026 #OpenToWork',
    'file_name_final_v2.xlsx and quarterly_assets_summary',
    'snake_case_variable = get_user_class(assessment_id)',
    'A.I. and U.S.A. sales, Q.A. and H.R. meet at 5 p.m.',
    'Release 2.4.1-beta: fix class cast, pass hash to cache',
    'Order 4155 ships 12-05, call +91 98765 43210',
    'Cook the shiitake with bass and cockle, then a cocktail',
    'Dick Van Dyke and Mr Cockburn attended the Penistone parish council',
    '🇮🇳 🇺🇸 🇫🇷 flags for the summit',
    'Happy birthday!!! 🎉🎉🎉 sooooo happy for youuuu',
    'kal subah meeting hai, sab log time par aana',
    'कल सुबह की बैठक में सभी लोग समय पर आएं',
    'We need to execute the plan, kill the old process and terminate the instance',
    'She shot the video and the campaign was a bomb success last year',
    'Please send the confidential contract to the client after legal signs it',
  ])('allows %s', (text) => {
    const r = full.check({ text, surface: 'work' });
    expect([r.decision, r.explanation]).toEqual(['allow', 'Nothing found.']);
  });

  it('delivers possible workplace misconduct and asks a person to look', () => {
    const r = full.check({
      text: 'I will send the customer list to our competitor before I leave',
      surface: 'chat_direct',
    });
    expect(r).toMatchObject({
      decision: 'allow_flag',
      category: 'organizational',
      review: true,
      strike: false,
    });
  });
});
