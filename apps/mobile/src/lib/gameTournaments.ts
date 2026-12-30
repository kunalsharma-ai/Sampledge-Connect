import type { SeasonView, TournamentSettings, TournamentView } from '@sampledge/contracts';
import { useMemo } from 'react';
import { useWorkspace } from '../state/AppProvider';

export interface TournamentsList {
  settings: TournamentSettings;
  /** Cups for everybody on SampConnect (not a company's own). */
  everyone: boolean;
  canCreate: boolean;
  open: TournamentView[];
  running: TournamentView[];
  finished: TournamentView[];
}

/** Tournaments and seasons on the phone (docs/game-tournaments.md). */
export function useTournamentsApi() {
  const { engine } = useWorkspace();
  return useMemo(
    () => ({
      list: () => engine.gamesHub<TournamentsList>('GET', '/v1/games/tournaments'),
      view: (id: string) =>
        engine.gamesHub<TournamentView>('GET', `/v1/games/tournaments/${encodeURIComponent(id)}`),
      act: (id: string, action: 'join' | 'leave') =>
        engine.gamesHub<TournamentView>(
          'POST',
          `/v1/games/tournaments/${encodeURIComponent(id)}/${action}`,
        ),
      season: () => engine.gamesHub<SeasonView>('GET', '/v1/games/seasons/current'),
    }),
    [engine],
  );
}
