import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { Platform, Vibration } from 'react-native';
import { RING_VIBRATION_PATTERN } from '@sampledge/contracts';

/**
 * SampConnect's own call sounds on the phone (assets/sounds, made by
 * scripts/make-ringtones.mjs). One ringtone plays at a time; it loops until stopped and
 * follows the phone's ringer: in silent mode it doesn't play (it still vibrates if allowed).
 */
/* eslint-disable @typescript-eslint/no-require-imports */
const SOURCES: Record<string, number> = {
  signature: require('../../assets/sounds/signature.mp3'),
  aurora: require('../../assets/sounds/aurora.mp3'),
  pulse: require('../../assets/sounds/pulse.mp3'),
  horizon: require('../../assets/sounds/horizon.mp3'),
  crystal: require('../../assets/sounds/crystal.mp3'),
  ensemble: require('../../assets/sounds/ensemble.mp3'),
  constellation: require('../../assets/sounds/constellation.mp3'),
  boardroom: require('../../assets/sounds/boardroom.mp3'),
  classic: require('../../assets/sounds/classic.mp3'),
  lumen: require('../../assets/sounds/lumen.mp3'),
  'missed-soft': require('../../assets/sounds/missed-soft.mp3'),
  'missed-echo': require('../../assets/sounds/missed-echo.mp3'),
  'missed-droplet': require('../../assets/sounds/missed-droplet.mp3'),
  ringback: require('../../assets/sounds/ringback.mp3'),
  connected: require('../../assets/sounds/connected.mp3'),
  ended: require('../../assets/sounds/ended.mp3'),
  // Notification tones (docs/notifications.md); also the push sounds of the notify-* channels.
  'tone-pop': require('../../assets/sounds/tone_pop.wav'),
  'tone-chirp': require('../../assets/sounds/tone_chirp.wav'),
  'tone-ping': require('../../assets/sounds/tone_ping.wav'),
  'tone-knock': require('../../assets/sounds/tone_knock.wav'),
  'tone-sparkle': require('../../assets/sounds/tone_sparkle.wav'),
  'tone-tap': require('../../assets/sounds/tone_tap.wav'),
  'tone-swoosh': require('../../assets/sounds/tone_swoosh.wav'),
  'tone-chime': require('../../assets/sounds/tone_chime.wav'),
  'tone-bell': require('../../assets/sounds/tone_bell.wav'),
  'tone-fanfare': require('../../assets/sounds/tone_fanfare.wav'),
  'tone-ding': require('../../assets/sounds/tone_ding.wav'),
  'tone-note': require('../../assets/sounds/tone_note.wav'),
};
/* eslint-enable @typescript-eslint/no-require-imports */

let looping: AudioPlayer | null = null;
let loopingId: string | null = null;

/** Starts ringing (looping) with `id`; replaces whatever was ringing. */
export function startLoop(id: string | null, volume: number, vibrate: boolean): void {
  stopLoop();
  if (vibrate && Platform.OS !== 'web') Vibration.vibrate([...RING_VIBRATION_PATTERN], true);
  const src = id ? SOURCES[id] : undefined;
  if (!src) return;
  try {
    const p = createAudioPlayer(src);
    p.loop = true;
    p.volume = Math.max(0, Math.min(1, volume / 100));
    p.play();
    looping = p;
    loopingId = id;
  } catch {
    // No audio output available: the screen and vibration still alert.
  }
}

export function stopLoop(): void {
  if (Platform.OS !== 'web') Vibration.cancel();
  if (looping) {
    try {
      looping.pause();
      looping.remove();
    } catch {
      /* already released */
    }
  }
  looping = null;
  loopingId = null;
}

export const currentLoop = () => loopingId;

/** Plays a sound once (missed call, connected, hung up, or a preview in settings). */
export function playOnce(id: string, volume: number): () => void {
  // A tone you uploaded (Notification studio) is played from its address.
  const src = /^https?:\/\//.test(id) ? { uri: id } : SOURCES[id];
  if (!src) return () => undefined;
  try {
    const p = createAudioPlayer(src);
    p.volume = Math.max(0.05, Math.min(1, volume / 100));
    p.play();
    const t = setTimeout(() => p.remove(), 12_000);
    return () => {
      clearTimeout(t);
      try {
        p.pause();
        p.remove();
      } catch {
        /* released */
      }
    };
  } catch {
    return () => undefined;
  }
}
