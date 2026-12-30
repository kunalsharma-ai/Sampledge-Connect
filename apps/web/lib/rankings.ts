'use client';
import * as React from 'react';
import type {
  RankedPerson,
  RankingBoard,
  RankingBoardId,
  RankingCard,
  RankingDaily,
  RankingFollowed,
  RankingGrowth,
  RankingHome,
  RankingLeague,
  RankingPrefs,
  RankingQuery,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

/** Rankings client (docs/rankings.md). */
export function useRankingsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `/v1/rankings${path}`, { token: await getAccessToken(), body });
    const query = (q: RankingQuery) =>
      new URLSearchParams(
        Object.entries(q).flatMap(([k, v]) =>
          v === undefined || v === '' || v === false ? [] : [[k, String(v)]],
        ),
      ).toString();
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
  }, [getAccessToken]);
}
export type RankingsApi = ReturnType<typeof useRankingsApi>;

/**
 * One rankings read, asked again when `key` changes and when somebody finishes something. What is
 * on screen stays there while a new answer for the same key comes in.
 */
export function useRanking<T>(key: string | null, read: (api: RankingsApi) => Promise<T>) {
  const api = useRankingsApi();
  const [state, setState] = React.useState<{ key: string; data?: T; error?: string } | null>(null);
  const readRef = React.useRef(read);
  readRef.current = read;
  const latest = React.useRef(key);
  latest.current = key;
  const load = React.useCallback(async () => {
    if (key === null) return;
    try {
      const data = await readRef.current(api);
      if (latest.current === key) setState({ key, data });
    } catch (e) {
      if (latest.current === key)
        setState((s) => (s?.key === key && s.data ? s : { key, error: (e as Error).message }));
    }
  }, [api, key]);
  React.useEffect(() => void load(), [load]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEngineChange(['games', 'gameRanks', 'streaks', 'learning'], () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 1500);
  });
  const mine = state && state.key === key ? state : null;
  return { data: mine?.data ?? null, error: mine?.error ?? null, reload: load };
}

export type RankingsView = 'boards' | 'league' | 'daily' | 'following';
export interface RankingsTarget {
  view?: RankingsView;
  board?: RankingBoardId;
  game?: string;
  skill?: string;
}
/** How any section opens the Rankings page; null where this person has none. */
export interface RankingsNav {
  open: (t: RankingsTarget) => void;
  profile: (p: RankedPerson) => void;
  /** Today's challenge, as its game's daily round. */
  playDaily: (game: string) => void;
}
export const RankingsNavContext = React.createContext<RankingsNav | null>(null);
export const useRankingsNav = () => React.useContext(RankingsNavContext);
