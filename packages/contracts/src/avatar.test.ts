import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import {
  AVATAR_ANIMATIONS,
  AVATAR_BACKGROUNDS,
  AVATAR_FESTIVAL_PACKS,
  AVATAR_FESTIVALS,
  AVATAR_EXPRESSIONS,
  AVATAR_FRAMES,
  AVATAR_HAIR,
  AVATAR_HEADWEAR,
  AVATAR_POSE_GROUPS,
  AVATAR_POSES,
  AVATAR_STARTERS,
  AVATAR_STICKERS,
  AVATAR_REACTION_CATEGORIES,
  AVATAR_STICKER_PACKS,
  avatarSticker,
  isAnimatedSticker,
  searchAvatarStickers,
  AVATAR_TOPS,
  AvatarSpecSchema,
  AvatarStickerMessageSchema,
  avatarStickerOf,
  avatarStickerText,
  expressionForMood,
  randomAvatar,
  sameAvatar,
  festivalLook,
  stickerAnimation,
  upcomingFestivalPacks,
} from './avatar.js';
import { captionSize, renderAvatarSvg } from './avatar-art.js';

const renders = (svg: string) => {
  // Small output keeps the many renders quick; parsing and drawing every shape still runs.
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 128 } }).render().asPng();
  expect(png.length).toBeGreaterThan(500);
};

describe('avatar recipe', () => {
  it('every starter is a valid recipe', () => {
    for (const s of AVATAR_STARTERS) expect(AvatarSpecSchema.parse(s.spec)).toEqual(s.spec);
  });

  it('refuses markup and odd colours', () => {
    const bad = { ...AVATAR_STARTERS[0]!.spec, skin: 'red"/><script>' };
    expect(AvatarSpecSchema.safeParse(bad).success).toBe(false);
    expect(AvatarSpecSchema.safeParse({ ...AVATAR_STARTERS[0]!.spec, hair: 'x' }).success).toBe(
      false,
    );
  });

  it('groups every pose exactly once for the Poses tab', () => {
    const grouped = AVATAR_POSE_GROUPS.flatMap((g) => g.poses.map((p) => p.id)).sort();
    expect(grouped).toEqual(AVATAR_POSES.map((p) => p.id).sort());
  });

  it('keeps spaces between nameplate words and cleans the rest', () => {
    const base = AVATAR_STARTERS[0]!.spec;
    expect(AvatarSpecSchema.parse({ ...base, nameplate: 'Kunal Sharma' }).nameplate).toBe(
      'Kunal Sharma',
    );
    expect(AvatarSpecSchema.parse({ ...base, nameplate: '  Team \t  Lead\n ' }).nameplate).toBe(
      'Team Lead',
    );
    expect(AvatarSpecSchema.parse({ ...base, nameplate: 'a\u0000b' }).nameplate).toBe('a b');
    expect(AvatarSpecSchema.safeParse({ ...base, nameplate: 'x'.repeat(25) }).success).toBe(false);
    // A trailing space while typing is the same avatar (no extra undo step).
    expect(sameAvatar({ ...base, nameplate: 'Kunal ' }, { ...base, nameplate: 'Kunal' })).toBe(
      true,
    );
  });

  it('escapes the nameplate', () => {
    const spec = AvatarSpecSchema.parse({ ...AVATAR_STARTERS[0]!.spec, nameplate: '<b>&"x"' });
    const svg = renderAvatarSvg(spec, { nameplate: true });
    expect(svg).not.toContain('<b>');
    expect(svg).toContain('&lt;b&gt;&amp;&quot;x&quot;');
  });

  it('random avatars are valid and seeded ones repeat', () => {
    const seeded = () => {
      let x = 42;
      return () => (x = (x * 16807) % 2147483647) / 2147483647;
    };
    const a = randomAvatar(seeded());
    expect(sameAvatar(a, randomAvatar(seeded()))).toBe(true);
    for (let i = 0; i < 20; i++) AvatarSpecSchema.parse(randomAvatar());
  });

  it('sameAvatar ignores key order', () => {
    const s = AVATAR_STARTERS[2]!.spec;
    const reordered = Object.fromEntries(Object.entries(s).reverse()) as typeof s;
    expect(sameAvatar(s, reordered)).toBe(true);
    expect(sameAvatar(s, { ...s, hair: 'bob' })).toBe(false);
  });
});

describe('avatar art', () => {
  const base = AVATAR_STARTERS[1]!.spec;
  it('draws every hairstyle, top, hat, background, frame, expression and pose', () => {
    for (const h of AVATAR_HAIR) renders(renderAvatarSvg({ ...base, hair: h.id }));
    for (const t of AVATAR_TOPS) renders(renderAvatarSvg({ ...base, top: t.id }));
    for (const h of AVATAR_HEADWEAR) renders(renderAvatarSvg({ ...base, headwear: h.id }));
    for (const b of AVATAR_BACKGROUNDS) renders(renderAvatarSvg({ ...base, background: b.id }));
    for (const f of AVATAR_FRAMES) renders(renderAvatarSvg({ ...base, frame: f.id }));
    for (const e of AVATAR_EXPRESSIONS) renders(renderAvatarSvg(base, { expression: e.id }));
    for (const p of AVATAR_POSES) renders(renderAvatarSvg(base, { pose: p.id }));
    for (const f of AVATAR_FESTIVALS) renders(renderAvatarSvg({ ...base, festival: f.id }));
    for (const a of AVATAR_ANIMATIONS) renders(renderAvatarSvg(base, { animate: a.id }));
    // Draws a few hundred full avatars: ~7s on CI runners, well over the 5s default.
  }, 30_000);

  it('keeps ids unique per prefix so several avatars can share a page', () => {
    const a = renderAvatarSvg(base, { idPrefix: 'one' });
    const b = renderAvatarSvg(base, { idPrefix: 'two' });
    const ids = (s: string) => [...s.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    const shared = ids(a).filter((i) => ids(b).includes(i));
    expect(shared).toEqual([]);
  });
});

describe('avatar reaction library', () => {
  const named = (caption: string) =>
    AVATAR_STICKERS.some((s) =>
      s.caption
        .toLowerCase()
        .replace(/[!.?’']/g, '')
        .includes(caption),
    );

  it('has well over a hundred reactions, unique ids, valid categories and packs', () => {
    expect(AVATAR_STICKERS.length).toBeGreaterThanOrEqual(120);
    expect(new Set(AVATAR_STICKERS.map((s) => s.id)).size).toBe(AVATAR_STICKERS.length);
    const cats = new Set(AVATAR_REACTION_CATEGORIES.map((c) => c.id));
    const packs = new Set(AVATAR_STICKER_PACKS.map((p) => p.id));
    for (const s of AVATAR_STICKERS) {
      expect(cats.has(s.category)).toBe(true);
      expect(s.packs.length).toBeGreaterThan(0);
      for (const p of s.packs) expect(packs.has(p)).toBe(true);
      expect(AVATAR_EXPRESSIONS.some((e) => e.id === s.expression)).toBe(true);
      expect(AVATAR_POSES.some((e) => e.id === s.pose)).toBe(true);
    }
    for (const c of AVATAR_REACTION_CATEGORIES)
      expect(AVATAR_STICKERS.filter((s) => s.category === c.id).length).toBeGreaterThanOrEqual(10);
    for (const p of AVATAR_STICKER_PACKS)
      expect(AVATAR_STICKERS.filter((s) => s.packs.includes(p.id)).length).toBeGreaterThanOrEqual(
        5,
      );
  });

  it('keeps the stage 1 sticker ids so old messages still draw', () => {
    for (const id of [
      'hi',
      'thanks',
      'yes',
      'lol',
      'wow',
      'hmm',
      'party',
      'love',
      'peace',
      'congrats',
      'idk',
      'aww',
      'grr',
      'night',
      'onit',
      'welcome',
    ])
      expect(avatarSticker(id)).not.toBeNull();
  });

  it('covers the reactions named in the brief', () => {
    for (const c of [
      'happy',
      'sad',
      'angry',
      'crying',
      'excited',
      'shocked',
      'confused',
      'embarrassed',
      'nervous',
      'sleepy',
      'bored',
      'disappointed',
      'lol',
      'omg',
      'wow',
      'seriously',
      'no way',
      'really',
      'awesome',
      'perfect',
      'got it',
      'okay',
      'thank you',
      'welcome',
      'sorry',
      'my bad',
      'i agree',
      'i disagree',
      'absolutely',
      'not interested',
      'i dont know',
      'lets go',
      'thumbs up',
      'thumbs down',
      'victory',
      'namaste',
      'high five',
      'clap',
      'facepalm',
      'finger heart',
      'heart hands',
      'stop',
      'mwah',
      'hugs',
      'heart eyes',
      'best friends',
      'missing you',
      'sending love',
      'thankful',
      'working',
      'in a meeting',
      'busy',
      'on a call',
      'working hard',
      'reviewing',
      'deadline',
      'approved',
      'rejected',
      'well done',
      'congrats',
      'lets discuss',
      'good job',
      'keep going',
      'dancing',
      'rofl',
      'popcorn',
      'coffee',
      'zzz',
      'party',
      'woohoo',
      'mind blown',
      'good morning',
      'good night',
      'have a nice day',
      'see you',
      'take care',
      'happy birthday',
      'all the best',
      'get well soon',
      'merry christmas',
      'happy new year',
    ])
      expect(named(c), c).toBe(true);
  });

  it('search finds reactions by words people use', () => {
    const ids = (q: string) => searchAvatarStickers(q).map((s) => s.id);
    expect(ids('laughing')).toContain('laughing');
    expect(ids('laughing')).toContain('lol');
    expect(ids('angry')).toContain('angry');
    expect(ids('crying')[0]).toBe('crying');
    expect(ids('dancing')).toContain('dancing');
    expect(ids('thank you')).toContain('thanks');
    expect(ids('love')).toContain('love');
    expect(ids('good morning')[0]).toBe('good-morning');
    expect(ids('congrat')).toContain('congrats');
    expect(ids('thumbs up')).toContain('thumbs-up');
    expect(ids('working')).toContain('working');
    expect(ids('busy')).toContain('busy');
    expect(ids('sleeping')).toContain('sleeping');
    expect(ids('office life').length).toBeGreaterThan(5);
    expect(ids('zzqx')).toEqual([]);
  });

  it('dresses a sticker for the moment without changing the saved avatar', () => {
    const look = AVATAR_STARTERS[0]!.spec;
    const bday = avatarSticker('happy-birthday')!;
    const svg = renderAvatarSvg(look, { sticker: bday });
    expect(svg).toContain('Happy birthday!');
    expect(look.headwear).toBe(AVATAR_STARTERS[0]!.spec.headwear);
    expect(captionSize('Happy Lunar New Year')).toBeLessThan(50);
    expect(captionSize('Hi!')).toBe(50);
  });
});

describe('avatar stickers', () => {
  it('every sticker renders with its caption and has message text', () => {
    for (const s of AVATAR_STICKERS) {
      const svg = renderAvatarSvg(AVATAR_STARTERS[0]!.spec, { sticker: s });
      expect(svg).toContain('</text>');
      renders(svg);
      expect(avatarStickerText(s.id)).toContain(s.emoji);
    }
    // Parses all 123 reaction drawings; slower runners need more than the 5 s default.
  }, 30_000);

  it('reads a sticker from message metadata, and ignores junk', () => {
    const look = AVATAR_STARTERS[0]!.spec;
    expect(avatarStickerOf({ metadata: { avatarSticker: { sticker: 'hi', look } } })?.sticker).toBe(
      'hi',
    );
    expect(avatarStickerOf({ metadata: { avatarSticker: { sticker: 'nope', look } } })).toBeNull();
    expect(AvatarStickerMessageSchema.safeParse({ sticker: 'hi' }).success).toBe(false);
  });
});

describe('mood avatar', () => {
  it('maps moods you set to an expression and never guesses without one', () => {
    expect(expressionForMood(null)).toBeNull();
    expect(expressionForMood({ emoji: '😊', text: 'Happy' })).toBe('happy');
    expect(expressionForMood({ emoji: '🎯', text: 'Focused' })).toBe('thinking');
    expect(expressionForMood({ emoji: '🚀', text: 'Motivated' })).toBe('confident');
    expect(expressionForMood({ emoji: '🎨', text: 'Creative' })).toBe('curious');
    expect(expressionForMood({ emoji: '🌿', text: 'Relaxed' })).toBe('relaxed');
    expect(expressionForMood({ emoji: '🤩', text: 'Excited' })).toBe('excited');
  });
});

describe('festival mode and motion', () => {
  const base = AVATAR_STARTERS[1]!.spec;
  it('dresses the avatar for a festival without changing the person', () => {
    const d = festivalLook(base, 'diwali');
    expect(d.festival).toBe('diwali');
    expect(d.hair).toBe(base.hair);
    expect(d.skin).toBe(base.skin);
    expect(AvatarSpecSchema.parse(d)).toEqual(d);
    expect(festivalLook(d, 'none').festival).toBe('none');
    for (const f of AVATAR_FESTIVAL_PACKS)
      expect(AVATAR_FESTIVALS.some((x) => x.id === f.id)).toBe(true);
  });

  it('suggests festivals that usually fall this month or next', () => {
    const nov = upcomingFestivalPacks(new Date(2026, 10, 2)).map((f) => f.id);
    expect(nov[0]).toBe('diwali');
    expect(nov).toContain('christmas');
    expect(nov).not.toContain('holi');
  });

  it('animates only when asked, and always stops for reduced motion', () => {
    expect(renderAvatarSvg(base)).not.toContain('<style>');
    const svg = renderAvatarSvg(base, { animate: 'wave', idPrefix: 'x' });
    expect(svg).toContain('@keyframes x-wave');
    expect(svg).toContain('prefers-reduced-motion');
    expect(renderAvatarSvg(base, { animate: 'none' })).not.toContain('<style>');
  });

  it('keeps a balance of still and animated reactions', () => {
    expect(stickerAnimation('hi')).toBe('wave');
    expect(stickerAnimation('party')).toBe('jump');
    expect(stickerAnimation('nope')).toBe('none');
    const moving = AVATAR_STICKERS.filter((s) => isAnimatedSticker(s.id)).length;
    expect(moving / AVATAR_STICKERS.length).toBeGreaterThan(0.25);
    expect(moving / AVATAR_STICKERS.length).toBeLessThan(0.6);
  });
});

describe('avatar reactions on messages', () => {
  it('accepts emoji and known avatar reactions, nothing else', async () => {
    const { ReactionEmojiSchema, SetReactionRequestSchema } = await import('./messages.js');
    const { AVATAR_QUICK_REACTIONS, avatarReactionKey, avatarReactionOf, reactionLabel } =
      await import('./avatar-library.js');
    expect(ReactionEmojiSchema.safeParse('👍').success).toBe(true);
    for (const id of AVATAR_QUICK_REACTIONS) {
      expect(avatarReactionOf(avatarReactionKey(id))?.id).toBe(id);
      expect(ReactionEmojiSchema.safeParse(avatarReactionKey(id)).success).toBe(true);
    }
    for (const bad of ['avatar:nope', 'avatar:', 'avatar', 'thumbs-up', 'avatar:👍', 'hello'])
      expect(ReactionEmojiSchema.safeParse(bad).success).toBe(false);
    expect(
      SetReactionRequestSchema.safeParse({
        messageId: '6b291a6daf08facf5eb80001',
        emoji: 'avatar:supportive-hug',
        op: 'add',
      }).success,
    ).toBe(true);
    expect(reactionLabel('avatar:thumbs-up')).toBe('👍 Thumbs up');
    expect(reactionLabel('❤️')).toBe('❤️');
  });

  it('draws a reaction without its caption, framed tighter', () => {
    const s = avatarSticker('thumbs-up')!;
    const svg = renderAvatarSvg(AVATAR_STARTERS[0]!.spec, { sticker: s, caption: false });
    expect(svg).not.toContain('</text>');
    expect(svg).toContain('viewBox="56 20 400 400"');
    renders(svg);
  });
});
