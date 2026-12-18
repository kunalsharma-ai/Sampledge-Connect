'use client';
import * as React from 'react';
import {
  LocalAudioTrack,
  RoomEvent,
  Track,
  TrackEvent,
  type AudioProcessorOptions,
  type Room,
  type TrackProcessor,
} from 'livekit-client';
import {
  CALL_ATTR_VOICE_EFFECT,
  DEFAULT_NOISE_LEVEL,
  NOISE_LEVELS,
  NORMAL_VOICE,
  deviceNoiseSuppression,
  isNormalVoice,
  needsNoiseReducer,
  type NoiseLevel,
  voiceDsp,
  type VoiceDsp,
  type VoiceEffectSettings,
} from '@sampledge/contracts';

/**
 * The voice changer on web and desktop: plain Web Audio, on this device only.
 *
 *   microphone ─┬─────────────────────────────── dry ─┐
 *               └─ low cut → pitch → depth → band →   │
 *                  comb → ring modulator → drive ─┬───┤ wet
 *                                     echo ───────┤   │
 *                                     reverb ─────┘   ├─ limiter → what others hear
 *
 * Every node is a built-in Web Audio node except the pitch shifter, an AudioWorklet written for
 * SampConnect (public/voice-effects/pitch-shifter.js). No AI, no library, no server: the
 * changed sound simply replaces the microphone track that LiveKit sends (a LiveKit audio
 * "processor"), so it works the same in voice and video calls, one-to-one and in groups, and
 * the video is never touched.
 *
 * The browser's echo cancellation and noise suppression still run on the microphone before the
 * changer, so no new echo or feedback path is created; the limiter at the end stops any setting
 * from getting loud. Normal voice takes the changer out of the path entirely.
 *
 * Noise cancellation (docs/calls.md → Noise cancellation) shares this path: Off / Standard switch
 * the browser's own noise suppression, and Strong also puts SampConnect's noise reducer
 * (public/voice-effects/noise-reducer.js, an AudioWorklet) first, so the voice is cleaned up
 * before any effect is applied:  microphone → noise reducer → effects above.
 */

const WORKLET_URL = '/voice-effects/pitch-shifter.js';
const WORKLET_NAME = 'sampconnect-pitch-shifter';
const NOISE_WORKLET_URL = '/voice-effects/noise-reducer.js';
const NOISE_WORKLET_NAME = 'sampconnect-noise-reducer';
const GLIDE = 0.03;

let sharedCtx: AudioContext | null = null;
/** One audio context for the changer on this page (created on first use). */
export function voiceContext(): AudioContext {
  if (!sharedCtx || sharedCtx.state === 'closed')
    sharedCtx = new AudioContext({ latencyHint: 'interactive' });
  return sharedCtx;
}

const worklets = new Map<string, WeakMap<BaseAudioContext, Promise<boolean>>>();
function loadWorklet(ctx: BaseAudioContext, url: string): Promise<boolean> {
  let byCtx = worklets.get(url);
  if (!byCtx) worklets.set(url, (byCtx = new WeakMap()));
  let p = byCtx.get(ctx);
  if (!p) {
    p = ctx.audioWorklet
      ? ctx.audioWorklet.addModule(url).then(
          () => true,
          () => false,
        )
      : Promise.resolve(false);
    byCtx.set(ctx, p);
  }
  return p;
}
/** Loads the pitch shifter into a context once. False where AudioWorklet is missing. */
export const loadPitchWorklet = (ctx: BaseAudioContext) => loadWorklet(ctx, WORKLET_URL);
/** Loads the noise reducer ("Strong") into a context once. */
export const loadNoiseWorklet = (ctx: BaseAudioContext) => loadWorklet(ctx, NOISE_WORKLET_URL);

export function voiceChangerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof AudioContext !== 'undefined' &&
    typeof MediaStreamAudioDestinationNode !== 'undefined'
  );
}

/** Soft clipping curve for the distortion amount (0 = straight line). */
export function driveCurve(drive: number, points = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(points);
  const k = drive * 40;
  for (let i = 0; i < points; i++) {
    const x = (i * 2) / (points - 1) - 1;
    curve[i] = k <= 0 ? x : ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

/** A small room: decaying noise, same every time (seeded), so web and preview match. */
export function reverbImpulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.round(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  let seed = 0x2f6b4a1d;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x80000000 - 1;
  };
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = rnd() * Math.pow(1 - i / len, 3) * 0.6;
  }
  return buf;
}

/**
 * The effect chain between an input node and `output`. Changing the setting glides every value
 * (no clicks, no rebuild), so switching effects mid-sentence is seamless.
 */
export class VoiceGraph {
  readonly output: AudioNode;
  readonly inputMeter: AnalyserNode;
  readonly outputMeter: AnalyserNode;
  private nodes: AudioNode[] = [];
  private sources: AudioScheduledSourceNode[] = [];
  private dry: GainNode;
  private wet: GainNode;
  private highpass: BiquadFilterNode;
  private pitch: AudioWorkletNode | null;
  private shelf: BiquadFilterNode;
  private peak: BiquadFilterNode;
  private lowpass: BiquadFilterNode;
  private combDelay: DelayNode;
  private combFb: GainNode;
  private combWet: GainNode;
  private ring: GainNode;
  private ringOsc: OscillatorNode;
  private ringDepth: GainNode;
  private sweep: GainNode;
  private shaper: WaveShaperNode;
  private echoDelay: DelayNode;
  private echoFb: GainNode;
  private echoMix: GainNode;
  private reverb: ConvolverNode;
  private reverbMix: GainNode;
  private reverbSeconds = 0;
  private drive = -1;
  dsp: VoiceDsp = voiceDsp(NORMAL_VOICE);

  constructor(
    private ctx: BaseAudioContext,
    input: AudioNode,
    withPitch: boolean,
  ) {
    const g = (v = 1) => this.keep(new GainNode(ctx, { gain: v }));
    const f = (type: BiquadFilterType, frequency: number) =>
      this.keep(new BiquadFilterNode(ctx, { type, frequency, Q: 0.707 }));

    this.inputMeter = this.keep(new AnalyserNode(ctx, { fftSize: 512 }));
    this.outputMeter = this.keep(new AnalyserNode(ctx, { fftSize: 512 }));
    input.connect(this.inputMeter);

    const sum = g();
    this.dry = g(1);
    this.wet = g(0);
    input.connect(this.dry).connect(sum);

    this.highpass = f('highpass', 60);
    this.pitch = withPitch
      ? this.keep(
          new AudioWorkletNode(ctx, WORKLET_NAME, {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [1],
            channelCount: 1,
            channelCountMode: 'explicit',
          }),
        )
      : null;
    this.shelf = this.keep(
      new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 200, gain: 0 }),
    );
    this.peak = this.keep(
      new BiquadFilterNode(ctx, { type: 'peaking', frequency: 1500, Q: 1, gain: 0 }),
    );
    this.lowpass = f('lowpass', 16000);

    let chain: AudioNode = input.connect(this.highpass);
    if (this.pitch) chain = chain.connect(this.pitch);
    chain = chain.connect(this.shelf).connect(this.peak).connect(this.lowpass);

    // Short metallic comb (robot, alien).
    const combOut = g();
    this.combDelay = this.keep(new DelayNode(ctx, { maxDelayTime: 0.05, delayTime: 0.006 }));
    this.combFb = g(0);
    this.combWet = g(0);
    chain.connect(combOut);
    chain.connect(this.combDelay);
    this.combDelay.connect(this.combFb).connect(this.combDelay);
    this.combDelay.connect(this.combWet).connect(combOut);

    // Ring modulator: out = x · (1 − m + m · sin(2πft)).
    this.ring = g(1);
    this.ringOsc = this.keep(new OscillatorNode(ctx, { type: 'sine', frequency: 30 }));
    this.ringDepth = g(0);
    this.ringOsc.connect(this.ringDepth).connect(this.ring.gain);
    const lfo = this.keep(new OscillatorNode(ctx, { type: 'sine', frequency: 0.8 }));
    this.sweep = g(0);
    lfo.connect(this.sweep).connect(this.ringOsc.frequency);
    this.sources.push(this.ringOsc, lfo);
    combOut.connect(this.ring);

    this.shaper = this.keep(new WaveShaperNode(ctx, { oversample: '2x' }));
    this.ring.connect(this.shaper);

    const wetSum = g();
    this.shaper.connect(wetSum);

    this.echoDelay = this.keep(new DelayNode(ctx, { maxDelayTime: 1, delayTime: 0.28 }));
    const echoTone = f('lowpass', 3500);
    this.echoFb = g(0);
    this.echoMix = g(0);
    this.shaper.connect(this.echoDelay);
    this.echoDelay.connect(echoTone).connect(this.echoFb).connect(this.echoDelay);
    this.echoDelay.connect(this.echoMix).connect(wetSum);

    this.reverb = this.keep(new ConvolverNode(ctx));
    this.reverbMix = g(0);
    this.shaper.connect(this.reverb).connect(this.reverbMix).connect(wetSum);

    wetSum.connect(this.wet).connect(sum);

    const limiter = this.keep(
      new DynamicsCompressorNode(ctx, {
        threshold: -4,
        knee: 2,
        ratio: 20,
        attack: 0.002,
        release: 0.12,
      }),
    );
    sum.connect(limiter).connect(this.outputMeter);
    this.output = limiter;
    for (const s of this.sources) s.start();
  }

  private keep<T extends AudioNode>(n: T): T {
    this.nodes.push(n);
    return n;
  }

  private to(p: AudioParam, v: number, glide = GLIDE) {
    const t = this.ctx.currentTime;
    p.cancelScheduledValues(t);
    p.setTargetAtTime(v, t, glide / 3);
  }

  /** Applies a setting. `instant` skips the glide (the ON/OFF switch). */
  set(settings: VoiceEffectSettings, instant = false) {
    const d = voiceDsp(settings);
    this.dsp = d;
    const glide = instant ? 0.006 : GLIDE;
    this.to(this.wet.gain, d.wet, glide);
    this.to(this.dry.gain, 1 - d.wet, glide);
    if (this.pitch) this.pitch.parameters.get('ratio')!.value = d.pitchRatio;
    this.to(this.highpass.frequency, d.highpassHz);
    this.to(this.shelf.gain, d.lowShelfDb);
    this.to(this.peak.frequency, d.peakHz || 1500);
    this.to(this.peak.gain, d.peakDb);
    this.to(this.lowpass.frequency, d.lowpassHz);
    this.to(this.combDelay.delayTime, d.combDelay || 0.006);
    this.to(this.combFb.gain, d.combFeedback);
    this.to(this.combWet.gain, d.combFeedback ? 0.7 : 0);
    this.to(this.ringOsc.frequency, d.ringHz);
    this.to(this.sweep.gain, d.ringSweepHz);
    this.to(this.ringDepth.gain, d.ringMix);
    this.to(this.ring.gain, 1 - d.ringMix);
    if (Math.abs(d.drive - this.drive) > 0.005) {
      this.drive = d.drive;
      this.shaper.curve = d.drive > 0 ? driveCurve(d.drive) : null;
    }
    this.to(this.echoDelay.delayTime, d.echoDelay, 0.08);
    this.to(this.echoFb.gain, d.echoFeedback);
    this.to(this.echoMix.gain, d.echoMix);
    if (d.reverbMix > 0 && d.reverbSeconds !== this.reverbSeconds) {
      this.reverbSeconds = d.reverbSeconds;
      this.reverb.buffer = reverbImpulse(this.ctx, d.reverbSeconds);
    }
    this.to(this.reverbMix.gain, d.reverbMix);
  }

  dispose() {
    for (const s of this.sources)
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    for (const n of this.nodes) n.disconnect();
    this.nodes = [];
  }
}

/** RMS level 0..1 of an analyser (for the level meter). */
export function meterLevel(a: AnalyserNode, buf = new Float32Array(a.fftSize)): number {
  a.getFloatTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i]! * buf[i]!;
  const rms = Math.sqrt(sum / buf.length);
  // Speech sits around 0.02-0.3 RMS; spread that across the meter.
  return Math.min(1, Math.max(0, (20 * Math.log10(rms + 1e-6) + 60) / 54));
}

/**
 * LiveKit audio processor: the microphone goes through a VoiceGraph and the result is what
 * the call sends. LiveKit rebuilds it around a new microphone (device switch) via `restart`.
 */
export class VoiceEffectsProcessor implements TrackProcessor<
  Track.Kind.Audio,
  AudioProcessorOptions
> {
  name = 'sampconnect-voice-effects';
  processedTrack?: MediaStreamTrack;
  graph: VoiceGraph | null = null;
  /** The untouched microphone (for "before" samples and the "you" meter). */
  original: MediaStreamTrack | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private cleaner: AudioWorkletNode | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private local: LocalAudioTrack | null = null;
  private onMute = () => this.syncMute();

  /**
   * @param denoise "Strong" noise cancellation: the noise reducer runs before the effects.
   * @param effects false = noise reducer only (no effect chain, so the level is untouched).
   */
  constructor(
    private settings: VoiceEffectSettings,
    readonly denoise = false,
    readonly effects = true,
  ) {}

  async init(opts: AudioProcessorOptions) {
    const ctx = opts.audioContext;
    const [withPitch, withNoise] = await Promise.all([
      this.effects ? loadPitchWorklet(ctx) : Promise.resolve(false),
      this.denoise ? loadNoiseWorklet(ctx) : Promise.resolve(false),
    ]);
    if (this.denoise && !withNoise) throw new Error('noise reducer unavailable');
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
    this.original = opts.track;
    this.source = new MediaStreamAudioSourceNode(ctx, {
      mediaStream: new MediaStream([opts.track]),
    });
    let input: AudioNode = this.source;
    if (withNoise) {
      this.cleaner = new AudioWorkletNode(ctx, NOISE_WORKLET_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: 'explicit',
      });
      input = this.source.connect(this.cleaner);
    }
    this.dest = new MediaStreamAudioDestinationNode(ctx, { channelCount: 1 });
    if (this.effects) {
      this.graph = new VoiceGraph(ctx, input, withPitch);
      this.graph.set(this.settings, true);
      this.graph.output.connect(this.dest);
    } else {
      input.connect(this.dest);
    }
    this.processedTrack = this.dest.stream.getAudioTracks()[0];
    const local = opts.localTrack instanceof LocalAudioTrack ? opts.localTrack : null;
    if (local !== this.local) {
      this.local?.off(TrackEvent.Muted, this.onMute).off(TrackEvent.Unmuted, this.onMute);
      this.local = local;
      local?.on(TrackEvent.Muted, this.onMute).on(TrackEvent.Unmuted, this.onMute);
    }
    this.syncMute();
  }

  /** Muting silences the changed sound at once too (no echo or reverb tail after "mute"). */
  private syncMute() {
    if (this.processedTrack) this.processedTrack.enabled = !this.local?.isMuted;
  }

  async restart(opts: AudioProcessorOptions) {
    this.teardown();
    await this.init(opts);
  }

  update(settings: VoiceEffectSettings, instant = false) {
    this.settings = settings;
    this.graph?.set(settings, instant);
  }

  private teardown() {
    this.graph?.dispose();
    this.cleaner?.disconnect();
    this.cleaner = null;
    this.source?.disconnect();
    this.dest?.disconnect();
    this.graph = null;
    this.source = null;
    this.dest = null;
  }

  async destroy() {
    this.local?.off(TrackEvent.Muted, this.onMute).off(TrackEvent.Unmuted, this.onMute);
    this.local = null;
    this.teardown();
    this.processedTrack = undefined;
  }
}

// ---------------------------------------------------------------------------------------------
// Per call: which effect is on. Starts as Normal voice in every call.

export interface VoiceEffectState {
  /** Built-in preset id, an own preset id (my-…), or 'custom' for unsaved slider changes. */
  presetId: string;
  /** Shown to me and, as the attribute, to others ("Robot"). */
  label: string;
  settings: VoiceEffectSettings;
  /** The ON/OFF switch: off sends the normal voice but keeps the chosen effect ready. */
  on: boolean;
  /** Set when the changer could not start on this device. */
  error: string | null;
}

export const VOICE_OFF: VoiceEffectState = {
  presetId: 'normal',
  label: 'Normal voice',
  settings: NORMAL_VOICE,
  on: false,
  error: null,
};

// ---------------------------------------------------------------------------------------------
// Noise cancellation: one level per person (saved with the voice settings, cached here so a call
// can start with it at once), applied live to the call in progress.

const NOISE_CACHE_KEY = 'sampconnect.call.noise';
const isNoiseLevel = (v: unknown): v is NoiseLevel =>
  typeof v === 'string' && (NOISE_LEVELS as readonly string[]).includes(v);

let noiseLevel: NoiseLevel | null = null;
let noiseSnapshot: { level: NoiseLevel; error: string | null } | null = null;
let noiseError: string | null = null;
const liveRooms = new Set<Room>();

/** My noise cancellation level right now (Standard until my settings have loaded). */
export function callNoiseLevel(): NoiseLevel {
  if (noiseLevel) return noiseLevel;
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(NOISE_CACHE_KEY) : null;
    noiseLevel = isNoiseLevel(v) ? v : DEFAULT_NOISE_LEVEL;
  } catch {
    noiseLevel = DEFAULT_NOISE_LEVEL;
  }
  return noiseLevel;
}

/** Microphone options for a new call: the browser's noise suppression follows my level. */
export function micProcessingDefaults() {
  return {
    echoCancellation: true,
    noiseSuppression: deviceNoiseSuppression(callNoiseLevel()),
    autoGainControl: true,
  };
}

/**
 * Sets my level (from my saved settings, another device or the in-call panel) and applies it to
 * the call in progress at once: Off ↔ Standard restarts the microphone with the browser's noise
 * suppression switched; Strong adds or removes the noise reducer.
 */
export async function setCallNoiseLevel(level: NoiseLevel): Promise<void> {
  const before = callNoiseLevel();
  noiseLevel = level;
  noiseError = null;
  try {
    localStorage.setItem(NOISE_CACHE_KEY, level);
  } catch {
    /* private mode: kept for this page only */
  }
  emit();
  if (before === level) return;
  for (const room of liveRooms) {
    const track = micTrack(room);
    if (track && deviceNoiseSuppression(before) !== deviceNoiseSuppression(level)) {
      const c = track.constraints;
      await track
        .restartTrack({
          ...(c.deviceId ? { deviceId: c.deviceId } : {}),
          ...micProcessingDefaults(),
        })
        .catch(() => undefined);
    }
    await apply(room, true);
  }
}

export function useCallNoise(): { level: NoiseLevel; error: string | null } {
  return React.useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => {
      const level = callNoiseLevel();
      if (!noiseSnapshot || noiseSnapshot.level !== level || noiseSnapshot.error !== noiseError)
        noiseSnapshot = { level, error: noiseError };
      return noiseSnapshot;
    },
    () => ({ level: DEFAULT_NOISE_LEVEL, error: null }),
  );
}

const states = new WeakMap<Room, VoiceEffectState>();
const listeners = new Set<() => void>();
const running = new WeakMap<Room, { busy: boolean; again: boolean; last: Promise<void> }>();

export function voiceEffectState(room: Room | null): VoiceEffectState {
  return (room && states.get(room)) || VOICE_OFF;
}

/** True when others hear a changed voice. */
export function voiceEffectActive(s: VoiceEffectState): boolean {
  return s.on && !isNormalVoice(s.settings);
}

function emit() {
  for (const l of listeners) l();
}

export function useVoiceEffect(room: Room | null): VoiceEffectState {
  return React.useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => voiceEffectState(room),
    () => VOICE_OFF,
  );
}

function micTrack(room: Room): LocalAudioTrack | null {
  const t = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
  return t instanceof LocalAudioTrack ? t : null;
}

/** The processor on my microphone right now, if the changer is in the path. */
export function voiceProcessor(room: Room | null): VoiceEffectsProcessor | null {
  const p = room ? micTrack(room)?.getProcessor() : null;
  return p instanceof VoiceEffectsProcessor ? p : null;
}

/** The untouched microphone track (for the "you" meter and "before" samples). */
export function originalMic(room: Room | null): MediaStreamTrack | null {
  if (!room) return null;
  return voiceProcessor(room)?.original ?? micTrack(room)?.mediaStreamTrack ?? null;
}

/** Changes what the call should send; the microphone follows at once. */
export function setVoiceEffect(room: Room, patch: Partial<VoiceEffectState>): Promise<void> {
  const next = { ...voiceEffectState(room), ...patch, error: null };
  states.set(room, next);
  emit();
  return apply(room, patch.on === false || patch.on === true);
}

/**
 * Puts the wanted effect on the microphone (or takes the changer out). Calls made while one is
 * running fold into one more pass, so dragging a slider never piles up work.
 */
function apply(room: Room, instant: boolean): Promise<void> {
  let r = running.get(room);
  if (!r) running.set(room, (r = { busy: false, again: false, last: Promise.resolve() }));
  // A setting change on a running processor needs no queue: glide now.
  const want = voiceEffectState(room);
  const current = voiceProcessor(room);
  if (current && voiceEffectActive(want)) current.update(want.settings, instant);
  else if (current) current.update(NORMAL_VOICE, true); // OFF is instant, cleanup follows
  if (r.busy) {
    r.again = true;
    return r.last;
  }
  r.busy = true;
  const run = r;
  let denoiseTried = false;
  const job = (async () => {
    try {
      do {
        run.again = false;
        const state = voiceEffectState(room);
        const track = micTrack(room);
        const proc = track?.getProcessor();
        const active = voiceEffectActive(state);
        const denoise = needsNoiseReducer(callNoiseLevel());
        const settings = active ? state.settings : NORMAL_VOICE;
        denoiseTried = denoise;
        if (track) {
          if (!active && !denoise) {
            if (proc instanceof VoiceEffectsProcessor) await track.stopProcessor();
          } else if (
            proc instanceof VoiceEffectsProcessor &&
            proc.denoise === denoise &&
            proc.effects === active
          ) {
            proc.update(settings);
          } else {
            if (!voiceChangerSupported()) throw new Error('unsupported');
            if (proc) await track.stopProcessor();
            await track.setAudioContext(voiceContext());
            await track.setProcessor(new VoiceEffectsProcessor(settings, denoise, active));
          }
        }
        await room.localParticipant
          .setAttributes({ [CALL_ATTR_VOICE_EFFECT]: active ? state.label.slice(0, 40) : '' })
          .catch(() => undefined);
      } while (run.again);
    } catch {
      const s = voiceEffectState(room);
      if (denoiseTried) {
        // Strong couldn't start: fall back to Standard for this call (the setting is kept).
        noiseLevel = 'standard';
        noiseError =
          'Strong noise cancellation couldn’t start on this device. Standard is on for this call.';
      }
      if (s.on)
        states.set(room, {
          ...s,
          on: false,
          error:
            'The voice changer couldn’t start on this device. Your normal voice is being sent.',
        });
      emit();
      await micTrack(room)
        ?.stopProcessor()
        .catch(() => undefined);
    } finally {
      run.busy = false;
    }
  })();
  run.last = job;
  return job;
}

/**
 * Keeps the effect (and Strong noise cancellation) on my microphone for the whole call: puts it back when the microphone is
 * published again (rejoin after a network drop). Mount once per call screen.
 */
export function useVoiceEffectsInCall(room: Room | null) {
  React.useEffect(() => {
    if (!room) return;
    liveRooms.add(room);
    const needed = () =>
      voiceEffectActive(voiceEffectState(room)) || needsNoiseReducer(callNoiseLevel());
    const again = (pub: { source?: Track.Source }) => {
      if (pub.source === Track.Source.Microphone && needed()) void apply(room, true);
    };
    room.on(RoomEvent.LocalTrackPublished, again);
    // Strong noise cancellation from the first word (the microphone may already be on).
    if (micTrack(room) && needed()) void apply(room, true);
    return () => {
      liveRooms.delete(room);
      room.off(RoomEvent.LocalTrackPublished, again);
    };
  }, [room]);
}

/** The label another person's tile shows while their voice is changed (or null). */
export function voiceEffectOf(p: { attributes?: Record<string, string> }): string | null {
  return p.attributes?.[CALL_ATTR_VOICE_EFFECT] || null;
}
