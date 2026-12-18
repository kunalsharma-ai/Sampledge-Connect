import type {
  GamesFeedItem,
  HallOfFameView,
  MysteryView,
  TrophyRoomView,
} from '@sampledge/contracts';
import { useMemo } from 'react';
import { useWorkspace } from '../state/AppProvider';

/** Trophy room, mystery box, games feed and Hall of Fame on the phone (docs/game-fame.md). */
export function useFameApi() {
  const { engine } = useWorkspace();
  return useMemo(
    () => ({
      trophies: (userId = 'me') =>
        engine.gamesHub<TrophyRoomView>('GET', `/v1/games/trophies/${encodeURIComponent(userId)}`),
      showcase: (ids: string[]) =>
        engine.gamesHub<TrophyRoomView>('PUT', '/v1/games/trophies/showcase', { ids }),
      mystery: () => engine.gamesHub<MysteryView>('GET', '/v1/games/mystery'),
      openMystery: () => engine.gamesHub<MysteryView>('POST', '/v1/games/mystery/open'),
      feed: () => engine.gamesHub<{ items: GamesFeedItem[] }>('GET', '/v1/games/feed'),
      cheer: (id: string) =>
        engine.gamesHub<{ cheered: boolean; cheers: number }>(
          'POST',
          `/v1/games/feed/${encodeURIComponent(id)}/cheer`,
        ),
      hallOfFame: () => engine.gamesHub<HallOfFameView>('GET', '/v1/games/hall-of-fame'),
    }),
    [engine],
  );
}
