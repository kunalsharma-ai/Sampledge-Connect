'use client';
import * as React from 'react';
import {
  HttpSocketTransport,
  type RealtimeHandlers,
  type NotificationEvent,
} from '@sampledge/offline';
import {
  notificationCategoryOf,
  stripFormatting,
  type CallRingingEvent,
  type Conversation,
  type Message,
  type NotificationCategory,
  type NotificationPage,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth, type Space } from './auth';
import { API_URL, toApiUrl } from './config';

/**
 * Notifications from your OTHER account (docs/notifications.md → "Both accounts at once").
 *
 * Someone with a work account and a SampConnect Network account sees one of them at a time.
 * The app's own connection only belongs to the one on screen, so without this a message, a
 * like or a call in the other one never showed until you switched. While you are signed in to
 * both, a second, light connection listens to the other account: its notifications, new
 * direct and group messages and calls become banners (with sound) here, and its unread count
 * shows on the bell and the account switcher. Opening one switches accounts.
 */
export interface OtherSpaceAlert {
  /** Keys for "seen once" (the same ids a web push for it carries, so they never double up). */
  keys: string[];
  category: NotificationCategory;
  title: string;
  body: string;
  avatar: string | null;
  /** Where it leads; always carries the other account's `space`. */
  target: Record<string, unknown>;
  /** A call that is ringing now (rings and offers Answer). */
  ringing?: { media: 'audio' | 'video'; group: boolean; kind: 'business' | 'personal' };
  actorId?: string;
}

interface Snapshot {
  space: Space | null;
  unread: number;
}

let snapshot: Snapshot = { space: null, unread: 0 };
const watchers = new Set<() => void>();
const alertListeners = new Set<(a: OtherSpaceAlert) => void>();

function setSnapshot(next: Snapshot) {
  if (next.space === snapshot.space && next.unread === snapshot.unread) return;
  snapshot = next;
  for (const w of watchers) w();
}

/** The other account and its unread count (0 and null when you only have one account). */
export function useOtherSpace(): Snapshot {
  return React.useSyncExternalStore(
    (fn) => {
      watchers.add(fn);
      return () => watchers.delete(fn);
    },
    () => snapshot,
    () => snapshot,
  );
}

/** Alerts from the other account as they happen. */
export function onOtherSpaceAlert(fn: (a: OtherSpaceAlert) => void): () => void {
  alertListeners.add(fn);
  return () => alertListeners.delete(fn);
}

const emit = (a: OtherSpaceAlert) => {
  for (const l of alertListeners) l(a);
};

const preview = (m: Message): string => {
  const text = stripFormatting(m.content.text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text) return text.length > 140 ? `${text.slice(0, 139)}…` : text;
  const n = m.attachments?.length ?? 0;
  return n ? (n > 1 ? `📎 ${n} attachments` : '📎 Attachment') : 'New message';
};

interface Person {
  name: string;
  avatar: string | null;
}

const noop = () => undefined;

/**
 * Keeps the connection to the other account. Mounted once inside the signed-in app; does
 * nothing for people with a single account.
 */
export function OtherSpaceListener({ showPreviews = true }: { showPreviews?: boolean }) {
  const { otherSlot, tokenFor, space, session } = useAuth();
  const otherSpace: Space | null = otherSlot ? (space === 'work' ? 'network' : 'work') : null;
  const tokenRef = React.useRef(tokenFor);
  tokenRef.current = tokenFor;
  const previewsRef = React.useRef(showPreviews);
  previewsRef.current = showPreviews;
  const me = session?.user.userId ?? null;

  React.useEffect(() => {
    if (!otherSlot || !otherSpace) {
      setSnapshot({ space: null, unread: 0 });
      return;
    }
    let disposed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let delay = 2_000;
    const token = () => tokenRef.current(otherSlot);
    const get = async <T,>(path: string) => apiRequest<T>('GET', path, { token: await token() });
    const people = new Map<string, Person>();
    const conversations = new Map<string, Conversation>();
    let myId: string | null = null;
    let notifUnread = 0;
    let liveMessages = 0;
    const publish = () =>
      !disposed && setSnapshot({ space: otherSpace, unread: notifUnread + liveMessages });

    const loadUnread = async () => {
      try {
        const page = await get<NotificationPage>('/v1/notifications?limit=1');
        notifUnread = page.unreadCount;
        publish();
      } catch {
        /* offline: keep the last count */
      }
    };
    const loadContext = async () => {
      try {
        const [meRow, users, convs] = await Promise.all([
          get<{ user: { userId: string } }>('/v1/me').catch(() => null),
          get<
            Array<{
              userId: string;
              displayName?: string;
              name?: string;
              avatarUrl?: string | null;
            }>
          >('/v1/users').catch(() => []),
          get<Conversation[]>('/v1/conversations').catch(() => []),
        ]);
        myId = meRow?.user.userId ?? myId;
        for (const u of Array.isArray(users) ? users : [])
          people.set(u.userId, {
            name: u.displayName ?? u.name ?? 'Someone',
            avatar: u.avatarUrl ? toApiUrl(u.avatarUrl) : null,
          });
        for (const c of Array.isArray(convs) ? convs : []) conversations.set(c.conversationId, c);
      } catch {
        /* retried on reconnect */
      }
    };
    const personOf = (id: string): Person => people.get(id) ?? { name: 'Someone', avatar: null };

    const handlers: RealtimeHandlers = {
      onMessage: (m, updated) => {
        if (updated || m.deletedAt || !m.messageId) return;
        if (m.senderId === myId || m.senderId === me) return;
        if (Date.now() - Date.parse(m.createdAt) > 2 * 60_000) return;
        const conv = conversations.get(m.conversationId);
        if (!conv) return void loadContext();
        const kind = conv.kind === 'dm' ? 'dm' : conv.kind === 'group' ? 'group' : null;
        // Channels and muted / mentions-only chats: the mention notification covers it.
        if (!kind || (conv.myNotifyLevel ?? 'all') !== 'all') return;
        const sender = personOf(m.senderId);
        liveMessages += 1;
        publish();
        emit({
          keys: [m.messageId],
          category: kind === 'dm' ? 'messages' : 'groups',
          title: kind === 'dm' ? sender.name : `${sender.name} in ${conv.name ?? 'a group'}`,
          body: previewsRef.current ? preview(m) : 'New message',
          avatar: sender.avatar,
          actorId: m.senderId,
          target: {
            type: 'message',
            conversationId: m.conversationId,
            messageId: m.messageId,
            space: otherSpace,
          },
        });
      },
      onNotification: (e: NotificationEvent) => {
        if (e.type === 'read') {
          notifUnread = e.unreadCount;
          return publish();
        }
        // The unread count follows in its own `read` event.
        if (e.type === 'deleted') return;
        const n = e.notification;
        notifUnread += 1;
        publish();
        const actor = people.get(n.actorId);
        emit({
          keys: [n.notificationId, n.conversationId && n.messageId ? n.messageId : ''],
          category: notificationCategoryOf({ kind: n.kind }),
          title: actor?.name ?? n.actorName ?? 'Someone',
          body: n.preview ?? '',
          avatar: actor?.avatar ?? (n.actorAvatarUrl ? toApiUrl(n.actorAvatarUrl) : null),
          actorId: n.actorId,
          target: {
            type: n.conversationId ? 'message' : 'network',
            kind: n.kind,
            notificationId: n.notificationId,
            conversationId: n.conversationId,
            messageId: n.messageId,
            actorId: n.actorId,
            postId: n.postId ?? undefined,
            statusId: n.statusId ?? undefined,
            space: otherSpace,
          },
        });
      },
      onCall: (e) => {
        if (e.type !== 'ringing') return;
        const r: CallRingingEvent = e.ringing;
        if (r.callerId === myId || Date.parse(r.expiresAt) < Date.now()) return;
        const caller = r.caller
          ? {
              name: r.caller.name,
              avatar: r.caller.avatarUrl ? toApiUrl(r.caller.avatarUrl) : null,
            }
          : personOf(r.callerId);
        emit({
          keys: [r.call.callId],
          category: 'calls',
          title: caller.name,
          body: r.media === 'video' ? 'Incoming video call' : 'Incoming voice call',
          avatar: caller.avatar,
          actorId: r.callerId,
          ringing: r.quiet
            ? undefined
            : {
                media: r.media === 'video' ? 'video' : 'audio',
                group: !!r.group,
                kind: r.kind === 'personal' ? 'personal' : 'business',
              },
          target: {
            type: 'call',
            callId: r.call.callId,
            conversationId: r.conversationId,
            answer: '1',
            space: otherSpace,
          },
        });
      },
      onConversation: (c) => {
        conversations.set(c.conversationId, c);
      },
      onRevoked: (id) => {
        conversations.delete(id);
      },
      onConnectionChange: (connected) => {
        if (disposed) return;
        if (connected) {
          delay = 2_000;
          void loadUnread();
          return;
        }
        clearTimeout(retry);
        retry = setTimeout(() => !disposed && transport.connect(handlers), delay);
        delay = Math.min(delay * 2, 60_000);
      },
      onSessionExpired: () => {
        // The other account's session needs a fresh token: tokenFor refreshes it on the next try.
        clearTimeout(retry);
        retry = setTimeout(() => !disposed && transport.connect(handlers), delay);
        delay = Math.min(delay * 2, 60_000);
      },
      onReceipt: noop,
      onTyping: noop,
      onPresence: noop,
    };
    const transport = new HttpSocketTransport({ baseUrl: API_URL, getAccessToken: token });
    void (async () => {
      await loadContext();
      if (disposed) return;
      await loadUnread();
      transport.connect(handlers);
    })();
    // Counts read elsewhere (another device, or after you switch and back).
    const tick = setInterval(() => void loadUnread(), 60_000);
    return () => {
      disposed = true;
      clearTimeout(retry);
      clearInterval(tick);
      transport.disconnect();
    };
  }, [otherSlot, otherSpace, me]);

  return null;
}

/** "Personal account" / "Work account", for labels on banners and the bell. */
export const spaceLabel = (s: Space) => (s === 'network' ? 'Personal account' : 'Work account');
