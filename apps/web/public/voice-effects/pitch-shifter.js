/**
 * SampConnect voice changer: real-time pitch shifter (AudioWorklet).
 *
 * Written for SampConnect; no third-party code. It is the classic two-head delay-line
 * ("Doppler") pitch shifter: the voice is written into a short ring buffer and read back by two
 * heads whose delay slides steadily (shorter for a higher voice, longer for a lower one). Each
 * head fades in and out with a sin² window, half a cycle apart, so the two always add up to
 * full volume and the jumps of a head happen while it is silent. Latency is about half the
 * window (~20 ms). Pure arithmetic per sample: cheap enough for low-end laptops and phones.
 *
 * The same class is unit-tested in Node (lib/voice-changer.test.ts) and ported to Kotlin and
 * Swift for the phone app (modules/voice-effects).
 */

export class PitchShifter {
  /**
   * @param {number} sampleRate
   * @param {number} windowSeconds length of one fade cycle (default 40 ms)
   */
  constructor(sampleRate, windowSeconds = 0.04) {
    this.window = Math.max(64, Math.round(sampleRate * windowSeconds));
    let size = 1;
    while (size < this.window * 2 + 8) size <<= 1;
    this.buffer = new Float32Array(size);
    this.mask = size - 1;
    this.write = 0;
    this.phase = 0;
    this.ratio = 1;
    // 0 = original sound, 1 = shifted; glides so turning pitch on/off never clicks.
    this.mix = 0;
    this.mixStep = 1 / Math.max(1, Math.round(sampleRate * 0.02));
  }

  /** @param {number} ratio 0.5 (one octave down) .. 2 (one octave up) */
  setRatio(ratio) {
    this.ratio = Math.min(2, Math.max(0.5, Number.isFinite(ratio) ? ratio : 1));
  }

  read(delay) {
    const pos = this.write - delay;
    const i = Math.floor(pos);
    const frac = pos - i;
    const a = this.buffer[i & this.mask];
    const b = this.buffer[(i + 1) & this.mask];
    return a + (b - a) * frac;
  }

  /**
   * @param {Float32Array} input
   * @param {Float32Array} output may be the same array as input
   */
  process(input, output) {
    const w = this.window;
    const target = Math.abs(this.ratio - 1) < 1e-4 ? 0 : 1;
    const step = (1 - this.ratio) / w;
    for (let n = 0; n < input.length; n++) {
      const x = input[n];
      this.buffer[this.write & this.mask] = x;
      if (this.mix !== target)
        this.mix =
          target > this.mix
            ? Math.min(target, this.mix + this.mixStep)
            : Math.max(target, this.mix - this.mixStep);
      let y = x;
      if (this.mix > 0) {
        let p = this.phase + step;
        p -= Math.floor(p);
        this.phase = p;
        const p2 = p + 0.5 - Math.floor(p + 0.5);
        const g1 = Math.sin(Math.PI * p) ** 2;
        const shifted = g1 * this.read(2 + p * w) + (1 - g1) * this.read(2 + p2 * w);
        y = x + (shifted - x) * this.mix;
      }
      this.write = (this.write + 1) & 0x3fffffff;
      output[n] = y;
    }
  }
}

if (typeof registerProcessor === 'function') {
  class PitchShifterProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: 'ratio', defaultValue: 1, minValue: 0.5, maxValue: 2, automationRate: 'k-rate' },
      ];
    }

    constructor() {
      super();
      /** One shifter per channel. */
      this.shifters = [];
    }

    process(inputs, outputs, parameters) {
      const input = inputs[0];
      const output = outputs[0];
      if (!output) return true;
      const ratio = parameters.ratio[0];
      for (let c = 0; c < output.length; c++) {
        const inCh = input && input[c] ? input[c] : null;
        if (!inCh) {
          output[c].fill(0);
          continue;
        }
        let s = this.shifters[c];
        if (!s) s = this.shifters[c] = new PitchShifter(sampleRate);
        s.setRatio(ratio);
        s.process(inCh, output[c]);
      }
      return true;
    }
  }
  registerProcessor('sampconnect-pitch-shifter', PitchShifterProcessor);
}
