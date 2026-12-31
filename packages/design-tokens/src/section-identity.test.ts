import { describe, expect, it } from 'vitest';
import { contrastRatio, mix } from './color.js';
import { THEMES } from './themes.js';
import {
  SECTION_IDENTITIES,
  SECTION_KEYS,
  sectionColors,
  sectionCssVars,
  sectionKeyFor,
  sectionPalette,
  sectionVivid,
} from './section-identity.js';

const themes = Object.values(THEMES);

describe('section identities', () => {
  it('keeps section text readable (AA) on every palette, light and dark, in both spaces', () => {
    for (const t of themes) {
      const theme = {
        dark: t.mode === 'dark',
        surface: t.colors.surface,
        surfaceRaised: t.colors.surfaceRaised,
      };
      for (const key of SECTION_KEYS) {
        for (const space of ['work', 'network'] as const) {
          const c = sectionColors(key, space, theme);
          const where = `${t.id} ${key} ${space}`;
          expect(contrastRatio(c.ink, t.colors.surface), where).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(c.ink, t.colors.surfaceRaised), where).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(c.inkFg, c.ink), where).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('keeps white glyphs readable on every icon tile body', () => {
    for (const key of SECTION_KEYS) {
      for (const space of ['work', 'network'] as const) {
        expect(
          contrastRatio('#FFFFFF', sectionPalette(key, space).from),
          key,
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('gives every everyday section its own palette (no two look the same)', () => {
    const everyday = [
      'home',
      'messages',
      'calls',
      'contacts',
      'feed',
      'channels',
      'meetings',
      'projects',
      'tasks',
      'client-inbox',
      'files',
      'vault',
      'celebrations',
      'insights',
      'analytics',
      'ai',
      'people',
      'jobs',
      'live-now',
      'community-posts',
      'communities',
    ] as const;
    for (const space of ['work', 'network'] as const) {
      const seen = new Set(
        everyday.map((k) => sectionPalette(k, space).from + sectionPalette(k, space).to),
      );
      expect(seen.size).toBe(everyday.length);
    }
  });

  it('gives shared sections a different look in Network', () => {
    for (const k of ['home', 'messages', 'calls', 'contacts', 'feed'] as const) {
      expect(SECTION_IDENTITIES[k].network?.from).not.toBe(SECTION_IDENTITIES[k].work.from);
    }
  });

  it('gives every section of a menu its own look, never the grey of Settings', () => {
    for (const id of [
      'streaks',
      'rankings',
      'avatar',
      'brain',
      'team-status',
      'apps',
      'business-inbox',
      'chatbot',
      'webchat',
      'catalog',
      'orders',
      'bookings',
      'support-desk',
      'business-integrations',
      'loyalty',
      'business-reports',
      'crm',
      'campaigns',
      'broadcasts',
      'automation',
      'business-profile',
    ])
      expect(sectionKeyFor(id)).toBe(id);
  });

  it('maps navigation ids to sections', () => {
    expect(sectionKeyFor('network-home')).toBe('home');
    expect(sectionKeyFor('recordings')).toBe('vault');
    expect(sectionKeyFor('billing')).toBe('admin');
    expect(sectionKeyFor('calls')).toBe('calls');
    expect(sectionKeyFor('unknown-thing')).toBe('settings');
  });

  it('only re-points the accent when section colours are on', () => {
    const t = { dark: false, surface: '#FFFFFF' };
    expect(sectionCssVars('calls', 'work', t)['--sc-color-accent']).toBeDefined();
    expect(
      sectionCssVars('calls', 'work', t, { overrideAccent: false })['--sc-color-accent'],
    ).toBeUndefined();
  });

  it('keeps white text readable on every strong gradient', () => {
    for (const key of SECTION_KEYS)
      for (const [space, other] of [
        ['work', false],
        ['work', true],
        ['network', false],
        ['network', true],
      ] as const) {
        const [a, b] = sectionVivid(key, space, other);
        for (const c of [a, mix(a, b, 0.5), b])
          expect(contrastRatio(c, '#FFFFFF'), `${key} ${space} ${c}`).toBeGreaterThanOrEqual(4.5);
      }
  });
});
