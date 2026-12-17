import {
  studioAnim,
  type StudioAnimPreset,
  type StudioDesign,
  type StudioEase,
  type StudioKeyframe,
  type StudioLayer,
} from '@sampledge/contracts';

/** Everything an animation can change for one unit (block, word or letter) at one moment. */
export interface UnitState {
  o: number;
  x: number;
  y: number;
  s: number;
  sx2: number;
  sy2: number;
  r: number;
  rx: number;
  ry: number;
  sk: number;
  b: number;
  hue: number;
  shift: number;
  glow: number;
  clip: number;
  ul: number;
  shx: number;
  shy: number;
  /** 0..1 how "glitchy" this moment is (fx glitch / flicker / scatter). */
  fx: number;
}

export const REST: Readonly<UnitState> = Object.freeze({
  o: 1,
  x: 0,
  y: 0,
  s: 1,
  sx2: 1,
  sy2: 1,
  r: 0,
  rx: 0,
  ry: 0,
  sk: 0,
  b: 0,
  hue: 0,
  shift: 0,
  glow: 1,
  clip: 1,
  ul: 0,
  shx: 0,
  shy: 0,
  fx: 0,
});

const KEYS = Object.keys(REST).filter((k) => k !== 'fx') as (keyof Omit<UnitState, 'fx'>)[];

// ─── easing ─────────────────────────────────────────────────────────────────

export function ease(kind: StudioEase, p: number): number {
  const t = Math.min(1, Math.max(0, p));
  switch (kind) {
    case 'linear':
      return t;
    case 'in':
      return t * t * t;
    case 'out':
      return 1 - (1 - t) ** 3;
    case 'inOut':
      return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    case 'back': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
    }
    case 'elastic':
      return t === 0 || t === 1
        ? t
        : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      let x = t;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
      if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
      return n1 * (x -= 2.625 / d1) * x + 0.984375;
    }
    case 'step':
      return t < 1 ? 0 : 1;
  }
}

/** Value of one property along keyframes at eased progress e (0..1). */
function sampleKey(
  frames: readonly StudioKeyframe[],
  key: keyof StudioKeyframe,
  e: number,
): number {
  const rest = REST[key as keyof UnitState] as number;
  const val = (f: StudioKeyframe) => (f[key] as number | undefined) ?? rest;
  if (frames.length === 0) return rest;
  if (e <= frames[0]!.at) return val(frames[0]!);
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1]!;
    const b = frames[i]!;
    if (e <= b.at) {
      const span = b.at - a.at || 1;
      const k = (e - a.at) / span;
      return val(a) + (val(b) - val(a)) * k;
    }
  }
  return val(frames[frames.length - 1]!);
}

/**
 * Keyframes are sampled at eased progress. The easing of elastic/back/bounce overshoots, which
 * works because we interpolate (and extrapolate within the segment) linearly.
 */
function samplePreset(
  p: StudioAnimPreset,
  progress: number,
  easeKind: StudioEase,
): Partial<UnitState> {
  const e = ease(easeKind, progress);
  const out: Partial<UnitState> = {};
  for (const k of KEYS) {
    if (p.frames.some((f) => f[k] !== undefined)) out[k] = sampleKey(p.frames, k, e);
  }
  return out;
}

/** Stable pseudo-random 0..1 for a unit (glitch, scatter, random order). */
export function rand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function orderIndex(i: number, n: number, dir: StudioLayer['anim']['direction']): number {
  switch (dir) {
    case 'reverse':
      return n - 1 - i;
    case 'center':
      return Math.abs(i - (n - 1) / 2);
    case 'random':
      return Math.floor(rand(i + 1) * n);
    default:
      return i;
  }
}

export interface LayerTiming {
  unit: 'block' | 'word' | 'letter';
  inPreset?: StudioAnimPreset;
  loopPreset?: StudioAnimPreset;
  outPreset?: StudioAnimPreset;
  inStart: number;
  inMs: number;
  inStagger: number;
  /** When the whole entrance has finished (ms). */
  inEnd: number;
  loopMs: number;
  loopStagger: number;
  outStart: number;
  outMs: number;
  outStagger: number;
}

/** Which split a layer animates by: the override, else the most detailed preset's. */
export function layerUnit(layer: StudioLayer): 'block' | 'word' | 'letter' {
  if (layer.kind !== 'text') return 'block';
  if (layer.anim.unit !== 'auto') return layer.anim.unit;
  const units = [layer.anim.in, layer.anim.loop, layer.anim.out]
    .map((id) => studioAnim(id)?.unit)
    .filter(Boolean);
  if (units.includes('letter')) return 'letter';
  if (units.includes('word')) return 'word';
  return 'block';
}

/** Start times and lengths of a layer's three phases for `units` units. */
export function layerTiming(
  layer: StudioLayer,
  design: Pick<StudioDesign, 'duration'>,
  units: number,
): LayerTiming {
  const a = layer.anim;
  const sp = a.speed;
  const inPreset = studioAnim(a.in);
  const loopPreset = studioAnim(a.loop);
  const outPreset = studioAnim(a.out);
  const unit = layerUnit(layer);
  const n = Math.max(1, units);
  const inMs = (a.inMs ?? inPreset?.ms ?? 0) * sp;
  const inStagger = unit === 'block' ? 0 : (a.stagger ?? inPreset?.stagger ?? 40) * sp;
  const inStart = a.delay;
  const inEnd = inPreset ? inStart + inMs + inStagger * (n - 1) : inStart;
  const outMs = (a.outMs ?? outPreset?.ms ?? 0) * sp;
  const outStagger = unit === 'block' ? 0 : (a.stagger ?? outPreset?.stagger ?? 30) * sp;
  const outTotal = outPreset ? outMs + outStagger * (n - 1) : 0;
  const outStart = Math.max(inEnd, design.duration - outTotal - 150);
  return {
    unit,
    inPreset,
    loopPreset,
    outPreset,
    inStart,
    inMs,
    inStagger,
    inEnd,
    loopMs: Math.max(200, (loopPreset?.ms ?? 1000) * sp),
    loopStagger: loopPreset?.stagger ? loopPreset.stagger * sp : 0,
    outStart,
    outMs,
    outStagger,
  };
}

const INTENSITY_KEYS: (keyof UnitState)[] = [
  'x',
  'y',
  'r',
  'rx',
  'ry',
  'sk',
  'b',
  'hue',
  'shx',
  'shy',
];

function applyIntensity(s: Partial<UnitState>, k: number): Partial<UnitState> {
  if (k === 1) return s;
  const o = { ...s };
  for (const key of INTENSITY_KEYS) if (o[key] !== undefined) o[key] = (o[key] as number) * k;
  for (const key of ['s', 'sx2', 'sy2'] as const)
    if (o[key] !== undefined) o[key] = 1 + ((o[key] as number) - 1) * k;
  return o;
}

function combine(into: UnitState, s: Partial<UnitState>) {
  if (s.o !== undefined) into.o *= s.o;
  if (s.s !== undefined) into.s *= s.s;
  if (s.sx2 !== undefined) into.sx2 *= s.sx2;
  if (s.sy2 !== undefined) into.sy2 *= s.sy2;
  if (s.glow !== undefined) into.glow *= s.glow;
  if (s.clip !== undefined) into.clip = Math.min(into.clip, s.clip);
  if (s.ul !== undefined) into.ul = Math.max(into.ul, s.ul);
  for (const k of ['x', 'y', 'r', 'rx', 'ry', 'sk', 'b', 'hue', 'shift', 'shx', 'shy'] as const)
    if (s[k] !== undefined) into[k] += s[k] as number;
}

/**
 * State of unit `i` of `n` at time `t` (ms). With `still`, the resting look after the entrance
 * (used for reduced motion, thumbnails and PNG/JPG exports).
 */
export function unitState(
  layer: StudioLayer,
  timing: LayerTiming,
  i: number,
  n: number,
  t: number,
  still = false,
): UnitState {
  const st: UnitState = { ...REST };
  if (still) return st;
  const a = layer.anim;
  const idx = orderIndex(i, n, a.direction);
  const k = a.intensity;
  // Entrance
  if (timing.inPreset) {
    const start = timing.inStart + timing.inStagger * idx;
    const p = timing.inMs > 0 ? (t - start) / timing.inMs : 1;
    const preset = timing.inPreset;
    if (p < 1) {
      combine(st, applyIntensity(samplePreset(preset, Math.max(0, p), a.ease ?? preset.ease), k));
      if (preset.fx && p > 0) st.fx = Math.max(st.fx, 1 - p);
      if (p <= 0 && preset.frames[0]?.o === undefined) st.o = 0; // not started yet
    }
  }
  // Continuous
  const loopStart = timing.inEnd;
  if (timing.loopPreset && t >= loopStart && t < timing.outStart + timing.outMs) {
    const lp = timing.loopPreset;
    const local = t - loopStart - timing.loopStagger * idx;
    const runs = local / timing.loopMs;
    const done = !a.loopForever && runs >= a.repeat;
    if (local >= 0 && !done) {
      let p = runs - Math.floor(runs);
      if (lp.alternate && Math.floor(runs) % 2 === 1) p = 1 - p;
      combine(st, applyIntensity(samplePreset(lp, p, a.ease ?? lp.ease), k));
      if (lp.fx === 'flicker' || lp.fx === 'glitch')
        st.fx = Math.max(st.fx, rand(Math.floor(t / 90) + i) > 0.85 ? 1 : 0);
    }
  }
  // Exit
  if (timing.outPreset && t >= timing.outStart) {
    const start = timing.outStart + timing.outStagger * idx;
    const p = timing.outMs > 0 ? (t - start) / timing.outMs : 1;
    if (p > 0) {
      const op = timing.outPreset;
      let s = applyIntensity(samplePreset(op, Math.min(1, p), a.ease ?? op.ease), k);
      if (op.fx === 'scatter') {
        const ang = rand(i * 7 + 3) * Math.PI * 2;
        s = {
          ...s,
          x: (s.x ?? 0) + Math.cos(ang) * (s.y ?? 0) * 0.6,
          y: (s.y ?? 0) * (0.5 + rand(i + 11)),
        };
      }
      combine(st, s);
      if (op.fx === 'glitch') st.fx = Math.max(st.fx, Math.min(1, p));
      if (op.fx === 'scatter') st.fx = Math.max(st.fx, Math.min(1, p));
    }
  }
  return st;
}

/** The moment that best shows a design standing still: everything has entered. */
export function settledTime(design: StudioDesign, unitsOf: (l: StudioLayer) => number): number {
  let t = 0;
  for (const l of design.layers) t = Math.max(t, layerTiming(l, design, unitsOf(l)).inEnd);
  return Math.min(t + 50, design.duration - 1);
}
