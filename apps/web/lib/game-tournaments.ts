'use client';
import * as React from 'react';
import type {
  CreateTournamentRequest,
  SeasonView,
  TournamentSettings,
  TournamentView,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

export interface TournamentsList {
  settings: TournamentSettings;
  /** Cups for everybody on SampConnect (not a company's own). */
  everyone: boolean;
  canCreate: boolean;
  open: TournamentView[];
  running: TournamentView[];
  finished: TournamentView[];
}
export interface TournamentsAdminView {
  settings: TournamentSettings;
  version: number;
  history: { version: number; by: string; at: string }[];
}

/** Tournaments and seasons (docs/game-tournaments.md). */
export function useTournamentsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      list: () => call<TournamentsList>('GET', '/v1/games/tournaments'),
      view: (id: string) =>
        call<TournamentView>('GET', `/v1/games/tournaments/${encodeURIComponent(id)}`),
      create: (body: CreateTournamentRequest) =>
        call<TournamentView>('POST', '/v1/games/tournaments', body),
      act: (id: string, action: 'join' | 'leave' | 'cancel' | 'start') =>
        call<TournamentView>('POST', `/v1/games/tournaments/${encodeURIComponent(id)}/${action}`),
      season: () => call<SeasonView>('GET', '/v1/games/seasons/current'),
      admin: () => call<TournamentsAdminView>('GET', '/v1/games/admin/tournaments'),
      setAdmin: (s: TournamentSettings) =>
        call<TournamentsAdminView>('PUT', '/v1/games/admin/tournaments', s),
    };
  }, [getAccessToken]);
}
