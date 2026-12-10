import { describe, expect, it } from 'vitest';
import { coverRect, imageDimensions, panCover, parseCoverFraming } from './profile-cover.js';

describe('cover framing', () => {
  it('fills the 3:1 banner and centres a square picture', () => {
    const r = coverRect({ x: 50, y: 50, zoom: 1, fit: 'cover' }, { width: 1000, height: 1000 });
    expect(r.width).toBeCloseTo(100);
    expect(r.height).toBeCloseTo(300);
    expect(r.top).toBeCloseTo(-100);
    expect(r.left).toBeCloseTo(0);
  });
  it('shows the whole picture when fit is contain', () => {
    const r = coverRect({ x: 50, y: 50, zoom: 1, fit: 'contain' }, { width: 1000, height: 1000 });
    expect(r.height).toBeCloseTo(100);
    expect(r.width).toBeCloseTo(100 / 3);
    expect(r.left).toBeCloseTo((100 - 100 / 3) / 2);
  });
  it('never leaves a gap at the edges', () => {
    const r = coverRect({ x: 0, y: 100, zoom: 2, fit: 'cover' }, { width: 1500, height: 500 });
    expect(r.left).toBeLessThanOrEqual(0);
    expect(r.left + r.width).toBeGreaterThanOrEqual(100);
    expect(r.top + r.height).toBeCloseTo(100);
  });
  it('moves the focus against the drag and clamps it', () => {
    const f = panCover(
      { x: 50, y: 50, zoom: 1, fit: 'cover' },
      { width: 1000, height: 1000 },
      0,
      0.1,
    );
    expect(f.y).toBeLessThan(50);
    expect(f.x).toBe(50);
    const far = panCover(f, { width: 1000, height: 1000 }, 0, 10);
    expect(far.y).toBe(0);
  });
  it('reads framing from a query string with defaults', () => {
    expect(parseCoverFraming({ x: '20', zoom: '9', fit: 'contain' })).toMatchObject({
      x: 20,
      y: 50,
      zoom: 4,
      fit: 'contain',
    });
  });
  it('reads PNG sizes and refuses unknown bytes', () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    png.set([0x49, 0x48, 0x44, 0x52], 12);
    png.set([0, 0, 0x05, 0xdc, 0, 0, 0x01, 0xf4], 16);
    expect(imageDimensions(png)).toEqual({ width: 1500, height: 500 });
    expect(imageDimensions(new Uint8Array(30))).toBeNull();
  });
});
