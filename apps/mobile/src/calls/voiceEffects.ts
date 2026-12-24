import {
  CALL_ATTR_VOICE_EFFECT,
  DEFAULT_NOISE_LEVEL,
  NORMAL_VOICE,
  deviceNoiseSuppression,
  isNormalVoice,
  needsNoiseReducer,
  voiceDsp,
  type NoiseLevel,
  type VoiceEffectSettings,
} from '@sampledge/contracts';
import { RoomEvent, Track, type LocalTrackPublication, type Room } from 'livekit-client';
import { useEffect, useSyncExternalStore } from 'react';
import { setNativeVoiceEffect, voiceEffectsAvailable } from '../../modules/voice-effects';

/**
 * The voice changer on the phone. The effect itself runs natively inside the call's microphone
 * path (modules/voice-effects: C on both phones, no AI, nothing recorded); this file keeps which
 * effect is on for the current call, tells everyone in the call (attribute `voicefx`) and turns
 * the effect off when the call ends. Every call starts with the normal voice.
 *
 * Noise cancellation (my saved level, docs/calls.md → Noise cancellation) travels with it: the
 * phone's own noise suppression for Standard and High, and for High the C noise reducer runs
 * first in the same native path (`denoise`), before any effect.
 */
export interface VoiceEffectState {
  presetId: string;
  label: string;
  settings: VoiceEffectSettings;
  on: boolean;
  error: string | null;
}

export const VOICE_OFF: VoiceEffectState = {
  presetId: 'normal',
  label: 'Normal voice',
  settings: NORMAL_VOICE,
  on: false,
  error: null,
};

let state: VoiceEffectState = VOICE_OFF;
let noise: NoiseLevel = DEFAULT_NOISE_LEVEL;
let room: Room | null = null;
/** A Jitsi call: the microphone lives in Jitsi's page, which runs the web app's audio engine. */
let page: ((message: object) => void) | null = null;
let held = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const voiceEffectActive = (s: VoiceEffectState) => s.on && !isNormalVoice(s.settings);

/** Whether this call can change voices: a new enough app build, or our own Jitsi page. */
export const voiceChangerReady = (): boolean => page != null || voiceEffectsAvailable();

/** Sends the current effect to the microphone path and the room. */
function apply() {
  const active = voiceEffectActive(state);
  if (page) {
    page({
      sampconnect: 'voice',
      params: active ? voiceDsp(state.settings) : null,
      denoise: needsNoiseReducer(noise),
      hold: held,
    });
    return;
  }
  const sent = setNativeVoiceEffect({
    ...voiceDsp(active ? state.settings : NORMAL_VOICE),
    denoise: needsNoiseReducer(noise) ? 1 : 0,
  });
  if (active && !sent && voiceEffectsAvailable() && room) {
    // The call audio is still starting; LocalTrackPublished (below) sends it again.
  }
  void room?.localParticipant
    .setAttributes({ [CALL_ATTR_VOICE_EFFECT]: active ? state.label.slice(0, 40) : '' })
    .catch(() => undefined);
}

export function setVoiceEffect(patch: Partial<VoiceEffectState>) {
  state = { ...state, ...patch, error: null };
  if (!voiceChangerReady() && voiceEffectActive(state))
    state = {
      ...state,
      on: false,
      error: 'This app build has no voice changer yet. Install the latest version of SampConnect.',
    };
  emit();
  apply();
}

/** My noise cancellation level right now. */
export const callNoiseLevel = (): NoiseLevel => noise;

/** Microphone options for a new call (the phone's own noise suppression follows my level). */
export function micProcessingDefaults() {
  return {
    echoCancellation: true,
    noiseSuppression: deviceNoiseSuppression(noise),
    autoGainControl: true,
  };
}

/** Sets my level (saved settings, another device or the call sheet); High applies at once. */
export function setCallNoiseLevel(level: NoiseLevel) {
  if (level === noise) return;
  noise = level;
  emit();
  if (room || page) apply();
}

export function useCallNoiseLevel(): NoiseLevel {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => noise,
    () => noise,
  );
}

export function useVoiceEffect(): VoiceEffectState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => state,
  );
}

/** Mount once per call screen: puts the effect back after a rejoin, off when the call ends. */
export function useVoiceEffectsInCall(r: Room | null) {
  useEffect(() => {
    if (!r) return;
    room = r;
    state = VOICE_OFF;
    emit();
    apply();
    const again = (pub: LocalTrackPublication) => {
      if (pub.source === Track.Source.Microphone) apply();
    };
    r.on(RoomEvent.LocalTrackPublished, again);
    return () => {
      r.off(RoomEvent.LocalTrackPublished, again);
      if (room === r) room = null;
      state = VOICE_OFF;
      // Call over: nothing runs on the microphone any more (noise reducer included).
      setNativeVoiceEffect({ ...voiceDsp(NORMAL_VOICE), denoise: 0 });
      emit();
    };
  }, [r]);
}

/**
 * The Jitsi page says it can change voices (deploy/jitsi/sampconnect-voice.js): from now on the
 * effect and High noise cancellation go to that page. Returns the clean-up for the end of the call.
 */
export function attachJitsiVoice(send: (message: object) => void): () => void {
  page = send;
  held = false;
  state = VOICE_OFF;
  emit();
  apply();
  return () => {
    if (page !== send) return;
    page = null;
    held = false;
    state = VOICE_OFF;
    emit();
  };
}

/** The page couldn't start the effect: the normal voice is being sent. */
export function jitsiVoiceFailed() {
  if (!page || !state.on) return;
  state = {
    ...state,
    on: false,
    error: 'The voice changer couldn’t start in this call. Your normal voice is being sent.',
  };
  emit();
}

/** Silences my microphone while a preview plays, without showing me as muted. */
export function holdMicrophone(on: boolean) {
  held = on;
  if (page) return apply();
  const mic = room?.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
  if (mic) mic.mediaStreamTrack.enabled = !on && !mic.isMuted;
}

export function voiceEffectOf(p: { attributes?: Record<string, string> }): string | null {
  return p.attributes?.[CALL_ATTR_VOICE_EFFECT] || null;
}
