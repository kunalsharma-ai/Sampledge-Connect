import { describe, expect, it } from 'vitest';
import {
  EMPTY_GIF_PREFS,
  GIF_CATEGORIES,
  GIF_PICKER_CATEGORIES,
  gifBlockedTerm,
  gifBlockedTerms,
  gifFormatOfMime,
  sniffAnimated,
  applyGifChanges,
  frequentGifs,
  gifItemOf,
  gifSize,
  isGifBytes,
  searchGifFavorites,
  suggestGifSearches,
  type GifItem,
} from './gifs.js';

const item = (id: string, title = id): GifItem => ({
  id: `giphy:${id}`,
  source: 'giphy',
  providerId: id,
  title,
  width: 200,
  height: 100,
  preview: '/v1/gifs/media/x/y',
  url: '/v1/gifs/media/x/y',
  mp4: null,
  still: null,
  pageUrl: null,
  sizeBytes: null,
});

describe('GIF library changes', () => {
  it('keeps favourites unique, counts uses and dedupes searches', () => {
    const now = new Date('2026-12-21T10:00:00Z');
    const p = applyGifChanges(
      EMPTY_GIF_PREFS,
      [
        { op: 'favorite', item: item('a', 'Happy dance') },
        { op: 'favorite', item: item('b', 'Thank you') },
        { op: 'favorite', item: item('a', 'Happy dance') },
        { op: 'used', item: item('a') },
        { op: 'used', item: item('b') },
        { op: 'used', item: item('a') },
        { op: 'searched', q: 'Happy' },
        { op: 'searched', q: 'happy' },
      ],
      now,
    );
    expect(p.favorites.map((f) => f.providerId)).toEqual(['a', 'b']);
    expect(p.recents.map((r) => [r.providerId, r.uses])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
    expect(frequentGifs(p).map((r) => r.providerId)).toEqual(['a']);
    expect(p.searches).toEqual(['happy']);
    expect(searchGifFavorites(p.favorites, 'thank').map((f) => f.providerId)).toEqual(['b']);
    const cleared = applyGifChanges(
      p,
      [{ op: 'unfavorite', id: 'giphy:a' }, { op: 'clear-recents' }],
      now,
    );
    expect(cleared.favorites).toHaveLength(1);
    expect(cleared.recents).toEqual([]);
  });
});

describe('GIF files', () => {
  it('recognises real GIF headers and reads their size', () => {
    const head = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 40, 0, 30, 0];
    expect(isGifBytes(head)).toBe(true);
    expect(gifSize(head)).toEqual({ width: 40, height: 30 });
    expect(isGifBytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])).toBe(false);
    expect(isGifBytes([0x47, 0x49, 0x46])).toBe(false);
  });

  it('turns an uploaded GIF message into a picker item by its file', () => {
    const g = gifItemOf(
      {
        source: 'upload',
        providerId: '',
        title: 'party',
        width: 1,
        height: 1,
        url: null,
        preview: null,
        mp4: null,
        still: null,
        pageUrl: null,
      },
      { attachmentId: 'f1', width: 40, height: 30 },
    );
    expect(g).toMatchObject({ id: 'upload:f1', providerId: 'f1', width: 40 });
  });
});

describe('categories and suggestions', () => {
  it('has the 30 picker categories (plus the old ids) and suggests matching searches', () => {
    expect(GIF_PICKER_CATEGORIES).toHaveLength(30);
    expect(new Set(GIF_CATEGORIES.map((c) => c.id)).size).toBe(GIF_CATEGORIES.length);
    for (const id of ['reactions', 'emotions', 'greetings', 'love', 'seasonal', 'entertainment'])
      expect(GIF_CATEGORIES.some((c) => c.id === id)).toBe(true);
    for (const c of GIF_PICKER_CATEGORIES.filter((c) => c.id !== 'trending')) {
      expect(c.query.trim()).not.toBe('');
      expect(new Set(c.more).size).toBe(c.more?.length ?? 0);
    }
    expect(suggestGifSearches('good')).toEqual(['Good morning', 'Good night']);
    expect(suggestGifSearches('', ['monday'], 3)).toEqual(['monday', 'Happy', 'LOL']);
  });
});

describe('animated formats and safety', () => {
  const bytes = (...parts: (string | number[])[]) =>
    parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p));
  it('recognises GIF, animated WebP and MP4 by their bytes', () => {
    expect(sniffAnimated(bytes('GIF89a', [64, 1, 200, 0], new Array(22).fill(0)))).toEqual({
      format: 'gif',
      width: 320,
      height: 200,
    });
    const webp = (flags: number) =>
      bytes(
        'RIFF',
        [0, 0, 0, 0],
        'WEBPVP8X',
        [10, 0, 0, 0],
        [flags, 0, 0, 0],
        [63, 1, 0],
        [199, 0, 0],
      );
    expect(sniffAnimated(webp(0x12))).toEqual({ format: 'webp', width: 320, height: 200 });
    expect(sniffAnimated(webp(0x10))).toBeNull(); // a still WebP isn't a GIF
    expect(sniffAnimated(bytes([0, 0, 0, 32], 'ftypisom', new Array(20).fill(0)))).toEqual({
      format: 'mp4',
      width: null,
      height: null,
    });
    expect(sniffAnimated(bytes([0x89], 'PNG', new Array(28).fill(0)))).toBeNull();
    expect(gifFormatOfMime('video/mp4')).toBe('mp4');
    expect(gifFormatOfMime('image/png')).toBeNull();
  });
  it('blocks whole words and phrases only, and drops the built-in list at R', () => {
    const terms = gifBlockedTerms({ rating: 'pg', blockedTerms: ['monday blues'] });
    expect(gifBlockedTerm('NSFW dance', terms)).toBe('nsfw');
    expect(gifBlockedTerm('Monday-Blues mood', terms)).toBe('monday blues');
    expect(gifBlockedTerm('sextant', terms)).toBeNull();
    expect(gifBlockedTerm('Essex', terms)).toBeNull();
    expect(gifBlockedTerms({ rating: 'r', blockedTerms: [] })).toEqual([]);
  });
});
