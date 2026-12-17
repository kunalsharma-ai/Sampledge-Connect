import { describe, expect, it } from 'vitest';
import type { SafetySurface } from '@sampledge/contracts';
import { seedRules, seedTerms } from '../seed/index.js';
import { defaultSafetySettings } from './defaults.js';
import { compile, type EngineRule, type EngineTerm } from './matcher.js';

// Fixtures are deliberately mild: everyday swear words, a threat phrase and help-seeking
// sentences. Nothing graphic and nothing involving children is used as test material.
const terms: EngineTerm[] = seedTerms()
  .filter((t) => t.enabled)
  .map((t) => ({ ...t, id: t._id, kind: 'term', label: t.term, words: [t.term] }));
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
  groups: r.groups ?? [],
  within: r.within ?? null,
  pattern: r.pattern ?? '',
  surfaces: r.surfaces ?? [],
}));
const engine = compile({ terms, rules, allow: ['scunthorpe'], settings: defaultSafetySettings() });
const check = (text: string, surface: SafetySurface = 'chat_direct', previous: string[] = []) =>
  engine.check({ text, surface, previous });
const blocked = (text: string, surface?: SafetySurface) =>
  check(text, surface).decision.startsWith('block');

describe('safety engine', () => {
  it('has broad starter dictionaries', () => {
    expect(terms.length).toBeGreaterThan(3000);
    expect(new Set(terms.map((t) => t.language)).size).toBeGreaterThanOrEqual(40);
  });

  it('blocks plain profanity in English, Hindi and Hinglish', () => {
    expect(blocked('this is shit')).toBe(true);
    expect(blocked('kya kamina hai')).toBe(true);
    expect(blocked('वो हरामी है')).toBe(true);
  });

  it('sees through common disguises', () => {
    expect(blocked('this is sh1t')).toBe(true); // number for a letter
    expect(blocked('this is s h i t')).toBe(true); // spaced out
    expect(blocked('this is s.h.i.t')).toBe(true); // punctuation between letters
    expect(blocked('this is shiiiit')).toBe(true); // stretched
    expect(blocked('this is sh\u200Bit')).toBe(true); // zero-width space
    expect(blocked('this is \u0455hit')).toBe(true); // Cyrillic look-alike s
    expect(blocked('this is ｓｈｉｔ')).toBe(true); // full-width letters
    expect(blocked('this is s**t')).toBe(true); // masked
    expect(blocked('this is SHIT!!!')).toBe(true); // case and punctuation
  });

  it('catches a word split across messages', () => {
    const r = check('it', 'chat_direct', ['sh']);
    expect(r.decision.startsWith('block')).toBe(true);
    expect(r.matches.some((m) => m.via.includes('split across messages'))).toBe(true);
  });

  it('blocks insults only when aimed at someone', () => {
    expect(blocked('you idiot')).toBe(true);
    expect(blocked('the idiot test in the textbook')).toBe(false);
  });

  it('catches threats through word combinations', () => {
    const r = check('I am going to kill you tomorrow');
    expect(r.decision).toBe('block_review');
    expect(r.category).toBe('violence_threats');
  });

  it('does not punish news, quoting or reporting', () => {
    const r = check('According to police, the suspect said "I will kill you" before the arrest.');
    expect(r.decision.startsWith('block')).toBe(false);
    expect(r.contexts).toContain('news');
  });

  it('supports people asking for help instead of punishing them', () => {
    const r = check('I want to die, I need help');
    expect(r.decision).toBe('support');
    expect(r.points).toBe(0);
  });

  it('blocks encouraging self-harm', () => {
    expect(blocked('just go kill yourself')).toBe(true);
  });

  it('leaves innocent words alone', () => {
    for (const ok of [
      'Scunthorpe United won 2-1',
      'Please finish the class assessment by Friday',
      'The pen is mightier than the sword',
      'main dekh lunga, I will look into it',
      'call kaat dunga, network is bad',
      'Saya suka banget sama desain ini', // Indonesian "suka" = like
      'We need to cull the old records',
      'Our MongoDB cluster is healthy',
      'Please send me the venue pics',
      '明天是我妈的生日', // "my mum's birthday"
      'Can you share the meeting link?',
      'Dick Smith joined the call',
      'Her breast cancer screening is next week',
      'मेरा साला कल आ रहा है',
    ])
      expect(check(ok).decision, ok).toMatch(/^allow/);
  });

  it('protects identity numbers only on public surfaces', () => {
    const card = 'card 4111 1111 1111 1111';
    expect(blocked(card, 'post')).toBe(true);
    expect(blocked(card, 'chat_direct')).toBe(false);
  });

  it('flags look-alike and bare-IP links', () => {
    expect(blocked('login at http://xn--pple-43d.com now')).toBe(true);
    expect(blocked('see http://192.168.10.5/login')).toBe(true);
    expect(blocked('see https://example.com/docs')).toBe(false);
  });

  it('respects the allow list', () => {
    expect(check('Scunthorpe').matches.length).toBe(0);
  });
});
