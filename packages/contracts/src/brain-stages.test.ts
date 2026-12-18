import { describe, expect, it } from 'vitest';
import { brainbattle, battleVariant } from './brain-battle.js';
import { adaptiveLevel, dailyGames, DAILY_SIZE } from './brain-daily.js';
import type { MathRoundState } from './brain-math.js';
import {
  PACK_GAME,
  SavePackRequestSchema,
  packVariant,
  parsePackVariant,
  registerBrainPack,
  type PublishedPack,
} from './brain-packs.js';
import { BRAIN_GAMES, brainGame, brainRules } from './brain-registry.js';
import { applyTyping, type TypingState } from './brain-typing.js';
import { GameMoveError, seededRandom } from './games-rules.js';
import { ROOM_RULES } from './games-hub.js';

const playMath = (
  rulesId: string,
  seed: number,
  d: 'easy' | 'impossible',
  wrongAt = -1,
  step = 500,
) => {
  const r = brainRules(rulesId)!;
  let s = r.create(seed, d) as MathRoundState;
  const log: Record<string, unknown>[] = [];
  let t = 0;
  while (!s.done) {
    t += step;
    const q = s.qs[s.i]!;
    const a = { t, a: s.i === wrongAt ? (q.answer + 1) % (q.choices?.length ?? 1e9) : q.answer };
    log.push(a);
    s = r.apply(s, a) as MathRoundState;
  }
  return { s, log, t, status: r.status(s) };
};

describe('adaptive levels (rule-based)', () => {
  it('starts on Easy, moves up after two passes and down after two misses', () => {
    expect(adaptiveLevel([]).level).toBe('easy');
    const w = (difficulty: string, won: boolean) => ({ difficulty, won });
    expect(adaptiveLevel([w('medium', true), w('medium', true)]).level).toBe('hard');
    expect(adaptiveLevel([w('medium', false), w('medium', false)]).level).toBe('easy');
    expect(adaptiveLevel([w('medium', true), w('medium', false)]).level).toBe('medium');
    expect(adaptiveLevel([w('impossible', true), w('impossible', true)]).level).toBe('impossible');
    expect(adaptiveLevel([w('beginner', false), w('beginner', false)]).level).toBe('beginner');
    // Only runs at the current level count.
    expect(adaptiveLevel([w('hard', true), w('medium', true), w('hard', true)]).level).toBe(
      'expert',
    );
  });
});

describe('daily practice', () => {
  const games = BRAIN_GAMES.filter((g) => !g.id.startsWith('brain-org'));
  it('is the same for a person and day, different across days, typing + maths first', () => {
    const a = dailyGames('u1', '2026-12-18', games);
    expect(a.map((g) => g.id)).toEqual(dailyGames('u1', '2026-12-18', games).map((g) => g.id));
    expect(a).toHaveLength(DAILY_SIZE);
    expect(new Set(a.map((g) => g.arena)).size).toBe(DAILY_SIZE);
    expect(a[0]!.arena).toBe('typing');
    expect(a[1]!.arena).toBe('math');
    const days = new Set(
      Array.from({ length: 10 }, (_, i) =>
        dailyGames('u1', `2026-12-${10 + i}`, games)
          .map((g) => g.id)
          .join(),
      ),
    );
    expect(days.size).toBeGreaterThan(3);
  });
});

describe('brain battles', () => {
  it('every arena game can be a battle room', () => {
    expect(ROOM_RULES.brainbattle).toBeTruthy();
    for (const g of BRAIN_GAMES) {
      expect(g.room).toBe('brainbattle');
      expect(g.modes).toContain('group');
    }
  });

  it('replays each run, refuses impossible clocks and picks the best checked score', () => {
    const g = brainGame('brain-quickcalc')!;
    expect(battleVariant(g, 'nope')).toBe(g.defaultVariant ?? g.variants![0]!.id);
    const now = 1_000_000;
    let s = brainbattle.setup(2, seededRandom(7), {
      now,
      settings: { game: 'brain-quickcalc', difficulty: 'easy', variant: 'add' },
    });
    expect(s.rules).toBe('brain-quickcalc/add');
    s = brainbattle.play(s, 0, { begin: true, at: now });
    const good = playMath(s.rules, s.seed, 'easy', -1, 2500);
    // Sent before that much time had passed: refused.
    expect(() => brainbattle.play(s, 0, { log: good.log, at: now + 100 })).toThrow(GameMoveError);
    s = brainbattle.play(s, 0, { log: good.log, at: now + good.t + 500 });
    expect(s.runs[0]!.score).toBe(good.status.score);
    expect(() => brainbattle.play(s, 0, { log: good.log, at: now + good.t })).toThrow(/already in/);
    s = brainbattle.play(s, 1, { forfeit: true });
    expect(s.over).toBe(true);
    expect(brainbattle.outcome(s)!.winners).toEqual([0]);
  });

  it('refuses a run started over to fish for a better score', () => {
    const now = 5_000_000;
    let s = brainbattle.setup(2, seededRandom(3), {
      now,
      settings: { game: 'brain-quickcalc', difficulty: 'easy', variant: 'add' },
    });
    s = brainbattle.play(s, 0, { begin: true, at: now });
    const good = playMath(s.rules, s.seed, 'easy');
    expect(() => brainbattle.play(s, 0, { log: good.log, at: now + good.t + 5 * 60_000 })).toThrow(
      /started over/,
    );
  });
});

describe('content packs', () => {
  const quiz: PublishedPack = {
    id: 'a'.repeat(24),
    version: 2,
    kind: 'quiz',
    title: 'Our products',
    description: '',
    secs: 60,
    items: Array.from({ length: 12 }, (_, i) => ({
      q: `Question ${i}?`,
      choices: [`Right ${i}`, `Wrong ${i}`, `Other ${i}`],
      answer: 0,
      explain: `Because ${i}`,
    })),
  };
  it('checks drafts', () => {
    expect(
      SavePackRequestSchema.safeParse({
        kind: 'quiz',
        title: 'x1',
        items: [{ q: 'Why?', choices: ['a', 'A'], answer: 0 }],
      }).success,
    ).toBe(false);
    expect(
      SavePackRequestSchema.safeParse({
        kind: 'quiz',
        title: 'Fine',
        items: [{ q: 'Why?', choices: ['a', 'b'], answer: 2 }],
      }).success,
    ).toBe(false);
    expect(parsePackVariant(packVariant(quiz.id, 2))).toEqual({ id: quiz.id, version: 2 });
    expect(parsePackVariant('x-v1')).toBeNull();
  });

  it('plays only a loaded version; quiz uses the maths engine with shuffled choices', () => {
    const rid = `${PACK_GAME.quiz}/${packVariant(quiz.id, 2)}`;
    expect(brainRules(rid)).toBeNull();
    registerBrainPack(quiz);
    const run = playMath(rid, 42, 'easy', 1);
    expect(run.s.qs).toHaveLength(8);
    expect(run.s.right).toBe(7);
    expect(run.status.won).toBe(true);
    // The right answer moves around between questions.
    expect(new Set(run.s.qs.map((q) => q.answer)).size).toBeGreaterThan(1);
    expect(playMath(rid, 42, 'impossible', 0).s.ended).toBe('sudden');
  });

  it('typing packs score like Typing Master', () => {
    const p: PublishedPack = {
      id: 'b'.repeat(24),
      version: 1,
      kind: 'typing',
      title: 'Welcome text',
      description: '',
      secs: 15,
      items: [{ text: 'Welcome to the team, we are glad you are here with us today.' }],
    };
    registerBrainPack(p);
    const r = brainRules(`${PACK_GAME.typing}/${packVariant(p.id, 1)}`)!;
    let s = r.create(1, 'easy') as TypingState;
    expect(s.text.startsWith('Welcome to the team')).toBe(true);
    expect(s.secs).toBe(15);
    let t = 0;
    while (!s.done) {
      const a = t >= 15_000 ? { t, end: 1 } : { t, k: s.text[s.typed.length] };
      s = applyTyping(s, a);
      t += 200;
    }
    expect(r.status(s).summary).toMatch(/^60 WPM · 100% accuracy$/);
  });
});
