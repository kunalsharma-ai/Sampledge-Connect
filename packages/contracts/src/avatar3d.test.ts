import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AVATAR_EXPRESSIONS,
  AVATAR_FACIAL_HAIR,
  AVATAR_GLASSES,
  AVATAR_HAIR,
  AVATAR_HEADWEAR,
  AVATAR_POSES,
  AVATAR_STARTERS,
  AVATAR_TOPS,
  AvatarSpecSchema,
  DEFAULT_AVATAR,
  avatarShot,
  avatarStickerText,
  describeAvatar,
  renderAvatarSvg,
  sentSticker,
  withBody3d,
} from './index.js';
import {
  Avatar3dSpecSchema,
  BEARDS_3D,
  BROWS_3D,
  GEAR_3D,
  GEAR_SLOTS,
  HAIR_3D,
  HEROES_3D,
  LASHES_3D,
  MOVES_3D,
  OUTFITS_3D,
  PEOPLE_3D,
  PRINTS_3D,
  STAGES_3D,
  WARDROBE,
  WEAR_SLOTS,
  avatar3dFrom2d,
  movesFor,
  putGear,
  putOn,
  putOnOutfit,
  randomAvatar3d,
  worn,
} from './avatar3d.js';

const assets = fileURLToPath(new URL('../../../apps/web/public/avatar3d/', import.meta.url));
const has = (f: string) => existsSync(assets + f);
const catalog = JSON.parse(readFileSync(`${assets}catalog.json`, 'utf8')) as {
  pieces: Record<string, { file: string }>;
};
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

describe('3D avatars', () => {
  it('has a file and a small picture for everything on the shelves', () => {
    const pieces = [
      ...WEAR_SLOTS.flatMap((s) => WARDROBE[s].map((w) => w.id)),
      ...HAIR_3D.filter((h) => h.id !== 'none').map((h) => `hair-${h.id}`),
      ...BEARDS_3D.filter((b) => b.id !== 'none').map((b) => `beard-${b.id}`),
    ];
    const face = [...BROWS_3D.map((b) => `brows-${b}`), ...LASHES_3D.map((l) => `lashes-${l}`)];
    for (const id of [...pieces, ...face]) {
      expect(catalog.pieces[id], id).toBeDefined();
      expect(has(`p/${catalog.pieces[id]!.file}.bin`), id).toBe(true);
    }
    for (const id of [
      ...pieces,
      ...[...PEOPLE_3D, ...HEROES_3D].map((p) => `person-${p.id}`),
      ...GEAR_SLOTS.flatMap((x) => GEAR_3D[x].map((g) => `gear-${g.id}`)),
      ...OUTFITS_3D.map((o) => `outfit-${o.id}`),
    ])
      // prettier-ignore
      expect(has(`thumbs/${id}.webp`), id).toBe(true);
    for (const p of PRINTS_3D) expect(has(`t/print-${p.id}.webp`), p.id).toBe(true);
  });

  it('keeps people, outfits and random avatars valid and dressed', () => {
    const all = [
      ...[...PEOPLE_3D, ...HEROES_3D].map((p) => p.spec),
      ...OUTFITS_3D.map((o) => putOnOutfit(PEOPLE_3D[0]!.spec, o.outfit)),
      ...Array.from({ length: 200 }, (_, i) => randomAvatar3d(dice(i + 1))),
    ];
    for (const s of all) {
      expect(Avatar3dSpecSchema.parse(JSON.parse(JSON.stringify(s)))).toEqual(s);
      expect(s.outfit.dress || (s.outfit.top && s.outfit.bottom)).toBeTruthy();
      expect(s.body.age).toBeGreaterThanOrEqual(18);
      expect(STAGES_3D.some((x) => x.id === s.stage)).toBe(true);
    }
  });

  it('wears powers without touching avatars that have none', () => {
    const plain = PEOPLE_3D[0]!.spec;
    // What was saved before powers and moves existed stays letter for letter the same.
    expect(Avatar3dSpecSchema.parse(plain)).not.toHaveProperty('gear');
    expect(Avatar3dSpecSchema.parse(plain)).not.toHaveProperty('move');
    for (const slot of GEAR_SLOTS)
      for (const g of GEAR_3D[slot]) {
        const s = putGear(plain, slot, { id: g.id, color: null });
        expect(AvatarSpecSchema.safeParse(withBody3d(DEFAULT_AVATAR, s)).success, g.id).toBe(true);
        expect(putGear(s, slot, null)).not.toHaveProperty('gear');
      }
    // One thing on the back and one on top of the head.
    const caped = putOn(plain, 'back', worn('back-cape'));
    const winged = putGear(caped, 'wings', { id: 'angel', color: null });
    expect(winged.outfit.back).toBeNull();
    expect(putOn(winged, 'back', worn('back-cape')).gear?.wings).toBeUndefined();
    expect(describeAvatar(withBody3d(DEFAULT_AVATAR, winged))).toContain('angel wings');
  });

  it('gives every move a face and a pose that exist, and leaves it out of small pictures', () => {
    for (const m of MOVES_3D) {
      expect(
        AVATAR_EXPRESSIONS.some((e) => e.id === m.face),
        m.id,
      ).toBe(true);
      expect(
        AVATAR_POSES.some((p) => p.id === m.pose),
        m.id,
      ).toBe(true);
    }
    for (const { id, spec } of HEROES_3D)
      if (spec.move)
        expect(
          movesFor(spec).some((m) => m.id === spec.move),
          id,
        ).toBe(true);
    const saree = putOn(PEOPLE_3D[0]!.spec, 'dress', worn('dress-saree'));
    expect(movesFor(saree).some((m) => m.id === 'kick')).toBe(false);
    const spec = withBody3d(DEFAULT_AVATAR, { ...PEOPLE_3D[0]!.spec, move: 'run' });
    expect(avatarShot(spec, {})!.spec).toEqual(PEOPLE_3D[0]!.spec);
  });

  it('never leaves someone undressed, whatever is taken off or sent', () => {
    const s = PEOPLE_3D.find((p) => p.spec.outfit.dress)!.spec;
    const off = putOn(s, 'dress', null);
    expect(off.outfit.top && off.outfit.bottom).toBeTruthy();
    const shirt = putOn(s, 'top', worn('top-polo'));
    expect(shirt.outfit.dress).toBeNull();
    const sent = Avatar3dSpecSchema.parse({ ...s, outfit: {} });
    expect(sent.outfit.top && sent.outfit.bottom).toBeTruthy();
    expect(Avatar3dSpecSchema.safeParse({ ...s, body: { ...s.body, age: 12 } }).success).toBe(false); // prettier-ignore
  });

  it('turns every drawn avatar into a 3D one and keeps a drawn version beside it', () => {
    for (const { spec } of AVATAR_STARTERS) {
      const b = avatar3dFrom2d(spec);
      expect(b.skin.tone).toBe(spec.skin);
      expect(b.hair.color).toBe(spec.hairColor);
    }
    const every = <T extends string>(k: string, list: readonly { id: T }[]) =>
      list.forEach((o) => avatar3dFrom2d({ ...DEFAULT_AVATAR, [k]: o.id }));
    every('top', AVATAR_TOPS);
    every('hair', AVATAR_HAIR);
    every('facialHair', AVATAR_FACIAL_HAIR);
    every('headwear', AVATAR_HEADWEAR);
    every('glasses', AVATAR_GLASSES);
    for (const slot of WEAR_SLOTS)
      for (const w of WARDROBE[slot]) {
        const s = withBody3d(DEFAULT_AVATAR, putOn(PEOPLE_3D[0]!.spec, slot, worn(w.id)));
        expect(AvatarSpecSchema.safeParse(s).success, w.id).toBe(true);
      }
    for (const h of HAIR_3D) {
      const b = { ...PEOPLE_3D[0]!.spec, hair: { id: h.id, color: '#241813', tips: null } };
      expect(AvatarSpecSchema.safeParse(withBody3d(DEFAULT_AVATAR, b)).success, h.id).toBe(true);
    }
  });

  it('draws the 3D person into the same picture, and the drawn one without it', () => {
    const s = withBody3d(DEFAULT_AVATAR, PEOPLE_3D[1]!.spec);
    const href = 'data:image/webp;base64,AAAA';
    const with3d = renderAvatarSvg(s, { figure: { href, face: { x: 256, y: 200, k: 1 } } });
    expect(with3d).toContain(href);
    expect(renderAvatarSvg(s)).not.toContain('<image');
    expect(describeAvatar(s)).toMatch(/^3D avatar/);
  });

  it('asks for the right picture and keeps own words on a sticker', () => {
    const me = withBody3d(DEFAULT_AVATAR, PEOPLE_3D[0]!.spec);
    expect(avatarShot(DEFAULT_AVATAR, {})).toBeNull();
    expect(avatarShot(me, { animate: 'idle' })).toMatchObject({ motion: 'none', view: 'portrait' });
    const hi = sentSticker({ sticker: 'hi', words: 'Welcome!' })!;
    expect(avatarShot(me, { sticker: hi })).toMatchObject({ pose: hi.pose, view: 'sticker' });
    expect(hi.caption).toBe('Welcome!');
    expect(avatarStickerText('hi', 'Welcome!')).toBe('👋 Welcome!');
  });
});
