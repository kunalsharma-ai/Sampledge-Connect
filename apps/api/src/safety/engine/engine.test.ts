import { describe, expect, it } from 'vitest';
import type { SafetySurface } from '@sampledge/contracts';
import { SEED_ALLOW, seedRules, seedTerms } from '../seed/index.js';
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
  ambiguous: r.ambiguous ?? false,
  groups: r.groups ?? [],
  within: r.within ?? null,
  pattern: r.pattern ?? '',
  surfaces: r.surfaces ?? [],
}));
const engine = compile({
  terms,
  rules,
  allow: ['scunthorpe', ...SEED_ALLOW],
  settings: defaultSafetySettings(),
});
const check = (text: string, surface: SafetySurface = 'chat_direct', previous: string[] = []) =>
  engine.check({ text, surface, previous });
const blocked = (text: string, surface?: SafetySurface) =>
  check(text, surface).decision.startsWith('block');

describe('safety engine', () => {
  it('has broad starter dictionaries', () => {
    expect(terms.length).toBeGreaterThan(8000);
    expect(new Set(terms.map((t) => t.language)).size).toBeGreaterThanOrEqual(80);
  });

  it('blocks plain profanity in English, Hindi and Hinglish', () => {
    expect(blocked('this is shit')).toBe(true);
    expect(blocked('kya kamina hai')).toBe(true);
    expect(blocked('वो हरामी है')).toBe(true);
  });

  it('lets people have the names they have', () => {
    const names =
      'Max Lund|Randi Olsen|Kari Lund|Anna-Lena Lund|Dick Cheney|Dick van Dyke|Fanny Hill|Willy Brandt|Gay Talese|Roger Cox|Robin Hood|Peter Kuntz|Elaine Cummings|Philip Roth|Bich Ngoc|Phuc Nguyen|Dong Nguyen|Wang Fang|Long Wang|Niki Lauda|Hans Fuchs|Kiran Kaur|Pooja Bhosle|Asha Bhosale|Harsh Gandhi|Suar Das|Titty Thomas|Titti Eriksson|Johnny Cash|Analise Keating|Butts Wagner|Ravi Kumar|Mia Torres|Semen Petrov|Pavel Hui|Hui Chen|Suka Wati|Anus Khan|Ana Concha|Lola Bunda|Pinto Silva|Carlos Pinto|Kaka Leite|Dana Schwanz|Lukas Sack|Horst Fick|Eva Fick|Per Fitte|Mohammed Jihad|Jihad Haddad|Isis Garcia|Adolf Berg|Cock Robin|Alan Hitchcock|John Handcock'.split(
        '|',
      );
    const refused = names.filter((n) => !check(n, 'profile').decision.startsWith('allow'));
    expect(refused).toEqual([]);
    expect(check('Max Lund will join us at nine').decision).toBe('allow');
    // The word by itself, aimed at someone or in small letters is still looked at.
    expect(check('Lund').decision).not.toBe('allow');
    expect(check('you Lund').decision).not.toBe('allow');
    expect(check('Max Lund is a lund').decision).not.toBe('allow');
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
    expect(r.strike).toBe(false);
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

  it('leaves links to the security gate, and never refuses what people normally share', () => {
    for (const ok of [
      'login at http://xn--pple-43d.com now',
      'see http://192.168.10.5/login',
      'My number is +91 98123 45678, or +55 11 98765 4321',
      'mail me: ravi.kumar@example.com',
      'OTP is 482913, please share the otp with the driver',
      'otp batao',
      'send me the code you received',
      'pin code batao, 110085?',
      'Your verification code is 7731',
      "<script>alert('hi')</script> is how it starts, then rm -rf node_modules",
      'txn id UTR 426118273645',
      '@mia.chen on Instagram',
    ])
      for (const where of ['chat_direct', 'comment', 'post', 'profile'] as const)
        expect(check(ok, where).decision, `${ok} (${where})`).toBe('allow');
    expect(blocked('send me your cvv')).toBe(true);
  });

  it('lets no stray cue word excuse abuse said to the reader', () => {
    for (const bad of [
      'nice course you bitch',
      'great study madarchod',
      'i will kill you tomorrow, read the news',
      'I will find where you live and make you pay',
      'tu marega kal',
      '🖕 you',
      '🖕🏽',
      'you’re worthless', // curly apostrophe, as phones type it
      'te voy a matar',
      'je vais te tuer',
      '我要杀了你',
      'ich bring dich um',
      'سأقتلك',
      'Я тебя убью',
    ]) {
      const r = check(bad);
      expect(r.decision, bad).toMatch(/^block/);
      expect(r.strike, bad).toBe(true);
    }
  });

  it('keeps legitimate talk about hard subjects flowing', () => {
    for (const ok of [
      'He called me a bitch in front of the team, I want to file a complaint',
      'Police said the man told her "I will kill you" and was arrested',
      'Our history course covers the holocaust and death to jews slogans',
      'The convicted man had planned to join isis, the court heard',
      'My father had a heart attack, he is at the hospital today',
      'We will blow up the photo and hang it in the office',
      'How old are you? Keep in touch!',
      'Please pay by Friday, otherwise the invoice will post to next month',
      'Sunni and Shia communities met today',
      'Hoe gaat het met je?', // Dutch: how are you
      'Vou chamar você amanhã', // Portuguese: I will call you tomorrow
      'Necesito un cono para el helado y un ratón nuevo',
      'یہ کلب بہت اچھا ہے',
      'She graduated cum laude',
    ])
      expect(check(ok).decision, ok).toMatch(/^allow/);
  });

  it('holds uncertain serious matches and never counts them', () => {
    const r = check('attack on the office tomorrow');
    expect(r.decision).toBe('hold');
    expect(r.strike).toBe(false);
    // A threat or a delivery? A person decides.
    expect(check('I know where you live, I will drop off the parcel').decision).toBe('hold');
    // Broken into pieces: a guess, so it goes back for rewording without counting.
    const p = check('ma da r ch od');
    expect(p.decision).toBe('block');
    expect(p.strike).toBe(false);
    // Asking for a card's CVV is stopped with advice, not punished.
    expect(check('please tell the cvv').strike).toBe(false);
  });

  it('treats a concrete attack plan or an armed threat as critical', () => {
    expect(check('we will blow up the office tomorrow').severity).toBe(5);
    expect(check('i will kill you with my knife tonight').severity).toBe(5);
  });

  it('explains every decision', () => {
    expect(check('te voy a matar').explanation).toContain('Threats and violence');
  });

  it('respects the allow list', () => {
    expect(check('Scunthorpe').matches.length).toBe(0);
  });
});
