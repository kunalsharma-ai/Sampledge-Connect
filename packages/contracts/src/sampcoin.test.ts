import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ENGAGEMENT_CONFIG,
  EngagementConfigSchema,
  fillEngagementConfig,
  sampCoinWords,
  sc,
} from './index.js';

describe('SampCoin words', () => {
  it('writes an amount with its short code', () => {
    expect(sc(1250)).toBe('1,250 SC');
  });
  it('renames saved texts and keeps their placeholders', () => {
    expect(sampCoinWords('You earned {points} points.')).toBe('You earned {points} SC.');
    expect(sampCoinWords('Points never expire. 1,200 points left, one point each')).toBe(
      'SampCoins never expire. 1,200 SC left, one SampCoin each',
    );
    expect(sampCoinWords('Appointments and {reward}')).toBe('Appointments and {reward}');
  });
  it('shows rules saved before the new name with the new name', () => {
    const old = structuredClone(DEFAULT_ENGAGEMENT_CONFIG);
    const key = Object.keys(old.texts)[0] as keyof typeof old.texts;
    old.texts[key] = { enabled: true, title: 'Your points', body: 'You have {points} points' };
    const now = fillEngagementConfig(old);
    expect(now.texts[key]).toEqual({
      enabled: true,
      title: 'Your SampCoins',
      body: 'You have {points} SC',
    });
    expect(EngagementConfigSchema.safeParse(now).success).toBe(true);
  });
});
