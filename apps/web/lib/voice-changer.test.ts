import { describe, expect, it } from 'vitest';
import { VOICE_PRESETS, voiceDsp, voicePreset, type VoiceDsp } from '@sampledge/contracts';

interface Engine {
  setParams(p: Partial<VoiceDsp>, instant?: boolean): void;
  process(input: Float32Array, output: Float32Array): void;
}

// The worklet lives in public/ (served as-is to the browser), so load it as a plain module.
const { VoiceEngine, NEUTRAL } = (await import(
  /* @vite-ignore */ new URL('../public/voice-effects/voice-engine.js', import.meta.url).href
)) as { VoiceEngine: new (sampleRate: number) => Engine; NEUTRAL: VoiceDsp };

const RATE = 48000;

/** A voice-like sound: pulses at `f0` through three resonances ("aaa"), with a syllable beat. */
function voice(f0: number, seconds: number, rate = RATE) {
  const x = new Float32Array(Math.round(rate * seconds));
  const formants = [
    [700, 90],
    [1220, 110],
    [2600, 160],
  ].map(([f, bw]) => {
    const r = Math.exp((-Math.PI * bw!) / rate);
    return { a: 2 * r * Math.cos((2 * Math.PI * f!) / rate), b: -r * r, y1: 0, y2: 0 };
  });
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    phase += f0 / rate;
    let v = 0;
    if (phase >= 1) {
      phase -= 1;
      v = 1;
    }
    for (const f of formants) {
      const y = v + f.a * f.y1 + f.b * f.y2;
      f.y2 = f.y1;
      f.y1 = y;
      v = y * 0.08;
    }
    x[i] = v * (0.65 + 0.35 * Math.sin((2 * Math.PI * 3 * i) / rate));
  }
  const max = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return x.map((v) => (v / max) * 0.6);
}

/** Processes in 128-sample blocks like the browser does. */
function run(p: Partial<VoiceDsp>, input: Float32Array, rate = RATE) {
  const e = new VoiceEngine(rate);
  e.setParams({ ...NEUTRAL, wet: 1, ...p }, true);
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 128)
    e.process(input.subarray(i, i + 128), out.subarray(i, i + 128));
  return out;
}

/** Pitch of the last half second and how clear it is (0..1). */
function pitchOf(x: Float32Array, rate = RATE) {
  const seg = x.subarray(x.length - rate / 2);
  const at = (lag: number) => {
    let c = 0;
    let a = 1e-9;
    let b = 1e-9;
    for (let i = 0; i + lag < seg.length; i += 2) {
      c += seg[i]! * seg[i + lag]!;
      a += seg[i]! ** 2;
      b += seg[i + lag]! ** 2;
    }
    return c / Math.sqrt(a * b);
  };
  const all: number[] = [];
  let max = 0;
  for (let lag = Math.round(rate / 700); lag < rate / 50; lag++) {
    all[lag] = at(lag);
    max = Math.max(max, all[lag]!);
  }
  // The shortest strong period (a multiple of it matches just as well).
  const lag = all.findIndex((v, i) => v > max * 0.93 && v >= (all[i + 1] ?? 0));
  return { hz: rate / lag, clear: max };
}

/** Average frequency of the sound (its "brightness"), from zero crossings of the slope. */
function brightness(x: Float32Array) {
  let e = 0;
  let d = 0;
  for (let i = RATE / 2 + 1; i < x.length; i++) {
    e += x[i]! ** 2;
    d += (x[i]! - x[i - 1]!) ** 2;
  }
  return (Math.sqrt(d / e) * RATE) / (2 * Math.PI);
}

const rms = (x: Float32Array) =>
  Math.sqrt(x.subarray(RATE / 2).reduce((s, v) => s + v * v, 0) / (x.length - RATE / 2));
const st = (n: number) => 2 ** (n / 12);

describe('voice engine (worklet)', () => {
  const he = voice(120, 2);
  const she = voice(210, 2);

  it('leaves the voice untouched when no effect is on', () => {
    expect(run(voiceDsp(voicePreset('normal')!.settings), he)).toEqual(he);
  });

  it('moves the pitch exactly, for low and high voices, and keeps it clean', () => {
    for (const [x, f0] of [
      [he, 120],
      [she, 210],
    ] as const)
      for (const n of [-7, -3, 4, 9]) {
        const p = pitchOf(run({ pitchRatio: st(n) }, x));
        expect(p.hz / f0 / st(n), `${f0} Hz ${n} st`).toBeCloseTo(1, 1);
        // The old two-head shifter blurred the voice: this one repeats period after period.
        expect(p.clear).toBeGreaterThan(0.85);
      }
  });

  it('changes the size of the speaker without touching the pitch', () => {
    const own = brightness(he);
    const small = run({ formantRatio: st(5) }, he);
    const big = run({ formantRatio: st(-5) }, he);
    expect(pitchOf(small).hz).toBeGreaterThan(115);
    expect(pitchOf(small).hz).toBeLessThan(125);
    expect(pitchOf(big).hz).toBeGreaterThan(115);
    expect(pitchOf(big).hz).toBeLessThan(125);
    expect(brightness(small)).toBeGreaterThan(own * 1.15);
    expect(brightness(big)).toBeLessThan(own * 0.9);
  });

  it('a robot has one note whoever speaks; auto-tune lands on a note; a whisper has none', () => {
    const robot = { pitchMode: 1, fixedHz: 98 };
    expect(pitchOf(run(robot, he)).hz).toBeCloseTo(98, -1);
    expect(pitchOf(run(robot, she)).hz).toBeCloseTo(98, -1);
    // 120 Hz sits between A#2 and B2; the nearest notes of the scale are A2 (110) and C3 (130.8).
    const note = pitchOf(run({ pitchMode: 2 }, he)).hz;
    expect(Math.min(Math.abs(note - 110), Math.abs(note - 130.8))).toBeLessThan(2.5);
    expect(pitchOf(run({ pitchMode: 3 }, he)).clear).toBeLessThan(0.6);
  });

  it('works at the sample rates of phones and headsets', () => {
    for (const rate of [16000, 32000, 44100]) {
      const p = pitchOf(run({ pitchRatio: st(5) }, voice(120, 2, rate), rate), rate);
      expect(p.hz / 120 / st(5), `${rate}`).toBeCloseTo(1, 1);
    }
  });

  it('every voice is clean, as loud as the original, and never clips', () => {
    for (const x of [he.subarray(0, RATE), she.subarray(0, RATE)])
      for (const v of VOICE_PRESETS) {
        const out = run(voiceDsp(v.settings), x);
        const level = 20 * Math.log10(rms(out) / rms(x));
        expect(
          out.every((n) => Number.isFinite(n) && Math.abs(n) <= 0.98),
          v.id,
        ).toBe(true);
        expect(level, `${v.id} loudness`).toBeGreaterThan(-6);
        expect(level, `${v.id} loudness`).toBeLessThan(6);
      }
  }, 20_000);

  it('survives silence, broken samples and broken settings', () => {
    const odd = new Float32Array(RATE);
    odd[100] = Number.NaN;
    odd[200] = Infinity;
    odd.set(he.subarray(0, 20000), 20000);
    for (const id of ['choir', 'ghost', 'duck'])
      expect(run(voiceDsp(voicePreset(id)!.settings), odd).every(Number.isFinite)).toBe(true);
    const out = run(
      { pitchRatio: Number.NaN, echoFeedback: 99, layer2Gain: 1, layer2Ratio: 0 },
      he,
    );
    expect(out.every((n) => Number.isFinite(n) && Math.abs(n) <= 1)).toBe(true);
  });

  it('switches voices mid-word without a loud click', () => {
    const e = new VoiceEngine(RATE);
    const out = new Float32Array(he.length);
    let jump = 0;
    for (let i = 0, n = 0; i < he.length; i += 128, n++) {
      if (n % 90 === 0) {
        const v = VOICE_PRESETS[1 + ((n / 90) % 4)]!;
        e.setParams(voiceDsp(v.settings));
      }
      e.process(he.subarray(i, i + 128), out.subarray(i, i + 128));
    }
    for (const v of out) jump = Math.max(jump, Math.abs(v));
    expect(jump).toBeLessThanOrEqual(0.98);
  });

  it('is cheap: 10 s of the heaviest voice in a fraction of real time', () => {
    // The fastest of ten one-second pieces: a busy build machine pauses some of them.
    const second = voice(130, 1);
    let ms = Infinity;
    for (let i = 0; i < 10; i++) {
      const t0 = performance.now();
      run(voiceDsp(voicePreset('choir')!.settings), second);
      ms = Math.min(ms, (performance.now() - t0) * 10);
    }
    console.log(`10 s of Choir processed in ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(3000);
  });
});
