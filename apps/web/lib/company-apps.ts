'use client';
import * as React from 'react';
import type { PartnerCircle, PartnerProduct } from '@sampledge/contracts';

/**
 * Which Samp apps each colleague uses (docs/company-chat.md), as SampConnect's server lists them with the partner
 * circle. Empty while the company uses one app, so nothing changes for it.
 */
type Apps = PartnerCircle['apps'];
const NONE: readonly PartnerProduct[] = [];
let apps: Apps = {};
let me: string | null = null;
const listeners = new Set<() => void>();

export function setCompanyApps(next: Apps | undefined, myId: string | null) {
  apps = next ?? {};
  me = myId;
  for (const fn of listeners) fn();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function useCompanyApps(userId: string | null | undefined): readonly PartnerProduct[] {
  const read = () => (userId ? apps[userId] : undefined) ?? NONE;
  return React.useSyncExternalStore(subscribe, read, () => NONE);
}

/** The app to name when this person writes to me: none when we share an app. */
export function otherAppOf(userId: string | null | undefined): PartnerProduct | null {
  const theirs = userId ? (apps[userId] ?? NONE) : NONE;
  const mine = me ? (apps[me] ?? NONE) : NONE;
  return theirs.length && !theirs.some((a) => mine.includes(a)) ? theirs[0]! : null;
}
