'use client';
import * as React from 'react';
import type {
  FameSettings,
  GamesFeedItem,
  HallOfFameView,
  MysteryView,
  TrophyRoomView,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

export interface FameAdminView {
  settings: FameSettings;
  version: number;
  history: { version: number; by: string; at: string }[];
}

/** Trophy room, mystery box, games feed and Hall of Fame (docs/game-fame.md). */
export function useFameApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      trophies: (userId = 'me') =>
        call<TrophyRoomView>('GET', `/v1/games/trophies/${encodeURIComponent(userId)}`),
      showcase: (ids: string[]) =>
        call<TrophyRoomView>('PUT', '/v1/games/trophies/showcase', { ids }),
      mystery: () => call<MysteryView>('GET', '/v1/games/mystery'),
      openMystery: () => call<MysteryView>('POST', '/v1/games/mystery/open'),
      feed: () => call<{ items: GamesFeedItem[] }>('GET', '/v1/games/feed'),
      cheer: (id: string) =>
        call<{ cheered: boolean; cheers: number }>(
          'POST',
          `/v1/games/feed/${encodeURIComponent(id)}/cheer`,
        ),
      hallOfFame: () => call<HallOfFameView>('GET', '/v1/games/hall-of-fame'),
      admin: () => call<FameAdminView>('GET', '/v1/games/admin/fame'),
      setAdmin: (s: FameSettings) => call<FameAdminView>('PUT', '/v1/games/admin/fame', s),
    };
  }, [getAccessToken]);
}
