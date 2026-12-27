import { describe, expect, it } from 'vitest';
import {
  AppearanceSchema,
  applyZones,
  effectiveTrinity,
  zoneSetAt,
  zoneStyleAt,
  DEFAULT_ZONE_THEME_POLICY,
  type SavedZoneTheme,
  type Trinity,
  type ZoneRules,
  type ZoneStyle,
} from './index.js';

const z = (tone: string, more: Partial<ZoneStyle> = {}): ZoneStyle => ({
  tone,
  mode: 'theme',
  ...more,
});
const messages = { module: 'messages', side: 'work' } as const;
const feed = { module: 'feed', side: 'social' } as const;
const tones = (t: Trinity | null, place: Parameters<typeof zoneSetAt>[1]) =>
  Object.values(zoneSetAt(t, place)).map((s) => s?.tone ?? null);

describe('where a look applies', () => {
  it('keeps each zone apart', () => {
    let t = applyZones(null, 'all', { nav: z('navy'), list: z('mint'), main: z('ivory') });
    t = applyZones(t, 'all', { list: z('coral') });
    expect(tones(t, messages)).toEqual(['navy', 'coral', 'ivory']);
    expect(t.rules).toHaveLength(1);
  });

  it('shows the last thing applied', () => {
    let t = applyZones(null, 'module:messages', { nav: z('navy') });
    t = applyZones(t, 'side:work', { nav: z('teal') });
    expect(zoneStyleAt(t, 'nav', messages)?.tone).toBe('teal');
    t = applyZones(t, 'module:messages', { nav: z('coral') });
    expect(zoneStyleAt(t, 'nav', messages)?.tone).toBe('coral');
    expect(zoneStyleAt(t, 'nav', { module: 'tasks', side: 'work' })?.tone).toBe('teal');
    expect(zoneStyleAt(t, 'nav', feed)).toBeNull();
  });

  it('covers similar layouts and gives back the app’s own look in one place', () => {
    let t = applyZones(null, 'layout:three', { list: z('mint') });
    expect(zoneStyleAt(t, 'list', { module: 'knowledge', side: 'work' })?.tone).toBe('mint');
    expect(zoneStyleAt(t, 'list', feed)).toBeNull();
    t = applyZones(t, 'module:messages', { list: null });
    expect(zoneStyleAt(t, 'list', messages)).toBeNull();
    expect(zoneStyleAt(t, 'list', { module: 'tasks', side: 'work' })?.tone).toBe('mint');
  });

  it('replaces narrower places when applied everywhere, only for those zones', () => {
    let t = applyZones(null, 'module:messages', { nav: z('navy'), main: z('ivory') });
    t = applyZones(t, 'all', { nav: z('coral') });
    expect(tones(t, messages)).toEqual(['coral', null, 'ivory']);
    t = applyZones(t, 'all', { nav: null, list: null, main: null });
    expect(t.rules).toEqual([]);
  });

  it('is part of the synced appearance', () => {
    const t = applyZones(null, 'all', { nav: z('navy') });
    expect(AppearanceSchema.parse({ palette: 'ocean', mode: 'dark', trinity: t }).trinity).toEqual(
      t,
    );
  });
});

describe('organization rules', () => {
  const org: SavedZoneTheme = {
    id: 'orgtheme1',
    name: 'House',
    zones: { nav: z('teal', { colors: { accent: '#FF0000' } }), list: z('mint'), main: z('ivory') },
    createdAt: '',
    updatedAt: '',
  };
  const rules = (p: Partial<ZoneRules['policy']>): ZoneRules => ({
    org: [org],
    policy: { ...DEFAULT_ZONE_THEME_POLICY, ...p },
    collectionOf: (id) => (id === 'royal-executive' ? 'corporate' : id === 'cyber' ? 'neon' : null),
  });
  const mine = applyZones(null, 'all', {
    nav: z('royal-blue', { source: 'royal-executive' }),
    list: z('neon-blue', { source: 'cyber' }),
    main: z('ivory', { colors: { text: '#000000' } }),
  });

  it('leaves everything to people by default', () => {
    expect(tones(effectiveTrinity(mine, rules({})), messages)).toEqual([
      'royal-blue',
      'neon-blue',
      'ivory',
    ]);
    expect(effectiveTrinity(null, rules({}))).toBeNull();
  });
  it('turns themes off', () => {
    expect(effectiveTrinity(mine, rules({ enabled: false }))).toBeNull();
  });
  it('shows the default to people who never chose, and to everyone when locked', () => {
    const p = { defaultThemeId: 'orgtheme1' };
    expect(tones(effectiveTrinity(null, rules(p)), messages)).toEqual(['teal', 'mint', 'ivory']);
    expect(tones(effectiveTrinity(mine, rules(p)), messages)[0]).toBe('royal-blue');
    expect(tones(effectiveTrinity(mine, rules({ ...p, personal: 'locked' })), messages)).toEqual([
      'teal',
      'mint',
      'ivory',
    ]);
  });
  it('allows only ready-made themes, and only the chosen collections', () => {
    expect(tones(effectiveTrinity(mine, rules({ personal: 'presets' })), messages)).toEqual([
      'royal-blue',
      'neon-blue',
      null,
    ]);
    expect(tones(effectiveTrinity(mine, rules({ collections: ['corporate'] })), messages)).toEqual([
      'royal-blue',
      null,
      'ivory',
    ]);
  });
  it('follows edits to an organization theme people use', () => {
    const t = applyZones(null, 'all', { nav: z('navy', { source: 'org:orgtheme1' }) });
    const nav = zoneStyleAt(effectiveTrinity(t, rules({ personal: 'presets' })), 'nav', messages);
    expect(nav?.tone).toBe('teal');
    expect(nav?.colors).toEqual({ accent: '#FF0000' });
  });
});
