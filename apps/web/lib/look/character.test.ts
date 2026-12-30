import { describe, expect, it } from 'vitest';
import { CharacterSchema, DEFAULT_CHARACTER, type Character } from '@sampledge/contracts';
import { coverDesign } from './catalogue';
import { characterSvg } from './character';
import { BODIES, OUTFITS, PARTS, READY, surprise } from './character-sets';

const draw = (c: Partial<Character>) =>
  characterSvg({ ...DEFAULT_CHARACTER, ...c })
    // Each drawing numbers its own ids.
    .replace(/\b[bq]\d+/g, '');

describe('2D characters', () => {
  it('has the promised hairstyles and poses', () => {
    expect(PARTS.hair.length).toBeGreaterThanOrEqual(30);
    expect(PARTS.pose.length).toBeGreaterThanOrEqual(24);
  });
  it('draws every part, and each one looks different', () => {
    for (const [key, list] of Object.entries(PARTS)) {
      const all = list.map((o) => draw({ [key]: o.id }));
      for (const svg of all) expect(svg, key).not.toMatch(/undefined|NaN|\[object/);
      // Leggings are jeans without the fold, so compare all of them, not only neighbours.
      expect(new Set(all).size, key).toBe(all.length);
    }
  });
  it('ready characters and outfits are whole and valid', () => {
    for (const r of READY) {
      expect(CharacterSchema.safeParse(r.look).success, r.id).toBe(true);
      expect(coverDesign(r.look.scene), `${r.id}: ${r.look.scene}`).toBeTruthy();
      expect(draw(r.look), r.id).not.toMatch(/undefined|NaN/);
    }
    for (const o of [...OUTFITS, ...BODIES])
      expect(CharacterSchema.safeParse({ ...DEFAULT_CHARACTER, ...o.look }).success, o.id).toBe(
        true,
      );
    for (let i = 0; i < 40; i++) expect(CharacterSchema.safeParse(surprise()).success).toBe(true);
  });
});
