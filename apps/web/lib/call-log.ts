'use client';
import * as React from 'react';
import type {
  CallEvent,
  CallLogEntry,
  CallLogFilter,
  CallLogPage,
  CallLogSummary,
  CallTimeline,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/** The first page of "All", kept on this device so Calls opens offline. */
const CACHE_KEY = 'callLog.all';

function useCallLogApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      list: (filter: CallLogFilter, before?: string, conversationId?: string) => {
        const q = new URLSearchParams({ filter });
        if (before) q.set('before', before);
        if (conversationId) q.set('conversationId', conversationId);
        return req<CallLogPage>('GET', `/v1/calls/history?${q}`);
      },
      summary: () => req<CallLogSummary>('GET', '/v1/calls/history/summary'),
      seen: () => req<CallLogSummary>('POST', '/v1/calls/history/seen'),
      remove: (callIds: string[]) =>
        req<CallLogSummary>('POST', '/v1/calls/history/remove', { callIds }),
      clear: () => req<CallLogSummary>('POST', '/v1/calls/history/clear'),
      timeline: (callId: string) =>
        req<CallTimeline>('GET', `/v1/calls/${encodeURIComponent(callId)}/timeline`),
    };
  }, [getAccessToken]);
}

/**
 * The call history list for one filter. Refetches whenever a call you're in changes, or you
 * open, remove or clear Calls on another device (`calllog:changed`), and after a reconnect.
 */
export function useCallLog(filter: CallLogFilter) {
  const api = useCallLogApi();
  const { db, state } = useEngine();
  const online = state.online;
  const [items, setItems] = React.useState<CallLogEntry[] | null>(null);
  const [next, setNext] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(
    async (more?: string) => {
      try {
        const r = await api.list(filter, more);
        setItems((cur) => (more ? [...(cur ?? []), ...r.items] : r.items));
        setNext(r.nextBefore);
        setError(null);
        if (!more && filter === 'all') void db.meta.put({ key: CACHE_KEY, value: r.items });
      } catch (e) {
        setError((e as Error).message);
        setItems((cur) => cur ?? []);
      }
    },
    [api, db, filter],
  );

  React.useEffect(() => {
    setItems(null);
    let stale = false;
    // Show what this device saw last, then refresh.
    void db.meta.get(CACHE_KEY).then((row) => {
      if (stale || filter !== 'all' || !row) return;
      setItems((cur) => cur ?? (row.value as CallLogEntry[]));
    });
    if (online) void load();
    else setItems((cur) => cur ?? null);
    return () => {
      stale = true;
    };
  }, [db, filter, load, online]);

  useEngineChange(['callLog'], () => void load());

  const remove = async (callIds: string[]) => {
    setItems((cur) => cur?.filter((i) => !callIds.includes(i.callId)) ?? cur);
    await api.remove(callIds);
  };
  const clear = async () => {
    setItems([]);
    setNext(null);
    await api.clear();
  };

  return {
    items,
    next,
    error,
    online,
    loadMore: () => (next ? load(next) : Promise.resolve()),
    reload: () => load(),
    remove,
    clear,
  };
}

/**
 * Missed calls since Calls was last opened on any device (the red badge in the menu).
 * `markSeen` clears it everywhere.
 */
export function useMissedCalls() {
  const api = useCallLogApi();
  const { db, state } = useEngine();
  const online = state.online;
  const [count, setCount] = React.useState(0);

  const refresh = React.useCallback(() => {
    void api
      .summary()
      .then((s) => {
        setCount(s.missedUnseen);
        void db.meta.put({ key: 'callLog.missed', value: s.missedUnseen });
      })
      .catch(() => undefined);
  }, [api, db]);

  React.useEffect(() => {
    void db.meta.get('callLog.missed').then((row) => {
      if (typeof row?.value === 'number') setCount((c) => c || (row.value as number));
    });
  }, [db]);
  React.useEffect(() => {
    if (online) refresh();
  }, [online, refresh]);
  useEngineChange(['callLog'], (e) => {
    if (e.type === 'callLog' && typeof e.missedUnseen === 'number') setCount(e.missedUnseen);
    else refresh();
  });

  const markSeen = React.useCallback(() => {
    setCount(0);
    void api.seen().catch(() => undefined);
  }, [api]);

  return { count, markSeen };
}

/**
 * The call history of your other account (docs/unified-app.md): Calls shows both in one list.
 * Empty when only one account is loaded. Refreshed every minute and when Calls opens.
 */
export function useOtherCallLog(filter: CallLogFilter): CallLogEntry[] {
  const { tokenFor, otherSlot } = useAuth();
  const [items, setItems] = React.useState<CallLogEntry[]>([]);
  React.useEffect(() => {
    if (!otherSlot) return setItems([]);
    let gone = false;
    const load = async () => {
      try {
        const r = await apiRequest<CallLogPage>(
          'GET',
          `/v1/calls/history?${new URLSearchParams({ filter })}`,
          { token: await tokenFor(otherSlot) },
        );
        if (!gone) setItems(r.items);
      } catch {
        /* offline: keep what we have */
      }
    };
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => {
      gone = true;
      clearInterval(t);
    };
  }, [filter, otherSlot, tokenFor]);
  return items;
}

/**
 * A call's activity history (call details): who joined, dropped off, came back and left,
 * screen shares, recording and transcript steps. Refetches as the call changes.
 */
export function useCallTimeline(callId: string | null) {
  const api = useCallLogApi();
  const [events, setEvents] = React.useState<CallEvent[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    if (!callId) return;
    try {
      const t = await api.timeline(callId);
      setEvents(t.events);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, callId]);
  React.useEffect(() => {
    setEvents(null);
    void load();
  }, [load]);
  useEngineChange(['callLog', 'callRecord', 'reconnected'], () => void load());
  return { events, error, reload: load };
}
