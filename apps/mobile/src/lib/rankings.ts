import type {
  RankingBoard,
  RankingCard,
  RankingDaily,
  RankingFollowed,
  RankingGrowth,
  RankingHome,
  RankingLeague,
  RankingPrefs,
  RankingQuery,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '../state/AppProvider';

/** Rankings client (docs/rankings.md), the same calls as on the web. */
export function useRankingsApi() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const call = <T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) =>
      engine.gamesHub<T>(method, `/v1/rankings${path}`, body);
    const query = (q: RankingQuery) =>
      Object.entries(q)
        .filter(([, v]) => v !== undefined && v !== '' && v !== false)
        .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
        .join('&');
    const person = (id: string) => `/people/${encodeURIComponent(id)}`;
    return {
      home: () => call<RankingHome>('GET', ''),
      board: (q: RankingQuery) => call<RankingBoard>('GET', `/board?${query(q)}`),
      card: (q: RankingQuery) => call<RankingCard>('GET', `/card?${query(q)}`),
      league: () => call<RankingLeague>('GET', '/league'),
      daily: () => call<RankingDaily>('GET', '/daily'),
      following: () => call<RankingFollowed>('GET', '/following'),
      setPrefs: (p: Partial<RankingPrefs>) => call<RankingPrefs>('PUT', '/prefs', p),
      growth: (id: string) => call<RankingGrowth>('GET', person(id)),
      follow: (id: string, on: boolean) =>
        call<{ following: boolean }>('PUT', `${person(id)}/follow`, { on }),
      cheer: (id: string) =>
        call<{ cheered: true; cheers: number }>('POST', `${person(id)}/cheer`, {}),
    };
  }, [engine]);
}
export type RankingsApi = ReturnType<typeof useRankingsApi>;

/** One rankings read, asked again when `key` changes and when somebody finishes something. */
export function useRanking<T>(key: string, read: (api: RankingsApi) => Promise<T>) {
  const api = useRankingsApi();
  const { engine } = useWorkspace();
  const [state, setState] = useState<{ key: string; data?: T; error?: string } | null>(null);
  const readRef = useRef(read);
  readRef.current = read;
  const latest = useRef(key);
  latest.current = key;
  const load = useCallback(async () => {
    try {
      const data = await readRef.current(api);
      if (latest.current === key) setState({ key, data });
    } catch (e) {
      if (latest.current === key)
        setState((s) => (s?.key === key && s.data ? s : { key, error: (e as Error).message }));
    }
  }, [api, key]);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const again = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), 1500);
    };
    const off = [engine.events.on('games', again), engine.events.on('streaks', again)];
    return () => {
      if (timer) clearTimeout(timer);
      off.forEach((f) => f());
    };
  }, [engine, load]);
  const mine = state?.key === key ? state : null;
  return { data: mine?.data ?? null, error: mine?.error ?? null, reload: load };
}
