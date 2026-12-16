'use client';
import * as React from 'react';
import type { Conversation, Notification } from '@sampledge/contracts';
import type { ConnectDb, SyncEngine } from '@sampledge/offline';
import type { Space } from './auth';
import type { DirectoryEntry } from './engine';

/**
 * The accounts loaded in the unified app (docs/unified-app.md), so each one can show what the
 * other has: one inbox, one bell, one set of badges and one menu. Each account's workspace
 * publishes its own entry; screens read the other's. Nothing here is fetched: it mirrors what
 * each account already keeps live.
 */
export interface AccountEntry {
  space: Space;
  /** Your user id in this account. */
  me: string;
  /** The account's local database (live queries work across accounts on this device). */
  db: ConnectDb;
  /** Its sync engine: changes to its chats (archive, pin…) queue there. */
  engine: SyncEngine;
  directory: Map<string, DirectoryEntry>;
  conversations: Conversation[];
  unread: Map<string, number>;
  notifications: Notification[];
  notificationUnread: number;
  missedCalls: number;
  /**
   * Network only: people from your own organization, by network user id → their work user id.
   * Their chats count as internal.
   */
  colleagues: Map<string, string>;
  /** Work only: the menu shown in both accounts (owner-only entries already filtered). */
  menu: string[] | null;
}

const entries = new Map<Space, AccountEntry>();
const watchers = new Set<() => void>();
let version = 0;

/** Same value for publishing: same object, or both empty, or the same menu. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && (a.length === 0 || a.every((x, i) => x === b[i]));
  if (a instanceof Map && b instanceof Map) return a.size === 0 && b.size === 0;
  return false;
}

export function publishAccount(space: Space, patch: Partial<AccountEntry> | null) {
  if (patch === null) {
    if (!entries.has(space)) return;
    entries.delete(space);
  } else {
    const prev = entries.get(space);
    if (!prev && !patch.db) return;
    if (
      prev &&
      (Object.keys(patch) as (keyof AccountEntry)[]).every((k) => same(prev[k], patch[k]))
    )
      return;
    entries.set(space, {
      space,
      me: '',
      directory: new Map(),
      conversations: [],
      unread: new Map(),
      notifications: [],
      notificationUnread: 0,
      missedCalls: 0,
      colleagues: new Map(),
      menu: null,
      ...prev,
      ...patch,
    } as AccountEntry);
  }
  version++;
  for (const w of watchers) w();
}

function subscribe(fn: () => void) {
  watchers.add(fn);
  return () => void watchers.delete(fn);
}

/** An account's entry, or null when it isn't loaded. Re-renders when it changes. */
export function useAccountEntry(space: Space | null): AccountEntry | null {
  React.useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  return space ? (entries.get(space) ?? null) : null;
}

export const otherSpaceOf = (s: Space): Space => (s === 'work' ? 'network' : 'work');

/** Sends `target` to the account that owns it; that account opens it when it comes on screen. */
export const PENDING_OPEN_KEY = 'sampconnect.pendingOpen';
export function queueOpen(space: Space, target: Record<string, unknown>) {
  try {
    sessionStorage.setItem(PENDING_OPEN_KEY, JSON.stringify({ space, target }));
  } catch {
    /* storage blocked: the account still comes on screen */
  }
}
export function takePendingOpen(space: Space): Record<string, unknown> | null {
  try {
    const raw = sessionStorage.getItem(PENDING_OPEN_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as { space?: Space; target?: Record<string, unknown> };
    if (p.space !== space || !p.target) return null;
    sessionStorage.removeItem(PENDING_OPEN_KEY);
    return p.target;
  } catch {
    return null;
  }
}
