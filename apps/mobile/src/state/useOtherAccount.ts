import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import {
  apiBaseFor,
  type Conversation,
  type Message,
  type NetworkColleague,
  type Notification,
  type NotificationPage,
  type SyncRequest,
  type SyncResponse,
} from '@sampledge/contracts';
import type { SessionManager, Space } from '../auth/session';
import { messagePreview } from '../db/store';
import { devicePlatform } from './AppProvider';

/**
 * One app, both accounts on the phone (docs/unified-app.md). The phone shows one account's
 * local database at a time; the other one (your organization, or SampConnect Network) is read
 * here from the server with its own session, so Connect, Notifications and Calls list both.
 * Opening one of its chats brings that account on screen (no Work/Network switch to press).
 */
export interface OtherAccount {
  space: Space;
  /** Your user id in that account. */
  me: string;
  conversations: Conversation[];
  /** Each chat's last message, as the chat list shows it. */
  previews: Map<string, string>;
  people: Map<string, { name: string; avatarUrl: string | null; handle?: string | null }>;
  notifications: Notification[];
  unreadNotifications: number;
}

interface Snapshot {
  other: OtherAccount | null;
  /** Network people from your own organization: network user id → work user id. */
  colleagues: Map<string, string>;
  /** Colleagues you are connected with (work user ids): Social mode is open with them. */
  connected: Set<string>;
}

let snapshot: Snapshot = { other: null, colleagues: new Map(), connected: new Set() };
const listeners = new Set<(s: Snapshot) => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let running: Promise<void> | null = null;
let linkChecked = false;
let users = 0;
/** When the last read finished, and how long another screen may use it. */
let readAt = 0;
let readFor = '';
const FRESH_MS = 15_000;

/** The last lines already read, per chat, with the change they were read at. */
let lines = new Map<string, { seq: number; at: string | null; text: string | null }>();
let linesOf = '';
/** A few changes back: the newest one is often a reaction or an edit of an older message. */
const LOOK_BACK = 10;

/**
 * Last message of each chat that changed since the last look, in one request. Reads only: it
 * sends no receipts, so nobody sees "delivered" or "read" because of the chat list.
 */
async function readLines(
  base: string,
  token: string,
  me: string,
  chats: Conversation[],
): Promise<Map<string, string>> {
  if (linesOf !== me) lines = new Map();
  linesOf = me;
  const changed = chats.filter(
    (c) => c.lastChangeSequence > 0 && lines.get(c.conversationId)?.seq !== c.lastChangeSequence,
  );
  // The server takes 500 cursors; a chat without one would send its whole recent history.
  if (changed.length && chats.length <= 500) {
    const fresh = new Set(changed);
    const body: SyncRequest = {
      cursors: chats.map((c) => ({
        conversationId: c.conversationId,
        afterChangeSequence: fresh.has(c)
          ? Math.max(0, c.lastChangeSequence - LOOK_BACK)
          : c.lastChangeSequence,
      })),
      limitPerConversation: LOOK_BACK * 2,
    };
    const r = await fetch(`${apiBaseFor(base)}/v1/sync`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (r.ok) {
      const got = new Map(
        ((await r.json()) as SyncResponse).results.map((x) => [x.conversationId, x.changes]),
      );
      for (const c of changed) {
        const newest = (got.get(c.conversationId) ?? [])
          .filter((m) => !m.hiddenForMe)
          .reduce<Message | null>((a, m) => (a && a.createdAt >= m.createdAt ? a : m), null);
        // Only older messages changed: the line read before still stands, if there is one.
        const was = lines.get(c.conversationId);
        // (The server notes the chat's time just before it writes the message.)
        const text =
          newest && newest.createdAt >= (c.lastMessageAt ?? '')
            ? messagePreview(newest) || null
            : was && was.at === c.lastMessageAt
              ? was.text
              : null;
        lines.set(c.conversationId, { seq: c.lastChangeSequence, at: c.lastMessageAt, text });
      }
    }
  }
  return new Map([...lines].flatMap(([id, l]) => (l.text ? [[id, l.text] as const] : [])));
}

function publish(next: Snapshot) {
  snapshot = next;
  for (const l of listeners) l(snapshot);
}

async function get<T>(base: string, path: string, token: string): Promise<T> {
  const r = await fetch(`${apiBaseFor(base)}${path}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!r.ok) throw new Error(`${path} ${r.status}`);
  return (await r.json()) as T;
}

/** Re-reads the other account (and quietly loads a network identity you already have). */
export function refreshOtherAccount(sessions: SessionManager): Promise<void> {
  if (running) return running;
  running = (async () => {
    const base = sessions.serverUrl;
    if (!base) return publish({ other: null, colleagues: new Map(), connected: new Set() });
    // Already in SampConnect Network (joined on any device): load it here too.
    if (!sessions.otherSpace && !sessions.isPersonal && !linkChecked) {
      linkChecked = true;
      try {
        const t = await sessions.primaryToken();
        const st = t ? await get<{ linked: boolean }>(base, '/v1/network/link', t) : null;
        if (st?.linked)
          await sessions.loadLinkedNetwork(
            { name: Constants.deviceName ?? `${Platform.OS} device`, platform: devicePlatform },
            true,
          );
      } catch {
        linkChecked = false; // offline: try again next time
      }
    }
    const space = sessions.otherSpace;
    const token = space ? await sessions.otherToken() : undefined;
    if (!space || !token) return publish({ ...snapshot, other: null });
    try {
      const [me, conversations, dir, page] = await Promise.all([
        get<{ user: { userId: string } }>(base, '/v1/me', token),
        get<Conversation[]>(base, '/v1/conversations', token),
        get<
          {
            userId: string;
            displayName?: string;
            avatarUrl?: string | null;
            handle?: string | null;
          }[]
        >(base, '/v1/users', token).catch(() => []),
        get<NotificationPage>(base, '/v1/notifications?limit=30', token).catch(() => null),
      ]);
      const chats = conversations.filter((c) => !c.myDeletedAt);
      let { colleagues, connected } = snapshot;
      const net = await sessions.networkToken();
      if (net)
        await get<{ colleagues: NetworkColleague[] }>(base, '/v1/network/colleagues', net)
          .then((r) => {
            colleagues = new Map(r.colleagues.map((c) => [c.userId, c.workUserId]));
            connected = new Set(r.colleagues.filter((c) => c.connected).map((c) => c.workUserId));
          })
          .catch(() => undefined);
      const previews = await readLines(base, token, me.user.userId, chats).catch(
        () => new Map<string, string>(),
      );
      publish({
        colleagues,
        connected,
        other: {
          space,
          me: me.user.userId,
          conversations: chats,
          previews,
          people: new Map(
            dir.map((u) => [
              u.userId,
              {
                name: u.displayName ?? 'Someone',
                avatarUrl: u.avatarUrl ?? null,
                handle: u.handle ?? null,
              },
            ]),
          ),
          notifications: page?.items ?? [],
          unreadNotifications: page?.unreadCount ?? 0,
        },
      });
    } catch {
      /* offline: keep the last copy */
    }
  })().finally(() => {
    running = null;
    readAt = Date.now();
  });
  return running;
}

/** The other account's chats and notifications, refreshed every 30 s and on return to the app. */
export function useOtherAccount(sessions: SessionManager, space: Space): Snapshot {
  const [s, setS] = useState(snapshot);
  useEffect(() => {
    listeners.add(setS);
    users++;
    // Several screens show it: one that opens right after another uses the same copy.
    // Never across an account swap or another person signing in.
    const who = `${sessions.primary?.user.userId ?? ''}|${space}`;
    if (readFor.split('|')[0] !== who.split('|')[0])
      publish({ other: null, colleagues: new Map(), connected: new Set() });
    if (who !== readFor || Date.now() - readAt > FRESH_MS) void refreshOtherAccount(sessions);
    readFor = who;
    if (!timer)
      timer = setInterval(() => {
        // Nothing to keep current while the app is in the background; coming back refreshes.
        if (AppState.currentState !== 'background') void refreshOtherAccount(sessions);
      }, 30_000);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void refreshOtherAccount(sessions);
    });
    const off = sessions.events.on('space', () => void refreshOtherAccount(sessions));
    return () => {
      listeners.delete(setS);
      sub.remove();
      off();
      if (--users === 0 && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, [sessions, space]);
  return s;
}

/** Internal (your organization) or External (outside it), for labels and filters. */
export function originOf(
  space: Space,
  memberIds: readonly string[],
  me: string,
  colleagues: Map<string, string>,
): 'internal' | 'external' {
  if (space === 'work') return 'internal';
  const others = memberIds.filter((id) => id !== me);
  return others.length > 0 && others.every((id) => colleagues.has(id)) ? 'internal' : 'external';
}

/** Marks notifications of your other account read on the server (they show in one list). */
export async function markOtherRead(sessions: SessionManager, ids: string[] | 'all') {
  const token = await sessions.otherToken();
  const base = sessions.serverUrl;
  if (!token || !base || !snapshot.other) return;
  const now = new Date().toISOString();
  publish({
    ...snapshot,
    other: {
      ...snapshot.other,
      notifications: snapshot.other.notifications.map((n) =>
        ids === 'all' || ids.includes(n.notificationId) ? { ...n, readAt: n.readAt ?? now } : n,
      ),
      unreadNotifications: ids === 'all' ? 0 : snapshot.other.unreadNotifications,
    },
  });
  await fetch(`${apiBaseFor(base)}/v1/notifications/read`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(ids === 'all' ? { all: true } : { notificationIds: ids }),
  }).catch(() => undefined);
}

/** Calls the API with one account's session, whichever is on screen. */
async function callWith<T>(
  sessions: SessionManager,
  token: string | undefined,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const base = sessions.serverUrl;
  if (!token || !base) throw new Error('Your other account is signed out');
  const res = await fetch(`${apiBaseFor(base)}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
  });
  const data = (await res.json().catch(() => null)) as
    (T & { error?: { message?: string } }) | null;
  if (!res.ok) throw new Error(data?.error?.message ?? `Something went wrong (HTTP ${res.status})`);
  return data as T;
}

/** Reads as your work account, whichever side is on screen. */
export const workRead = async <T>(sessions: SessionManager, path: string) =>
  callWith<T>(
    sessions,
    await (sessions.space === 'network' ? sessions.otherToken() : sessions.getAccessToken()),
    'GET',
    path,
  );

/** As your work account, from the Network side (docs/app-chats.md). */
export const workCall = async <T>(
  sessions: SessionManager,
  method: string,
  path: string,
  body?: unknown,
) => callWith<T>(sessions, await sessions.otherToken(), method, path, body);

/** As your SampConnect Network identity (Social mode, docs/messaging.md). */
export const networkCall = async <T>(
  sessions: SessionManager,
  method: string,
  path: string,
  body?: unknown,
) => callWith<T>(sessions, await sessions.networkToken(), method, path, body);

/**
 * Delete chat (for me) on a chat of your other account, straight from the one inbox. Only your
 * copy goes; the other people keep theirs. Restore it from that account's Recently Deleted.
 */
export async function deleteOtherChat(sessions: SessionManager, conversationId: string) {
  await callWith(
    sessions,
    await sessions.otherToken(),
    'POST',
    `/v1/conversations/${encodeURIComponent(conversationId)}/delete-for-me`,
  );
  if (!snapshot.other) return;
  publish({
    ...snapshot,
    other: {
      ...snapshot.other,
      conversations: snapshot.other.conversations.filter(
        (c) => c.conversationId !== conversationId,
      ),
    },
  });
}

/** Clear chat (for me) on a chat of your other account; it stays in the list. */
export const clearOtherChat = async (sessions: SessionManager, conversationId: string) =>
  callWith(
    sessions,
    await sessions.otherToken(),
    'POST',
    `/v1/conversations/${encodeURIComponent(conversationId)}/clear`,
  );
