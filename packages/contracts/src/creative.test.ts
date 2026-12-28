import { describe, expect, it } from 'vitest';
import {
  CREATIVE_RECENT_MAX,
  CreativeMessageSchema,
  CreativePrefsSchema,
  EMPTY_CREATIVE_PREFS,
  creativeOf,
  creativeText,
  emojiArtPath,
  emojiArtText,
  emojiArtWords,
  emojiKey,
  emojiOfRef,
  emojiRef,
  pushCreativeRecent,
  toggleCreativeFavourite,
  toggleInCollection,
} from './creative.js';
import {
  EMOJI_CATEGORIES,
  EMOJI_LIBRARY,
  emojiInCategory,
  libraryEmoji,
  searchEmojiLibrary,
  withTone,
} from './emoji-library.js';

describe('emoji library', () => {
  it('holds every emoji once, with all categories filled in each kind it offers', () => {
    expect(EMOJI_LIBRARY.length).toBeGreaterThan(1900);
    expect(new Set(EMOJI_LIBRARY.map((x) => x.e)).size).toBe(EMOJI_LIBRARY.length);
    for (const c of EMOJI_CATEGORIES)
      expect(emojiInCategory(c.id).length, c.id).toBeGreaterThan(20);
    expect(EMOJI_LIBRARY.filter((x) => x.has3d).length).toBeGreaterThan(1800);
    expect(EMOJI_LIBRARY.filter((x) => x.animated).length).toBeGreaterThan(700);
  });
  it('every emoji and skin tone can be sent', () => {
    for (const x of EMOJI_LIBRARY)
      for (const e of [x.e, ...x.tones, ...x.mixedTones])
        expect(
          CreativeMessageSchema.safeParse({ kind: 'emoji', items: [{ e, s: '3d' }] }).success,
          e,
        ).toBe(true);
  });
  it('searches names, words, categories and the words people here use', () => {
    const first = (q: string) => searchEmojiLibrary(q).map((x) => x.e);
    expect(first('thumbs up')[0]).toBe('👍️'.replace('\uFE0F', ''));
    expect(first('laugh')).toContain('😂');
    expect(first('diwali')).toContain('🪔');
    expect(first('namaste')).toContain('🙏');
    expect(first('medical')).toContain('💊');
    expect(first('zzqx')).toEqual([]);
    expect(searchEmojiLibrary('laugh', 'anim').every((x) => x.animated)).toBe(true);
  });
  it('finds an emoji from its skin tone and applies one', () => {
    const wave = libraryEmoji('👋🏽')!;
    expect(wave.e).toBe('👋');
    expect(withTone(wave, 3)).toBe('👋🏽');
    expect(withTone(libraryEmoji('🎂')!, 3)).toBe('🎂');
  });
});

describe('studio messages', () => {
  it('names picture files safely', () => {
    expect(emojiKey('❤️')).toBe('2764');
    expect(emojiKey('#️⃣')).toBe('0023-20e3');
    expect(emojiArtPath('😂', 'anim')).toBe('/creative/emoji/anim/1f602.webp');
  });
  it('refuses anything that is not an emoji, too many, and unknown styles', () => {
    const ok = (items: unknown) =>
      CreativeMessageSchema.safeParse({ kind: 'emoji', items }).success;
    expect(ok([{ e: '😂', s: 'anim' }])).toBe(true);
    for (const e of ['a', '../x', '<img>', '😂<', '12', '', '😂 hi'])
      expect(ok([{ e, s: '3d' }]), e).toBe(false);
    expect(ok([{ e: '😂', s: 'video' }])).toBe(false);
    expect(ok([])).toBe(false);
    expect(ok(Array.from({ length: 13 }, () => ({ e: '😂', s: '3d' })))).toBe(false);
  });
  it('keeps the plain text in step with what is drawn', () => {
    const items = [
      { e: '🎉', s: '3d' as const },
      { e: '🥳', s: 'anim' as const },
    ];
    expect(emojiArtText(items)).toBe('🎉🥳');
    const text = emojiArtText(items, 'Well done\nteam');
    expect(emojiArtWords(text)).toBe('Well done\nteam');
    expect(creativeText({ items }, 'something else\nWell done')).toBe('🎉🥳\nWell done');
    expect(creativeText({ items }, 'spoofed')).toBe('🎉🥳');
    expect(creativeOf({ metadata: { creative: { kind: 'emoji', items } } })?.effect).toBe('none');
    expect(creativeOf({ metadata: { creative: { kind: 'later' } } })).toBeNull();
  });
  it('keeps recents, favourites and collections within their limits', () => {
    let p = EMPTY_CREATIVE_PREFS;
    for (const x of EMOJI_LIBRARY.slice(0, CREATIVE_RECENT_MAX + 5))
      p = pushCreativeRecent(p, emojiRef(x.e, '3d'));
    expect(p.recent).toHaveLength(CREATIVE_RECENT_MAX);
    p = toggleCreativeFavourite(p, 'a:😂');
    expect(emojiOfRef(p.favourites[0]!)).toEqual({ e: '😂', s: 'anim' });
    p = { ...p, collections: [{ id: 'c1', name: 'Clients', refs: [] }] };
    p = toggleInCollection(p, 'c1', 'e:🤝');
    expect(p.collections[0]!.refs).toEqual(['e:🤝']);
    expect(CreativePrefsSchema.safeParse(p).success).toBe(true);
    expect(toggleInCollection(p, 'c1', 'e:🤝').collections[0]!.refs).toEqual([]);
  });
});
