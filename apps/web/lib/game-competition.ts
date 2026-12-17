'use client';
import * as React from 'react';
import {
  uuidv7,
  type ChallengeView,
  type CompetitiveConfig,
  type CompetitiveRow,
  type CreateChallengeRequest,
  type HeadToHead,
  type MatchView,
  type OpponentSuggestion,
  type PlayerRecords,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

export interface ChallengeLists {
  incoming: ChallengeView[];
  outgoing: ChallengeView[];
  active: ChallengeView[];
  past: ChallengeView[];
}

/** Competitive play client (docs/game-competition.md). */
export function useCompetitionApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      rules: () =>
        call<{ config: CompetitiveConfig; version: number }>('GET', '/v1/games/competition/rules'),
      standings: (period: string) =>
        call<CompetitiveRow[]>('GET', `/v1/games/competition/standings?period=${period}`),
      challenges: () => call<ChallengeLists>('GET', '/v1/games/challenges'),
      challenge: (r: Omit<CreateChallengeRequest, 'clientId'>) =>
        call<ChallengeView>('POST', '/v1/games/challenges', { clientId: uuidv7(), ...r }),
      opponents: (game: string) =>
        call<OpponentSuggestion[]>('GET', `/v1/games/opponents?game=${encodeURIComponent(game)}`),
      records: (userId?: string) =>
        call<PlayerRecords>('GET', `/v1/games/records${userId ? `?userId=${userId}` : ''}`),
      headToHead: (userId: string) => call<HeadToHead>('GET', `/v1/games/head-to-head/${userId}`),
      match: (id: string) => call<MatchView>('GET', `/v1/games/matches/${id}`),
      roomMatch: (roomId: string) =>
        call<MatchView | null>('GET', `/v1/games/rooms/${roomId}/match`),
      dispute: (id: string, reason: string) =>
        call<MatchView>('POST', `/v1/games/matches/${id}/dispute`, { reason }),
      setRules: (c: CompetitiveConfig) =>
        call<{ config: CompetitiveConfig; version: number }>(
          'PUT',
          '/v1/games/admin/competition',
          c,
        ),
      rulesHistory: () =>
        call<{ version: number; config: CompetitiveConfig; by: string; at: string }[]>(
          'GET',
          '/v1/games/admin/competition/history',
        ),
      adminMatches: (q: { state?: string; deductions?: boolean }) =>
        call<{
          items: MatchView[];
          totals: { earned: number; deducted: number; matches: number };
          underReview: number;
        }>(
          'GET',
          `/v1/games/admin/matches?state=${q.state ?? 'all'}${q.deductions ? '&deductions=1' : ''}`,
        ),
      decide: (id: string, decision: 'uphold' | 'void', note: string) =>
        call<MatchView>('POST', `/v1/games/admin/matches/${id}/decision`, { decision, note }),
      reverse: (id: string, note: string) =>
        call<MatchView>('POST', `/v1/games/admin/matches/${id}/reverse`, { note }),
    };
  }, [getAccessToken]);
}
export type CompetitionApi = ReturnType<typeof useCompetitionApi>;

/** A competitive read kept live: re-read on `games:changed` (results, challenges, rules). */
export function useCompetitionLive<T>(read: () => Promise<T>) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try {
      setData(await read());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [read]);
  React.useEffect(() => void load(), [load]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEngineChange(['games', 'gameRoom', 'streaks'], () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 300);
  });
  return { data, error, reload: load, setData };
}
