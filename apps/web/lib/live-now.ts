'use client';
import * as React from 'react';
import {
  LIVE_NOW_BEAT_MAX,
  LIVE_NOW_BEAT_MS,
  type LiveGroup,
  type LiveNowBeat,
  type LiveNowCounts,
  type LiveNowMe,
  type LiveNowPage,
  type LiveNowPerson,
  type LiveNowPulse,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useNetwork } from './network';

/**
 * LIVE NOW on the web (docs/live-now.md → Keeping up). Nothing of it is kept on the device: who was
 * online a while ago says nothing about now. An open, visible screen asks every ten seconds what
 * changed; a hidden one asks nothing.
 */
export interface LiveFilters {
  group: LiveGroup;
  q: string;
  country: string;
  language: string;
  interest: string;
  community: string;
}
export const NO_FILTERS: LiveFilters = {
  group: 'all',
  q: '',
  country: '',
  language: '',
  interest: '',
  community: '',
};
export const liveQuery = (f: LiveFilters) =>
  new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();

const PAGE = 24;
/** Shows that somebody left before the card goes. */
const LEAVING_MS = 600;
/** Loaded again quietly up to so many people; whoever scrolled further is told about news instead. */
const QUIET_MAX = 50;

/** Page by page, nobody twice: people move between pages while somebody scrolls. */
export function joined(old: LiveNowPerson[], more: LiveNowPerson[]): LiveNowPerson[] {
  const has = new Set(old.map((p) => p.person.userId));
  return [...old, ...more.filter((p) => !has.has(p.person.userId))];
}

/** What a beat says about the people on the screen: how they are, and who is gone. */
export function afterBeat(
  items: LiveNowPerson[],
  states: LiveNowBeat['states'],
  group: LiveGroup,
): { items: LiveNowPerson[]; gone: string[] } {
  const gone: string[] = [];
  const next = items.map((p) => {
    const s = states[p.person.userId];
    if (s === undefined) return p;
    if (s === null || s.recent !== (group === 'recent')) {
      gone.push(p.person.userId);
      return p;
    }
    return s.status === p.live.status &&
      JSON.stringify(s.activity) === JSON.stringify(p.live.activity)
      ? p
      : { ...p, live: s };
  });
  return { items: next, gone };
}

export function useLiveNow(filters: LiveFilters) {
  const { getAccessToken } = useAuth();
  const net = useNetwork();
  const query = liveQuery(filters);
  const [page, setPage] = React.useState<{
    query: string;
    items: LiveNowPerson[];
    total: number;
    next: string | null;
  } | null>(null);
  const [counts, setCounts] = React.useState<LiveNowCounts | null>(null);
  const [me, setMe] = React.useState<LiveNowMe | null>(null);
  const [options, setOptions] = React.useState<LiveNowPage['options']>(null);
  const [leaving, setLeaving] = React.useState<ReadonlySet<string>>(new Set());
  const [news, setNews] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const run = React.useRef(0);
  const state = React.useRef({ page, counts });
  state.current = { page, counts };

  const get = React.useCallback(
    async <T>(path: string) =>
      apiRequest<T>('GET', `/v1/network/live-now${path}`, { token: await getAccessToken() }),
    [getAccessToken],
  );
  const load = React.useCallback(
    async (limit = PAGE) => {
      const id = ++run.current;
      setBusy(true);
      try {
        const p = await get<LiveNowPage>(`?${query}${query && '&'}limit=${limit}`);
        if (id !== run.current) return;
        setPage({ query, items: p.items, total: p.total ?? p.items.length, next: p.next });
        setCounts(p.counts);
        setMe(p.me);
        setOptions(p.options);
        setLeaving(new Set());
        setNews(false);
        setError(null);
      } catch (e) {
        if (id === run.current) setError((e as Error).message);
      } finally {
        if (id === run.current) setBusy(false);
      }
    },
    [get, query],
  );
  const more = async () => {
    const at = state.current.page;
    if (!at?.next) return;
    const id = run.current;
    setBusy(true);
    try {
      const p = await get<LiveNowPage>(`?${query}${query && '&'}limit=${PAGE}&cursor=${at.next}`);
      if (id !== run.current) return;
      setPage((o) => o && { ...o, items: joined(o.items, p.items), next: p.next });
      setError(null);
    } catch (e) {
      if (id === run.current) setError((e as Error).message);
    } finally {
      if (id === run.current) setBusy(false);
    }
  };
  /** The same people again, as they are now. Somebody far down the list is not moved around. */
  const refresh = React.useCallback(() => {
    const n = state.current.page?.items.length ?? 0;
    if (n > QUIET_MAX) setNews(true);
    else void load(Math.max(PAGE, n));
  }, [load]);

  React.useEffect(() => {
    void load();
  }, [load, net.online]);
  React.useEffect(
    () =>
      net.subscribe(['connections', 'requests', 'blocks', 'profile', 'config'], () => refresh()),
    [net, refresh],
  );

  React.useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const beat = async () => {
      const at = state.current;
      if (document.visibilityState === 'visible' && navigator.onLine && at.page) {
        try {
          const ids = at.page.items.slice(-LIVE_NOW_BEAT_MAX).map((p) => p.person.userId);
          const b = await get<LiveNowBeat>(`/beat?ids=${ids.join(',')}`);
          if (stop) return;
          setMe(b.me);
          setCounts(b.counts);
          setError(null);
          const { items, gone } = afterBeat(at.page.items, b.states, filters.group);
          // Another list was opened in the meantime: this answer is about the old one.
          setPage((o) => (o && o.items === at.page!.items ? { ...o, items } : o));
          const moved = JSON.stringify(b.counts) !== JSON.stringify(at.counts);
          if (gone.length) {
            setLeaving(new Set(gone));
            await new Promise((r) => setTimeout(r, LEAVING_MS));
            if (stop) return;
            const left = new Set(gone);
            setPage((o) =>
              o
                ? {
                    ...o,
                    items: o.items.filter((p) => !left.has(p.person.userId)),
                    total: Math.max(0, o.total - gone.length),
                  }
                : o,
            );
          }
          if (gone.length || moved) refresh();
        } catch {
          // The next beat tries again; the numbers on the screen are at most a moment old.
        }
      }
      // Not all screens at the same second.
      if (!stop)
        timer = setTimeout(() => void beat(), LIVE_NOW_BEAT_MS * (0.9 + Math.random() * 0.2));
    };
    timer = setTimeout(() => void beat(), LIVE_NOW_BEAT_MS);
    const back = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, [get, refresh, filters.group]);

  const fresh = page?.query === query ? page : null;
  return {
    items: fresh?.items ?? null,
    total: fresh?.total ?? null,
    more: fresh?.next ? () => void more() : null,
    counts,
    me,
    options,
    leaving,
    /** People came or went since somebody scrolled far down. */
    news: news ? () => void load() : null,
    error,
    busy,
    online: net.online,
    reload: () => void load(),
  };
}

/** Community Pulse, once a minute while it is on the screen. */
export function useLivePulse(): LiveNowPulse | null {
  const { getAccessToken } = useAuth();
  const [pulse, setPulse] = React.useState<LiveNowPulse | null>(null);
  React.useEffect(() => {
    let stop = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const p = await apiRequest<LiveNowPulse>('GET', '/v1/network/live-now/pulse', {
          token: await getAccessToken(),
        });
        if (!stop) setPulse(p);
      } catch {
        // It stays as it was, or away.
      }
    };
    void ask();
    const t = setInterval(() => void ask(), 60_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [getAccessToken]);
  return pulse;
}
