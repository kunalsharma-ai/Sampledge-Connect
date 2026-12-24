'use client';
import * as React from 'react';
import {
  replacesNotification,
  type ArchiveNotificationsRequest,
  type NotificationTopic,
} from '@sampledge/contracts';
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
          // One per game room, call, meeting or group: the new one replaces the old.
          const n = e.notification;
          const old = prev.items.filter((x) => replacesNotification(n, x));
          const next = {
            ...prev,
            items: [n, ...prev.items.filter((x) => !old.includes(x))],
            unreadCount:
              prev.unreadCount + (n.readAt ? 0 : 1) - old.filter((x) => !x.readAt).length,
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

  /** Changes the list here at once, then tells the server (queued while offline). */
  const change = React.useCallback(
    async (
      path: 'unread' | 'archive',
      body: ArchiveNotificationsRequest,
      label: string,
      edit: (s: Snapshot, ids: Set<string>) => Snapshot,
    ) => {
      if (!body.notificationIds.length) return;
      setSnap((s) => {
        if (!s) return s;
        const next = edit(s, new Set(body.notificationIds));
        void db.meta.put({ key: CACHE_KEY, value: next });
        return next;
      });
      const url = `/v1/notifications/${path}`;
      if (!engine.getState().online) {
        await engine.queueAction({
          key: `notif-read|${path}|${JSON.stringify(body)}`,
          method: 'POST',
          path: url,
          body,
          label,
        });
        return;
      }
      try {
        await apiRequest('POST', url, { token: await getAccessToken(), body });
      } catch {
        void refresh();
      }
    },
    [db, engine, getAccessToken, refresh],
  );

  /** Mark as unread again. */
  const markUnread = React.useCallback(
    (notificationIds: string[]) =>
      change('unread', { notificationIds }, 'Mark notifications unread', (s, ids) => ({
        ...s,
        items: s.items.map((n) => (ids.has(n.notificationId) ? { ...n, readAt: null } : n)),
        unreadCount:
          s.unreadCount + s.items.filter((n) => n.readAt && ids.has(n.notificationId)).length,
      })),
    [change],
  );

  /** Archive (out of the list, kept until deleted), or bring back. */
  const archive = React.useCallback(
    (notificationIds: string[], archived = true) =>
      change(
        'archive',
        { notificationIds, archived },
        archived ? 'Archive notifications' : 'Restore notifications',
        (s, ids) =>
          archived
            ? {
                ...s,
                items: s.items.filter((n) => !ids.has(n.notificationId)),
                unreadCount: Math.max(
                  0,
                  s.unreadCount -
                    s.items.filter((n) => !n.readAt && ids.has(n.notificationId)).length,
                ),
              }
            : s,
      ).then(() => (archived ? undefined : refresh())),
    [change, refresh],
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
    markUnread,
    archive,
    remove,
    loadMore,
    refresh,
  };
}

export type NotificationsApi = ReturnType<typeof useNotifications>;

export interface NotificationQuery {
  view: 'all' | 'unread' | 'read' | 'archived';
  topic: NotificationTopic | null;
}

/**
 * One filtered view of the list, paged from the server, so it finds older ones too. Reloads
 * when the list changes (`version`). `items` is null until loaded, and stays null offline or
 * without a query: filter the cached list then.
 */
export function useNotificationView(query: NotificationQuery | null, version: unknown) {
  const { getAccessToken } = useAuth();
  const { state } = useEngine();
  const key = query && state.online ? `${query.view}|${query.topic ?? ''}` : null;
  const [page, setPage] = React.useState<{
    key: string;
    items: Notification[];
    nextBefore: string | null;
  } | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const shown = React.useRef({ key: '', count: 0 });
  shown.current = page ? { key: page.key, count: page.items.length } : { key: '', count: 0 };

  const load = React.useCallback(
    async (k: string, before: string | null, limit: number) => {
      const [view, topic] = k.split('|');
      const q = new URLSearchParams({ limit: String(limit) });
      if (view === 'unread') q.set('unread', 'true');
      else if (view !== 'all') q.set('view', view!);
      if (topic) q.set('topic', topic);
      if (before) q.set('before', before);
      return apiRequest<NotificationPage>('GET', `/v1/notifications?${q}`, {
        token: await getAccessToken(),
      });
    },
    [getAccessToken],
  );

  const reload = React.useCallback(async () => {
    if (!key) return;
    // As many as are on screen, so a live change never folds "Load older" back up.
    const limit = shown.current.key === key ? Math.min(100, Math.max(50, shown.current.count)) : 50;
    try {
      const p = await load(key, null, limit);
      setPage({ key, items: p.items, nextBefore: p.nextBefore });
    } catch {
      /* offline: the cached list is filtered instead */
    }
  }, [key, load]);

  React.useEffect(() => {
    const t = setTimeout(() => void reload(), 120);
    return () => clearTimeout(t);
  }, [reload, version]);

  const current = page && page.key === key ? page : null;
  const loadMore = async () => {
    if (!key || !current?.nextBefore || loadingMore) return;
    setLoadingMore(true);
    try {
      const p = await load(key, current.nextBefore, 50);
      setPage((s) =>
        s?.key === key ? { key, items: [...s.items, ...p.items], nextBefore: p.nextBefore } : s,
      );
    } catch {
      /* keep what we have */
    } finally {
      setLoadingMore(false);
    }
  };
  return {
    items: current?.items ?? null,
    waiting: !!key && !current,
    hasMore: !!current?.nextBefore,
    loadingMore,
    loadMore,
    reload,
  };
}
