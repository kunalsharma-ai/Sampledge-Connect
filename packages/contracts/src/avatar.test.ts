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
import { renderAvatarSvg } from './avatar-art.js';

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

describe('avatar stickers', () => {
  it('every sticker renders with its caption and has message text', () => {
    for (const s of AVATAR_STICKERS) {
      const svg = renderAvatarSvg(AVATAR_STARTERS[0]!.spec, { sticker: s });
      expect(svg).toContain('</text>');
      renders(svg);
      expect(avatarStickerText(s.id)).toContain(s.emoji);
    }
  });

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

  it('gives every sticker a motion', () => {
    expect(stickerAnimation('hi')).toBe('wave');
    expect(stickerAnimation('party')).toBe('jump');
    for (const s of AVATAR_STICKERS) expect(stickerAnimation(s.id)).not.toBe('none');
    expect(stickerAnimation('nope')).toBe('none');
  });
});
