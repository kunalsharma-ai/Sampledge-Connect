import { describe, expect, it } from 'vitest';
import {
  CREATIVE_RECENT_MAX,
  CreativeMessageSchema,
  CreativePrefsSchema,
  StickerSpecSchema,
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
import { cardMarkup } from './card-art.js';
import { CardDesignSchema, cardText, type CardDesign } from './card.js';
import {
  CARD_TEMPLATES,
  blankCard,
  buildCard,
  freeSpot,
  searchCardTemplates,
  withPages,
} from './card-studio.js';
import { GREETING_OCCASIONS } from './greetings.js';
import { stickerCaptionSvg } from './sticker-art.js';
import { STUDIO_STICKERS, STUDIO_STICKER_PACKS, searchStudioStickers } from './sticker-library.js';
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
    expect(
      creativeText({ kind: 'emoji', items, effect: 'none' }, 'something else\nWell done'),
    ).toBe('🎉🥳\nWell done');
    expect(creativeText({ kind: 'emoji', items, effect: 'none' }, 'spoofed')).toBe('🎉🥳');
    expect(creativeOf({ metadata: { creative: { kind: 'emoji', items } } })).toMatchObject({
      effect: 'none',
    });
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

describe('studio stickers', () => {
  it('has a large library whose every sticker is valid and has its art', () => {
    expect(STUDIO_STICKERS.length).toBeGreaterThan(290);
    expect(new Set(STUDIO_STICKERS.map((x) => x.id)).size).toBe(STUDIO_STICKERS.length);
    for (const x of STUDIO_STICKERS) {
      expect(StickerSpecSchema.safeParse(x.spec).error?.issues, x.id).toBeUndefined();
      const all = [x.spec.art, ...x.spec.around];
      for (const a of all)
        expect('e' in a && libraryEmoji(a.e)?.has3d, `${x.id} ${JSON.stringify(a)}`).toBe(true);
    }
    for (const p of STUDIO_STICKER_PACKS)
      expect(STUDIO_STICKERS.filter((x) => x.pack === p.id).length, p.id).toBeGreaterThan(11);
  });

  it('finds stickers by words, pack and language', () => {
    expect(searchStudioStickers('diwali').length).toBeGreaterThan(1);
    expect(searchStudioStickers('good morning').some((x) => x.id === 'morning.chai')).toBe(true);
    expect(searchStudioStickers('shukriya')[0]?.pack).toBe('thanks');
  });

  it('only takes pictures the studio stored, and never lets words become markup', () => {
    const spec = { art: { img: 'https://evil.example/x.png', shape: 'free' } };
    expect(StickerSpecSchema.safeParse(spec).success).toBe(false);
    const drawn = stickerCaptionSvg(
      StickerSpecSchema.parse({ art: { e: '🎉', s: '3d' }, caption: '<script>&"' }),
    )!;
    expect(drawn).not.toContain('<script');
    expect(drawn).toContain('‹script›&#38;”');
    expect(creativeText({ kind: 'sticker', spec: STUDIO_STICKERS[0]!.spec }, 'x')).toBe('🤣 ROFL');
  });
});

describe('greeting cards', () => {
  it('has designs for every occasion, all valid, drawn and with their art', () => {
    expect(CARD_TEMPLATES.length).toBeGreaterThan(700);
    expect(CARD_TEMPLATES.filter((t) => t.animated).length).toBeGreaterThan(200);
    expect(new Set(CARD_TEMPLATES.map((t) => t.id)).size).toBe(CARD_TEMPLATES.length);
    for (const o of GREETING_OCCASIONS)
      expect(CARD_TEMPLATES.filter((t) => t.occasion.id === o.id).length, o.id).toBeGreaterThan(
        o.quiet ? 1 : 2,
      );
    for (const t of CARD_TEMPLATES) {
      const card = buildCard(t.occasion.id, t.style, { to: 'Asha', from: 'Kunal' });
      expect(CardDesignSchema.safeParse(card).error?.issues, t.id).toBeUndefined();
      expect(cardMarkup(card), t.id).not.toMatch(/NaN|undefined|<script/);
      for (const l of card.pages.flatMap((p) => p.layers))
        if (l.k === 'art') expect(libraryEmoji(l.e)?.has3d, `${t.id} ${l.e}`).toBe(true);
    }
  });

  it('finds cards by festival, style and everyday words', () => {
    expect(searchCardTemplates(CARD_TEMPLATES, 'diwali luxury')[0]?.id).toBe('diwali.luxury');
    expect(searchCardTemplates(CARD_TEMPLATES, 'rakhi').length).toBeGreaterThan(0);
    expect(searchCardTemplates(CARD_TEMPLATES, 'zzzz')).toEqual([]);
  });

  it('never lets words, names or pictures become markup or load from elsewhere', () => {
    const evil = '<img src=x onerror=alert(1)>"\'&';
    for (const style of ['minimalist', 'modern3d', 'luxury'] as const) {
      const html = cardMarkup(
        buildCard('birthday', style, { to: evil, from: evil, title: evil, msg: evil }),
      );
      expect(html).not.toMatch(/<img src=x/);
      expect(html).toContain('&lt;img');
    }
    const page = blankCard().pages[0]!;
    const withPic = (img: string) => ({
      ...blankCard(),
      pages: [{ ...page, layers: [{ k: 'pic', id: 'a', x: 1, y: 1, w: 90, img }] }],
    });
    expect(CardDesignSchema.safeParse(withPic('https://evil.example/x.png')).success).toBe(false);
    expect(CardDesignSchema.safeParse(withPic('javascript:alert(1)')).success).toBe(false);
    const color = { ...blankCard(), accent: 'red;background:url(//evil.example)' };
    expect(CardDesignSchema.safeParse(color).success).toBe(false);
  });

  it('writes the plain text from the pages that show, leaving out empty names', () => {
    const card = buildCard('diwali', 'luxury', { title: 'Shubh Diwali', msg: 'Light and joy.' });
    expect(cardText(card)).toContain('Shubh Diwali');
    expect(cardText(card)).not.toMatch(/Dear|[{}]/);
    expect(cardText({ ...card, to: 'Asha' })).toContain('Dear Asha');
  });

  it('gives an opening the second page it needs, and new pieces a free place', () => {
    const gift: CardDesign = withPages(blankCard(), 'book', 2);
    expect(CardDesignSchema.safeParse(gift).success).toBe(true);
    const { y } = freeSpot(blankCard().pages[0]!);
    for (const l of blankCard().pages[0]!.layers) expect(Math.abs(l.y - y)).toBeGreaterThan(30);
  });
});
