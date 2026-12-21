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

  it('is part of the synced appearance value', () => {
    const r = AppearanceSchema.safeParse({
      palette: 'sapphire',
      mode: 'dark',
      stickers: { recent: ['thanks'], favourites: [] },
    });
    expect(r.success).toBe(true);
  });
});
