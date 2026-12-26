'use client';
import { soundUrl } from './call-sounds';

/**
 * Notification tones on the web (public/sounds/tone-*.mp3, synthesised by
 * scripts/make-ringtones.mjs). One notification plays its tone once, however many ways it
 * arrives (socket event, new message, service worker push): callers pass a key.
 */
const played = new Map<string, number>();
const KEEP_MS = 2 * 60_000;

/** Remember a key; false if it was already seen recently. */
export function firstTime(key: string, bucket = 'sound'): boolean {
  const k = `${bucket}|${key}`;
  const now = Date.now();
  for (const [x, at] of played) if (now - at > KEEP_MS) played.delete(x);
  if (played.has(k)) return false;
  played.set(k, now);
  return true;
}

let lastPlayAt = 0;

/**
 * Plays a tone once for `key`. Resolves to true if it played (or was already played for this
 * key), false if the browser refused (no interaction with the page yet) or there's no tone.
 * Tones closer than 600 ms apart are merged, so a burst of activity doesn't chatter.
 */
export async function playTone(key: string, id: string | null, volume: number): Promise<boolean> {
  if (!id || volume <= 0 || typeof window === 'undefined') return false;
  if (!firstTime(key)) return true;
  if (Date.now() - lastPlayAt < 600) return true;
  const a = new Audio(id.includes('/') ? id : soundUrl(id));
  a.volume = Math.max(0.05, Math.min(1, volume / 100));
  try {
    await Promise.race([
      a.play(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 350)),
    ]);
    lastPlayAt = Date.now();
    return true;
  } catch {
    // Let a later arrival (or the system notification) try instead.
    played.delete(`sound|${key}`);
    return false;
  }
}

/**
 * Short interface sounds (the Work | Connect | Business switch). They answer the person's own
 * tap, so unlike notification tones they are never merged or skipped, and never hold a
 * notification tone back. One player for all: a quick second tap replaces the first sound.
 */
const uiPlayers = new Map<string, HTMLAudioElement>();
let uiPlaying: HTMLAudioElement | null = null;

/** Loads a sound ahead of the tap, so it starts together with the animation. */
export function preloadUiSound(id: string): HTMLAudioElement {
  let a = uiPlayers.get(id);
  if (!a) {
    a = new Audio(soundUrl(id));
    a.preload = 'auto';
    uiPlayers.set(id, a);
  }
  return a;
}

export function playUiSound(id: string, volume: number) {
  const a = preloadUiSound(id);
  if (uiPlaying && uiPlaying !== a) uiPlaying.pause();
  uiPlaying = a;
  a.volume = Math.max(0.05, Math.min(1, volume / 100));
  a.currentTime = 0;
  // Sound is a bonus: a browser that refuses it still switches.
  void a.play().catch(() => undefined);
}

export function stopUiSound() {
  uiPlaying?.pause();
}
