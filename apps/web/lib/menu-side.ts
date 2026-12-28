'use client';
import * as React from 'react';
import { connectHidden } from './app-layout';
import { isWorkplace } from './workplace';

/**
 * Work | Social: two groupings of ONE menu (docs/navigation.md → "Work and Social").
 *
 * This is navigation only. Both accounts, the one inbox, the one notification centre, calls and
 * presence keep running whichever side is open, so nothing is missed. Only the side bar (and
 * the phone-size bar) shows a different set of entries.
 *
 * One value for the whole page (both mounted accounts read the same store), remembered per
 * person on this device.
 */
export type MenuSide = 'work' | 'social' | 'business';

const KEY = 'sampconnect.menuSide';
let current: MenuSide = 'work';
let owner: string | null = null;
const listeners = new Set<() => void>();

const keyFor = (person: string | null) => (person ? `${KEY}.${person}` : KEY);

function read(person: string | null): MenuSide | null {
  try {
    const v = localStorage.getItem(keyFor(person)) ?? localStorage.getItem(KEY);
    return v === 'work' || v === 'social' || v === 'business' ? v : null;
  } catch {
    return null;
  }
}

/**
 * No Connect side in SampCrew's workplace view (lib/workplace.ts), nor in a full app opened from an app the Console
 * hid it for (lib/app-layout.ts), whatever the person's own SampConnect remembers.
 */
const allowed = (side: MenuSide): MenuSide =>
  side === 'social' && (isWorkplace() || connectHidden()) ? 'work' : side;

/** The side this person chose last on this device (Work the first time). */
export function rememberedSide(person: string | null): MenuSide {
  return read(person) ?? 'work';
}

/** Load the person's remembered side once, before the first menu is drawn. */
export function initMenuSide(person: string | null, start?: MenuSide | null) {
  if (owner === person && !start) return;
  owner = person;
  const next = allowed(start ?? rememberedSide(person));
  if (next !== current) {
    current = next;
    listeners.forEach((l) => l());
  }
}

export function getMenuSide(): MenuSide {
  return current;
}

export function setMenuSide(side: MenuSide) {
  if (side === current || side !== allowed(side)) return;
  current = side;
  try {
    localStorage.setItem(keyFor(owner), side);
    localStorage.setItem(KEY, side);
  } catch {
    /* storage blocked: still switches for this page */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useMenuSide(): MenuSide {
  return React.useSyncExternalStore(subscribe, getMenuSide, () => 'work');
}
