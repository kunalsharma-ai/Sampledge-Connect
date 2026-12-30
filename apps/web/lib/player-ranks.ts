'use client';
import * as React from 'react';
import { DEFAULT_RANK_RULES, type MyRanks, type RankRules } from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

/** The ladders are the same for everybody, so any screen can start with the last ones read. */
let known: RankRules = DEFAULT_RANK_RULES;

/** Your Games and Brain Arena rank (docs/player-ranks.md). Null while it loads or if it fails. */
export function useMyRanks(): MyRanks | null {
  const { getAccessToken } = useAuth();
  const [data, setData] = React.useState<MyRanks | null>(null);
  const load = React.useCallback(() => {
    void (async () => {
      const r = await apiRequest<MyRanks>('GET', '/v1/games/my-ranks', {
        token: await getAccessToken(),
      });
      known = r.rules;
      setData(r);
    })().catch(() => undefined);
  }, [getAccessToken]);
  React.useEffect(load, [load]);
  useEngineChange(['games'], load);
  return data;
}

/** The name of a Games rank (1-10), as the Console set it. */
export function useGamesRankTitle(): (rank: number) => string {
  const mine = useMyRanks();
  const ladder = (mine?.rules ?? known).games;
  return React.useCallback((rank) => ladder[rank - 1]?.title ?? ladder[0]!.title, [ladder]);
}
/** One step of a ladder, with its colours, from the last rules read. */
export const rankStep = (system: 'games' | 'brain', rank: number) =>
  known[system][rank - 1] ?? known[system][0]!;
