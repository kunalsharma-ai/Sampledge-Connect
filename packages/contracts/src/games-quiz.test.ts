import { describe, expect, it } from 'vitest';
import { TRIVIA } from './games-hub-content.js';
import { HUB_GAME_BY_ID, listedHubGames, HUB_GAMES, replaySolo, soloRules } from './games-hub.js';
import {
  QUIZ_VARIANTS,
  quizRoomSettings,
  quizVariant,
  survivalMultiplier,
  survivalSolo,
  type SurvivalState,
} from './games-quiz.js';

const rightIndex = (s: SurvivalState) => s.orders[s.i]!.indexOf(TRIVIA[s.qs[s.i]!]!.a);

describe('Quiz arena', () => {
  it('replaces the look-alike quiz cards, whose ids still work', () => {
    const listed = listedHubGames(HUB_GAMES).map((g) => g.id);
    expect(listed).toContain('quiz');
    for (const old of ['trivia-general', 'trivia-workplace', 'rapidfire', 'teamquiz']) {
      expect(listed).not.toContain(old);
      expect(HUB_GAME_BY_ID[old]?.retired?.into).toBe('quiz');
    }
    expect(soloRules('trivia-science')).not.toBeNull();
    expect(soloRules('rapidfire')).not.toBeNull();
  });
  it('has rules for every format and topic', () => {
    expect(QUIZ_VARIANTS.length).toBe(3 * 8);
    for (const v of QUIZ_VARIANTS) expect(soloRules(`quiz/${v.id}`), v.id).not.toBeNull();
    expect(quizVariant('survival.science')).toEqual({ format: 'survival', topic: 'science' });
    expect(quizVariant('survival.nope')).toBeNull();
    expect(quizRoomSettings('rapid', 'history')).toEqual({
      category: 'history',
      count: 15,
      seconds: 8,
    });
  });
  it('survival: wrong answers cost lives, streaks multiply, 50/50 once', () => {
    const r = survivalSolo('mixed');
    let s = r.create(7, 'medium');
    expect(s.lives).toBe(3);
    let t = 100;
    // Three right in a row: the third scores ×1, the fourth ×2.
    const scores: number[] = [];
    for (let k = 0; k < 4; k++) {
      const before = s.score;
      s = r.apply(s, { answer: rightIndex(s), t: (t += 1000) });
      scores.push(s.score - before);
      s = r.apply(s, { next: true, t: (t += 10) });
    }
    expect(scores[3]! / scores[0]!).toBeGreaterThan(1.8);
    expect(survivalMultiplier(3)).toBe(2);
    // 50/50 takes away two wrong answers, never the right one.
    s = r.apply(s, { fifty: true, t: (t += 10) });
    expect(s.hidden).toHaveLength(2);
    expect(s.hidden).not.toContain(rightIndex(s));
    expect(() => r.apply(s, { answer: s.hidden[0], t: (t += 10) })).toThrow();
    expect(() => r.apply(s, { fifty: true, t: (t += 10) })).toThrow();
    // Three wrong answers end the game.
    for (let k = 0; k < 3; k++) {
      const wrong = [0, 1, 2, 3].find((i) => i !== rightIndex(s) && !s.hidden.includes(i))!;
      s = r.apply(s, { answer: wrong, t: (t += 1000) });
      s = r.apply(s, { next: true, t: (t += 10) });
    }
    expect(s.over).toBe(true);
    expect(r.status(s).done).toBe(true);
    expect(s.streak).toBe(0);
  });
  it('survival: a timeout before time is up is refused; Impossible has one life and no 50/50', () => {
    const r = survivalSolo('science');
    const s = r.create(3, 'impossible');
    expect(s.lives).toBe(1);
    expect(s.fifty).toBe('none');
    expect(() => r.apply(s, { timeout: true, t: 1000 })).toThrow();
    const out = r.apply(s, { timeout: true, t: 6000 });
    expect(out.lives).toBe(0);
  });
  it('the server replay accepts a played survival log', () => {
    const r = soloRules('quiz/survival.mixed')!;
    let s = r.create(11, 'easy') as SurvivalState;
    const log: unknown[] = [];
    let t = 0;
    for (let k = 0; k < 5; k++) {
      const a = { answer: rightIndex(s), t: (t += 2000) };
      s = r.apply(s, a) as SurvivalState;
      log.push(a);
      const n = { next: true, t: (t += 50) };
      s = r.apply(s, n) as SurvivalState;
      log.push(n);
    }
    const out = replaySolo('quiz/survival.mixed', 11, 'easy', log);
    expect((out.state as SurvivalState).correct).toBe(5);
  });
});
