import { findRoomCode } from '@sampledge/contracts';

/** A link into a room with a code (docs/multiplayer.md): /app?s=games&room=ABC234. */
export const roomLink = (code: string) => `${window.location.origin}/app?s=games&room=${code}`;

/** What stands in a link, as a code; null when it can't be one. */
export const cleanCode = (raw: string | null): string | null =>
  raw === null ? null : findRoomCode(raw);

const KEEP = 'sampconnect.room';
const KEEP_MS = 30 * 60_000;

/** Signed out with such a link: the room waits here until they are in, also in another tab. */
export function keepRoomLink(search = window.location.search) {
  const code = cleanCode(new URLSearchParams(search).get('room'));
  if (!code) return;
  try {
    localStorage.setItem(KEEP, JSON.stringify({ code, at: Date.now() }));
  } catch {
    /* storage blocked */
  }
}
/** The code that waits, if it isn't too old. */
export function keptRoom(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEEP) ?? 'null') as {
      code?: unknown;
      at?: unknown;
    } | null;
    return v && typeof v.code === 'string' && Date.now() - Number(v.at) < KEEP_MS
      ? cleanCode(v.code)
      : null;
  } catch {
    return null;
  }
}
export function dropKeptRoom() {
  try {
    localStorage.removeItem(KEEP);
  } catch {
    /* storage blocked */
  }
}
