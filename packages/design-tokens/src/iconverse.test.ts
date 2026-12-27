import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  drawIcon,
  formatColor,
  iconPalette,
  iconSvg,
  inlineIconColors,
  parseColor,
  type IconBase,
} from './index.js';
import { ICON_ART, ICON_CATEGORIES, iconLibrary } from './icon-library.js';

const cats = new Set<string>(ICON_CATEGORIES.map((c) => c.id));

describe('icon library', () => {
  it('has well over 500 icons, each named once and in a category', () => {
    const all = iconLibrary();
    expect(all.length).toBeGreaterThan(500);
    expect(new Set(all.map((i) => i.name)).size).toBe(all.length);
    for (const i of all) {
      expect(i.parts.length, i.name).toBeGreaterThan(0);
      expect(i.categories.length, i.name).toBeGreaterThan(0);
      for (const c of i.categories) expect(cats.has(c), `${i.name} ${c}`).toBe(true);
    }
  });
  it('has animated drawings in known categories', () => {
    expect(new Set(ICON_ART.map((a) => a.id)).size).toBe(ICON_ART.length);
    for (const a of ICON_ART)
      for (const c of a.cats) expect(cats.has(c), `${a.id} ${c}`).toBe(true);
  });
});

describe('drawing', () => {
  const base: IconBase = {
    main: '#2563EB',
    second: '#06B6D4',
    third: '#F59E0B',
    ink: '#1D4ED8',
    fg: '#FFFFFF',
    surface: '#FFFFFF',
    text: '#111827',
    dark: false,
  };
  it('turns every icon into a picture without anything that isn’t a number or colour', () => {
    const pal = iconPalette('none', null, base);
    for (const style of ['outline', 'solid', 'glass3d', 'neon', 'hologram'])
      for (const parts of [...ICON_ART.map((a) => a.parts), ...iconLibrary().map((i) => i.parts)]) {
        const s = iconSvg(drawIcon(parts, style), pal);
        expect(s).not.toMatch(/NaN|undefined|null/);
      }
  });
  it('keeps the icon readable on whatever container colour is chosen', () => {
    for (const container of ['circle', 'rounded', 'gradient-circle', 'raised'])
      for (const hex of ['#FFFFFF', '#FDE047', '#22C55E', '#2563EB', '#000000', '#F472B6']) {
        const pal = iconPalette(container, { container: hex }, base);
        expect(contrastRatio(pal.p, pal.c!), `${container} ${hex}`).toBeGreaterThanOrEqual(3);
      }
  });
});

describe('icons without their tile', () => {
  it('use the tile colour, or the drawing’s when the tile can’t be seen on the page', () => {
    const neon = { container: '#070B1A', background: '#111A3A', primary: '#22E6FF' };
    expect(inlineIconColors(neon, '#0B1220').primary).toBe('#22E6FF');
    expect(inlineIconColors(neon, '#FFFFFF').primary).toBe('#070B1A');
  });
});

describe('typed colours', () => {
  it('reads HEX, RGB and HSL and writes them back', () => {
    for (const [text, hex] of [
      ['#0af', '#00AAFF'],
      ['00aaff', '#00AAFF'],
      ['rgb(0, 170, 255)', '#00AAFF'],
      ['0 170 255', '#00AAFF'],
      ['hsl(200, 100%, 50%)', '#00AAFF'],
      ['hsl(0, 0%, 100%)', '#FFFFFF'],
    ])
      expect(parseColor(text!), text).toBe(hex);
    for (const bad of ['', 'red', '#12', 'rgb(300,0,0)', 'url(x)', 'hsl(400, 10%, 10%)'])
      expect(parseColor(bad), bad).toBeNull();
    for (const f of ['hex', 'rgb'] as const)
      expect(parseColor(formatColor('#F4256A', f))).toBe('#F4256A');
    expect(formatColor('#00AAFF', 'hsl')).toBe('hsl(200, 100%, 50%)');
  });
});
