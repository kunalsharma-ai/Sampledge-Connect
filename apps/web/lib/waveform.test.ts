import { describe, expect, it } from 'vitest';
import { WAVEFORM_BARS, peaksOf } from './waveform';

describe('peaksOf', () => {
  it('gives one normalised bar per slice, never flat zero', () => {
    const ch = new Float32Array(8000);
    for (let i = 4000; i < 4800; i++) ch[i] = 0.5;
    const p = peaksOf(ch);
    expect(p).toHaveLength(WAVEFORM_BARS);
    expect(Math.max(...p)).toBe(1);
    expect(Math.min(...p)).toBeCloseTo(0.08);
  });
});
