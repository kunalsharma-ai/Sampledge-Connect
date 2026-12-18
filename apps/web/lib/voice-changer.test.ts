import { describe, expect, it } from 'vitest';
import { VOICE_PRESETS, voiceDsp } from '@sampledge/contracts';
import { driveCurve } from './voice-changer';

interface Shifter {
  setRatio(r: number): void;
  process(input: Float32Array, output: Float32Array): void;
  window: number;
}

// The worklet lives in public/ (served as-is to the browser), so load it as a plain module.
const { PitchShifter } = (await import(
  /* @vite-ignore */ new URL('../public/voice-effects/pitch-shifter.js', import.meta.url).href
)) as { PitchShifter: new (sampleRate: number) => Shifter };

const RATE = 48000;

function sine(freq: number, seconds: number) {
  const x = new Float32Array(Math.round(RATE * seconds));
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * freq * i) / RATE);
  return x;
}

/** Processes in 128-sample blocks like the browser does. */
function run(ratio: number, input: Float32Array) {
  const s = new PitchShifter(RATE);
  s.setRatio(ratio);
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 128)
    s.process(input.subarray(i, i + 128), out.subarray(i, i + 128));
  return out;
}

/** Strongest frequency by autocorrelation over the last half second. */
function pitchOf(x: Float32Array) {
  const seg = x.subarray(x.length - RATE / 2);
  let best = 0;
  let bestLag = 0;
  for (let lag = Math.round(RATE / 2000); lag < RATE / 60; lag++) {
    let c = 0;
    for (let i = 0; i + lag < seg.length; i += 2) c += seg[i]! * seg[i + lag]!;
    if (c > best) {
      best = c;
      bestLag = lag;
    }
  }
  return RATE / bestLag;
}

describe('pitch shifter (worklet)', () => {
  const tone = sine(300, 1.2);

  it('leaves the voice untouched at ratio 1', () => {
    expect(run(1, tone)).toEqual(tone);
  });

  it('moves the pitch by the ratio', () => {
    expect(pitchOf(run(2 ** (7 / 12), tone)) / 300).toBeCloseTo(2 ** (7 / 12), 1);
    expect(pitchOf(run(2 ** (-5 / 12), tone)) / 300).toBeCloseTo(2 ** (-5 / 12), 1);
    expect(pitchOf(run(2, tone)) / 300).toBeCloseTo(2, 1);
  });

  it('never gets louder than the input and adds only a short delay', () => {
    for (const r of [0.5, 0.75, 1.5, 2]) {
      const y = run(r, tone);
      expect(Math.max(...y.map(Math.abs))).toBeLessThanOrEqual(0.5 + 1e-3);
    }
    expect(new PitchShifter(RATE).window / RATE).toBeLessThanOrEqual(0.05);
  });

  it('is fast enough for a real-time call on a slow device', () => {
    const ten = sine(220, 10);
    const t0 = performance.now();
    run(1.5, ten);
    // 10 s of audio must take a small fraction of 10 s (leave room for slow phones/laptops).
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('effect chain values', () => {
  it('distortion curve is a straight line at 0 and bounded otherwise', () => {
    const flat = driveCurve(0, 5);
    expect([...flat]).toEqual([-1, -0.5, 0, 0.5, 1]);
    const hot = driveCurve(1);
    expect(Math.max(...hot)).toBeLessThanOrEqual(1);
    expect(hot[767]!).toBeGreaterThan(0.9); // x ≈ 0.5 is pushed up: that is the grit
  });

  it('every preset maps to settings the graph can take', () => {
    for (const p of VOICE_PRESETS) {
      const d = voiceDsp(p.settings);
      expect(d.lowpassHz).toBeGreaterThan(d.highpassHz);
      expect(d.echoDelay).toBeLessThan(1);
      expect(d.combDelay).toBeLessThan(0.05);
    }
  });
});
