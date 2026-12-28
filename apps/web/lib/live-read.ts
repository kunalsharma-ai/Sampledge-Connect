'use client';
import * as React from 'react';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

type Change = Parameters<Parameters<typeof useEngineChange>[1]>[0];
type Types = Parameters<typeof useEngineChange>[0];

/**
 * A read that shows this device's last copy at once (offline too), then the server's, and reads
 * again when something it follows changes. `when` narrows which changes matter; a burst of them
 * is one read.
 */
export function useLiveRead<T>(path: string | null, live: Types, when?: (e: Change) => boolean) {
  const { getAccessToken } = useAuth();
  const { db } = useEngine();
  const [got, setGot] = React.useState<{ path: string; data: T } | null>(null);
  const [error, setError] = React.useState<Error | null>(null);
  const now = React.useRef(path);
  now.current = path;

  const refresh = React.useCallback(async () => {
    if (!path) return;
    try {
      const data = await apiRequest<T>('GET', path, { token: await getAccessToken() });
      if (now.current !== path) return;
      setGot({ path, data });
      setError(null);
      void db.meta.put({ key: `read:${path}`, value: data });
    } catch (e) {
      if (now.current === path) setError(e as Error);
    }
  }, [path, getAccessToken, db]);

  React.useEffect(() => {
    if (!path) return;
    let on = true;
    setError(null);
    void db.meta.get(`read:${path}`).then((row) => {
      if (on && row?.value)
        setGot((cur) => (cur?.path === path ? cur : { path, data: row.value as T }));
    });
    void refresh();
    return () => {
      on = false;
    };
  }, [path, db, refresh]);

  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEngineChange(live, (e) => {
    if (e.type !== 'reconnected' && when && !when(e)) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void refresh(), 150);
  });

  const data = got && got.path === path ? got.data : null;
  const set = React.useCallback(
    (next: T | ((cur: T) => T)) => {
      if (!path) return;
      setGot((cur) => {
        if (typeof next !== 'function') return { path, data: next };
        return cur?.path === path ? { path, data: (next as (c: T) => T)(cur.data) } : cur;
      });
    },
    [path],
  );
  return { data, error, refresh, set };
}

/** A list with "Show more". A live change reloads the first page and keeps what is after it. */
export function useLiveList<T, P extends { items: T[]; next: string | null }>(
  path: string | null,
  idOf: (item: T) => string,
  live: Types,
  when?: (e: Change) => boolean,
) {
  const { getAccessToken } = useAuth();
  const first = useLiveRead<P>(path, live, when);
  const [more, setMore] = React.useState<{ path: string; items: T[]; next: string | null } | null>(
    null,
  );
  const [loadingMore, setLoadingMore] = React.useState(false);
  const extra = more && more.path === path ? more : null;
  const next = extra ? extra.next : (first.data?.next ?? null);
  const items = React.useMemo(() => {
    if (!first.data) return null;
    const seen = new Set(first.data.items.map(idOf));
    return [...first.data.items, ...(extra?.items ?? []).filter((i) => !seen.has(idOf(i)))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first.data, extra]);
  const loadMore = async () => {
    if (!path || !next || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await apiRequest<P>(
        'GET',
        `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(next)}`,
        { token: await getAccessToken() },
      );
      setMore({ path, items: [...(extra?.items ?? []), ...r.items], next: r.next });
    } catch {
      // The button stays; tapping it tries again.
    } finally {
      setLoadingMore(false);
    }
  };
  /** Swaps one item in place (null takes it out), wherever in the list it is. */
  const put = (id: string, item: T | null) => {
    const swap = (l: T[]) => l.flatMap((x) => (idOf(x) !== id ? [x] : item === null ? [] : [item]));
    first.set((p) => ({ ...p, items: swap(p.items) }));
    setMore((m) => m && { ...m, items: swap(m.items) });
  };
  return { ...first, items, next, loadMore, loadingMore, put };
}
