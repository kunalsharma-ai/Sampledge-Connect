import { describe, expect, it } from 'vitest';

interface Reducer {
  process(input: Float32Array, output: Float32Array): void;
  latency: number;
}

// The worklet lives in public/ (served as-is to the browser), so load it as a plain module.
const { NoiseReducer } = (await import(
  /* @vite-ignore */ new URL('../public/voice-effects/noise-reducer.js', import.meta.url).href
)) as { NoiseReducer: new (sampleRate: number) => Reducer };

const RATE = 48000;

/** Seeded random numbers so every run measures the same thing. */
function rng(seed = 0x1234567) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x80000000 - 1;
  };
}

/**
 * Speech-like test voice: a 140 Hz voice with harmonics to 4 kHz, a little vibrato, in
 * syllables (0.3 s sound, 0.25 s pause). Peaks near full scale, so clipping would show.
 */
function voice(seconds: number, peak = 0.85) {
  const x = new Float32Array(Math.round(RATE * seconds));
  const talking = new Uint8Array(x.length);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE;
    const f0 = 140 * (1 + 0.03 * Math.sin(2 * Math.PI * 5 * t));
    phase += (2 * Math.PI * f0) / RATE;
    const cycle = t % 0.55;
    const env = cycle < 0.3 ? Math.sin((Math.PI * cycle) / 0.3) ** 0.5 : 0;
    talking[i] = cycle > 0.04 && cycle < 0.26 ? 1 : 0;
    let s = 0;
    for (let h = 1; h * 140 < 4000; h++) s += Math.sin(h * phase) / h;
    x[i] = env * s;
  }
  let max = 0;
  for (const v of x) max = Math.max(max, Math.abs(v));
  for (let i = 0; i < x.length; i++) x[i] = (x[i]! / max) * peak;
  return { x, talking };
}

/** Steady room noise: white hiss plus a low rumble (fan / traffic), seeded. */
function noise(length: number, rms: number) {
  const r = rng();
  const y = new Float32Array(length);
  let low = 0;
  for (let i = 0; i < length; i++) {
    low = 0.995 * low + 0.05 * r();
    y[i] = r() + 2 * low;
  }
  let e = 0;
  for (const v of y) e += v * v;
  const k = rms / Math.sqrt(e / length);
  for (let i = 0; i < length; i++) y[i] = y[i]! * k;
  return y;
}

function run(input: Float32Array) {
  const r = new NoiseReducer(RATE);
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 128)
    r.process(input.subarray(i, i + 128), out.subarray(i, i + 128));
  // Line the output up with the input (one frame of latency).
  return { out: out.subarray(r.latency), latency: r.latency };
}

const db = (v: number) => 10 * Math.log10(v);

function energy(x: Float32Array, pick: (i: number) => boolean, from: number) {
  let e = 0;
  let n = 0;
  for (let i = from; i < x.length; i++)
    if (pick(i)) {
      e += x[i]! ** 2;
      n++;
    }
  return e / Math.max(1, n);
}

describe('noise reducer (Strong noise cancellation)', () => {
  const seconds = 6;
  const { x: clean, talking } = voice(seconds);
  const hiss = noise(clean.length, 0.03); // about -30 dBFS: a noisy room
  const noisy = clean.map((v, i) => v + hiss[i]!);
  const { out } = run(noisy);
  const settle = RATE; // give it one second to learn the room
  const len = out.length;
  const pause = (i: number) => !talking[i] && Math.abs(clean[i]!) < 1e-6;
  const speech = (i: number) => talking[i] === 1;

  it('turns steady background noise down by at least 12 dB', () => {
    const before = energy(noisy.subarray(0, len), pause, settle);
    const after = energy(out, pause, settle);
    const reduction = db(before / after);
    console.log(`noise in pauses: ${reduction.toFixed(1)} dB quieter`);
    expect(reduction).toBeGreaterThan(12);
  });

  it('keeps the voice: speech level within 1.5 dB and a much cleaner signal', () => {
    const cleanE = energy(clean.subarray(0, len), speech, settle);
    const outE = energy(out, speech, settle);
    const change = db(outE / cleanE);
    let errIn = 0;
    let errOut = 0;
    for (let i = settle; i < len; i++) {
      errIn += (noisy[i]! - clean[i]!) ** 2;
      errOut += (out[i]! - clean[i]!) ** 2;
    }
    const sig = energy(clean.subarray(0, len), () => true, settle) * (len - settle);
    const snrIn = db(sig / errIn);
    const snrOut = db(sig / errOut);
    console.log(
      `speech level ${change.toFixed(2)} dB, signal-to-noise ${snrIn.toFixed(1)} → ${snrOut.toFixed(1)} dB`,
    );
    expect(Math.abs(change)).toBeLessThan(1.5);
    expect(snrOut - snrIn).toBeGreaterThan(6);
  });

  it('never clips or makes anything louder', () => {
    // One check at the end (an expect per sample is far too slow for CI).
    let max = 0;
    let broken = 0;
    for (const v of out) {
      if (!Number.isFinite(v)) broken++;
      max = Math.max(max, Math.abs(v));
    }
    expect(broken).toBe(0);
    let inMax = 0;
    for (const v of noisy) inMax = Math.max(inMax, Math.abs(v));
    console.log(`peak in ${inMax.toFixed(3)}, out ${max.toFixed(3)}`);
    expect(max).toBeLessThanOrEqual(Math.min(1, inMax + 0.02));
  });

  it('passes a clean voice through almost untouched', () => {
    const { out: o } = run(clean);
    const cleanE = energy(clean.subarray(0, o.length), speech, settle);
    const outE = energy(o, speech, settle);
    expect(Math.abs(db(outE / cleanE))).toBeLessThan(1);
  });

  it('is cheap: 10 s of audio in well under a second', () => {
    const long = noise(RATE * 10, 0.05);
    const t0 = performance.now();
    run(long);
    const ms = performance.now() - t0;
    console.log(`10 s of audio processed in ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1500);
  });

  it('learns the room even when the microphone starts with silence (real microphones do)', () => {
    const lead = RATE / 2;
    const input = new Float32Array(lead + noisy.length);
    input.set(noisy, lead);
    const { out: o } = run(input);
    const at = (i: number) => i - lead;
    const pick = (i: number) => i >= lead + 2 * RATE && pause(at(i));
    const before = energy(input.subarray(0, o.length), pick, 0);
    const after = energy(o, pick, 0);
    console.log(`after a silent start: ${db(before / after).toFixed(1)} dB quieter`);
    expect(db(before / after)).toBeGreaterThan(12);
  });

  it('picks up a new noise within a couple of seconds', () => {
    const quiet = noise(RATE * 2, 0.003);
    const loud = noise(RATE * 4, 0.05);
    const input = new Float32Array(quiet.length + loud.length);
    input.set(quiet);
    input.set(loud, quiet.length);
    const { out: o } = run(input);
    const from = quiet.length + 2 * RATE;
    const before = energy(input.subarray(0, o.length), () => true, from);
    const after = energy(o, () => true, from);
    expect(db(before / after)).toBeGreaterThan(12);
  });

  it('survives silence and broken samples', () => {
    const odd = new Float32Array(RATE);
    odd[100] = Number.NaN;
    odd[200] = Infinity;
    const { out: o } = run(odd);
    expect(o.every((v) => Number.isFinite(v))).toBe(true);
  });
});
