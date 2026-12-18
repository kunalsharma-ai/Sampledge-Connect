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
 * phone's own noise suppression for Standard and Strong, and for Strong the C noise reducer runs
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
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const voiceEffectActive = (s: VoiceEffectState) => s.on && !isNormalVoice(s.settings);

/** Sends the current effect to the microphone path and the room. */
function apply() {
  const active = voiceEffectActive(state);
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
  if (!voiceEffectsAvailable() && voiceEffectActive(state))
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

/** Sets my level (saved settings, another device or the call sheet); Strong applies at once. */
export function setCallNoiseLevel(level: NoiseLevel) {
  if (level === noise) return;
  noise = level;
  emit();
  if (room) apply();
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

export function voiceEffectOf(p: { attributes?: Record<string, string> }): string | null {
  return p.attributes?.[CALL_ATTR_VOICE_EFFECT] || null;
}
