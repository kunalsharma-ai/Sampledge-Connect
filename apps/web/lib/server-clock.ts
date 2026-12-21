'use client';

import * as React from 'react';
import { clockOffsetMs, countdownTickMs } from '@sampledge/contracts';

/**
 * The server's clock as seen from this device (docs/network.md → Duration and countdown).
 * Status countdowns use it, so a device whose clock is wrong still shows the right time left.
 * Learned from every status feed the server sends (its `serverTime`), with half the round trip
 * allowed for; until then the device clock is used.
 */
let offset = 0;
let known = false;
const listeners = new Set<() => void>();

export function noteServerTime(serverIso: string, sentAt: number, receivedAt: number): void {
  // A slow answer says little about the clock; keep the earlier reading.
  if (known && receivedAt - sentAt > 5_000) return;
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

export function serverOffset(): number {
  return offset;
}

/**
 * Milliseconds left until `expiresAt` (server clock), re-rendering only when the countdown text
 * changes: once a minute, once a second in the last two minutes. No server polling.
 */
export function useTimeLeft(expiresAt: string | null | undefined): number {
  const end = expiresAt ? Date.parse(expiresAt) : NaN;
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  const left = Number.isFinite(end) ? end - serverNow() : 0;
  React.useEffect(() => {
    if (!Number.isFinite(end)) return;
    listeners.add(force);
    const ms = end - serverNow();
    const t = ms > 0 ? window.setTimeout(force, countdownTickMs(ms)) : 0;
    return () => {
      listeners.delete(force);
      if (t) window.clearTimeout(t);
    };
  });
  return left;
}

/** Re-renders at `at` (server clock), e.g. when the next status ends. */
export function useWakeAt(at: number | null): void {
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    listeners.add(force);
    let t = 0;
    if (at !== null) {
      // Timers can't wait longer than ~24.8 days; statuses never last that long anyway.
      const ms = Math.min(Math.max(at - serverNow() + 50, 50), 2 ** 31 - 1);
      t = window.setTimeout(force, ms);
    }
    return () => {
      listeners.delete(force);
      if (t) window.clearTimeout(t);
    };
  }, [at]);
}
