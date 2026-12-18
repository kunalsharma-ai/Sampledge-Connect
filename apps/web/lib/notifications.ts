'use client';
import * as React from 'react';
import type {
  DeleteNotificationsRequest,
  DeleteNotificationsResult,
  MarkNotificationsDoneRequest,
  MarkNotificationsReadRequest,
  Notification,
  NotificationPage,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

interface Snapshot {
  items: Notification[];
  unreadCount: number;
  nextBefore: string | null;
}

const CACHE_KEY = 'notifications';

/**
 * The signed-in user's notification inbox. Fetched over REST, kept live by socket events,
 * and cached in this identity's IndexedDB so it still shows while offline. Marking read
 * offline is queued and sent on reconnect.
 */
export function useNotifications() {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const [snap, setSnap] = React.useState<Snapshot | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const online = state.online;

  const save = React.useCallback(
    (s: Snapshot) => {
      setSnap(s);
      void db.meta.put({ key: CACHE_KEY, value: s });
    },
    [db],
  );

  const refresh = React.useCallback(async () => {
    try {
      const page = await apiRequest<NotificationPage>('GET', '/v1/notifications?limit=50', {
        token: await getAccessToken(),
      });
      save(page);
    } catch {
      /* offline: keep the cached snapshot */
    }
  }, [getAccessToken, save]);

  React.useEffect(() => {
    void db.meta.get(CACHE_KEY).then((row) => {
      if (row) setSnap((s) => s ?? (row.value as Snapshot));
    });
  }, [db]);

  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['action'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'action' && e.key.startsWith('notif-read|')))
      void refresh();
  });

  React.useEffect(
    () =>
      engine.onNotification((e) => {
        if (e.type === 'read') {
          void refresh();
          return;
        }
        if (e.type === 'deleted') {
          const gone = e.notificationIds === 'all' ? null : new Set(e.notificationIds);
          setSnap((s) => {
            if (!s) return s;
            const next = {
              ...s,
              items: gone ? s.items.filter((n) => !gone.has(n.notificationId)) : [],
              nextBefore: gone ? s.nextBefore : null,
            };
            void db.meta.put({ key: CACHE_KEY, value: next });
            return next;
          });
          return;
        }
        setSnap((s) => {
          const prev = s ?? { items: [], unreadCount: 0, nextBefore: null };
          if (prev.items.some((n) => n.notificationId === e.notification.notificationId))
            return prev;
          // Games keep one notification per room: the new one replaces the old.
          const n = e.notification;
          const rest = n.kind.startsWith('game_')
            ? prev.items.filter((x) => !(x.messageId === n.messageId && x.kind.startsWith('game_')))
            : prev.items;
          const next = {
            ...prev,
            items: [n, ...rest],
            unreadCount: prev.unreadCount + 1,
          };
          void db.meta.put({ key: CACHE_KEY, value: next });
          return next;
        });
      }),
    [engine, db, refresh],
  );

  const markRead = React.useCallback(
    async (req: MarkNotificationsReadRequest) => {
      const now = new Date().toISOString();
      const hit = (n: Notification) =>
        'all' in req
          ? true
          : 'conversationId' in req
            ? n.conversationId === req.conversationId
            : req.notificationIds.includes(n.notificationId);
      setSnap((s) => {
        if (!s) return s;
        const changed = s.items.filter((n) => !n.readAt && hit(n)).length;
        return {
          ...s,
          items: s.items.map((n) => (!n.readAt && hit(n) ? { ...n, readAt: now } : n)),
          unreadCount: 'all' in req ? 0 : Math.max(0, s.unreadCount - changed),
        };
      });
      if (!engine.getState().online) {
        await engine.queueAction({
          key: `notif-read|${JSON.stringify(req)}`,
          method: 'POST',
          path: '/v1/notifications/read',
          body: req,
          label: 'Mark notifications read',
        });
        return;
      }
      try {
        const r = await apiRequest<{ unreadCount: number }>('POST', '/v1/notifications/read', {
          token: await getAccessToken(),
          body: req,
        });
        setSnap((s) => {
          if (!s) return s;
          const next = { ...s, unreadCount: r.unreadCount };
          void db.meta.put({ key: CACHE_KEY, value: next });
          return next;
        });
      } catch {
        // Not saved on the server (offline): the next refresh restores the true state.
      }
    },
    [db, engine, getAccessToken],
  );

  /**
   * You dealt with these, or dismissed them: they leave Home and the active list here at once
   * (and on your other devices when the server confirms). Queued while offline.
   */
  const markDone = React.useCallback(
    async (notificationIds: string[]) => {
      if (notificationIds.length === 0) return;
      const now = new Date().toISOString();
      const ids = new Set(notificationIds);
      setSnap((s) => {
        if (!s) return s;
        const changed = s.items.filter((n) => ids.has(n.notificationId) && !n.readAt).length;
        const next = {
          ...s,
          items: s.items.map((n) =>
            ids.has(n.notificationId) ? { ...n, doneAt: now, readAt: n.readAt ?? now } : n,
          ),
          unreadCount: Math.max(0, s.unreadCount - changed),
        };
        void db.meta.put({ key: CACHE_KEY, value: next });
        return next;
      });
      const body: MarkNotificationsDoneRequest = { notificationIds: [...ids] };
      if (!engine.getState().online) {
        await engine.queueAction({
          key: `notif-read|done|${notificationIds.join(',')}`,
          method: 'POST',
          path: '/v1/notifications/done',
          body,
          label: 'Clear notifications',
        });
        return;
      }
      try {
        await apiRequest<{ unreadCount: number }>('POST', '/v1/notifications/done', {
          token: await getAccessToken(),
          body,
        });
      } catch {
        // Not saved (offline): the next refresh restores the true state.
      }
    },
    [db, engine, getAccessToken],
  );

  /**
   * Delete some notifications, or all of them (docs/delete-controls.md). Permanent; they
   * leave here at once and your other devices drop them through `notification:deleted`.
   * Queued while offline.
   */
  const remove = React.useCallback(
    async (which: string[] | 'all') => {
      if (which !== 'all' && which.length === 0) return;
      const ids = which === 'all' ? null : new Set(which);
      setSnap((s) => {
        if (!s) return s;
        const items = ids ? s.items.filter((n) => !ids.has(n.notificationId)) : [];
        const unread = ids ? s.items.filter((n) => ids.has(n.notificationId) && !n.readAt) : [];
        const next = {
          ...s,
          items,
          unreadCount: ids ? Math.max(0, s.unreadCount - unread.length) : 0,
          nextBefore: ids ? s.nextBefore : null,
        };
        void db.meta.put({ key: CACHE_KEY, value: next });
        return next;
      });
      const body: DeleteNotificationsRequest = ids ? { notificationIds: [...ids] } : { all: true };
      if (!engine.getState().online) {
        await engine.queueAction({
          key: `notif-read|delete|${ids ? [...ids].join(',') : 'all'}`,
          method: 'POST',
          path: '/v1/notifications/delete',
          body,
          label: 'Delete notifications',
        });
        return;
      }
      for (let i = 0; i < (ids ? Math.ceil(ids.size / 200) : 1); i++) {
        const part: DeleteNotificationsRequest = ids
          ? { notificationIds: [...ids].slice(i * 200, i * 200 + 200) }
          : { all: true };
        await apiRequest<DeleteNotificationsResult>('POST', '/v1/notifications/delete', {
          token: await getAccessToken(),
          body: part,
        });
      }
    },
    [db, engine, getAccessToken],
  );

  const loadMore = React.useCallback(async () => {
    if (!snap?.nextBefore || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await apiRequest<NotificationPage>(
        'GET',
        `/v1/notifications?limit=50&before=${snap.nextBefore}`,
        { token: await getAccessToken() },
      );
      save({
        items: [...snap.items, ...page.items],
        unreadCount: page.unreadCount,
        nextBefore: page.nextBefore,
      });
    } catch {
      /* keep what we have */
    } finally {
      setLoadingMore(false);
    }
  }, [snap, loadingMore, getAccessToken, save]);

  return {
    items: snap?.items ?? null,
    unreadCount: snap?.unreadCount ?? 0,
    hasMore: !!snap?.nextBefore,
    loadingMore,
    online,
    markRead,
    markDone,
    remove,
    loadMore,
    refresh,
  };
}

export type NotificationsApi = ReturnType<typeof useNotifications>;
