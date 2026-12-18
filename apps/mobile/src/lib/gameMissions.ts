import type {
  GameOfTheDayView,
  GamingDashboard,
  MissionView,
  MissionsView,
} from '@sampledge/contracts';
import { useMemo } from 'react';
import { useWorkspace } from '../state/AppProvider';

/** Missions, Game of the Day and the gaming dashboard on the phone (docs/game-missions.md). */
export function useMissionsApi() {
  const { engine } = useWorkspace();
  return useMemo(
    () => ({
      missions: () => engine.gamesHub<MissionsView>('GET', '/v1/games/missions'),
      claim: (key: string) =>
        engine.gamesHub<{ credited: number; mission: MissionView; budget: MissionsView['budget'] }>(
          'POST',
          '/v1/games/missions/claim',
          { key },
        ),
      gameOfTheDay: () =>
        engine.gamesHub<GameOfTheDayView | null>('GET', '/v1/games/game-of-the-day'),
      dashboard: () => engine.gamesHub<GamingDashboard>('GET', '/v1/games/dashboard'),
    }),
    [engine],
  );
}
