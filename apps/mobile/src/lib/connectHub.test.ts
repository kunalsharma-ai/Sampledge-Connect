import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHORTCUTS,
  HUB_CATEGORIES,
  MAX_SHORTCUTS,
  groupTiles,
  searchTiles,
  shortcutTiles,
  toggleShortcut,
} from './connectHub';

const tile = (key: string, title = key) => ({ key, title });

describe('Connect tab', () => {
  it('groups tiles, drops empty categories and never loses a new section', () => {
    const got = groupTiles('social', [tile('games'), tile('people'), tile('brand-new')]);
    expect(got.map((g) => [g.category.id, g.tiles.map((t) => t.key)])).toEqual([
      ['people', ['people']],
      ['play', ['games']],
      ['more', ['brand-new']],
    ]);
  });

  it('lists each section once per side', () => {
    for (const list of Object.values(HUB_CATEGORIES)) {
      const keys = list.flatMap((c) => c.keys);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('shows only shortcuts you may open, and the defaults until you choose', () => {
    const tiles = [...DEFAULT_SHORTCUTS, 'tasks'].map((k) => tile(k));
    expect(shortcutTiles(tiles, undefined).map((t) => t.key)).toEqual([...DEFAULT_SHORTCUTS]);
    expect(shortcutTiles(tiles, ['tasks', 'hidden']).map((t) => t.key)).toEqual(['tasks']);
    expect(shortcutTiles(tiles, ['hidden']).map((t) => t.key)).toEqual([...DEFAULT_SHORTCUTS]);
  });

  it('keeps between one and the maximum number of shortcuts', () => {
    expect(toggleShortcut(['a'], 'a')).toEqual(['a']);
    expect(toggleShortcut(['a', 'b'], 'a')).toEqual(['b']);
    const full = Array.from({ length: MAX_SHORTCUTS }, (_, i) => `s${i}`);
    expect(toggleShortcut(full, 'x')).toEqual(full);
  });

  it('finds a section by name first, then by what it is for', () => {
    const tiles = [tile('tasks', 'Tasks'), tile('meetings', 'Calendar'), tile('calls', 'Calls')];
    expect(searchTiles(tiles, 'ca').map((t) => t.key)).toEqual(['meetings', 'calls']);
    expect(searchTiles(tiles, 'approvals').map((t) => t.key)).toEqual(['tasks', 'meetings']);
    expect(searchTiles(tiles, '  ')).toEqual([]);
  });
});
