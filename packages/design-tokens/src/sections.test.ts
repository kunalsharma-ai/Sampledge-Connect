import { describe, expect, it } from 'vitest';
import { contrastRatio } from './color.js';
import { SECTION_COLORS, sectionGradient } from './sections.js';

describe('section colours', () => {
  it('keeps white icons and counters readable on every section colour', () => {
    for (const [id, c] of Object.entries(SECTION_COLORS)) {
      expect(contrastRatio('#FFFFFF', c.from), id).toBeGreaterThanOrEqual(3);
    }
  });
  it('builds a gradient', () => {
    expect(sectionGradient('calls')).toBe('linear-gradient(135deg, #16A34A, #22C55E)');
  });
});
