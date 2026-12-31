import { describe, expect, it } from 'vitest';
import { orbitPlaces, orbitShape } from './orbit';

describe('Orbit', () => {
  it.each([280, 320, 358, 390, 500, 759, 760, 800, 900, 1100, 1400, 1900])(
    'nobody passes over somebody else with %i pixels of room',
    (width) => {
      const s = orbitShape(width);
      const [w, h] = s.node;
      for (let near = 0; near <= s.inner.count; near++)
        for (let d = 0; d < 3600; d += 1.5) {
          const spots = orbitPlaces(s, near, s.outer.count, d);
          for (const [i, [x, y]] of spots.entries()) {
            const fits = Math.abs(x) + w / 2 <= width / 2 && Math.abs(y) + h / 2 <= s.height / 2;
            const clear = Math.abs(x) >= (w + s.me[0]) / 2 || Math.abs(y) >= (h + s.me[1]) / 2;
            if (!fits || !clear) throw new Error(`${width}px, ${d}°: ${x}, ${y}`);
            for (const [a, b] of spots.slice(i + 1))
              if (Math.abs(a - x) < w && Math.abs(b - y) < h)
                throw new Error(`${width}px, ${d}°: ${[x, y, a, b].map(Math.round)}`);
          }
        }
      expect(s.outer.count).toBeGreaterThan(5);
    },
    30_000,
  );
});
