import { describe, expect, it } from 'vitest';
import { BRAIN_CATEGORY_BY_ID, brainVariantOk } from './brain-arena.js';
import { BRAIN_GAMES, brainRules, brainGamesIn } from './brain-registry.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';
import { replaySolo, soloRules, HUB_GAME_BY_ID } from './games-hub.js';
import {
  applyTyping,
  parseTypingVariant,
  typingNumbers,
  typingRules,
  typingStats,
  typingText,
  type TypingState,
} from './brain-typing.js';
import { checkMathAnswer, evalExpr, mathRules, type MathRoundState } from './brain-math.js';
import { GameMoveError } from './games-rules.js';

describe('brain arena registry', () => {
  it('every game is prefixed, has a known category, rules and is not in the Games hub', () => {
    for (const g of BRAIN_GAMES) {
      expect(g.id.startsWith('brain-')).toBe(true);
      expect(BRAIN_CATEGORY_BY_ID[g.arena]).toBeTruthy();
      for (const c of g.also ?? []) expect(BRAIN_CATEGORY_BY_ID[c]).toBeTruthy();
      expect(HUB_GAME_BY_ID[g.id]).toBeUndefined();
      // Content-pack games only have rules once a published pack is loaded (brain-stages.test).
      if (g.id.startsWith('brain-org')) continue;
      const v = g.defaultVariant ?? g.variants?.[0]?.id ?? null;
      expect(brainRules(v ? `${g.solo}/${v}` : g.solo!), g.id).toBeTruthy();
      expect(soloRules(v ? `${g.solo}/${v}` : g.solo!), g.id).toBeTruthy();
    }
  });
  it('lists games in their own and extra categories', () => {
    expect(brainGamesIn('math').length).toBe(10);
    expect(brainGamesIn('typing').map((g) => g.id)).toEqual(['brain-typing', 'brain-orgtyping']);
    expect(brainGamesIn('iq').map((g) => g.id)).toContain('brain-target');
  });
  it('accepts only matching variants', () => {
    const typing = BRAIN_GAMES.find((g) => g.id === 'brain-typing')!;
    expect(brainVariantOk(typing, 'en-words-60')).toBe(true);
    expect(brainVariantOk(typing, 'fr-paragraph-300')).toBe(true);
    expect(brainVariantOk(typing, 'xx-words-60')).toBe(false);
    expect(brainVariantOk(typing, 'en-words-60;drop')).toBe(false);
    const quick = BRAIN_GAMES.find((g) => g.id === 'brain-quickcalc')!;
    expect(brainVariantOk(quick, 'mul')).toBe(true);
    expect(brainVariantOk(quick, 'pow')).toBe(false);
  });
});

/** Types text at a steady pace (ms per key), with optional mistakes fixed by backspace. */
function typeAll(s0: TypingState, msPerKey: number, keys: number, mistakeEvery = 0) {
  const log: { t: number; k?: string; b?: 1 }[] = [];
  let s = s0;
  let t = 1000;
  for (let i = 0; i < keys && !s.done; i++) {
    const want = s.text[s.typed.length]!;
    if (mistakeEvery && i % mistakeEvery === mistakeEvery - 1) {
      for (const a of [
        { t, k: want === 'x' ? 'y' : 'x' },
        { t: t + msPerKey, b: 1 as const },
      ]) {
        log.push(a);
        s = applyTyping(s, a);
      }
      t += msPerKey * 2;
    }
    const a = { t, k: want };
    log.push(a);
    s = applyTyping(s, a);
    t += msPerKey;
  }
  return { s, log, t };
}

describe('typing master', () => {
  it('parses variants with safe limits', () => {
    expect(parseTypingVariant('de-sentences-120')).toEqual({
      lang: 'de',
      mode: 'sentences',
      secs: 120,
    });
    expect(parseTypingVariant('en-words-5').secs).toBe(15);
    expect(parseTypingVariant('en-words-9999').secs).toBe(600);
    expect(parseTypingVariant(null)).toEqual({ lang: 'en', mode: 'words', secs: 60 });
  });
  it('makes the same text from the same seed, long enough for 200 WPM', () => {
    for (const mode of ['words', 'sentences', 'paragraph', 'numbers', 'punctuation'] as const) {
      const v = { lang: 'en' as const, mode, secs: 60 };
      const a = typingText(42, 'medium', v);
      expect(a).toBe(typingText(42, 'medium', v));
      expect(a.length).toBeGreaterThan(1000);
    }
  });
  it('measures a 60 WPM typist from the keys alone', () => {
    const rules = typingRules('en-words-30');
    // 60 WPM = 300 chars a minute = 200 ms a key.
    const { s, log } = typeAll(rules.create(7, 'medium'), 200, 10_000);
    const end = s;
    expect(end.done).toBe(true);
    const n = typingNumbers(end);
    expect(n.wpm).toBeGreaterThan(58);
    expect(n.wpm).toBeLessThan(62);
    expect(n.accuracy).toBe(100);
    expect(rules.status(end).won).toBe(true);
    expect(typingStats(end).wpm).toBe(n.wpm);
    expect(end.samples.length).toBe(30);
    // The server replays the same log and gets the same result.
    const replay = replaySolo('brain-typing/en-words-30', 7, 'medium', log);
    expect(replay.status.score).toBe(rules.status(end).score);
  });
  it('counts corrected mistakes in accuracy and refuses pasted text', () => {
    const rules = typingRules('en-words-30');
    const { s } = typeAll(rules.create(3, 'easy'), 200, 120, 10);
    expect(s.wrong).toBeGreaterThan(5);
    expect(typingNumbers(s).accuracy).toBeLessThan(100);
    let p = rules.create(3, 'easy');
    expect(() => {
      for (let i = 0; i < 10; i++) p = applyTyping(p, { t: 1000 + i, k: p.text[p.typed.length] });
    }).toThrow(GameMoveError);
  });
  it('Impossible has no backspace and ends at the fifth mistake; Expert fixes only the current word', () => {
    const imp = typingRules('en-words-60').create(1, 'impossible');
    const one = applyTyping(imp, { t: 0, k: '#' });
    expect(() => applyTyping(one, { t: 300, b: 1 })).toThrow('No corrections');
    let s = one;
    for (let i = 1; i < 5; i++) s = applyTyping(s, { t: i * 300, k: '#' });
    expect(s.done).toBe(true);
    expect(s.ended).toBe('strikes');
    expect(typingRules('en-words-60').status(s).won).toBe(false);
    let e = typingRules('en-words-60').create(1, 'expert');
    let t = 0;
    while (!e.typed.endsWith(' ')) e = applyTyping(e, { t: (t += 250), k: e.text[e.typed.length] });
    expect(() => applyTyping(e, { t: t + 250, b: 1 })).toThrow('current word');
  });
  it('refuses speeds no person can type', () => {
    const rules = typingRules('en-words-15');
    const { s: end } = typeAll(rules.create(9, 'easy'), 40, 10_000);
    expect(() => rules.status(end)).toThrow('can’t be scored');
  });
  it('does not end before the clock', () => {
    const rules = typingRules('en-words-60');
    const s = applyTyping(rules.create(1, 'easy'), { t: 0, k: 'a' });
    expect(() => applyTyping(s, { t: 5000, end: 1 })).toThrow('still running');
  });
});

/** Plays a maths round answering every question right (the expression puzzles with their solution). */
function solve(game: string, variant: string | null, d: Difficulty, seed: number) {
  const rules = mathRules(game, variant)!;
  let s: MathRoundState = rules.create(seed, d);
  const log: unknown[] = [];
  let t = 0;
  while (!s.done) {
    const q = s.qs[s.i]!;
    t += s.showMs + 900;
    const a =
      q.kind === 'expr'
        ? q.solution!
        : q.kind === 'fraction'
          ? q.choices![0]
          : q.kind === 'choice'
            ? q.answer
            : q.answer;
    expect(checkMathAnswer(q, a), `${game} ${d} ${q.prompt} → ${String(a)}`).toBe(true);
    const act = { t, a };
    log.push(act);
    s = rules.apply(s, act);
    if (s.roundMs !== null && s.right >= 25) {
      log.push({ t: s.roundMs + 10, end: 1 });
      s = rules.apply(s, { t: s.roundMs + 10, end: 1 });
    }
  }
  return { s, log, rules };
}

describe('maths arena', () => {
  // Algebra Challenge runs on the questions kit and is played in brain-games.test.ts.
  const games = BRAIN_GAMES.filter((g) => g.arena === 'math' && g.id !== 'brain-algebra');
  it('every question of every game and level is answerable and replays to the same score', () => {
    for (const g of games)
      for (const d of DIFFICULTIES)
        for (const seed of [1, 2, 3, 99, 12345]) {
          const variant = g.defaultVariant ?? g.variants?.[0]?.id ?? null;
          const { s, log, rules } = solve(g.id, variant, d, seed);
          const st = rules.status(s);
          expect(st.won, `${g.id} ${d}`).toBe(true);
          for (const q of s.qs) {
            expect(q.explain.length).toBeGreaterThan(5);
            if (q.kind === 'number') expect(Number.isFinite(q.answer)).toBe(true);
          }
          const rid = variant ? `${g.solo}/${variant}` : g.solo!;
          expect(replaySolo(rid, seed, d, log).status.score).toBe(st.score);
        }
  });
  it('every quick calculation variant works', () => {
    for (const v of ['add', 'sub', 'mul', 'div', 'mixed'])
      expect(
        solve('brain-quickcalc', v, 'hard', 5).rules.status(
          solve('brain-quickcalc', v, 'hard', 5).s,
        ).won,
      ).toBe(true);
    expect(
      solve('brain-tables', 't7', 'medium', 5).s.qs.every((q) => q.label === 'Table of 7'),
    ).toBe(true);
  });
  it('wrong answers count, Impossible is sudden death, too-fast answers are refused', () => {
    const r = mathRules('brain-quickcalc', 'add')!;
    const s = r.create(1, 'medium');
    const w = r.apply(s, { t: 1000, a: -99999 });
    expect(w.wrong).toBe(1);
    expect(w.done).toBe(false);
    const imp = r.create(1, 'impossible');
    expect(r.apply(imp, { t: 1000, a: -99999 }).ended).toBe('sudden');
    expect(() => r.apply(s, { t: 20, a: 1 })).toThrow('Too fast');
    expect(() => r.apply(s, { t: 2000, skip: 1 })).toThrow('still time');
    const timed = r.apply(s, { t: 13_000, skip: 1 });
    expect(timed.wrong).toBe(1);
  });
  it('expression answers must use every number once', () => {
    expect(evalExpr('(3 + 5) × 2').value).toBe(16);
    expect(() => evalExpr('alert(1)')).toThrow();
    const q = {
      kind: 'expr' as const,
      label: '',
      prompt: 'Make 16',
      numbers: [2, 3, 5],
      answer: 16,
      explain: '',
    };
    expect(checkMathAnswer(q, '(3+5)*2')).toBe(true);
    expect(checkMathAnswer(q, '8*2')).toBe(false);
    expect(checkMathAnswer(q, '(3+5)*2*1')).toBe(false);
  });
  it('fractions must be in lowest terms', () => {
    const q = { kind: 'fraction' as const, label: '', prompt: '6/8', answer: 0.75, explain: '' };
    expect(checkMathAnswer(q, '3/4')).toBe(true);
    expect(checkMathAnswer(q, '6/8')).toBe(false);
  });
});
