import { describe, expect, it } from 'vitest';
import {
  STICKERS,
  STICKER_PACKS,
  STICKER_RECENT_MAX,
  StickerMessageSchema,
  pushRecentSticker,
  searchStickers,
  stickerOf,
  stickerText,
  toggleFavouriteSticker,
  mostUsedStickers,
  pushStickerSearch,
  STICKER_SEARCHES_MAX,
  STICKER_USES_MAX,
  StickerPrefsSchema,
} from './stickers.js';
import { AppearanceSchema } from './appearance.js';

describe('sticker library', () => {
  it('has unique ids, a known pack and tone for every sticker', () => {
    expect(new Set(STICKERS.map((s) => s.id)).size).toBe(STICKERS.length);
    const packs = new Set(STICKER_PACKS.map((p) => p.id));
    for (const s of STICKERS) expect(packs.has(s.pack)).toBe(true);
  });

  it('reads a sticker message and refuses unknown ids', () => {
    expect(stickerOf({ metadata: { sticker: { id: 'thanks' } } })?.caption).toBe('Thanks');
    expect(stickerOf({ metadata: { sticker: { id: 'not-a-sticker' } } })).toBeNull();
    expect(StickerMessageSchema.safeParse({ id: 'not-a-sticker' }).success).toBe(false);
    expect(stickerText('coffee')).toBe('☕ Coffee break');
  });

  it('searches captions, packs and keywords by word start', () => {
    expect(searchStickers('coff').map((s) => s.id)).toEqual(['coffee']);
    expect(searchStickers('urgent').map((s) => s.id)).toContain('deadline');
    expect(searchStickers('greetings').length).toBeGreaterThan(5);
    expect(searchStickers('zzzz')).toEqual([]);
  });

  it('keeps recents newest first, unique and capped; favourites toggle', () => {
    let p = { recent: [] as string[], favourites: [] as string[] };
    for (const s of STICKERS.slice(0, STICKER_RECENT_MAX + 3)) p = pushRecentSticker(p, s.id);
    p = pushRecentSticker(p, STICKERS[STICKER_RECENT_MAX]!.id);
    expect(p.recent).toHaveLength(STICKER_RECENT_MAX);
    expect(p.recent[0]).toBe(STICKERS[STICKER_RECENT_MAX]!.id);
    expect(new Set(p.recent).size).toBe(p.recent.length);
    p = toggleFavouriteSticker(p, 'avatar:hi');
    expect(p.favourites).toEqual(['avatar:hi']);
    expect(toggleFavouriteSticker(p, 'avatar:hi').favourites).toEqual([]);
  });

  it('counts uses for Most used and remembers searches', () => {
    let p: ReturnType<typeof pushRecentSticker> = { recent: [], favourites: [] };
    p = pushRecentSticker(p, 'avatar:lol');
    expect(mostUsedStickers(p)).toEqual([]);
    p = pushRecentSticker(pushRecentSticker(p, 'avatar:lol'), 'thanks');
    expect(mostUsedStickers(p)).toEqual(['avatar:lol']);
    for (let i = 0; i < STICKER_USES_MAX + 5; i++) p = pushRecentSticker(p, `x${i}`);
    expect(Object.keys(p.uses!).length).toBe(STICKER_USES_MAX);
    expect(p.uses!['avatar:lol']).toBe(2);
    for (let i = 0; i < STICKER_SEARCHES_MAX + 2; i++) p = pushStickerSearch(p, `q${i}`);
    p = pushStickerSearch(p, 'Q3');
    expect(p.searches).toHaveLength(STICKER_SEARCHES_MAX);
    expect(p.searches![0]).toBe('Q3');
    expect(p.searches!.filter((x) => x.toLowerCase() === 'q3')).toHaveLength(1);
    expect(StickerPrefsSchema.safeParse(p).success).toBe(true);
  });

  it('is part of the synced appearance value', () => {
    const r = AppearanceSchema.safeParse({
      palette: 'sapphire',
      mode: 'dark',
      stickers: { recent: ['thanks'], favourites: [] },
    });
    expect(r.success).toBe(true);
  });
});
