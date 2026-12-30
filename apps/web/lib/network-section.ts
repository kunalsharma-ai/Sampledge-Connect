'use client';
import * as React from 'react';
import type { NetworkPart } from '@sampledge/contracts';

/**
 * What the Console calls the Network section and whether this person has it. On its own because
 * the menu needs it in a work account too, before the Network itself is loaded.
 */
interface Section {
  enabled: boolean;
  name: string;
  /** Known once the Network has been opened here. */
  parts?: Record<NetworkPart, boolean>;
  /** Rewards & Benefits is open (docs/rewards-benefits.md). */
  benefits?: boolean;
}
const KEY = 'sampconnect.network-section';
const DEFAULT: Section = { enabled: true, name: 'Network' };
let now: Section | null = null;
const listeners = new Set<() => void>();

function read(): Section {
  if (now) return now;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Section | null;
    now = v && typeof v.name === 'string' ? { ...v, enabled: v.enabled !== false } : DEFAULT;
  } catch {
    now = DEFAULT;
  }
  return now;
}

export function setNetworkSection(v: Section | undefined) {
  const old = read();
  if (!v) return;
  const next = { ...old, ...v };
  if (JSON.stringify(old) === JSON.stringify(next)) return;
  now = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(now));
  } catch {
    /* storage blocked: it is asked again next time */
  }
  for (const l of listeners) l();
}

export const useNetworkSection = (): Section =>
  React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => DEFAULT,
  );
