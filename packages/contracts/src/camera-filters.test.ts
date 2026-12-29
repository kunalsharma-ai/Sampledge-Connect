import { describe, expect, it } from 'vitest';
import {
  FACE_FILTERS,
  FACE_MORPHS,
  FILTER_FAVOURITES_MAX,
  FILTER_SLOTS,
  MAX_BULGES,
  NO_FILTERS,
  SetFilterFavouritesSchema,
  faceFilter,
  faceMorph,
  toggleFilter,
  wearsFilters,
} from './camera-filters.js';

describe('face filters', () => {
  it('have unique ids, and every kind has some', () => {
    expect(new Set(FACE_FILTERS.map((f) => f.id)).size).toBe(FACE_FILTERS.length);
    for (const s of FILTER_SLOTS) expect(FACE_FILTERS.some((f) => f.slot === s.id)).toBe(true);
    expect(faceFilter('aviator')?.slot).toBe('glasses');
    expect(faceFilter('nope')).toBeNull();
  });

  it('combine across kinds, one of each, and a second tap takes one off', () => {
    let w = toggleFilter(toggleFilter(NO_FILTERS, 'aviator'), 'top-hat');
    expect(w).toEqual({ glasses: 'aviator', head: 'top-hat' });
    w = toggleFilter(w, 'neon');
    expect(w).toEqual({ glasses: 'neon', head: 'top-hat' });
    w = toggleFilter(toggleFilter(w, 'neon'), 'top-hat');
    expect(w).toEqual({});
    expect(wearsFilters(w)).toBe(false);
  });

  it('face shapes fit in the shader', () => {
    for (const f of FACE_FILTERS.filter((x) => x.slot === 'morph')) {
      const shape = faceMorph({ morph: f.id });
      expect(shape.length).toBeGreaterThan(0);
      expect(shape.length).toBeLessThanOrEqual(MAX_BULGES);
    }
    expect(faceMorph({ morph: 'alien' })).toBe(FACE_MORPHS.alien);
    expect(faceMorph(NO_FILTERS)).toEqual([]);
  });

  it('favourites leave out unknown filters and repeats, and stay within the limit', () => {
    expect(
      SetFilterFavouritesSchema.parse({ favourites: ['aviator', 'from-the-future', 'aviator'] }),
    ).toEqual({ favourites: ['aviator'] });
    const all = SetFilterFavouritesSchema.parse({ favourites: FACE_FILTERS.map((f) => f.id) });
    expect(all.favourites).toHaveLength(FILTER_FAVOURITES_MAX);
    expect(SetFilterFavouritesSchema.safeParse({ favourites: 'aviator' }).success).toBe(false);
  });
});
