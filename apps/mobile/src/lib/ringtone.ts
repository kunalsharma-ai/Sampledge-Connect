import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { Platform, Vibration } from 'react-native';
import {
  RING_VIBRATION_PATTERN,
  announcementFor,
  announcementLanguage,
  announcementSoundId,
  type CallOutcome,
  type CallSoundPrefs,
} from '@sampledge/contracts';
import { ANNOUNCEMENT_SOURCES } from './announcementSources';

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
  // Calling sounds (docs/call-status.md).
  'ringback-classic': require('../../assets/sounds/ringback-classic.mp3'),
  'ringback-modern': require('../../assets/sounds/ringback-modern.mp3'),
  'ringback-melody': require('../../assets/sounds/ringback-melody.mp3'),
  'busy-classic': require('../../assets/sounds/busy-classic.mp3'),
  'busy-soft': require('../../assets/sounds/busy-soft.mp3'),
  'waiting-soft': require('../../assets/sounds/waiting-soft.mp3'),
  'waiting-double': require('../../assets/sounds/waiting-double.mp3'),
  'ended-soft': require('../../assets/sounds/ended-soft.mp3'),
  'ended-chime': require('../../assets/sounds/ended-chime.mp3'),
  // Work | Connect | Business switch (docs/navigation.md → "Switch sounds").
  'switch-work': require('../../assets/sounds/switch-work.mp3'),
  'switch-connect': require('../../assets/sounds/switch-connect.mp3'),
  'switch-business': require('../../assets/sounds/switch-business.mp3'),
  // Switching a chat to another app (docs/app-chats.md → Switch sounds).
  'app-home': require('../../assets/sounds/app-home.mp3'),
  'app-bolt': require('../../assets/sounds/app-bolt.mp3'),
  'app-crew': require('../../assets/sounds/app-crew.mp3'),
  'app-gavel': require('../../assets/sounds/app-gavel.mp3'),
  'app-trail': require('../../assets/sounds/app-trail.mp3'),
  'app-glow': require('../../assets/sounds/app-glow.mp3'),
  'app-spring': require('../../assets/sounds/app-spring.mp3'),
  'app-wave': require('../../assets/sounds/app-wave.mp3'),
  'app-crystal': require('../../assets/sounds/app-crystal.mp3'),
  // Welcome animation, only when turned on (docs/occasion-themes.md → Welcome animation).
  welcome: require('../../assets/sounds/welcome.mp3'),
  ...ANNOUNCEMENT_SOURCES,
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

let stopSwitch: (() => void) | null = null;
/** A switch's sound (sections, apps in a chat). One at a time: a quick second tap replaces the first. */
export function playSwitch(sound: { id: string; volume: number } | null): void {
  stopSwitch?.();
  stopSwitch = sound ? playOnce(sound.id, sound.volume) : null;
}

/**
 * The voice announcement for a call that wasn't picked up (docs/call-status.md): the busy
 * tone first for "busy", then the recorded voice in the chosen language, voice and speed.
 * Once per key (the call id); a new call or `stopAnnouncement()` stops it.
 */
let announcing: { stop(): void } | null = null;
const announced = new Set<string>();

export function stopAnnouncement(): void {
  announcing?.stop();
  announcing = null;
}

export function playAnnouncement(opts: {
  key: string | null;
  outcome: CallOutcome;
  prefs: CallSoundPrefs;
  appLanguage: string;
  onDone?: () => void;
}): boolean {
  const { key, outcome, prefs } = opts;
  if (key) {
    if (announced.has(key)) return false;
    announced.add(key);
  }
  stopAnnouncement();
  stopLoop();
  const steps: string[] = [];
  if (outcome === 'busy' && prefs.busyTone !== 'none') steps.push(prefs.busyTone);
  const id = announcementFor(outcome);
  if (id && prefs.announce)
    steps.push(
      announcementSoundId(
        announcementLanguage(prefs.announceLanguage, opts.appLanguage),
        prefs.announceVoice,
        prefs.announceSpeed,
        id,
      ),
    );
  if (!steps.length) return false;
  let stopped = false;
  let player: AudioPlayer | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const release = () => {
    if (timer) clearInterval(timer);
    timer = null;
    try {
      player?.pause();
      player?.remove();
    } catch {
      /* released */
    }
    player = null;
  };
  const run = (i: number) => {
    release();
    if (stopped) return;
    const src = steps[i] ? SOURCES[steps[i]!] : undefined;
    if (i >= steps.length || !src) {
      announcing = null;
      opts.onDone?.();
      return;
    }
    try {
      const p = createAudioPlayer(src);
      p.volume = Math.max(0, Math.min(1, prefs.announceVolume / 100));
      p.play();
      player = p;
      let started = false;
      let ticks = 0;
      // expo-audio reports progress through its status; poll it to move to the next step
      // (and move on anyway if a clip never starts, so nothing hangs).
      timer = setInterval(() => {
        ticks++;
        if (p.playing) started = true;
        else if (started || ticks > 80) run(i + 1);
      }, 250);
    } catch {
      run(i + 1);
    }
  };
  announcing = {
    stop: () => {
      stopped = true;
      release();
    },
  };
  run(0);
  return true;
}
