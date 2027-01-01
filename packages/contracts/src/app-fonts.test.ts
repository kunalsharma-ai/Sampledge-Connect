import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_FONTS, DEVICE_APP_FONT, appFont, findAppFonts } from './app-fonts.js';
import { AppearancePatchSchema } from './appearance.js';

const DIR = new URL('../../../apps/web/public/fonts/app/', import.meta.url);

describe('the fonts to choose from', () => {
  it("has 65, each once, and starts with the device's own", () => {
    expect(APP_FONTS).toHaveLength(65);
    expect(new Set(APP_FONTS.map((f) => f.id)).size).toBe(65);
    expect(appFont(undefined).id).toBe(DEVICE_APP_FONT);
    expect(appFont('gone').id).toBe(DEVICE_APP_FONT);
  });

  it.each(APP_FONTS.filter((f) => f.id !== DEVICE_APP_FONT))(
    '$name has its files, its licence and nothing bold',
    (f) => {
      const css = readFileSync(new URL(`${f.id}.css`, DIR), 'utf8');
      const files = [...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]!);
      expect(files.length).toBeGreaterThan(0);
      for (const file of [...files, `${f.id}/OFL.txt`, `${f.id}/400.ttf`])
        expect(existsSync(new URL(file, DIR)), file).toBe(true);
      expect(existsSync(new URL(`${f.id}/500.ttf`, DIR))).toBe(f.medium);
      expect(css).toContain(`font-family:'sc-${f.id}'`);
      // The heaviest file answers for every heavier weight.
      expect(css).toContain(f.medium ? 'font-weight:500 900' : 'font-weight:400 900');
    },
  );

  it('finds by group and by name', () => {
    expect(findAppFonts('hindi').map((f) => f.id)).toEqual(
      expect.arrayContaining(['poppins', 'hind', 'baloo-2']),
    );
    expect(findAppFonts(null, ' nuni ').map((f) => f.id)).toEqual(['nunito']);
  });

  it('is part of the appearance, and null takes it back', () => {
    expect(AppearancePatchSchema.parse({ font: 'nunito' })).toEqual({ font: 'nunito' });
    expect(AppearancePatchSchema.parse({ font: null })).toEqual({ font: null });
    expect(AppearancePatchSchema.safeParse({ font: 'a"b' }).success).toBe(false);
  });
});
