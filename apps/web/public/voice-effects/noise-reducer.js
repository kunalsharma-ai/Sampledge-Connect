/**
 * SampConnect noise cancellation, "Strong" level (AudioWorklet).
 *
 * Written for SampConnect; no third-party code, no AI model: classic spectral noise reduction.
 * The microphone is cut into ~10 ms frames (50% overlap, square-root Hann windows), each frame is
 * turned into its spectrum, and every frequency is turned down by how much of it is steady
 * background noise:
 *
 *   - noise level per frequency = the quietest smoothed level of the last ~1.5 s ("minimum
 *     statistics", tracked in 6 sub-windows), so fans, hum, traffic and keyboard beds are learned
 *     while you talk, a new noise is picked up within ~1.5 s, and the silence before a
 *     microphone starts is forgotten just as fast;
 *   - gain = Wiener gain from a "decision-directed" signal-to-noise estimate (Ephraim–Malah),
 *     which keeps speech natural and avoids the warbly "musical noise" of plain subtraction;
 *   - gains never go above 1 (nothing gets louder, so it can't push speech into clipping) and
 *     never below the floor (-18 dB), so the background is lowered, not gated to dead silence.
 *
 * Latency is one frame (~10.7 ms at 48 kHz). The same class is unit-tested in Node
 * (lib/noise-reducer.test.ts) and the phone uses the same algorithm in C
 * (apps/mobile/modules/voice-effects/ios/SampNoiseReducer.c).
 */

const MIN_GAIN = 0.125; // -18 dB: how far steady noise is turned down
const SMOOTH = 0.7; // smoothing of the level used for noise tracking
const WINDOW_S = 1.5; // how far back the noise minimum looks
const SUBWINDOWS = 6;
const BIAS = 2.5; // the minimum of a fluctuating level sits below its mean
const DD = 0.98; // decision-directed weight
const XI_MIN = 0.003; // -25 dB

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
    const n = sampleRate >= 32000 ? 512 : 256;
    this.n = n;
    this.hop = n >> 1;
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
    this.input = new Float32Array(n);
    this.acc = new Float32Array(n);
    this.ready = new Float32Array(this.hop);
    this.pos = 0;
    this.re = new Float32Array(n);
    this.im = new Float32Array(n);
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
    this.enabled = true;
  }

  /** Latency in samples. */
  get latency() {
    return this.n;
  }

  frame() {
    const { n, hop, bins, re, im, win, level, noise, prev } = this;
    for (let i = 0; i < n; i++) {
      re[i] = this.input[i] * win[i];
      im[i] = 0;
    }
    fft(re, im, this.cos, this.sin, false);
    const first = this.frames++ === 0;
    for (let k = 0; k < bins; k++) {
      const p = re[k] * re[k] + im[k] * im[k];
      level[k] = first ? p : SMOOTH * level[k] + (1 - SMOOTH) * p;
      if (level[k] < this.cur[k]) this.cur[k] = level[k];
      let m = this.cur[k];
      for (let u = 0; u < SUBWINDOWS; u++) if (this.mins[u][k] < m) m = this.mins[u][k];
      noise[k] = m;
      const nEst = Math.max(noise[k] * BIAS, 1e-12);
      const post = p / nEst;
      let xi = DD * (prev[k] / nEst) + (1 - DD) * Math.max(post - 1, 0);
      if (xi < XI_MIN) xi = XI_MIN;
      let g = xi / (1 + xi);
      if (!this.enabled) g = 1;
      else if (g < MIN_GAIN) g = MIN_GAIN;
      prev[k] = g * g * p;
      re[k] *= g;
      im[k] *= g;
      if (k > 0 && k < n - k) {
        re[n - k] = re[k];
        im[n - k] = -im[k];
      }
    }
    if (++this.subPos === this.subLen) {
      // Sub-window done: keep its minimum, forget the oldest one.
      this.subPos = 0;
      this.mins[this.subNext].set(this.cur);
      this.subNext = (this.subNext + 1) % SUBWINDOWS;
      this.cur.fill(Infinity);
    }
    fft(re, im, this.cos, this.sin, true);
    const acc = this.acc;
    for (let i = 0; i < n; i++) acc[i] += re[i] * win[i];
    for (let i = 0; i < hop; i++) this.ready[i] = acc[i];
    acc.copyWithin(0, hop);
    acc.fill(0, n - hop);
    this.input.copyWithin(0, hop);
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
