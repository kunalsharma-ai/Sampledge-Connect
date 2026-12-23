/**
 * SampConnect voice changer engine (AudioWorklet).
 *
 * Written for SampConnect; no third-party code, no AI model. It rebuilds the voice one pitch
 * period at a time ("pitch-synchronous overlap-add"):
 *
 *   - a pitch tracker finds every vibration of the voice;
 *   - each vibration is cut out as one small grain and laid down again closer together (higher
 *     voice) or further apart (lower voice), so words stay as clear as they were spoken. Simple
 *     shifters overlap two unrelated copies of the voice, which is what makes them blurry;
 *   - playing the grain itself faster or slower changes the size of the speaker (small creature
 *     … giant) independently of the pitch. This is what makes the voices sound like different
 *     people and not like one tape at different speeds;
 *   - evenly spaced grains make a robot, grains on the notes of a scale make auto-tune, extra
 *     rows of grains make a harmony, and many tiny random grains make a whisper.
 *
 * After that: tone filters → comb → ring modulator → chorus → drive → loudness match (every
 * voice comes out as loud as the original) → compressor → echo + reverb → limiter.
 *
 * About 42 ms of delay when the pitch engine is in use, none for the voices that only need
 * the tone and room part. The same class is unit-tested in Node (lib/voice-changer.test.ts) and
 * the phone runs the same algorithm in C (apps/mobile/modules/voice-effects/ios/SampVoiceDsp.c):
 * keep both in step.
 */

const DELAY_S = 0.042;
const F0_MIN = 75;
const F0_MAX = 420;
const HOP_S = 0.005; // how often the pitch is measured
const UNVOICED_S = 0.005; // grain spacing where there is no pitch ("s", "f", "t")
const MARKS = 64;
const TRACK = 32;
/** Auto-tune notes: C major pentatonic, in semitones. */
const SCALE = [0, 2, 4, 7, 9];
const COMB_T = [0.0297, 0.0371, 0.0411, 0.0437];
const AP_T = [0.005, 0.0017];

/** Everything off: the voice as it is. Same keys as VoiceDsp in @sampledge/contracts. */
export const NEUTRAL = {
  wet: 0,
  pitchRatio: 1,
  formantRatio: 1,
  pitchMode: 0,
  fixedHz: 110,
  vibratoHz: 0,
  vibratoDepth: 0,
  layer2Ratio: 1,
  layer2Gain: 0,
  layer3Ratio: 1,
  layer3Gain: 0,
  lowShelfDb: 0,
  highShelfDb: 0,
  lowpassHz: 20000,
  highpassHz: 60,
  peakHz: 0,
  peakDb: 0,
  ringHz: 30,
  ringMix: 0,
  ringSweepHz: 0,
  combDelay: 0,
  combFeedback: 0,
  chorusMix: 0,
  drive: 0,
  compress: 0,
  echoDelay: 0.28,
  echoFeedback: 0,
  echoMix: 0,
  reverbSeconds: 1.6,
  reverbMix: 0,
};

const LIMITS = {
  wet: [0, 1],
  pitchRatio: [0.4, 2.5],
  formantRatio: [0.6, 1.7],
  pitchMode: [0, 3],
  fixedHz: [60, 500],
  vibratoHz: [0, 15],
  vibratoDepth: [0, 6],
  layer2Ratio: [0.25, 4],
  layer2Gain: [0, 1],
  layer3Ratio: [0.25, 4],
  layer3Gain: [0, 1],
  lowShelfDb: [-12, 12],
  highShelfDb: [-12, 12],
  lowpassHz: [600, 20000],
  highpassHz: [20, 1000],
  peakHz: [0, 8000],
  peakDb: [-12, 14],
  ringHz: [0.5, 1000],
  ringMix: [0, 0.9],
  ringSweepHz: [0, 200],
  combDelay: [0, 0.04],
  combFeedback: [0, 0.65],
  chorusMix: [0, 0.7],
  drive: [0, 1],
  compress: [0, 1],
  echoDelay: [0.02, 0.9],
  echoFeedback: [0, 0.6],
  echoMix: [0, 0.6],
  reverbSeconds: [0.2, 4],
  reverbMix: [0, 0.7],
};

export function safeParams(p) {
  const out = {};
  for (const k of Object.keys(NEUTRAL)) {
    const v = Number(p?.[k]);
    const [lo, hi] = LIMITS[k];
    out[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : NEUTRAL[k];
  }
  return out;
}

class Delay {
  constructor(max) {
    let s = 1;
    while (s < max + 4) s <<= 1;
    this.buf = new Float32Array(s);
    this.mask = s - 1;
    this.w = 0;
  }
  read(d) {
    const pos = this.w - d;
    const i = Math.floor(pos);
    const a = this.buf[i & this.mask];
    return a + (this.buf[(i + 1) & this.mask] - a) * (pos - i);
  }
  write(x) {
    this.buf[this.w & this.mask] = x;
    this.w = (this.w + 1) & 0x3fffffff;
  }
}

/** One filter (RBJ cookbook). */
class Biquad {
  constructor() {
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
    this.b0 = 1;
    this.b1 = this.b2 = this.a1 = this.a2 = 0;
  }
  set(type, rate, freq, db, q) {
    const f = Math.min(rate * 0.45, Math.max(10, freq));
    const w = (2 * Math.PI * f) / rate;
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    const A = 10 ** (db / 40);
    const al = sw / (2 * q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'hp' || type === 'lp') {
      b1 = type === 'hp' ? -(1 + cw) : 1 - cw;
      b0 = b2 = Math.abs(b1) / 2;
      a0 = 1 + al;
      a1 = -2 * cw;
      a2 = 1 - al;
    } else if (type === 'peak') {
      b0 = 1 + al * A;
      b1 = -2 * cw;
      b2 = 1 - al * A;
      a0 = 1 + al / A;
      a1 = -2 * cw;
      a2 = 1 - al / A;
    } else {
      // Low shelf; a high shelf is the same with the sign of cos turned round.
      const h = type === 'high' ? -1 : 1;
      const c = h * cw;
      const s = 2 * Math.sqrt(A) * al;
      b0 = A * (A + 1 - (A - 1) * c + s);
      b1 = h * 2 * A * (A - 1 - (A + 1) * c);
      b2 = A * (A + 1 - (A - 1) * c - s);
      a0 = A + 1 + (A - 1) * c + s;
      a1 = h * -2 * (A - 1 + (A + 1) * c);
      a2 = A + 1 + (A - 1) * c - s;
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = a1 / a0;
    this.a2 = a2 / a0;
  }
  run(x) {
    let y =
      this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    if (Math.abs(y) < 1e-20) y = 0;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** The pitch engine: `process(x)` takes one sample and returns the rebuilt voice. */
export class PitchEngine {
  constructor(rate) {
    this.rate = rate;
    this.delay = Math.round(DELAY_S * rate);
    let s = 1;
    while (s < rate * 0.16) s <<= 1;
    this.mask = s - 1;
    this.buf = new Float32Array(s);
    this.out = new Float32Array(s);
    this.n = 0; // samples taken so far
    // Quarter-rate copy for the pitch tracker.
    this.dec = Math.max(1, Math.round(rate / 12000));
    this.dr = rate / this.dec;
    this.dbuf = new Float32Array(4096);
    this.dn = 0;
    this.dsum = 0;
    this.lp = 0;
    this.lpk = 1 - Math.exp((-2 * Math.PI * 900) / rate);
    this.hop = Math.round(HOP_S * rate);
    this.win = Math.round(0.024 * this.dr);
    this.lagMin = Math.floor(this.dr / F0_MAX);
    this.lagMax = Math.ceil(this.dr / F0_MIN);
    this.corr = new Float32Array(this.lagMax + 2);
    this.lastLag = 0;
    // Pitch history: period in samples (0 = no pitch), one entry per hop.
    this.track = new Float32Array(TRACK);
    this.tn = 0;
    this.mt = new Float64Array(MARKS); // grain centres
    this.mp = new Float32Array(MARKS); // period at that place
    this.mv = new Uint8Array(MARKS); // has a pitch
    this.mc = 1;
    this.mp[0] = UNVOICED_S * rate;
    this.next = [0, 0, 0]; // when each row of grains is due
    this.vib = 0;
    this.note = 1000; // auto-tune note in semitones over C
    this.seed = 0x2f6b4a1d;
  }

  rnd() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Period in samples of the last ~30 ms, or 0 without a clear pitch. */
  measure() {
    const { dbuf, win, lagMin, lagMax, corr } = this;
    const end = this.dn;
    if (end < win + lagMax + 2) return 0;
    const from = end - win;
    let e0 = 0;
    for (let i = from; i < end; i++) e0 += dbuf[i & 4095] ** 2;
    if (e0 / win < 1e-7) return (this.lastLag = 0);
    let e1 = 0;
    for (let i = from - lagMin; i < end - lagMin; i++) e1 += dbuf[i & 4095] ** 2;
    let max = 0;
    for (let lag = lagMin; lag <= lagMax; lag++) {
      let c = 0;
      for (let i = from; i < end; i++) c += dbuf[i & 4095] * dbuf[(i - lag) & 4095];
      const v = c / Math.sqrt(e0 * e1 + 1e-12);
      corr[lag] = v;
      if (v > max) max = v;
      e1 += dbuf[(from - lag - 1) & 4095] ** 2 - dbuf[(end - lag - 1) & 4095] ** 2;
      if (e1 < 0) e1 = 0;
    }
    if (max < (this.lastLag ? 0.45 : 0.6)) return (this.lastLag = 0);
    // The shortest period that is nearly as good as the best one (avoids an octave too low);
    // staying near the last period wins ties.
    let best = 0;
    let bestV = 0;
    for (let lag = lagMin + 1; lag < lagMax; lag++) {
      const v = corr[lag];
      if (v < corr[lag - 1] || v < corr[lag + 1] || v < max * 0.8) continue;
      let score = v - (0.12 * lag) / lagMax;
      if (this.lastLag && Math.abs(lag - this.lastLag) < this.lastLag * 0.15) score += 0.12;
      if (score > bestV) {
        bestV = score;
        best = lag;
      }
    }
    if (!best) return (this.lastLag = 0);
    this.lastLag = best;
    const a = corr[best - 1];
    const b = corr[best];
    const c = corr[best + 1];
    const den = a - 2 * b + c;
    return (best + (den < -1e-9 ? (0.5 * (a - c)) / den : 0)) * this.dec;
  }

  /** Similarity of the waveform around two places (for lining grains up). */
  match(a, b, half, step) {
    const { buf, mask } = this;
    let c = 0;
    let ea = 1e-9;
    let eb = 1e-9;
    for (let j = -half; j <= half; j += step) {
      const x = buf[(a + j) & mask];
      const y = buf[(b + j) & mask];
      c += x * y;
      ea += x * x;
      eb += y * y;
    }
    return c / Math.sqrt(ea * eb);
  }

  /** Places grain centres up to where a whole grain is available. */
  mark() {
    for (;;) {
      const li = (this.mc - 1) % MARKS;
      const last = this.mt[li];
      // The pitch measured around the next centre (a measurement describes ~17 ms ago).
      const back = Math.round((this.n - (last + this.mp[li]) - 0.017 * this.rate) / this.hop);
      const ti = this.tn - 1 - Math.min(TRACK - 1, Math.max(0, back));
      const period = ti >= 0 ? this.track[ti % TRACK] : 0;
      const step = period || UNVOICED_S * this.rate;
      if (last + step * 2.2 > this.n) return;
      let at = Math.round(last + step);
      if (period) {
        const half = Math.round(period * 0.5);
        if (this.mv[li]) {
          // Same point of the next vibration: coarse search, then exact.
          const reach = Math.round(period * 0.18);
          let best = -2;
          let pick = at;
          for (let d = -reach; d <= reach; d += 4) {
            const v = this.match(last, at + d, half, 6) - (0.05 * Math.abs(d)) / reach;
            if (v > best) {
              best = v;
              pick = at + d;
            }
          }
          best = -2;
          at = pick;
          for (let d = -3; d <= 3; d++) {
            const v = this.match(last, at + d, half, 3);
            if (v > best) {
              best = v;
              pick = at + d;
            }
          }
          at = pick;
        } else {
          // First vibration: centre on its strongest moment.
          let best = 0;
          let pick = at;
          for (let d = -half; d <= half; d++) {
            const v = Math.abs(this.buf[(at + d) & this.mask]);
            if (v > best) {
              best = v;
              pick = at + d;
            }
          }
          at = Math.max(last + 16, pick);
        }
      }
      const i = this.mc++ % MARKS;
      this.mt[i] = at;
      this.mp[i] = step;
      this.mv[i] = period ? 1 : 0;
    }
  }

  /** Adds one grain around output time `at`: `half` samples each side, read at `speed`. */
  grain(at, centre, half, speed, gain) {
    const { buf, out, mask } = this;
    const from = Math.max(this.n, Math.ceil(at - half));
    const to = Math.floor(at + half);
    const w = Math.PI / half;
    // cos() by rotation: one multiply-add pair per sample.
    let c = Math.cos(w * (from - at));
    let s = Math.sin(w * (from - at));
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    for (let t = from; t <= to; t++) {
      const pos = centre + (t - at) * speed;
      const i = Math.floor(pos);
      const f = pos - i;
      const a = buf[(i - 1) & mask];
      const b = buf[i & mask];
      const d = buf[(i + 1) & mask];
      const e = buf[(i + 2) & mask];
      const v = b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
      out[t & mask] += v * gain * 0.5 * (1 + c);
      const nc = c * cw - s * sw;
      s = s * cw + c * sw;
      c = nc;
    }
  }

  /** Lays down the grains of one row that start now. */
  row(r, ratio, gain, p) {
    const rate = this.rate;
    for (let guard = 0; guard < 64; guard++) {
      const at = this.next[r];
      // Nearest grain to the sound that belongs at this moment.
      const want = at - this.delay;
      let i = this.mc - 1;
      while (i > 0 && i > this.mc - MARKS + 1 && this.mt[(i - 1) % MARKS] >= want) i--;
      if (i > 0 && want - this.mt[(i - 1) % MARKS] < this.mt[i % MARKS] - want) i--;
      const m = i % MARKS;
      const period = this.mp[m];
      const voiced = this.mv[m] === 1;
      const speed = p.formantRatio;
      const whisper = p.pitchMode > 2.5;
      const inHalf = whisper
        ? Math.min(period, 0.0065 * rate)
        : voiced
          ? period
          : period * Math.max(1, speed);
      const half = inHalf / speed;
      if (at - half > this.n) return;
      let step;
      let g = gain;
      if (whisper) {
        step = rate * (0.0003 + 0.0006 * this.rnd());
        g *= (this.rnd() < 0.5 ? -1 : 1) * 0.33;
      } else if (!voiced) {
        step = period;
        g *= step / half;
      } else {
        let hz = (rate / period) * p.pitchRatio;
        if (p.pitchMode > 1.5) hz = this.tune(hz, r);
        else if (p.pitchMode > 0.5) hz = p.fixedHz;
        hz *= ratio;
        if (p.vibratoDepth > 0) hz *= 2 ** ((p.vibratoDepth * Math.sin(this.vib + r * 2.1)) / 12);
        step = rate / Math.min(1200, Math.max(35, hz));
        g *= Math.min(1.8, step / half);
      }
      this.grain(at, this.mt[m], half, speed, g);
      this.next[r] = at + step;
    }
  }

  /** The nearest note of the scale; holds a note until the voice clearly leaves it. */
  tune(hz, r) {
    const st = 12 * Math.log2(hz / 32.703);
    if (r === 0 && Math.abs(st - this.note) > 1.35) {
      let best = 0;
      let dist = 99;
      const oct = Math.floor(st / 12);
      for (let o = oct - 1; o <= oct + 1; o++)
        for (const n of SCALE) {
          const d = Math.abs(o * 12 + n - st);
          if (d < dist) {
            dist = d;
            best = o * 12 + n;
          }
        }
      this.note = best;
    }
    return 32.703 * 2 ** (this.note / 12);
  }

  process(x, p) {
    const n = this.n;
    this.buf[n & this.mask] = x;
    this.lp += (x - this.lp) * this.lpk;
    this.dsum += this.lp;
    if (n % this.dec === this.dec - 1) {
      this.dbuf[this.dn & 4095] = this.dsum / this.dec;
      this.dn++;
      this.dsum = 0;
    }
    this.n = n + 1;
    if (this.n % this.hop === 0) {
      this.track[this.tn % TRACK] = this.measure();
      this.tn++;
      this.vib += (2 * Math.PI * p.vibratoHz * this.hop) / this.rate;
      if (this.vib > 6283) this.vib = 0;
      this.mark();
    }
    if ((this.n & 15) === 0) {
      // Rows that were silent start again from now.
      const due = this.n;
      for (let r = 0; r < 3; r++) if (this.next[r] < due - 64) this.next[r] = due;
      this.row(0, 1, 1, p);
      if (p.layer2Gain > 0) this.row(1, p.layer2Ratio, p.layer2Gain, p);
      if (p.layer3Gain > 0) this.row(2, p.layer3Ratio, p.layer3Gain, p);
    }
    const o = this.n & this.mask;
    const y = this.out[o];
    this.out[o] = 0;
    return y;
  }
}

const needsPitch = (p) =>
  p.pitchMode > 0 ||
  Math.abs(p.pitchRatio - 1) > 1e-3 ||
  Math.abs(p.formantRatio - 1) > 1e-3 ||
  p.vibratoDepth > 0 ||
  p.layer2Gain > 0 ||
  p.layer3Gain > 0;

export class VoiceEngine {
  /** @param {number} rate */
  constructor(rate) {
    this.rate = rate;
    this.p = { ...NEUTRAL };
    this.pitch = null;
    this.usePitch = false;
    this.wet = 0;
    this.pmix = 0;
    this.hp = new Biquad();
    this.low = new Biquad();
    this.peak = new Biquad();
    this.high = new Biquad();
    this.lp = new Biquad();
    this.comb = new Delay(0.05 * rate);
    this.cho = new Delay(0.04 * rate);
    this.echo = new Delay(rate);
    this.rc = COMB_T.map((t) => new Delay(t * rate + 2));
    this.ap = AP_T.map((t) => new Delay(t * rate + 2));
    this.damp = [0, 0, 0, 0];
    this.rg = [0, 0, 0, 0];
    this.ref = new Delay(DELAY_S * rate + 8);
    this.glide = 1 - Math.exp(-1 / (0.01 * rate));
    this.g = { ringMix: 0, combFeedback: 0, chorusMix: 0, drive: 0, compress: 0 };
    this.g2 = { echoFeedback: 0, echoMix: 0, reverbMix: 0, echoDelay: 0.28 };
    this.ringPhase = this.lfo = this.choPhase = 0;
    this.echoTone = 0;
    this.ein = this.eout = 0;
    this.match = 1;
    this.lev = 0;
    this.lim = 0;
    this.ek = 1 - Math.exp(-1 / (0.05 * rate));
    this.setParams(NEUTRAL, true);
  }

  /** @param {object} raw VoiceDsp numbers; anything missing or odd becomes neutral. */
  setParams(raw, instant = false) {
    const p = safeParams(raw);
    const r = this.rate;
    this.p = p;
    this.hp.set('hp', r, p.highpassHz, 0, 0.707);
    this.low.set('low', r, 200, p.lowShelfDb, 0.707);
    this.peak.set('peak', r, p.peakHz || 1500, p.peakHz ? p.peakDb : 0, 1);
    this.high.set('high', r, 3500, p.highShelfDb, 0.707);
    this.lp.set('lp', r, p.lowpassHz, 0, 0.707);
    for (let i = 0; i < 4; i++)
      this.rg[i] = Math.min(0.93, 10 ** ((-3 * COMB_T[i]) / p.reverbSeconds));
    if (p.wet > 0) {
      this.usePitch = needsPitch(p);
      if (this.usePitch && !this.pitch) this.pitch = new PitchEngine(r);
    }
    if (instant) this.wet = p.wet;
  }

  room(x) {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const y = this.rc[i].read(COMB_T[i] * this.rate);
      this.damp[i] = y * 0.6 + this.damp[i] * 0.4;
      this.rc[i].write(x + this.damp[i] * this.rg[i]);
      s += y;
    }
    let y = s * 0.25;
    for (let i = 0; i < 2; i++) {
      const d = this.ap[i].read(AP_T[i] * this.rate);
      const v = y + d * 0.5;
      this.ap[i].write(v);
      y = d - v * 0.5;
    }
    return y;
  }

  process(input, output) {
    const p = this.p;
    if (p.wet <= 0 && this.wet < 1e-4) {
      output.set(input);
      return;
    }
    const { rate, g, g2, glide } = this;
    const mixStep = 1 / (0.02 * rate);
    for (let i = 0; i < input.length; i++) {
      const x = Number.isFinite(input[i]) ? input[i] : 0;
      this.wet += (p.wet - this.wet) * glide;
      for (const k in g) g[k] += (p[k] - g[k]) * glide;
      g2.echoFeedback += (p.echoFeedback - g2.echoFeedback) * glide;
      g2.echoMix += (p.echoMix - g2.echoMix) * glide;
      g2.reverbMix += (p.reverbMix - g2.reverbMix) * glide;
      g2.echoDelay += (p.echoDelay - g2.echoDelay) * glide * 0.3;

      // 1. Pitch engine (or straight through when the voice only needs tone and room).
      this.ref.write(x);
      let y = x;
      let ref = x;
      if (this.pitch) {
        const to = this.usePitch ? 1 : 0;
        if (this.pmix < to) this.pmix = Math.min(1, this.pmix + mixStep);
        else if (this.pmix > to) this.pmix = Math.max(0, this.pmix - mixStep);
        if (this.pmix > 0) {
          y = x + (this.pitch.process(x, p) - x) * this.pmix;
          ref = this.ref.read(this.pitch.delay * this.pmix + 1);
        }
      }

      // 2. Tone.
      y = this.lp.run(this.high.run(this.peak.run(this.low.run(this.hp.run(y)))));
      if (g.combFeedback > 1e-4 && p.combDelay > 0) {
        const d = this.comb.read(p.combDelay * rate);
        this.comb.write(y + d * g.combFeedback);
        y += d * 0.7;
      } else this.comb.write(y);
      if (g.ringMix > 1e-4) {
        this.lfo += 0.8 / rate;
        if (this.lfo >= 1) this.lfo -= 1;
        this.ringPhase += (p.ringHz + p.ringSweepHz * Math.sin(2 * Math.PI * this.lfo)) / rate;
        this.ringPhase -= Math.floor(this.ringPhase);
        y *= 1 - g.ringMix + g.ringMix * Math.sin(2 * Math.PI * this.ringPhase);
      }
      this.cho.write(y);
      if (g.chorusMix > 1e-4) {
        this.choPhase += 0.9 / rate;
        if (this.choPhase >= 1) this.choPhase -= 1;
        const s = Math.sin(2 * Math.PI * this.choPhase);
        y +=
          g.chorusMix *
          (this.cho.read((0.012 + 0.003 * s) * rate) + this.cho.read((0.019 - 0.004 * s) * rate));
      }
      if (g.drive > 0.005) {
        const k = g.drive * 40;
        const c = y > 1 ? 1 : y < -1 ? -1 : y;
        y = ((1 + k) * c) / (1 + k * Math.abs(c));
      }

      // 3. As loud as the original voice, whatever was done to it.
      this.ein += (ref * ref - this.ein) * this.ek;
      this.eout += (y * y - this.eout) * this.ek;
      if (this.ein > 1e-6) {
        const want = Math.min(4, Math.max(0.1, Math.sqrt(this.ein / (this.eout + 1e-9))));
        this.match += (want - this.match) * this.ek;
      }
      y *= this.match;
      if (g.compress > 0.01) {
        const a = Math.abs(y);
        this.lev += (a - this.lev) * (a > this.lev ? glide * 5 : glide * 0.12);
        const over = this.lev / 0.06;
        if (over > 1) y *= over ** (-0.6 * g.compress);
        y *= 1 + 1.4 * g.compress;
      }

      // 4. Echo and room, then the limiter.
      const ec = this.echo.read(g2.echoDelay * rate);
      this.echoTone = this.echoTone * 0.55 + ec * 0.45;
      this.echo.write(y + this.echoTone * g2.echoFeedback);
      const w = y + ec * g2.echoMix + this.room(y) * g2.reverbMix;
      let v = x * (1 - this.wet) + w * this.wet;
      const a = Math.abs(v);
      this.lim = a > this.lim ? a : this.lim * 0.9997 + a * 0.0003;
      if (this.lim > 0.85) v *= 0.85 / this.lim;
      output[i] = v;
    }
  }
}

if (typeof registerProcessor === 'function') {
  class VoiceEngineProcessor extends AudioWorkletProcessor {
    constructor(options) {
      super();
      this.engine = new VoiceEngine(sampleRate);
      const p = options?.processorOptions?.params;
      if (p) this.engine.setParams(p, true);
      this.port.onmessage = (e) => this.engine.setParams(e.data.params, !!e.data.instant);
    }

    process(inputs, outputs) {
      const out = outputs[0]?.[0];
      if (!out) return true;
      const input = inputs[0]?.[0];
      // No microphone block: silence goes in, so an echo still rings out.
      this.engine.process(input ?? new Float32Array(out.length), out);
      for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
      return true;
    }
  }
  registerProcessor('sampconnect-voice-engine', VoiceEngineProcessor);
}
