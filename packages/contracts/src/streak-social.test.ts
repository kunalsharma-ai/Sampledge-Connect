import { describe, expect, it } from 'vitest';
import {
  AchievementCategorySchema,
  DEFAULT_CATEGORIES,
  DEFAULT_ENGAGEMENT_CONFIG,
  DEFAULT_STREAK_PREFS,
  EngagementConfigSchema,
  achievementIdOf,
  achievementLink,
  consistencyScore,
  duelResult,
  fillEngagementConfig,
  maySeeAchievements,
  onBoard,
  showcaseOf,
  streakPrefsWith,
  tierFor,
  type AudienceFacts,
  type BadgeRarity,
} from './index.js';

const stranger: AudienceFacts = {
  self: false,
  blocked: false,
  connected: false,
  colleague: false,
  follows: false,
  privateAccount: false,
  social: true,
  outside: true,
};
const see = (a: Parameters<typeof maySeeAchievements>[0], f: Partial<AudienceFacts> = {}) =>
  maySeeAchievements(a, { ...stranger, ...f });

describe('who sees achievements', () => {
  it('follows each choice', () => {
    expect(see('everyone')).toBe(true);
    expect(see('connections')).toBe(false);
    expect(see('connections', { colleague: true })).toBe(true);
    expect(see('accepted', { colleague: true })).toBe(false);
    expect(see('accepted', { connected: true })).toBe(true);
    expect(see('only_me', { connected: true, colleague: true })).toBe(false);
    expect(see('only_me', { self: true })).toBe(true);
  });
  it('blocks, private accounts and organizations win over "everyone"', () => {
    expect(see('everyone', { blocked: true, connected: true })).toBe(false);
    expect(see('everyone', { privateAccount: true })).toBe(false);
    expect(see('everyone', { privateAccount: true, follows: true })).toBe(true);
    expect(see('everyone', { outside: false, connected: true })).toBe(false);
    expect(see('everyone', { outside: false, colleague: true })).toBe(true);
    expect(see('everyone', { social: false })).toBe(false);
  });
  it('keeps what somebody chose, and uses the Console default for the rest', () => {
    const social = { defaultVisibility: 'everyone' as const };
    expect(streakPrefsWith(DEFAULT_STREAK_PREFS, social, {})).toMatchObject({
      visibility: 'everyone',
      leaderboard: 'everyone',
    });
    const chosen = streakPrefsWith(DEFAULT_STREAK_PREFS, social, { visibility: 'connections' });
    expect(chosen.visibility).toBe('connections');
    expect(onBoard(chosen, true)).toBe(false);
    expect(onBoard(chosen, false)).toBe(true);
  });
});

describe('categories and levels', () => {
  it('only a tracked category can be on', () => {
    const wellness = DEFAULT_CATEGORIES.find((c) => c.id === 'wellness')!;
    expect(wellness.enabled).toBe(false);
    expect(AchievementCategorySchema.safeParse({ ...wellness, enabled: true }).success).toBe(false);
  });
  it('older saved rules get the new parts', () => {
    const { levels: _l, categories: _c, social: _s, ...old } = DEFAULT_ENGAGEMENT_CONFIG;
    const now = fillEngagementConfig(old);
    expect(EngagementConfigSchema.safeParse(now).success).toBe(true);
    expect(now.social.visible).toBe(true);
  });
  it('seven recognition levels, by points level', () => {
    expect([1, 3, 6, 10, 15, 22, 32].map((l) => tierFor(l).title)).toEqual([
      'Rising Star',
      'Consistency Builder',
      'Momentum Master',
      'Streak Champion',
      'Elite Achiever',
      'Legendary Performer',
      'Hall of Fame',
    ]);
  });
});

it('chat links open exactly one achievement', () => {
  const id = 'a'.repeat(24);
  expect(achievementIdOf(`https://x.test${achievementLink(id)}`)).toBe(id);
  expect(achievementIdOf(`https://x.test/app?k=streak_card&m=duel:${id}`)).toBeNull();
});

it('duels, consistency and showcase', () => {
  expect([
    duelResult(7, 7, 7),
    duelResult(5, 3, 7),
    duelResult(2, 6, 7),
    duelResult(4, 4, 7),
  ]).toEqual(['both', 'won', 'lost', 'tie']);
  expect(consistencyScore(15)).toBe(50);
  const b = (id: string, rarity: BadgeRarity) => ({ id, rarity });
  const all = [b('new', 'common'), b('epic', 'epic'), b('mine', 'common')];
  expect(showcaseOf(all, ['mine'], 2).map((x) => x.id)).toEqual(['mine', 'epic']);
});
