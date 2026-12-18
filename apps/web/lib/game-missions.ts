'use client';
import * as React from 'react';
import type {
  GameOfTheDayView,
  GamingDashboard,
  MissionSettings,
  MissionView,
  MissionsView,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

export interface MissionsAdminView {
  settings: MissionSettings;
  version: number;
  gotdGames: string[];
  history: { version: number; by: string; at: string }[];
}

/** Missions, Game of the Day and the gaming dashboard (docs/game-missions.md). */
export function useMissionsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      missions: () => call<MissionsView>('GET', '/v1/games/missions'),
      claim: (key: string) =>
        call<{ credited: number; mission: MissionView; budget: MissionsView['budget'] }>(
          'POST',
          '/v1/games/missions/claim',
          { key },
        ),
      gameOfTheDay: () => call<GameOfTheDayView | null>('GET', '/v1/games/game-of-the-day'),
      dashboard: () => call<GamingDashboard>('GET', '/v1/games/dashboard'),
      admin: () => call<MissionsAdminView>('GET', '/v1/games/admin/missions'),
      setAdmin: (s: MissionSettings) =>
        call<MissionsAdminView>('PUT', '/v1/games/admin/missions', s),
      pin: (day: string, game: string | null) =>
        call<MissionsAdminView>('POST', '/v1/games/admin/game-of-the-day', { day, game }),
    };
  }, [getAccessToken]);
}
