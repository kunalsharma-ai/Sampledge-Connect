'use client';
import { soundUrl } from './call-sounds';
import { embedQuiet } from './embed';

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
  // Hidden inside SampForce: the unread count on its icon is the only sign (lib/embed.ts).
  if (embedQuiet()) return true;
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
