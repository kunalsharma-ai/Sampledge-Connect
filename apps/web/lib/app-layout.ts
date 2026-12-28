'use client';
import * as React from 'react';
import type { MyAppLayout } from '@sampledge/contracts';
import { openedFrom } from './workplace';

/**
 * What this tab leaves out because of the app it was opened from (docs/app-layout.md). One value for the page: both
 * mounted accounts read it, the organization's account loads it. Kept for the tab, so a reload never flashes a hidden
 * section. Null: nothing is left out.
 */
const KEY = 'sampconnect.app-layout';
let current: MyAppLayout | null | undefined;
const listeners = new Set<() => void>();

function get(): MyAppLayout | null {
  if (current !== undefined) return current;
  const from = openedFrom();
  current = null;
  try {
    const kept = from && (JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as KeptLayout | null);
    if (kept && kept.from === from) current = kept.layout;
  } catch {
    /* storage blocked: read again from the server */
  }
  return current;
}
type KeptLayout = { from: string; layout: MyAppLayout };

export function setAppLayout(from: string, layout: MyAppLayout) {
  if (JSON.stringify(layout) === JSON.stringify(get())) return;
  current = layout;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ from, layout } satisfies KeptLayout));
  } catch {
    /* storage blocked */
  }
  listeners.forEach((l) => l());
}

export const connectHidden = () => typeof window !== 'undefined' && get()?.connect === false;

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useAppLayout = () => React.useSyncExternalStore(subscribe, get, () => null);
