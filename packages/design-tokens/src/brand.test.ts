import { describe, expect, it } from 'vitest';
import { contrastRatio } from './color.js';
import { BRAND, LOGO_VARIANTS, logoSvg, logoVariant } from './brand.js';

describe('SampConnect logo', () => {
  it('uses the official colours for the classic variant', () => {
    const c = logoVariant('classic');
    expect(c.bubble[0]).toBe(BRAND.green);
    expect(c.dot).toBe(BRAND.gold);
    expect(logoVariant('nope').id).toBe('classic');
  });
  it('keeps the S readable on the bubble and the bubble visible on the tile in every variant', () => {
    for (const v of LOGO_VARIANTS) {
      expect(contrastRatio(v.s, v.bubble[0]), `${v.id} S`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(v.bubble[0], v.tile[0]), `${v.id} bubble`).toBeGreaterThanOrEqual(1.4);
    }
  });
  it('draws a standalone SVG', () => {
    const svg = logoSvg('midnight', { size: 64 });
    expect(svg).toContain('width="64"');
    expect(svg).toContain('#F5B83D');
    expect(logoSvg('classic', { tile: false })).not.toContain('<rect');
  });
  it('has unique ids', () => {
    expect(new Set(LOGO_VARIANTS.map((v) => v.id)).size).toBe(LOGO_VARIANTS.length);
  });
});
