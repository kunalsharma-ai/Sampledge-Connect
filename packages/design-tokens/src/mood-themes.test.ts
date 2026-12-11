import { describe, expect, it } from 'vitest';
import { contrastRatio } from './color.js';
import { MOOD_THEMES, moodSceneGradient, moodTheme } from './mood-themes.js';

// Same list as DASHBOARD_MOOD_IDS in @sampledge/contracts home.ts.
const DASHBOARD_MOOD_IDS = [
  'default',
  'happy',
  'focused',
  'motivated',
  'creative',
  'relaxed',
  'confident',
  'busy',
  'social',
  'night_owl',
  'romantic',
  'productive',
];

describe('mood themes', () => {
  it('has a look for every dashboard mood', () => {
    for (const id of DASHBOARD_MOOD_IDS)
      expect(MOOD_THEMES[id as keyof typeof MOOD_THEMES]?.id).toBe(id);
    expect(Object.keys(MOOD_THEMES)).toHaveLength(DASHBOARD_MOOD_IDS.length);
  });
  it('keeps white greeting text readable on every scene stop', () => {
    for (const t of Object.values(MOOD_THEMES))
      for (const s of t.scene)
        expect(contrastRatio('#FFFFFF', s), `${t.id} ${s}`).toBeGreaterThanOrEqual(4.5);
  });
  it('falls back to the standard look', () => {
    expect(moodTheme('nope').id).toBe('default');
    expect(moodSceneGradient(null)).toContain('#0F6B4F');
  });
});
