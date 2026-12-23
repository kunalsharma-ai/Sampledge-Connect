'use client';
import * as React from 'react';

/**
 * The call this browser tab is in, across both signed-in accounts. Each account has its own
 * CallsProvider, but one person can only be in one call: dialling or answering in either
 * account hangs up the other's call first, and signing out hangs up too.
 */
interface Seat {
  callId: string | null;
  /** `keepDial`: hang up the call, but not the one being dialled or accepted now. */
  leave: (keepDial: boolean) => Promise<void>;
}
const seats = new Map<symbol, Seat>();
const listeners = new Set<() => void>();
let shown: string | null = null;

function publish() {
  const next = [...seats.values()].find((s) => s.callId)?.callId ?? null;
  if (next === shown) return;
  shown = next;
  for (const fn of listeners) fn();
}

/** Registers one account's call. Returns the function that takes it off again. */
export function addCallSeat(key: symbol, leave: Seat['leave']): () => void {
  seats.set(key, { callId: null, leave });
  return () => {
    seats.delete(key);
    publish();
  };
}

export function setCallSeat(key: symbol, callId: string | null) {
  const s = seats.get(key);
  if (!s) return;
  s.callId = callId;
  publish();
}

/** Hangs up whatever call this tab is in (either account); `forNew` is dialling the next one. */
export async function leaveCallsInTab(forNew?: symbol): Promise<void> {
  await Promise.all(
    [...seats]
      .filter(([, s]) => s.callId)
      .map(([key, s]) => s.leave(key === forNew).catch(() => undefined)),
  );
}

/** The call this tab is in, in either account. */
export function useTabCall(): string | null {
  return React.useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => shown,
    () => null,
  );
}
