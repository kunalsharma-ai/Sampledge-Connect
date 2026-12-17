import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STUDIO_FONTS, StudioDesignSchema, studioTextLayer } from '@sampledge/contracts';
import { describe, expect, it } from 'vitest';
import { GifWriter, medianCut, samplePixels } from './gif.js';
import { ease, layerTiming, REST, settledTime, unitState } from './timeline.js';

const here = dirname(fileURLToPath(import.meta.url));

describe('fonts', () => {
  it('ships every font file the catalogue names', () => {
    const dir = join(here, '../../../apps/web/public/fonts/studio');
    for (const f of STUDIO_FONTS)
      for (const w of f.files)
        expect(existsSync(join(dir, `${f.id}-${w}.woff2`)), `${f.id}-${w}`).toBe(true);
  });
});

describe('timeline', () => {
  const design = StudioDesignSchema.parse({
    aspect: '9:16',
    layers: [studioTextLayer('Hello there', { anim: { in: 'fade-in', loop: null, out: null } })],
  });
  const layer = design.layers[0]!;

  it('eases stay inside 0..1 at the ends', () => {
    for (const k of ['linear', 'in', 'out', 'inOut'] as const) {
      expect(ease(k, 0)).toBeCloseTo(0);
      expect(ease(k, 1)).toBeCloseTo(1);
    }
  });

  it('starts hidden and settles at rest', () => {
    const t = layerTiming(layer, design, 1);
    expect(unitState(layer, t, 0, 1, 0).o).toBeLessThan(0.05);
    const after = unitState(layer, t, 0, 1, t.inEnd + 10);
    expect(after.o).toBeCloseTo(REST.o);
    expect(after.x).toBeCloseTo(0);
    expect(settledTime(design, () => 1)).toBeGreaterThanOrEqual(t.inEnd);
  });

  it('still mode draws the finished look', () => {
    const t = layerTiming(layer, design, 1);
    expect(unitState(layer, t, 0, 1, 0, true)).toEqual({ ...REST });
  });

  it('slower speed makes the entrance longer', () => {
    const slow = { ...layer, anim: { ...layer.anim, speed: 2 } };
    expect(layerTiming(slow, design, 1).inMs).toBeGreaterThan(layerTiming(layer, design, 1).inMs);
  });
});

describe('gif', () => {
  it('writes a valid GIF89a', async () => {
    const w = 8;
    const h = 4;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) rgba.set([i * 8, 255 - i * 8, 128, 255], i * 4);
    const samples: number[] = [];
    samplePixels(rgba, 1, samples);
    const pal = medianCut(samples);
    expect(pal.length).toBeLessThanOrEqual(256);
    const g = new GifWriter(w, h, pal);
    g.frame(rgba, 100);
    g.frame(rgba, 100);
    const bytes = new Uint8Array(await g.finish().arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 6))).toBe('GIF89a');
    expect(bytes[6]! | (bytes[7]! << 8)).toBe(w);
    expect(bytes.at(-1)).toBe(0x3b);
  });
});
