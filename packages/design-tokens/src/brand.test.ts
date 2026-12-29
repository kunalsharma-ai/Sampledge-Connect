import { describe, expect, it } from 'vitest';
import { contrastRatio } from './color.js';
import { BRAND, LOGO_VARIANTS, logoSvg, logoVariant } from './brand.js';

describe('SampConnect logo', () => {
  it('uses the official colours for the classic variant', () => {
    const c = logoVariant('classic');
    expect(c.mark).toEqual(['#27D19A', '#0A6B50']);
    expect(logoVariant('emerald').tile[1]).toBe(BRAND.green);
    expect(logoVariant('nope').id).toBe('classic');
  });
  it('keeps the C visible on the tile in every variant', () => {
    for (const v of LOGO_VARIANTS)
      expect(
        Math.max(contrastRatio(v.mark[0], v.tile[0]), contrastRatio(v.mark[1], v.tile[1])),
        v.id,
      ).toBeGreaterThanOrEqual(3);
  });
  it('moves only when asked, and holds still under reduced motion', () => {
    expect(logoSvg('classic')).not.toContain('@keyframes');
    expect(logoSvg('classic', { animated: true })).toContain('prefers-reduced-motion:reduce');
  });
  it('draws a standalone SVG', () => {
    const svg = logoSvg('midnight', { size: 64 });
    expect(svg).toContain('width="64"');
    expect(svg).toContain('#FFB52E');
    expect(logoSvg('classic', { tile: false })).not.toContain('<rect');
  });
  it('has unique ids', () => {
    expect(new Set(LOGO_VARIANTS.map((v) => v.id)).size).toBe(LOGO_VARIANTS.length);
  });
});
