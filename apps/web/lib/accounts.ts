'use client';
import * as React from 'react';
import type { Conversation, Notification, NotificationPrefs } from '@sampledge/contracts';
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
  /** Its notification settings (mute, volume), for sounds that belong to the whole app. */
  notificationPrefs: NotificationPrefs | null;
  /** On a call in this account. */
  inCall: boolean;
  /**
   * Network only: people from your own organization, by network user id → their work user id.
   * Their chats count as internal.
   */
  colleagues: Map<string, string>;
  /** Network only: colleagues you are connected with (work user ids): Social mode is open. */
  connected: Set<string>;
  /** Calls the API as this account. */
  call: <T>(method: string, path: string, body?: unknown) => Promise<T>;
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
  if (a instanceof Set && b instanceof Set) return a.size === 0 && b.size === 0;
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
      notificationPrefs: null,
      inCall: false,
      colleagues: new Map(),
      connected: new Set(),
      call: () => Promise.reject(new Error('This account isn’t loaded')),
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

/**
 * Sends `target` to the account that owns it; that account opens it when it comes on screen.
 * The newest choice replaces any earlier one, and a choice left unopened expires, so a chat
 * picked a while ago can never open later on its own (docs/unified-app.md → Switching chats).
 */
export const PENDING_OPEN_KEY = 'sampconnect.pendingOpen';
/** Fired with `{ space, target }` as soon as something is queued, so the account can get ready. */
export const PENDING_OPEN_EVENT = 'sampconnect:pending-open';
export const PENDING_OPEN_TTL_MS = 15_000;
interface PendingOpen {
  space: Space;
  target: Record<string, unknown>;
  at: number;
}
export function queueOpen(space: Space, target: Record<string, unknown>) {
  try {
    sessionStorage.setItem(PENDING_OPEN_KEY, JSON.stringify({ space, target, at: Date.now() }));
  } catch {
    /* storage blocked: the account still comes on screen */
  }
  window.dispatchEvent(new CustomEvent(PENDING_OPEN_EVENT, { detail: { space, target } }));
}
function readPendingOpen(): PendingOpen | null {
  try {
    const raw = sessionStorage.getItem(PENDING_OPEN_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<PendingOpen>;
    const fresh = typeof p.at === 'number' && Date.now() - p.at < PENDING_OPEN_TTL_MS;
    if (!fresh || !p.space || !p.target) {
      sessionStorage.removeItem(PENDING_OPEN_KEY);
      return null;
    }
    return p as PendingOpen;
  } catch {
    return null;
  }
}
/** What is waiting to open in `space`, without taking it. */
export function peekPendingOpen(space: Space): Record<string, unknown> | null {
  const p = readPendingOpen();
  return p && p.space === space ? p.target : null;
}
export function takePendingOpen(space: Space): Record<string, unknown> | null {
  const p = readPendingOpen();
  if (!p || p.space !== space) return null;
  clearPendingOpen();
  return p.target;
}
/** Something is queued for this account and it has not opened it yet. */
export const hasPendingOpen = (space: Space) => readPendingOpen()?.space === space;
/** A newer choice in the account on screen: nothing queued earlier may open after it. */
export function clearPendingOpen() {
  try {
    sessionStorage.removeItem(PENDING_OPEN_KEY);
  } catch {
    /* storage blocked */
  }
}
