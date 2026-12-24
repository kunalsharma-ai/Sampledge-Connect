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
  type VoiceEffectSettings,
} from '@sampledge/contracts';

/**
 * The voice changer on web and desktop, on this device only:
 *
 *   microphone → High noise cancellation (noise-reducer.js) → voice engine (voice-engine.js)
 *              → what others hear
 *
 * Both are AudioWorklets written for SampConnect (public/voice-effects), so all the work happens
 * on the browser's audio thread and never stutters with the page. No AI, no library, no server:
 * the changed sound simply replaces the microphone track that LiveKit sends (a LiveKit audio
 * "processor"), so it works the same in voice and video calls, one-to-one and in groups, and
 * the video is never touched. Jitsi calls run the same two files inside the Jitsi page
 * (deploy/jitsi/sampconnect-voice.js, lib/jitsi-voice.ts).
 *
 * The browser's echo cancellation and noise suppression still run on the microphone first, so
 * no new echo or feedback path is created; the engine ends in a limiter, so no setting gets
 * loud. Normal voice takes the engine out of the path entirely.
 *
 * Noise cancellation (docs/calls.md → Noise cancellation) shares this path: Off / Standard switch
 * the browser's own noise suppression, and High also puts SampConnect's noise reducer first, so
 * the voice is cleaned up before any effect is applied.
 */

const ENGINE_URL = '/voice-effects/voice-engine.js';
const ENGINE_NAME = 'sampconnect-voice-engine';
const NOISE_WORKLET_URL = '/voice-effects/noise-reducer.js';
const NOISE_WORKLET_NAME = 'sampconnect-noise-reducer';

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
/** Loads the voice engine into a context once. False where AudioWorklet is missing. */
export const loadVoiceEngine = (ctx: BaseAudioContext) => loadWorklet(ctx, ENGINE_URL);
/** Loads the noise reducer ("High") into a context once. */
export const loadNoiseWorklet = (ctx: BaseAudioContext) => loadWorklet(ctx, NOISE_WORKLET_URL);

export function voiceChangerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof AudioContext !== 'undefined' &&
    typeof MediaStreamAudioDestinationNode !== 'undefined'
  );
}

const MONO = {
  numberOfInputs: 1,
  numberOfOutputs: 1,
  outputChannelCount: [1],
  channelCount: 1,
  channelCountMode: 'explicit',
} as const satisfies AudioWorkletNodeOptions;

/**
 * The voice engine between an input node and `output`, with a level meter on each side. Load
 * the worklet first (loadVoiceEngine). The engine glides between settings, so switching voices
 * mid-sentence never clicks.
 */
export class VoiceGraph {
  readonly output: AudioNode;
  readonly inputMeter: AnalyserNode;
  readonly outputMeter: AnalyserNode;
  private node: AudioWorkletNode;

  constructor(
    ctx: BaseAudioContext,
    private input: AudioNode,
    settings: VoiceEffectSettings = NORMAL_VOICE,
  ) {
    this.inputMeter = new AnalyserNode(ctx, { fftSize: 512 });
    this.outputMeter = new AnalyserNode(ctx, { fftSize: 512 });
    this.node = new AudioWorkletNode(ctx, ENGINE_NAME, {
      ...MONO,
      processorOptions: { params: voiceDsp(settings) },
    });
    input.connect(this.inputMeter);
    input.connect(this.node).connect(this.outputMeter);
    this.output = this.node;
  }

  /** Applies a setting. `instant` skips the glide (the ON/OFF switch). */
  set(settings: VoiceEffectSettings, instant = false) {
    this.node.port.postMessage({ params: voiceDsp(settings), instant });
  }

  dispose() {
    for (const n of [this.inputMeter, this.node])
      try {
        this.input.disconnect(n);
      } catch {
        /* the input is already gone */
      }
    this.node.disconnect();
    this.outputMeter.disconnect();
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
   * @param denoise "High" noise cancellation: the noise reducer runs before the effects.
   * @param effects false = noise reducer only (no effect chain, so the level is untouched).
   */
  constructor(
    private settings: VoiceEffectSettings,
    readonly denoise = false,
    readonly effects = true,
  ) {}

  async init(opts: AudioProcessorOptions) {
    const ctx = opts.audioContext;
    const [withEngine, withNoise] = await Promise.all([
      this.effects ? loadVoiceEngine(ctx) : Promise.resolve(false),
      this.denoise ? loadNoiseWorklet(ctx) : Promise.resolve(false),
    ]);
    if (this.denoise && !withNoise) throw new Error('noise reducer unavailable');
    if (this.effects && !withEngine) throw new Error('voice engine unavailable');
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
    this.original = opts.track;
    this.source = new MediaStreamAudioSourceNode(ctx, {
      mediaStream: new MediaStream([opts.track]),
    });
    let input: AudioNode = this.source;
    if (withNoise) {
      this.cleaner = new AudioWorkletNode(ctx, NOISE_WORKLET_NAME, MONO);
      input = this.source.connect(this.cleaner);
    }
    this.dest = new MediaStreamAudioDestinationNode(ctx, { channelCount: 1 });
    if (this.effects) {
      this.graph = new VoiceGraph(ctx, input, this.settings);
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
 * suppression switched; High adds or removes the noise reducer.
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

/**
 * What the Voice effects panel works with: a SampConnect call (useRoomVoice), a Jitsi call
 * (lib/jitsi-voice.ts), or no call at all (trying voices out in Settings).
 */
export interface VoiceControl {
  state: VoiceEffectState;
  set: (patch: Partial<VoiceEffectState>) => void;
  /** The call's room, for the level meters; null when there are none. */
  room: Room | null;
  /** The untouched microphone, for "try it with my voice". Null when it is muted. */
  openMic: () => Promise<{ track: MediaStreamTrack; close: () => void } | null>;
  /** Pauses what the call hears from me while a preview plays; the result undoes it. */
  holdMic: () => Promise<() => void>;
}

export function useRoomVoice(room: Room): VoiceControl {
  const state = useVoiceEffect(room);
  return React.useMemo(
    () => ({
      state,
      set: (patch) => void setVoiceEffect(room, patch),
      room,
      openMic: async () => {
        const track = room.localParticipant.isMicrophoneEnabled ? originalMic(room) : null;
        return track ? { track, close: () => undefined } : null;
      },
      holdMic: async () => {
        const me = room.localParticipant;
        if (!me.isMicrophoneEnabled) return () => undefined;
        await me.setMicrophoneEnabled(false).catch(() => undefined);
        return () => void me.setMicrophoneEnabled(true).catch(() => undefined);
      },
    }),
    [room, state],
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
        // High couldn't start: fall back to Standard for this call (the setting is kept).
        noiseLevel = 'standard';
        noiseError =
          'High noise cancellation couldn’t start on this device. Standard is on for this call.';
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
 * Keeps the effect (and High noise cancellation) on my microphone for the whole call: puts it back when the microphone is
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
    // High noise cancellation from the first word (the microphone may already be on).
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
