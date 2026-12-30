import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOK_FRAMES, LOOK_IDENTITIES, LookDesignIdSchema } from '@sampledge/contracts';
import { COVER_DESIGNS, PHOTO_DESIGNS, PHOTO_SHELVES, coverDesign } from './catalogue';
import { frameOf } from './frames';
import { scene } from './scenes';

const file = (path: string) => join(__dirname, '../../public', path);

describe('studio collections', () => {
  it('has the numbers we promise', () => {
    expect(PHOTO_DESIGNS.length).toBeGreaterThanOrEqual(300);
    expect(COVER_DESIGNS.length).toBeGreaterThanOrEqual(60);
    for (const s of PHOTO_SHELVES)
      expect(PHOTO_DESIGNS.filter((d) => d.shelf === s.id).length, s.id).toBeGreaterThanOrEqual(16);
  });

  it('every design has its own id, name and picture', () => {
    const all = [...PHOTO_DESIGNS, ...COVER_DESIGNS];
    for (const d of all) expect(LookDesignIdSchema.safeParse(d.id).success, d.id).toBe(true);
    expect(new Set(PHOTO_DESIGNS.map((d) => d.id)).size).toBe(PHOTO_DESIGNS.length);
    expect(new Set(COVER_DESIGNS.map((d) => d.id)).size).toBe(COVER_DESIGNS.length);
    const files = PHOTO_DESIGNS.flatMap((d) =>
      d.art.kind === 'image' ? [d.art.src] : d.art.kind === 'stack' ? d.art.src : [],
    ).concat(COVER_DESIGNS.flatMap((d) => (d.photo ? [d.photo, d.thumb!] : [])));
    expect(files.filter((f) => !existsSync(file(f)))).toEqual([]);
    const drawn = PHOTO_DESIGNS.flatMap((d) => (d.art.kind === 'svg' ? [d.art.svg()] : []));
    // Drawing numbers its parts, so compare without them.
    expect(new Set(drawn.map((s) => s.replace(/\b[bq]\d+/g, ''))).size).toBe(drawn.length);
  });

  it('draws clean SVG for every character, cover and frame', () => {
    const svgs = [
      ...PHOTO_DESIGNS.flatMap((d) => (d.art.kind === 'svg' ? [d.art.svg()] : [])),
      ...COVER_DESIGNS.filter((d) => !d.photo).map((d) => scene(d.id, d.palette)),
      ...LOOK_FRAMES.flatMap((f) => frameOf(f.id)?.svg ?? []),
    ];
    for (const s of svgs) {
      expect(s).toMatch(/^<svg xmlns/);
      expect(s).not.toMatch(/undefined|NaN|<script|href=/);
    }
  });

  it('identity themes only name covers that exist', () => {
    for (const t of LOOK_IDENTITIES) expect(coverDesign(t.cover), t.id).not.toBeNull();
  });

  it('credits every drawn style', () => {
    const credits = readFileSync(file('look/CREDITS.md'), 'utf8');
    const styles = new Set(
      PHOTO_DESIGNS.flatMap((d) =>
        d.art.kind === 'image' && d.art.src.startsWith('/look/')
          ? [d.art.src.replace(/^\/look\/|-\d+\.webp$/g, '')]
          : [],
      ),
    );
    for (const s of styles) expect(credits).toContain(`\`${s}-*\``);
  });
});
