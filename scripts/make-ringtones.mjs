// Generates SampConnect's own call sounds (ringtones, missed-call and in-call cues) from scratch.
// Every sound is synthesised here, note by note: no samples, loops or recordings from anywhere
// else, so the audio is original and owned by the project.
//
//   node scripts/make-ringtones.mjs            # writes WAV masters to /tmp/sampconnect-sounds
//   node scripts/make-ringtones.mjs --encode   # also encodes the MP3s the apps ship (needs ffmpeg)
//   node scripts/make-ringtones.mjs --encode --only=tones   # just the notification tones
//   node scripts/make-ringtones.mjs --encode --only=cues    # just the calling sounds (ringback, busy, waiting, end)
//   node scripts/make-ringtones.mjs --encode --only=switch  # just the Work | Connect | Business switch sounds
//   node scripts/make-ringtones.mjs --encode --only=welcome # just the welcome animation's sound
//
// The apps ship the encoded files:
//   apps/web/public/sounds/<id>.mp3     (web, played with <audio>)
//   apps/mobile/assets/sounds/<id>.mp3  (phone, played with expo-audio)
//   apps/mobile/assets/sounds/sampconnect_ring.wav (phone notification sound for call pushes)
// The catalogue (names, kinds, defaults) is CALL_SOUNDS in packages/contracts/src/call-sounds.ts.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SR = 44100;
const OUT = '/tmp/sampconnect-sounds';

// ---------- small DSP kit ----------------------------------------------------------------------

/** A stereo buffer of `sec` seconds. */
const buffer = (sec) => [
  new Float32Array(Math.ceil(sec * SR)),
  new Float32Array(Math.ceil(sec * SR)),
];

const NOTE = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};
/** 'E5' -> Hz (A4 = 440). */
function hz(n) {
  const m = /^([A-G][#b]?)(-?\d)$/.exec(n);
  if (!m) throw new Error(`bad note ${n}`);
  const midi = (Number(m[2]) + 1) * 12 + NOTE[m[1]];
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Deterministic noise, so every build writes the same files. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Adds a mono voice into the stereo buffer at `at` seconds, panned (-1 left .. 1 right). */
function place(buf, at, mono, gain = 1, pan = 0) {
  const start = Math.round(at * SR);
  const l = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const r = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < mono.length; i++) {
    const j = (start + i) % buf[0].length; // wraps, so tails ring into the loop's start
    buf[0][j] += mono[i] * l;
    buf[1][j] += mono[i] * r;
  }
}

/** FM bell: bright strike that mellows as it rings. */
function bell(f, dur, { ratio = 3.5, index = 3, decay = 2.2, partial = 0.25 } = {}) {
  const n = Math.round(dur * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * decay);
    const idx = index * Math.exp(-t * decay * 1.6);
    const mod = Math.sin(2 * Math.PI * f * ratio * t) * idx;
    out[i] =
      env *
      (Math.sin(2 * Math.PI * f * t + mod) +
        partial * Math.sin(2 * Math.PI * f * 2.01 * t) * Math.exp(-t * 4));
  }
  return out;
}

/** Marimba-like bar: fundamental plus the 4th partial and a soft mallet tick. */
function mallet(f, dur, { decay = 5, seed = 1 } = {}) {
  const n = Math.round(dur * SR);
  const out = new Float32Array(n);
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const a = Math.min(1, t / 0.002);
    const body = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * decay);
    const ov = 0.35 * Math.sin(2 * Math.PI * f * 3.93 * t) * Math.exp(-t * decay * 3.2);
    const tick = t < 0.01 ? (r() * 2 - 1) * 0.15 * (1 - t / 0.01) : 0;
    out[i] = a * (body + ov) + tick;
  }
  return out;
}

/** Glass: inharmonic sine partials, airy and clear. */
function glass(f, dur, { decay = 2.8 } = {}) {
  const parts = [
    [1, 1, 1],
    [2.76, 0.42, 1.8],
    [5.4, 0.2, 3.2],
    [8.93, 0.08, 5],
  ];
  const n = Math.round(dur * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const a = Math.min(1, t / 0.004);
    let s = 0;
    for (const [m, g, d] of parts)
      s += g * Math.sin(2 * Math.PI * f * m * t) * Math.exp(-t * decay * d);
    out[i] = a * s;
  }
  return out;
}

/** Plucked string (Karplus-Strong): kalimba / pluck colour. */
function pluck(f, dur, { damp = 0.996, bright = 0.5, seed = 7 } = {}) {
  const n = Math.round(dur * SR);
  const p = Math.max(2, Math.round(SR / f));
  const line = new Float32Array(p);
  const r = rng(seed);
  for (let i = 0; i < p; i++) line[i] = r() * 2 - 1;
  const out = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const k = i % p;
    const v = line[k];
    const next = damp * (bright * v + (1 - bright) * prev);
    prev = v;
    line[k] = next;
    out[i] = v * Math.min(1, i / 40);
  }
  return out;
}

/** Soft synth pad: detuned triangle voices with a slow swell and release. */
function pad(freqs, dur, { attack = 0.6, release = 1.2 } = {}) {
  const n = Math.round(dur * SR);
  const out = new Float32Array(n);
  const tri = (x) => 2 * Math.abs(2 * (x - Math.floor(x + 0.5))) - 1;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.min(1, t / attack) * Math.min(1, (dur - t) / release);
    let s = 0;
    for (const f of freqs) for (const d of [-0.004, 0, 0.0045]) s += tri(f * (1 + d) * t);
    out[i] = (env * s) / (freqs.length * 3);
  }
  return lowpass(out, 2400);
}

/** Pure tone with a gentle envelope (for the "classic" two-tone ring and cues). */
function tone(freqs, dur, { attack = 0.01, release = 0.05, vibrato = 0 } = {}) {
  const n = Math.round(dur * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.min(1, t / attack) * Math.min(1, Math.max(0, (dur - t) / release));
    let s = 0;
    for (const f of freqs)
      s += Math.sin(2 * Math.PI * f * t + vibrato * Math.sin(2 * Math.PI * 6 * t));
    out[i] = (env * s) / freqs.length;
  }
  return out;
}

/** One-pole low-pass. */
function lowpass(x, cutoff) {
  const a = Math.exp((-2 * Math.PI * cutoff) / SR);
  const y = new Float32Array(x.length);
  let z = 0;
  for (let i = 0; i < x.length; i++) y[i] = z = (1 - a) * x[i] + a * z;
  return y;
}

/** Small room reverb (Schroeder: four combs into two all-passes), wet mix wrapped into the loop. */
function reverb(buf, { mix = 0.22, size = 1 } = {}) {
  const combs = [1557, 1617, 1491, 1422].map((d) => Math.round(d * size));
  const aps = [225, 556];
  for (const ch of [0, 1]) {
    const x = buf[ch];
    const n = x.length;
    const wet = new Float32Array(n);
    const spread = ch ? 23 : 0;
    // Two passes over the loop so the tail of the end feeds the start (seamless repeat).
    for (const d0 of combs) {
      const d = d0 + spread;
      const line = new Float32Array(d);
      let k = 0;
      let lp = 0;
      for (let pass = 0; pass < 2; pass++)
        for (let i = 0; i < n; i++) {
          const out = line[k];
          lp = out * 0.8 + lp * 0.2;
          line[k] = x[i] + lp * 0.8;
          k = (k + 1) % d;
          if (pass === 1) wet[i] += out / combs.length;
        }
    }
    let y = wet;
    for (const d of aps) {
      const line = new Float32Array(d + spread);
      let k = 0;
      const z = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const b = line[k];
        const v = y[i] + b * 0.5;
        line[k] = v;
        z[i] = b - v * 0.5;
        k = (k + 1) % line.length;
      }
      y = z;
    }
    for (let i = 0; i < n; i++) x[i] = x[i] * (1 - mix * 0.5) + y[i] * mix;
  }
}

/** Stereo ping-pong echo, wrapped into the loop. */
function echo(buf, { time = 0.28, feedback = 0.32, mix = 0.25 } = {}) {
  const d = Math.round(time * SR);
  const n = buf[0].length;
  const l = Float32Array.from(buf[0]);
  const r = Float32Array.from(buf[1]);
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++) {
      const j = (i - d + n) % n;
      buf[0][i] = l[i] + mix * buf[1][j] * (pass ? 1 : 0) + feedback * mix * buf[0][j];
      buf[1][i] = r[i] + mix * buf[0][j] * (pass ? 1 : 0) + feedback * mix * buf[1][j];
    }
}

/** Gentle saturation, then normalise to `peakDb` dBFS. */
function master(buf, peakDb = -1.5) {
  let peak = 0;
  for (const ch of buf)
    for (let i = 0; i < ch.length; i++) {
      ch[i] = Math.tanh(ch[i] * 1.1);
      peak = Math.max(peak, Math.abs(ch[i]));
    }
  const g = 10 ** (peakDb / 20) / (peak || 1);
  for (const ch of buf) for (let i = 0; i < ch.length; i++) ch[i] *= g;
}

/** Fades the last `sec` seconds out (one-shot sounds that must not wrap). */
function fadeTail(buf, sec) {
  const n = buf[0].length;
  const k = Math.round(sec * SR);
  for (const ch of buf) for (let i = 0; i < k; i++) ch[n - 1 - i] *= i / k;
}

function wav(file, buf, { channels = 2, rate = SR } = {}) {
  let data = buf;
  if (rate !== SR || channels === 1) {
    const step = SR / rate;
    const n = Math.floor(buf[0].length / step);
    const mono = new Float32Array(n);
    const l = new Float32Array(n);
    const r = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const j = Math.floor(i * step);
      l[i] = buf[0][j];
      r[i] = buf[1][j];
      mono[i] = (buf[0][j] + buf[1][j]) / 2;
    }
    data = channels === 1 ? [mono] : [l, r];
  }
  const n = data[0].length;
  const bytes = Buffer.alloc(44 + n * channels * 2);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(36 + n * channels * 2, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(channels, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * channels * 2, 28);
  bytes.writeUInt16LE(channels * 2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(n * channels * 2, 40);
  let o = 44;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < channels; c++) {
      const v = Math.max(-1, Math.min(1, data[c][i]));
      bytes.writeInt16LE(Math.round(v * 32767), o);
      o += 2;
    }
  fs.writeFileSync(file, bytes);
}

/** Plays a list of [beat, note, beats?, gain?, pan?] with an instrument at `bpm`. */
function seq(buf, bpm, notes, inst, { offset = 0 } = {}) {
  const beat = 60 / bpm;
  for (const [b, n, len = 1, g = 1, pan = 0] of notes) {
    const f = typeof n === 'number' ? n : hz(n);
    place(buf, offset + b * beat, inst(f, Math.max(0.3, len * beat * 2.5)), g, pan);
  }
}

// ---------- the sounds -------------------------------------------------------------------------

const SOUNDS = {
  /** SampConnect's own motif: a rising major-sixth "lift" in bell and mallet, then an answer. */
  signature() {
    const bpm = 132;
    const b = buffer((60 / bpm) * 12); // 12 beats, loops seamlessly
    const motif = [
      [0, 'E5', 0.5, 0.9, -0.25],
      [0.5, 'B5', 0.5, 0.8, 0.2],
      [1, 'G#5', 0.5, 0.75, -0.1],
      [1.5, 'E6', 1.5, 0.9, 0.25],
      [3.5, 'C#6', 0.5, 0.65, -0.2],
      [4, 'B5', 2, 0.8, 0.1],
    ];
    seq(b, bpm, motif, (f, d) => bell(f, d, { ratio: 3.5, index: 2.2, decay: 2.6 }), {});
    seq(
      b,
      bpm,
      motif.map(([t, n, l, g, p]) => [t, n, l, g * 0.55, -p]),
      (f, d) => mallet(f / 2, d, { decay: 4 }),
    );
    // Soft bass anchor under each phrase.
    place(b, 0, tone([hz('E3')], 1.6, { attack: 0.02, release: 1.2 }), 0.28);
    place(b, (60 / bpm) * 4, tone([hz('A3')], 1.6, { attack: 0.02, release: 1.2 }), 0.22);
    reverb(b, { mix: 0.28, size: 1.1 });
    echo(b, { time: (60 / bpm) * 0.75, feedback: 0.25, mix: 0.18 });
    master(b);
    return b;
  },

  /** Airy pad swell with a glass arpeggio climbing over it. */
  aurora() {
    const bpm = 112;
    const len = (60 / bpm) * 12;
    const b = buffer(len);
    place(
      b,
      0,
      pad(['F3', 'A3', 'C4', 'E4', 'G4'].map(hz), len * 0.95, { attack: 1.1, release: 1.6 }),
      0.55,
    );
    seq(
      b,
      bpm,
      [
        [0.5, 'C5', 0.5, 0.7, -0.4],
        [1, 'E5', 0.5, 0.7, -0.15],
        [1.5, 'G5', 0.5, 0.75, 0.15],
        [2, 'A5', 1, 0.8, 0.4],
        [3.5, 'G5', 0.5, 0.6, 0.2],
        [4, 'E5', 2, 0.7, -0.2],
        [6.5, 'C5', 0.5, 0.6, -0.4],
        [7, 'F5', 0.5, 0.7, -0.1],
        [7.5, 'A5', 0.5, 0.75, 0.2],
        [8, 'C6', 2, 0.85, 0.35],
      ],
      (f, d) => glass(f, d, { decay: 2 }),
    );
    reverb(b, { mix: 0.35, size: 1.25 });
    master(b);
    return b;
  },

  /** Modern, rhythmic pluck pattern; bright and punchy. */
  pulse() {
    const bpm = 124;
    const b = buffer((60 / bpm) * 8);
    const pat = ['A4', 'E5', 'A5', 'E5', 'C#5', 'E5', 'B5', 'E5'];
    const notes = [];
    for (let bar = 0; bar < 2; bar++)
      pat.forEach((n, i) => {
        if (bar === 1 && i >= 6) return;
        notes.push([bar * 4 + i * 0.5, n, 0.4, i % 2 ? 0.55 : 0.85, i % 2 ? 0.35 : -0.35]);
      });
    seq(b, bpm, notes, (f, d) => pluck(f, Math.min(d, 0.9), { damp: 0.994, bright: 0.65 }));
    seq(
      b,
      bpm,
      [
        [0, 'A2', 1.5, 0.6],
        [4, 'F#2', 1.5, 0.55],
      ],
      (f, d) => tone([f, f * 2], Math.min(d, 1.2), { attack: 0.005, release: 0.5 }),
    );
    echo(b, { time: (60 / bpm) * 0.75, feedback: 0.3, mix: 0.22 });
    reverb(b, { mix: 0.16 });
    master(b);
    return b;
  },

  /** Warm marimba melody that rolls forward like a horizon line. */
  horizon() {
    const bpm = 118;
    const b = buffer((60 / bpm) * 10);
    seq(
      b,
      bpm,
      [
        [0, 'D5', 0.5, 0.9, -0.3],
        [0.5, 'F#5', 0.5, 0.75, 0],
        [1, 'A5', 0.5, 0.85, 0.3],
        [1.5, 'B5', 0.5, 0.7, 0.1],
        [2, 'A5', 1, 0.8, -0.1],
        [3, 'F#5', 0.5, 0.7, -0.3],
        [3.5, 'E5', 0.5, 0.65, 0],
        [4, 'D5', 0.5, 0.85, 0.3],
        [4.5, 'A5', 0.5, 0.7, 0.1],
        [5, 'D6', 1.5, 0.9, -0.2],
      ],
      (f, d) => mallet(f, d, { decay: 3.8, seed: 3 }),
    );
    seq(
      b,
      bpm,
      [
        [0, 'D3', 2, 0.45],
        [4, 'B2', 2, 0.4],
      ],
      (f, d) => mallet(f, d, { decay: 2 }),
    );
    reverb(b, { mix: 0.24 });
    master(b);
    return b;
  },

  /** Cascading glass bells, crisp and clear. */
  crystal() {
    const bpm = 140;
    const b = buffer((60 / bpm) * 10);
    const run = ['E6', 'B5', 'G#5', 'E5', 'B5', 'G#5', 'E5', 'B4'];
    run.forEach((n, i) =>
      seq(b, bpm, [[i * 0.5, n, 0.6, 0.85 - i * 0.05, i % 2 ? 0.5 : -0.5]], (f, d) =>
        glass(f, d, { decay: 2.4 }),
      ),
    );
    seq(
      b,
      bpm,
      [
        [4.5, 'E5', 0.5, 0.6, 0],
        [5, 'G#5', 0.5, 0.65, 0.2],
        [5.5, 'B5', 2, 0.8, -0.2],
      ],
      (f, d) => glass(f, d, { decay: 1.8 }),
    );
    reverb(b, { mix: 0.32, size: 1.15 });
    master(b);
    return b;
  },

  /** Group voice: two voices call and answer, like people joining in. */
  ensemble() {
    const bpm = 120;
    const b = buffer((60 / bpm) * 12);
    seq(
      b,
      bpm,
      [
        [0, 'G5', 0.5, 0.85, -0.5],
        [0.5, 'D6', 1, 0.8, -0.5],
        [1.5, 'B5', 1, 0.7, -0.5],
      ],
      (f, d) => bell(f, d, { ratio: 2.5, index: 1.8, decay: 2.8 }),
    );
    seq(
      b,
      bpm,
      [
        [3, 'B5', 0.5, 0.8, 0.5],
        [3.5, 'G5', 0.5, 0.75, 0.5],
        [4, 'D6', 1.5, 0.8, 0.5],
      ],
      (f, d) => mallet(f, d, { decay: 3.5 }),
    );
    seq(
      b,
      bpm,
      [
        [6, 'G5', 0.5, 0.8, -0.2],
        [6.5, 'B5', 0.5, 0.8, 0.2],
        [7, 'D6', 0.5, 0.8, -0.2],
        [7.5, 'G6', 2, 0.85, 0.2],
      ],
      (f, d) => bell(f, d, { ratio: 3.5, index: 2, decay: 2.4 }),
    );
    place(
      b,
      0,
      pad(['G3', 'B3', 'D4'].map(hz), (60 / bpm) * 11, { attack: 0.8, release: 1.4 }),
      0.3,
    );
    reverb(b, { mix: 0.27 });
    master(b);
    return b;
  },

  /** Group video: twinkling arpeggios that spread across the stereo field. */
  constellation() {
    const bpm = 128;
    const b = buffer((60 / bpm) * 12);
    const chord = ['C5', 'E5', 'G5', 'B5', 'D6', 'G6'];
    const notes = [];
    for (let i = 0; i < 12; i++)
      notes.push([
        i * 0.5,
        chord[(i * 2) % chord.length],
        0.5,
        0.55 + (i % 3) * 0.12,
        Math.sin(i * 1.3) * 0.8,
      ]);
    seq(b, bpm, notes, (f, d) => glass(f, d, { decay: 2.6 }));
    seq(
      b,
      bpm,
      [
        [0, 'C4', 3, 0.5],
        [6, 'A3', 3, 0.45],
      ],
      (f, d) => bell(f, d, { ratio: 1.4, index: 1.2, decay: 1.4 }),
    );
    echo(b, { time: (60 / bpm) * 0.5, feedback: 0.35, mix: 0.24 });
    reverb(b, { mix: 0.3, size: 1.2 });
    master(b);
    return b;
  },

  /** Business: composed and discreet, a warm two-chime phrase with a low pad. */
  boardroom() {
    const bpm = 100;
    const b = buffer((60 / bpm) * 8);
    seq(
      b,
      bpm,
      [
        [0, 'A5', 0.5, 0.8, -0.2],
        [0.5, 'E5', 1.5, 0.75, 0.2],
        [2.5, 'A5', 0.5, 0.65, -0.2],
        [3, 'C#6', 1.5, 0.7, 0.2],
      ],
      (f, d) => bell(f, d, { ratio: 1.4, index: 1.5, decay: 2.2, partial: 0.15 }),
    );
    place(
      b,
      0,
      pad(['A2', 'E3', 'C#4'].map(hz), (60 / bpm) * 7.5, { attack: 0.5, release: 1.5 }),
      0.4,
    );
    reverb(b, { mix: 0.25 });
    master(b, -2);
    return b;
  },

  /** A clean, modern take on the two-tone telephone ring. */
  classic() {
    const b = buffer(4.4);
    for (const at of [0, 0.55])
      place(
        b,
        at,
        tone([hz('A5'), hz('C#6') * 1.003], 0.42, { attack: 0.01, release: 0.06, vibrato: 0.6 }),
        0.7,
      );
    for (const at of [0, 0.55])
      place(b, at + 0.02, tone([hz('E6')], 0.38, { attack: 0.01, release: 0.05 }), 0.25, 0.3);
    reverb(b, { mix: 0.12 });
    master(b, -2);
    return b;
  },

  /** Kalimba plucks over a soft heartbeat. */
  lumen() {
    const bpm = 108;
    const b = buffer((60 / bpm) * 8);
    seq(
      b,
      bpm,
      [
        [0, 'C5', 0.5, 0.85, -0.3],
        [0.5, 'G5', 0.5, 0.7, 0.3],
        [1, 'E5', 0.5, 0.75, -0.1],
        [1.5, 'C6', 1, 0.8, 0.2],
        [2.5, 'B5', 0.5, 0.6, -0.2],
        [3, 'G5', 1, 0.7, 0.1],
        [4, 'A5', 0.5, 0.75, -0.3],
        [4.5, 'E5', 0.5, 0.65, 0.3],
        [5, 'G5', 1.5, 0.8, 0],
      ],
      (f, d) => pluck(f, Math.min(1.6, d), { damp: 0.998, bright: 0.35, seed: 11 }),
    );
    for (const at of [0, 4])
      place(b, (60 / bpm) * at, tone([hz('C3')], 0.35, { attack: 0.005, release: 0.3 }), 0.35);
    reverb(b, { mix: 0.25 });
    master(b);
    return b;
  },

  // ---- missed-call sounds (one shot) ----
  'missed-soft'() {
    const b = buffer(1.6);
    place(b, 0, bell(hz('E6'), 1.2, { ratio: 3.5, index: 1.2, decay: 4 }), 0.7, -0.2);
    place(b, 0.18, bell(hz('B5'), 1.2, { ratio: 3.5, index: 1.2, decay: 4 }), 0.6, 0.2);
    reverb(b, { mix: 0.2 });
    fadeTail(b, 0.25);
    master(b, -3);
    return b;
  },
  'missed-echo'() {
    const b = buffer(1.8);
    place(b, 0, glass(hz('G5'), 1.2, { decay: 3 }), 0.8);
    echo(b, { time: 0.22, feedback: 0.45, mix: 0.35 });
    fadeTail(b, 0.4);
    master(b, -3);
    return b;
  },
  'missed-droplet'() {
    const b = buffer(1.2);
    place(b, 0, mallet(hz('C6'), 0.6, { decay: 9 }), 0.8, -0.1);
    place(b, 0.11, mallet(hz('G6'), 0.6, { decay: 9 }), 0.6, 0.1);
    reverb(b, { mix: 0.18 });
    fadeTail(b, 0.2);
    master(b, -3);
    return b;
  },

  // ---- in-call cues ----
  /** What the caller hears while the other side rings: soft, unhurried. */
  ringback() {
    const b = buffer(3.6);
    place(b, 0, bell(hz('E5'), 1.4, { ratio: 2, index: 0.8, decay: 3 }), 0.5, -0.15);
    place(b, 0.22, bell(hz('B5'), 1.4, { ratio: 2, index: 0.8, decay: 3 }), 0.45, 0.15);
    reverb(b, { mix: 0.22 });
    master(b, -6);
    return b;
  },
  connected() {
    const b = buffer(0.9);
    place(b, 0, mallet(hz('E5'), 0.5, { decay: 7 }), 0.6);
    place(b, 0.09, mallet(hz('B5'), 0.6, { decay: 6 }), 0.6);
    fadeTail(b, 0.2);
    master(b, -6);
    return b;
  },
  ended() {
    const b = buffer(0.9);
    place(b, 0, mallet(hz('B5'), 0.5, { decay: 7 }), 0.6);
    place(b, 0.1, mallet(hz('E5'), 0.6, { decay: 6 }), 0.6);
    fadeTail(b, 0.2);
    master(b, -6);
    return b;
  },
};

// ---------- calling sounds (docs/call-status.md) --------------------------------------------
// Ringback choices, busy tones, call-waiting tones and end-of-call sounds. Loops are cut to a
// whole cycle so they repeat without a seam.
const CUES = {
  /** The familiar line ring: two short bursts of a soft 400/450 Hz pair, then a pause. */
  'ringback-classic'() {
    const b = buffer(3);
    for (const at of [0, 0.6])
      place(b, at, tone([400, 450], 0.4, { attack: 0.02, release: 0.04 }), 0.32);
    master(b, -9);
    return b;
  },
  'ringback-modern'() {
    const b = buffer(3.2);
    place(b, 0, mallet(hz('A4'), 0.9, { decay: 4, seed: 3 }), 0.6, -0.1);
    place(b, 0.28, mallet(hz('E5'), 0.9, { decay: 4, seed: 5 }), 0.55, 0.1);
    reverb(b, { mix: 0.2 });
    master(b, -7);
    return b;
  },
  'ringback-melody'() {
    const b = buffer(4);
    ['C5', 'E5', 'G5'].forEach((n, i) =>
      place(b, i * 0.2, glass(hz(n), 1.2, { decay: 3.2 }), 0.45, i - 1),
    );
    reverb(b, { mix: 0.25 });
    master(b, -7);
    return b;
  },
  /** Busy: steady beeps, played a few times before the "busy" announcement. */
  'busy-classic'() {
    const b = buffer(3);
    for (let i = 0; i < 4; i++)
      place(b, i * 0.75, tone([400], 0.375, { attack: 0.01, release: 0.03 }), 0.35);
    master(b, -9);
    return b;
  },
  'busy-soft'() {
    const b = buffer(2.4);
    for (let i = 0; i < 3; i++)
      place(b, i * 0.6, mallet(hz('A3'), 0.5, { decay: 8, seed: i + 2 }), 0.7);
    reverb(b, { mix: 0.12 });
    master(b, -6);
    return b;
  },
  /** Call waiting: quiet enough to sit under a conversation. */
  'waiting-soft'() {
    const b = buffer(4);
    for (const at of [0, 0.35])
      place(b, at, tone([440], 0.18, { attack: 0.01, release: 0.05 }), 0.25);
    master(b, -14);
    return b;
  },
  'waiting-double'() {
    const b = buffer(4);
    place(b, 0, bell(hz('G5'), 0.6, { ratio: 2, index: 0.6, decay: 6 }), 0.4);
    place(b, 0.18, bell(hz('D6'), 0.6, { ratio: 2, index: 0.6, decay: 6 }), 0.35);
    master(b, -13);
    return b;
  },
  'ended-soft'() {
    const b = buffer(0.9);
    place(b, 0, mallet(hz('G4'), 0.7, { decay: 5 }), 0.6);
    fadeTail(b, 0.25);
    master(b, -7);
    return b;
  },
  'ended-chime'() {
    const b = buffer(1.2);
    place(b, 0, glass(hz('E6'), 0.8, { decay: 4 }), 0.5, 0.1);
    place(b, 0.12, glass(hz('B5'), 0.9, { decay: 4 }), 0.5, -0.1);
    reverb(b, { mix: 0.2 });
    fadeTail(b, 0.25);
    master(b, -7);
    return b;
  },
};

// ---------- notification tones (one shot, short) -------------------------------------------
// Played in the app (web and phone) and as the phone's push sound, one per notification
// category (packages/contracts/src/notification-prefs.ts NOTIFICATION_TONES).

/** Short one-shot buffer: lay notes, a little room, fade the tail, normalise. */
function shot(sec, lay, { room = 0.16, db = -3 } = {}) {
  const b = buffer(sec);
  lay(b);
  if (room) reverb(b, { mix: room, size: 0.7 });
  fadeTail(b, Math.min(0.3, sec / 3));
  master(b, db);
  return b;
}

/** A sine "bubble": pitch glides up fast, like a drop popping. */
function bubble(f0, f1, dur) {
  const n = Math.round(dur * SR);
  const out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = f0 + (f1 - f0) * Math.min(1, t / (dur * 0.35));
    ph += (2 * Math.PI * f) / SR;
    out[i] = Math.sin(ph) * Math.min(1, t / 0.002) * Math.exp(-t * 18);
  }
  return out;
}

/** Wood knock: a damped low mallet with a click. */
function knock(f, seed) {
  return lowpass(mallet(f, 0.35, { decay: 22, seed }), 3200);
}

const TONES = {
  'tone-pop'() {
    return shot(0.7, (b) => {
      place(b, 0, bubble(hz('E5'), hz('B5'), 0.22), 0.9, -0.1);
      place(b, 0.09, bubble(hz('A5'), hz('E6'), 0.2), 0.6, 0.1);
    });
  },
  'tone-chirp'() {
    return shot(0.8, (b) => {
      place(b, 0, mallet(hz('G5'), 0.4, { decay: 10 }), 0.75, -0.2);
      place(b, 0.08, mallet(hz('D6'), 0.5, { decay: 9 }), 0.7, 0.2);
    });
  },
  'tone-ping'() {
    return shot(1.0, (b) => {
      place(b, 0, bell(hz('A6'), 0.9, { ratio: 3.01, index: 1.6, decay: 5 }), 0.85);
      place(b, 0.004, glass(hz('A5'), 0.8, { decay: 4 }), 0.35);
    });
  },
  'tone-knock'() {
    return shot(
      0.8,
      (b) => {
        place(b, 0, knock(hz('A3'), 3), 1, -0.15);
        place(b, 0.16, knock(hz('C4'), 5), 0.9, 0.15);
        place(b, 0.34, mallet(hz('E5'), 0.4, { decay: 9 }), 0.45);
      },
      { room: 0.1 },
    );
  },
  'tone-sparkle'() {
    return shot(
      0.9,
      (b) => {
        ['E6', 'G#6', 'B6', 'E7'].forEach((n, i) =>
          place(b, i * 0.045, glass(hz(n), 0.5, { decay: 7 }), 0.45 - i * 0.05, i % 2 ? 0.3 : -0.3),
        );
      },
      { db: -6 },
    );
  },
  'tone-tap'() {
    return shot(
      0.5,
      (b) => {
        place(b, 0, mallet(hz('C6'), 0.3, { decay: 16, seed: 9 }), 0.8);
      },
      { room: 0.12, db: -7 },
    );
  },
  'tone-swoosh'() {
    return shot(0.9, (b) => {
      const n = Math.round(0.35 * SR);
      const r = rng(21);
      const x = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        x[i] = (r() * 2 - 1) * Math.sin((Math.PI * t) / 0.35) * 0.5;
      }
      place(b, 0, lowpass(x, 2600), 0.6);
      place(b, 0.22, mallet(hz('B5'), 0.4, { decay: 9 }), 0.55, 0.2);
    });
  },
  'tone-chime'() {
    return shot(
      1.6,
      (b) => {
        ['C6', 'E6', 'G6'].forEach((n, i) =>
          place(
            b,
            i * 0.16,
            bell(hz(n), 1.2, { ratio: 3.5, index: 1.1, decay: 3.2 }),
            0.6,
            (i - 1) * 0.3,
          ),
        );
      },
      { room: 0.22 },
    );
  },
  'tone-bell'() {
    return shot(
      1.6,
      (b) => {
        place(b, 0, bell(hz('D6'), 1.5, { ratio: 2.76, index: 2, decay: 2.6 }), 0.85);
      },
      { room: 0.2 },
    );
  },
  'tone-fanfare'() {
    return shot(1.4, (b) => {
      seq(
        b,
        300,
        [
          [0, 'C5', 1, 0.6, -0.2],
          [1, 'E5', 1, 0.6, 0],
          [2, 'G5', 1, 0.65, 0.2],
          [3, 'C6', 2, 0.8, 0],
        ],
        (f, d) => pluck(f, Math.min(0.9, d), { damp: 0.997, bright: 0.45, seed: 4 }),
      );
      place(b, 0.6, glass(hz('C7'), 0.6, { decay: 5 }), 0.2);
    });
  },
  'tone-ding'() {
    return shot(1.1, (b) => {
      place(b, 0, bell(hz('B5'), 0.9, { ratio: 2, index: 1.2, decay: 4 }), 0.7, -0.1);
      place(b, 0.14, bell(hz('E6'), 0.9, { ratio: 2, index: 1.2, decay: 4 }), 0.7, 0.1);
    });
  },
  'tone-note'() {
    return shot(
      1.1,
      (b) => {
        place(b, 0, mallet(hz('G4'), 0.9, { decay: 4.5, seed: 2 }), 0.8, -0.1);
        place(b, 0.002, mallet(hz('D5'), 0.7, { decay: 6, seed: 3 }), 0.35, 0.1);
      },
      { room: 0.2 },
    );
  },
};

// ---------- section switch sounds (docs/navigation.md → "Switch sounds") ----------------------
// Played when a person taps Work | Connect | Business: short, softer than a notification, and
// clearly different from each other. Ids are SIDE_SWITCH_SOUNDS in notification-prefs.ts.

/** Air that rushes past: noise swelling and fading, under the notes. */
function whoosh(dur, cutoff, seed) {
  const n = Math.round(dur * SR);
  const r = rng(seed);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = (r() * 2 - 1) * Math.sin((Math.PI * i) / n) ** 2;
  return lowpass(x, cutoff);
}

const SWITCHES = {
  /** Work: a clean sweep, then two sure wooden notes a fifth apart. */
  'switch-work'() {
    return shot(
      0.75,
      (b) => {
        place(b, 0, whoosh(0.26, 1500, 31), 0.45, -0.3);
        place(b, 0.05, mallet(hz('D5'), 0.5, { decay: 9, seed: 6 }), 0.75, -0.15);
        place(b, 0.15, mallet(hz('A5'), 0.55, { decay: 7.5, seed: 8 }), 0.8, 0.15);
        place(b, 0.15, tone([hz('D4')], 0.35, { attack: 0.01, release: 0.3 }), 0.25);
      },
      { room: 0.14, db: -8 },
    );
  },
  /** Connect: a bubble bursts into a quick, warm run of sparkles. */
  'switch-connect'() {
    return shot(
      0.95,
      (b) => {
        place(b, 0, bubble(hz('G4'), hz('G5'), 0.2), 0.7);
        ['G5', 'B5', 'D6', 'E6', 'G6'].forEach((n, i) =>
          place(
            b,
            0.05 + i * 0.055,
            glass(hz(n), 0.6, { decay: 5 }),
            0.42 - i * 0.03,
            i % 2 ? 0.45 : -0.45,
          ),
        );
        place(b, 0.05, pluck(hz('G4'), 0.6, { damp: 0.994, bright: 0.35, seed: 13 }), 0.4);
      },
      { room: 0.22, db: -8 },
    );
  },
  /** Business: three rising steps, like the chart bars, closed by a golden chime. */
  'switch-business'() {
    return shot(
      0.95,
      (b) => {
        ['F4', 'A4', 'C5'].forEach((n, i) =>
          place(
            b,
            i * 0.075,
            pluck(hz(n), 0.45, { damp: 0.992, bright: 0.5, seed: 17 + i }),
            0.55,
            (i - 1) * 0.3,
          ),
        );
        place(b, 0.24, bell(hz('F5'), 0.7, { ratio: 1.4, index: 1.3, decay: 4.5 }), 0.5, -0.1);
        place(b, 0.24, bell(hz('C6'), 0.7, { ratio: 3.5, index: 0.8, decay: 5 }), 0.4, 0.15);
      },
      { room: 0.2, db: -8 },
    );
  },

  // Switching a chat to another app (docs/app-chats.md → Switch sounds): one voice per app, all under a second.
  // Ids are PARTNER_APP_SOUNDS in contracts partner-apps.ts; `app-home` is the SampConnect-only side.
  /** SampConnect: a soft bubble that lands on a warm, homely third. */
  'app-home'() {
    return shot(
      0.8,
      (b) => {
        place(b, 0, bubble(hz('D4'), hz('D5'), 0.16), 0.55, -0.2);
        place(b, 0.09, mallet(hz('G4'), 0.6, { decay: 6, seed: 41 }), 0.6, -0.15);
        place(b, 0.18, mallet(hz('B4'), 0.6, { decay: 5.5, seed: 42 }), 0.65, 0.15);
        place(b, 0.18, glass(hz('D6'), 0.55, { decay: 6 }), 0.22, 0.3);
      },
      { room: 0.18, db: -8 },
    );
  },
  /** Spark: a quick zap upwards and a bright power chord of plucks. */
  'app-bolt'() {
    return shot(
      0.85,
      (b) => {
        place(b, 0, bubble(hz('A4'), hz('A6'), 0.1), 0.35, -0.3);
        place(b, 0, whoosh(0.18, 3200, 51), 0.35, -0.4);
        ['E5', 'B5', 'E6'].forEach((n, i) =>
          place(
            b,
            0.08 + i * 0.035,
            pluck(hz(n), 0.6, { damp: 0.995, bright: 0.7, seed: 52 + i }),
            0.55,
            (i - 1) * 0.35,
          ),
        );
        place(b, 0.18, glass(hz('B6'), 0.5, { decay: 6 }), 0.2, 0.3);
      },
      { room: 0.16, db: -8 },
    );
  },
  /** Together: three hands on a marimba, one after the other, closing on the same chord. */
  'app-crew'() {
    return shot(
      0.95,
      (b) => {
        ['C5', 'E5', 'G5'].forEach((n, i) =>
          place(b, i * 0.07, mallet(hz(n), 0.5, { decay: 8, seed: 61 + i }), 0.55, (i - 1) * 0.6),
        );
        for (const [i, n] of ['C5', 'E5', 'G5', 'C6'].entries())
          place(b, 0.26, mallet(hz(n), 0.65, { decay: 5.5, seed: 65 + i }), 0.38, (i - 1.5) * 0.3);
      },
      { room: 0.2, db: -8 },
    );
  },
  /** Deal: two dry knocks of the auctioneer's hammer, then the coin rings. */
  'app-gavel'() {
    return shot(
      0.95,
      (b) => {
        place(b, 0, mallet(hz('G3'), 0.25, { decay: 20, seed: 71 }), 0.95, -0.15);
        place(b, 0.12, mallet(hz('G3'), 0.25, { decay: 20, seed: 72 }), 0.95, 0.15);
        place(b, 0.23, bell(hz('B5'), 0.6, { ratio: 2, index: 0.9, decay: 6 }), 0.42, -0.1);
        place(b, 0.29, bell(hz('E6'), 0.65, { ratio: 2, index: 0.9, decay: 4.8 }), 0.48, 0.15);
      },
      { room: 0.18, db: -8 },
    );
  },
  /** Path: a breeze and four light steps up the hill. */
  'app-trail'() {
    return shot(
      0.95,
      (b) => {
        place(b, 0, whoosh(0.45, 1800, 81), 0.35, 0.4);
        ['A4', 'C5', 'E5', 'A5'].forEach((n, i) =>
          place(
            b,
            0.03 + i * 0.08,
            pluck(hz(n), 0.6, { damp: 0.993, bright: 0.4, seed: 82 + i }),
            0.5 + i * 0.04,
            -0.45 + i * 0.3,
          ),
        );
        place(b, 0.27, glass(hz('E6'), 0.6, { decay: 5 }), 0.22, 0.3);
      },
      { room: 0.24, db: -8 },
    );
  },
  /** Glow: a soft chord that opens like a light, for any app. */
  'app-glow'() {
    return shot(
      0.95,
      (b) => {
        place(b, 0, tone([hz('F4'), hz('C5')], 0.6, { attack: 0.05, release: 0.45 }), 0.3);
        place(b, 0.04, glass(hz('A5'), 0.75, { decay: 4.2 }), 0.42, -0.25);
        place(b, 0.13, glass(hz('C6'), 0.75, { decay: 4.2 }), 0.42, 0.25);
      },
      { room: 0.24, db: -8 },
    );
  },
  /** Spring: a playful bounce, higher each time. */
  'app-spring'() {
    return shot(
      0.8,
      (b) => {
        ['C5', 'E5', 'A5'].forEach((n, i) =>
          place(b, i * 0.095, bubble(hz(n) * 0.72, hz(n) * 1.1, 0.12), 0.5, (i - 1) * 0.35),
        );
        place(b, 0.24, mallet(hz('A5'), 0.5, { decay: 7, seed: 91 }), 0.55, 0.1);
      },
      { room: 0.16, db: -8 },
    );
  },
  /** Wave: air rolls from left to right over two low, round notes. */
  'app-wave'() {
    return shot(
      0.95,
      (b) => {
        place(b, 0, whoosh(0.4, 1100, 101), 0.55, -0.7);
        place(b, 0.14, whoosh(0.4, 1500, 102), 0.45, 0.7);
        place(b, 0.06, mallet(hz('D4'), 0.7, { decay: 5, seed: 103 }), 0.7, -0.3);
        place(b, 0.2, mallet(hz('A4'), 0.7, { decay: 5, seed: 104 }), 0.65, 0.3);
      },
      { room: 0.26, db: -8 },
    );
  },
  /** Crystal: glass sparkles falling into place. */
  'app-crystal'() {
    return shot(
      0.95,
      (b) => {
        ['E7', 'B6', 'G6', 'E6'].forEach((n, i) =>
          place(
            b,
            i * 0.055,
            glass(hz(n), 0.6, { decay: 5.5 }),
            0.26 + i * 0.05,
            i % 2 ? 0.5 : -0.5,
          ),
        );
        place(b, 0.22, bell(hz('E5'), 0.7, { ratio: 3, index: 0.6, decay: 5 }), 0.35);
      },
      { room: 0.26, db: -8 },
    );
  },
};

// ---------- welcome animation (docs/occasion-themes.md → Welcome animation) --------------------
// Optional (off by default). The gold dot flies in and lands at 0.85 s, then the ecosystem
// sparkles out of the logo over a warm chord.
const WELCOME = {
  welcome() {
    return shot(
      3.6,
      (b) => {
        place(b, 0, whoosh(0.95, 2200, 41), 0.5, -0.5);
        ['D5', 'G5', 'A5', 'D6'].forEach((n, i) =>
          place(
            b,
            0.12 + i * 0.16,
            glass(hz(n), 0.9, { decay: 4 }),
            0.22 + i * 0.04,
            -0.5 + i * 0.3,
          ),
        );
        place(b, 0.85, bell(hz('G5'), 2.2, { ratio: 1.4, index: 1.2, decay: 2.2 }), 0.55);
        place(b, 0.85, mallet(hz('G3'), 1.6, { decay: 3, seed: 21 }), 0.7);
        place(
          b,
          0.7,
          pad([hz('G3'), hz('D4'), hz('B4')], 2.4, { attack: 0.35, release: 1.4 }),
          0.3,
        );
        ['B5', 'D6', 'E6', 'G6', 'A6', 'B6'].forEach((n, i) =>
          place(
            b,
            1.25 + i * 0.1,
            glass(hz(n), 0.8, { decay: 4.5 }),
            0.24 - i * 0.02,
            i % 2 ? 0.55 : -0.55,
          ),
        );
      },
      { room: 0.28, db: -9 },
    );
  },
};

// ---------- write -------------------------------------------------------------------------------

fs.mkdirSync(OUT, { recursive: true });
const encode = process.argv.includes('--encode');
const webDir = path.join(ROOT, 'apps/web/public/sounds');
const mobileDir = path.join(ROOT, 'apps/mobile/assets/sounds');
if (encode) {
  fs.mkdirSync(webDir, { recursive: true });
  fs.mkdirSync(mobileDir, { recursive: true });
}
// --only=tones writes just the notification tones (so call sounds aren't re-encoded).
const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length);
const ALL =
  only === 'tones'
    ? TONES
    : only === 'calls'
      ? SOUNDS
      : only === 'cues'
        ? CUES
        : only === 'switch'
          ? SWITCHES
          : only === 'welcome'
            ? WELCOME
            : { ...SOUNDS, ...CUES, ...TONES, ...SWITCHES, ...WELCOME };
for (const [id, make] of Object.entries(ALL)) {
  const buf = make();
  const file = path.join(OUT, `${id}.wav`);
  wav(file, buf);
  console.log(`${id}: ${(buf[0].length / SR).toFixed(2)} s`);
  if (!encode) continue;
  if (id.startsWith('tone-')) {
    // Web: MP3 for <audio>. Phone: one small WAV, used in the app and as the push sound.
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      file,
      '-codec:a',
      'libmp3lame',
      '-b:a',
      '96k',
      '-map_metadata',
      '-1',
      path.join(webDir, `${id}.mp3`),
    ]);
    // Android resource names allow only a-z, 0-9 and _ (toneSoundFile in contracts).
    wav(path.join(mobileDir, `${id.replace(/-/g, '_')}.wav`), buf, { channels: 1, rate: 22050 });
    continue;
  }
  for (const dir of [webDir, mobileDir])
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      file,
      '-codec:a',
      'libmp3lame',
      '-b:a',
      '128k',
      '-map_metadata',
      '-1',
      path.join(dir, `${id}.mp3`),
    ]);
  if (id === 'signature') {
    // Notification sound for call pushes when the app is closed: phones play this once, so it
    // is the signature phrase twice (under the 30 s iOS limit), mono 22 kHz to keep it small.
    const twice = [new Float32Array(buf[0].length * 2), new Float32Array(buf[1].length * 2)];
    for (const c of [0, 1]) {
      twice[c].set(buf[c]);
      twice[c].set(buf[c], buf[c].length);
    }
    wav(path.join(mobileDir, 'sampconnect_ring.wav'), twice, { channels: 1, rate: 22050 });
  }
}
