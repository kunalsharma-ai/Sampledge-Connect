/**
 * SampConnect noise cancellation, "High" level (AudioWorklet).
 *
 * Written for SampConnect; no third-party code, no AI model: classic signal processing, in three
 * layers that each remove a different kind of noise. The microphone is cut into ~21 ms frames
 * (75% overlap, square-root Hann windows) and every frame is judged a few frames late
 * (LOOKAHEAD), so the first sound of a word is never cut off.
 *
 *   1. Steady noise (fan, hum, traffic bed): noise level per frequency = the quietest smoothed
 *      level of the last ~1.5 s ("minimum statistics"), removed with a Wiener gain from a
 *      "decision-directed" signal-to-noise estimate (Ephraim-Malah), which keeps speech natural.
 *   2. Knocks and key presses: a burst that is far louder than the moments just before AND just
 *      after it is not speech; it is pulled back down to the level around it.
 *   3. Voice gate: between your words everything is turned down to about -40 dB. It opens for a
 *      voice (a clear pitch) that is about as loud as YOUR voice, or for a sound that lasts like
 *      speech does. A key press is too short, a fan has no pitch, and people talking behind you
 *      are much quieter than you are, so none of them open it.
 *
 * Gains never go above 1 (nothing gets louder). What this cannot do without an AI model:
 * separate another voice that is as loud as yours, or remove chatter while you are speaking.
 *
 * Latency is ~43 ms at 48 kHz. The same class is unit-tested in Node (lib/noise-reducer.test.ts)
 * and the phone uses the same algorithm in C
 * (apps/mobile/modules/voice-effects/ios/SampNoiseReducer.c): keep both in step.
 */

const SMOOTH = 0.8; // smoothing of the level used for noise tracking
const WINDOW_S = 1.5; // how far back the noise minimum looks
const SUBWINDOWS = 6;
const BIAS = 2.6; // the minimum of a fluctuating level sits below its mean
const DD = 0.97; // decision-directed weight
const XI_MIN = 0.002;
const MIN_GAIN = 0.063; // -24 dB: how far steady noise is turned down while you speak
const LOOKAHEAD = 4; // frames
const RING = 9; // frames kept: the click detector also looks back
const GATE_FLOOR = 0.02; // -34 dB on top of the steady-noise removal while you are silent
const HANG_S = 0.26; // the gate stays open this long after the last voice
const OWN_VOICE_DB = 15; // a voice this far below yours is someone else's
const VOICED = 0.52; // how clear the pitch must be (0..1)
const CLICK_RATIO = 10; // +10 dB over the moments before and after

/** Radix-2 complex FFT in place. `inverse` also divides by n. */
function fft(re, im, cos, sin, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const step = n / len;
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * step];
        const wi = inverse ? sin[k * step] : -sin[k * step];
        const a = i + k;
        const b = a + half;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
  if (inverse)
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
}

export class NoiseReducer {
  /** @param {number} sampleRate */
  constructor(sampleRate) {
    const n = sampleRate >= 40000 ? 1024 : sampleRate >= 20000 ? 512 : 256;
    this.rate = sampleRate;
    this.n = n;
    this.hop = n >> 2;
    this.bins = (n >> 1) + 1;
    this.win = new Float32Array(n);
    this.cos = new Float32Array(n >> 1);
    this.sin = new Float32Array(n >> 1);
    for (let i = 0; i < n; i++)
      this.win[i] = Math.sqrt(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    for (let i = 0; i < n >> 1; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    // How much of a windowed frame overlaps with itself at each lag (for the pitch test).
    this.minLag = Math.floor(sampleRate / 420);
    this.maxLag = Math.min(n >> 1, Math.ceil(sampleRate / 75));
    this.overlap = new Float32Array(this.maxLag + 2);
    for (let lag = 0; lag < this.overlap.length; lag++) {
      let s = 0;
      for (let i = 0; i + lag < n; i++) s += this.win[i] * this.win[i + lag];
      this.overlap[lag] = s;
    }
    this.input = new Float32Array(n);
    this.acc = new Float32Array(n);
    this.ready = new Float32Array(this.hop);
    this.pos = 0;
    this.re = new Float32Array(n);
    this.im = new Float32Array(n);
    this.cr = new Float32Array(n);
    this.ci = new Float32Array(n);
    // The last RING frames: spectrum and power.
    this.fr = Array.from({ length: RING }, () => new Float32Array(this.bins));
    this.fi = Array.from({ length: RING }, () => new Float32Array(this.bins));
    this.fp = Array.from({ length: RING }, () => new Float32Array(this.bins));
    this.level = new Float32Array(this.bins);
    this.noise = new Float32Array(this.bins);
    this.prev = new Float32Array(this.bins); // |G·X|² of the last frame
    // Minimum statistics: the running minimum of this sub-window and of the last few.
    this.subLen = Math.max(1, Math.round((WINDOW_S * sampleRate) / this.hop / SUBWINDOWS));
    this.subPos = 0;
    this.subNext = 0;
    this.cur = new Float32Array(this.bins).fill(Infinity);
    this.mins = Array.from({ length: SUBWINDOWS }, () =>
      new Float32Array(this.bins).fill(Infinity),
    );
    this.frames = 0;
    const bin = (hz) => Math.min(this.bins - 1, Math.round((hz * n) / sampleRate));
    this.b80 = bin(80);
    this.b150 = bin(150);
    this.b1500 = bin(1500);
    this.b2000 = bin(2000);
    this.b4000 = bin(4000);
    this.b7500 = bin(7500);
    const perS = sampleRate / this.hop;
    this.hang = Math.round(HANG_S * perS);
    this.hold = 0; // frames the gate still stays open
    this.gate = 0; // 0 closed .. 1 open
    this.release = 1 - Math.exp(-1 / (0.05 * perS));
    this.voiceDb = -200; // how loud my own voice is (unknown until I speak)
    this.voiceFall = 0.4 / perS; // dB per frame
    this.voicedRun = 0;
    this.steadyRun = 0;
    this.enabled = true;
  }

  /** Latency in samples. */
  get latency() {
    return this.n + LOOKAHEAD * this.hop;
  }

  /** 0..1: how clearly the newest frame has a pitch (75-420 Hz), i.e. sounds like a voice. */
  pitchClarity(power, noise) {
    const { n, bins, cr, ci } = this;
    cr.fill(0);
    ci.fill(0);
    for (let k = this.b80; k <= this.b1500 && k < bins; k++) {
      // Only what stands out of the steady noise counts.
      const v = Math.max(0, power[k] - 2 * BIAS * noise[k]);
      cr[k] = v;
      cr[n - k] = v;
    }
    fft(cr, ci, this.cos, this.sin, true);
    const r0 = cr[0] / this.overlap[0];
    if (!(r0 > 1e-12)) return 0;
    let best = 0;
    for (let lag = this.minLag; lag < this.maxLag; lag++) {
      const v = cr[lag];
      if (v > cr[lag - 1] && v >= cr[lag + 1]) {
        const c = v / this.overlap[lag] / r0;
        if (c > best) best = c;
      }
    }
    return best > 1 ? 1 : best;
  }

  frame() {
    const { n, hop, bins, re, im, win, level, noise, prev } = this;
    for (let i = 0; i < n; i++) {
      re[i] = this.input[i] * win[i];
      im[i] = 0;
    }
    fft(re, im, this.cos, this.sin, false);
    const t = this.frames++;
    const at = t % RING;
    const nr = this.fr[at];
    const ni = this.fi[at];
    const np = this.fp[at];
    for (let k = 0; k < bins; k++) {
      nr[k] = re[k];
      ni[k] = im[k];
      const p = re[k] * re[k] + im[k] * im[k];
      np[k] = p;
      level[k] = t === 0 ? p : SMOOTH * level[k] + (1 - SMOOTH) * p;
      if (level[k] < this.cur[k]) this.cur[k] = level[k];
      let m = this.cur[k];
      for (let u = 0; u < SUBWINDOWS; u++) if (this.mins[u][k] < m) m = this.mins[u][k];
      noise[k] = m;
    }
    if (++this.subPos === this.subLen) {
      // Sub-window done: keep its minimum, forget the oldest one.
      this.subPos = 0;
      this.mins[this.subNext].set(this.cur);
      this.subNext = (this.subNext + 1) % SUBWINDOWS;
      this.cur.fill(Infinity);
    }

    // --- voice gate, judged on the newest frame (LOOKAHEAD frames before it is heard) ---
    let speech = 0;
    let bed = 0;
    for (let k = this.b150; k <= this.b4000; k++) {
      speech += np[k];
      bed += noise[k] * BIAS;
    }
    const scale = 1 / (n * n * 0.25);
    const db = 10 * Math.log10(speech * scale + 1e-12);
    const snr = 10 * Math.log10((speech + 1e-12) / (bed + 1e-12));
    const clarity = snr > 4 ? this.pitchClarity(np, noise) : 0;
    const known = this.voiceDb > -199;
    const near = known ? db > this.voiceDb - OWN_VOICE_DB : db > -52;
    this.voicedRun = clarity > VOICED && near && snr > 6 ? this.voicedRun + 1 : 0;
    this.steadyRun = snr > 9 && known && db > this.voiceDb - 12 ? this.steadyRun + 1 : 0;
    // A key or a knock can ring with a pitch for a moment: a closed gate wants ~25 ms of voice.
    const minVoiced = known && this.hold > 0 ? 3 : 5;
    if (this.voicedRun >= minVoiced) {
      if (!known) this.voiceDb = db;
      else if (db > this.voiceDb) this.voiceDb += (db - this.voiceDb) * 0.08;
      else this.voiceDb -= this.voiceFall;
    }
    // A long sound with no clear pitch ("sss", a hoarse voice) keeps the gate open, or opens it
    // when it lasts longer than a key press.
    if (this.voicedRun >= minVoiced) this.hold = this.hang;
    else if (this.steadyRun >= 9 && this.hold > 0) this.hold = Math.max(this.hold, this.hang >> 1);
    else if (this.hold > 0) this.hold--;
    if (this.hold > 0) this.gate += (1 - this.gate) * 0.5;
    else this.gate -= this.gate * this.release;
    const gate = GATE_FLOOR + (1 - GATE_FLOOR) * this.gate;

    // --- the frame that is heard now ---
    const o = (t - LOOKAHEAD + RING * 2) % RING;
    const or = this.fr[o];
    const oi = this.fi[o];
    const op = this.fp[o];
    const click = this.clickGain(t);
    for (let k = 0; k < bins; k++) {
      const p = op[k];
      const nEst = Math.max(noise[k] * BIAS, 1e-12);
      const post = p / nEst;
      let xi = DD * (prev[k] / nEst) + (1 - DD) * Math.max(post - 1, 0);
      if (xi < XI_MIN) xi = XI_MIN;
      let g = xi / (1 + xi);
      if (g < MIN_GAIN) g = MIN_GAIN;
      prev[k] = g * g * p;
      if (k < this.b80) g *= 0.1;
      if (k >= this.b2000) g *= click;
      g *= gate;
      if (!this.enabled) g = 1;
      re[k] = or[k] * g;
      im[k] = oi[k] * g;
      if (k > 0 && k < n - k) {
        re[n - k] = re[k];
        im[n - k] = -im[k];
      }
    }
    fft(re, im, this.cos, this.sin, true);
    const acc = this.acc;
    // Four overlapping sqrt-Hann² windows add up to 2.
    for (let i = 0; i < n; i++) acc[i] += re[i] * win[i] * 0.5;
    for (let i = 0; i < hop; i++) this.ready[i] = acc[i];
    acc.copyWithin(0, hop);
    acc.fill(0, n - hop);
    this.input.copyWithin(0, hop);
  }

  /** Gain above 2 kHz for the heard frame: below 1 when it is a burst (key press, knock). */
  clickGain(t) {
    if (t < RING) return 1;
    const e = (d) => {
      const p = this.fp[(t - d + RING * 2) % RING];
      let s = 0;
      for (let k = this.b2000; k <= this.b7500; k++) s += p[k];
      return s;
    };
    const now = e(LOOKAHEAD);
    const around = Math.max(e(RING - 1), e(RING - 2), e(0)) + 1e-9;
    if (now < around * CLICK_RATIO) return 1;
    return Math.max(0.1, Math.sqrt((around * CLICK_RATIO * 0.5) / now));
  }

  /**
   * @param {Float32Array} input
   * @param {Float32Array} output same length (may be the same array)
   */
  process(input, output) {
    const base = this.n - this.hop;
    for (let i = 0; i < input.length; i++) {
      const x = input[i];
      this.input[base + this.pos] = Number.isFinite(x) ? x : 0;
      const y = this.ready[this.pos];
      output[i] = y > 1 ? 1 : y < -1 ? -1 : y;
      if (++this.pos === this.hop) {
        this.pos = 0;
        this.frame();
      }
    }
  }
}

if (typeof registerProcessor === 'function') {
  class NoiseReducerProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.reducers = [];
    }

    process(inputs, outputs) {
      const input = inputs[0];
      const output = outputs[0];
      if (!output) return true;
      for (let c = 0; c < output.length; c++) {
        const inCh = input && input[c] ? input[c] : null;
        if (!inCh) {
          output[c].fill(0);
          continue;
        }
        let r = this.reducers[c];
        if (!r) r = this.reducers[c] = new NoiseReducer(sampleRate);
        r.process(inCh, output[c]);
      }
      return true;
    }
  }
  registerProcessor('sampconnect-noise-reducer', NoiseReducerProcessor);
}
