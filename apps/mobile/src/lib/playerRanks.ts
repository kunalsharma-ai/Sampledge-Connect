import { DEFAULT_RANK_RULES, type MyRanks, type RankRules } from '@sampledge/contracts';
import { useCallback, useEffect, useState } from 'react';
import { useWorkspace } from '../state/AppProvider';

/** The ladders are the same for everybody, so any screen can start with the last ones read. */
let known: RankRules = DEFAULT_RANK_RULES;

/** Your Games and Brain Arena rank (docs/player-ranks.md). Null while it loads or if it fails. */
export function useMyRanks(): MyRanks | null {
  const { engine } = useWorkspace();
  const [data, setData] = useState<MyRanks | null>(null);
  const load = useCallback(() => {
    void engine
      .gamesHub<MyRanks>('GET', '/v1/games/my-ranks')
      .then((r) => {
        known = r.rules;
        setData(r);
      })
      .catch(() => undefined);
  }, [engine]);
  useEffect(() => {
    load();
    return engine.events.on('games', load);
  }, [load, engine]);
  return data;
}

/** One step of a ladder, as the Console set it, from the last rules read. */
export const rankStep = (system: 'games' | 'brain', rank: number) =>
  known[system][rank - 1] ?? known[system][0]!;
