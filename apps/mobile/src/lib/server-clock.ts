import { useEffect, useReducer } from 'react';
import { clockOffsetMs, countdownTickMs } from '@sampledge/contracts';

/**
 * The server's clock as seen from this phone (docs/network.md → Duration and countdown).
 * Status countdowns use it, so a phone whose clock is wrong still shows the right time left.
 * Learned from each status feed (`serverTime`), allowing half the round trip.
 */
let offset = 0;
let known = false;
const listeners = new Set<() => void>();

export function noteServerTime(serverIso: string, sentAt: number, receivedAt: number): void {
  if (known && receivedAt - sentAt > 5_000) return; // a slow answer says little about the clock
  const next = clockOffsetMs(serverIso, sentAt, receivedAt);
  known = true;
  if (Math.abs(next - offset) < 250) return;
  offset = next;
  for (const l of listeners) l();
}

/** Now, on the server's clock. */
export function serverNow(): number {
  return Date.now() + offset;
}

/** Milliseconds left until `expiresAt`, re-rendering only when the countdown text changes. */
export function useTimeLeft(expiresAt: string | null | undefined): number {
  const end = expiresAt ? Date.parse(expiresAt) : NaN;
  const [, force] = useReducer((n: number) => n + 1, 0);
  const left = Number.isFinite(end) ? end - serverNow() : 0;
  useEffect(() => {
    if (!Number.isFinite(end)) return;
    listeners.add(force);
    const ms = end - serverNow();
    const t = ms > 0 ? setTimeout(force, countdownTickMs(ms)) : null;
    return () => {
      listeners.delete(force);
      if (t) clearTimeout(t);
    };
  });
  return left;
}

/** Re-renders at `at` (server clock), e.g. when the next status ends. */
export function useWakeAt(at: number | null): void {
  const [, force] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    listeners.add(force);
    const t =
      at !== null
        ? setTimeout(force, Math.min(Math.max(at - serverNow() + 50, 50), 2 ** 31 - 1))
        : null;
    return () => {
      listeners.delete(force);
      if (t) clearTimeout(t);
    };
  }, [at]);
}
