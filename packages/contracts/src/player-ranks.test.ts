import { describe, expect, it } from 'vitest';
import type { BrainRun } from './brain-performance.js';
import { fillEngagementConfig } from './engagement.js';
import {
  ACHIEVEMENT_DEFS,
  achievementsIn,
  AchievementRulesSchema,
  DEFAULT_ACHIEVEMENT_RULES,
  achievementList,
} from './game-achievements.js';
import type { Difficulty } from './games-solo.js';
import {
  DEFAULT_RANK_RULES,
  EMPTY_BRAIN_RATING,
  RankRulesSchema,
  bestRated,
  rankAt,
  rankForRivals,
  rankProgress,
  rateBrainRun,
  type BrainRating,
} from './player-ranks.js';
import { rankEmblem, STREAK_ART_COUNT } from './rank-art.js';

let clock = 0;
const GAMES = [
  'brain-quickcalc',
  'brain-sequences',
  'brain-digits',
  'brain-differences',
  'brain-reasoning',
  'brain-synonyms',
  'brain-rotate',
  'brain-gonogo',
  'brain-stroop',
  'brain-flanker',
  'brain-oddword',
  'brain-switch',
];
const run = (difficulty: Difficulty, game: string, over: Partial<BrainRun> = {}): BrainRun => ({
  id: `r${clock + 1}`,
  game,
  category: 'math',
  difficulty,
  right: 60,
  wrong: 0,
  elapsedMs: 60_000,
  completed: true,
  points: 0,
  at: new Date(++clock * 1000),
  ...over,
});
const play = (s: BrainRating, n: number, difficulty: Difficulty, games = GAMES, over = {}) => {
  for (let i = 0; i < n; i++) s = rateBrainRun(s, run(difficulty, games[i % games.length]!, over));
  return s;
};

describe('the ladders', () => {
  it('has ten Games ranks and ten different Brain Arena ranks', () => {
    const { games, brain } = RankRulesSchema.parse(DEFAULT_RANK_RULES);
    expect(new Set([...games, ...brain].map((r) => r.title)).size).toBe(20);
    expect(rankAt(games, 1000)).toBe(1);
    expect(rankAt(games, 1750)).toBe(10);
    expect(rankProgress(games, 1075)).toEqual({ rank: 2, next: 3, progress: 0.5, left: 25 });
    expect(rankProgress(games, 2000)).toMatchObject({ rank: 10, next: null, left: 0 });
  });
  it('refuses ranks out of order and doubled names', () => {
    const bad = structuredClone(DEFAULT_RANK_RULES);
    bad.games[3]!.from = 1000;
    expect(RankRulesSchema.safeParse(bad).success).toBe(false);
    const twice = structuredClone(DEFAULT_RANK_RULES);
    twice.brain[1]!.title = 'mind rookie';
    expect(RankRulesSchema.safeParse(twice).success).toBe(false);
  });
});

describe('Games', () => {
  it('takes the best game with enough rated matches', () => {
    const rows = [
      { game: 'chess', rating: 1300, games: 2 },
      { game: 'ludo', rating: 1120, games: 5 },
    ];
    expect(bestRated(rows, 3)?.game).toBe('ludo');
    expect(bestRated(rows, 9)).toBeNull();
  });
  it('one friend can only carry you so far', () => {
    expect(rankForRivals(1)).toBe(3);
    expect(rankForRivals(8)).toBe(10);
    expect(rankForRivals(50)).toBe(10);
  });
});

describe('Brain rating', () => {
  it('easy rounds never make a high rank', () => {
    const s = play(EMPTY_BRAIN_RATING, 400, 'easy');
    expect(s.value).toBeLessThanOrEqual(300);
    expect(s.value).toBeGreaterThan(250);
  });
  it('perfect play on the hardest level reaches the top, with different games', () => {
    expect(play(EMPTY_BRAIN_RATING, 200, 'impossible').value).toBeGreaterThan(950);
    expect(
      play(EMPTY_BRAIN_RATING, 200, 'impossible', GAMES.slice(0, 1)).value,
    ).toBeLessThanOrEqual(300);
  });
  it('a miss takes a little, an easy round takes nothing, one run never takes much', () => {
    const top = play(EMPTY_BRAIN_RATING, 200, 'expert');
    expect(rateBrainRun(top, run('easy', GAMES[0]!, { right: 0, wrong: 9 })).value).toBe(top.value);
    const miss = rateBrainRun(top, run('expert', GAMES[0]!, { right: 0, wrong: 20 }));
    expect(top.value - miss.value).toBeGreaterThan(0);
    expect(top.value - miss.value).toBeLessThanOrEqual(12);
    const left = rateBrainRun(top, run('expert', GAMES[0]!), true);
    expect(left.value).toBeLessThan(top.value);
  });
  it('never falls below zero or for going up into a closed part', () => {
    expect(rateBrainRun(EMPTY_BRAIN_RATING, run('hard', GAMES[0]!), true).value).toBe(0);
    const high = { ...EMPTY_BRAIN_RATING, value: 640, runs: 50, games: ['brain-digits'] };
    expect(rateBrainRun(high, run('impossible', 'brain-digits')).value).toBe(640);
  });
});

describe('achievements', () => {
  it('has the ten kinds that were asked for, with the target in the words', () => {
    const list = achievementList(DEFAULT_ACHIEVEMENT_RULES, DEFAULT_RANK_RULES);
    expect(list.map((a) => a.title)).toEqual(
      expect.arrayContaining([
        'First Victory',
        'Winning Streak',
        'Brain Master',
        'Multiplayer Expert',
        'Tournament Champion',
        'Speed Specialist',
        'Strategic Genius',
        'Daily Consistency',
        'Gaming Legend',
        'Community Challenger',
      ]),
    );
    expect(new Set(list.map((a) => a.title)).size).toBe(list.length);
    expect(list.find((a) => a.id === 'gaming-legend')!.description).toBe(
      'Reach the Games rank Legend.',
    );
    expect(list.every((a) => !a.description.includes('{'))).toBe(true);
  });
  it('gives each half its own ones and those both count for', () => {
    const list = achievementList(DEFAULT_ACHIEVEMENT_RULES, DEFAULT_RANK_RULES);
    const ids = (h: 'games' | 'brain') => achievementsIn(h, list).map((a) => a.id);
    expect(ids('games')).toContain('games-wins');
    expect(ids('games')).not.toContain('math-wins');
    expect(ids('brain')).toEqual(expect.arrayContaining(['math-wins', 'puzzle-pro', 'first-win']));
    expect(ids('brain')).not.toContain('strategy');
  });
  it('follows its rules, and an old badge stays readable when switched off', () => {
    const rules = AchievementRulesSchema.parse({
      ...DEFAULT_ACHIEVEMENT_RULES,
      'ten-wins': { on: false, title: 'Twelve', target: 12, coins: 5 },
    });
    expect(achievementList(rules, DEFAULT_RANK_RULES).some((a) => a.id === 'ten-wins')).toBe(false);
    expect(
      achievementList(rules, DEFAULT_RANK_RULES, true).find((a) => a.id === 'ten-wins'),
    ).toMatchObject({ title: 'Twelve', description: 'Win 12 games.' });
    expect(AchievementRulesSchema.safeParse({ nope: rules['ten-wins'] }).success).toBe(false);
    expect(ACHIEVEMENT_DEFS.reduce((a, d) => a + d.coins, 0)).toBeLessThan(1500);
  });
});

describe('saved rules', () => {
  it('get the new streak titles unless somebody wrote their own', () => {
    const old = {
      days: 3,
      title: 'Getting Started',
      description: '',
      emoji: 'x',
      color: '#000000',
    };
    expect(fillEngagementConfig({ ranks: [{ ...old, points: 30 }] }).ranks).toHaveLength(7);
    const own = [{ ...old, title: 'Our own', points: 1 }];
    expect(fillEngagementConfig({ ranks: own }).ranks).toEqual(own);
    expect(fillEngagementConfig({}).players).toEqual(DEFAULT_RANK_RULES);
  });
});

describe('emblems', () => {
  it('draws a different one for every rank and title', () => {
    const all = [
      ...[...Array(10)].flatMap((_, i) => [
        rankEmblem('games', i + 1, 'x'),
        rankEmblem('brain', i + 1, 'x'),
      ]),
      ...[...Array(STREAK_ART_COUNT)].map((_, i) => rankEmblem('streak', i + 1, 'x')),
    ];
    expect(new Set(all).size).toBe(27);
    expect(all.join('')).not.toMatch(/NaN|undefined|--/);
    expect(rankEmblem('games', 99, 'x')).toBe(rankEmblem('games', 10, 'x'));
  });
});
