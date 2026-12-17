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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '../state/AppProvider';

export interface ChallengeLists {
  incoming: ChallengeView[];
  outgoing: ChallengeView[];
  active: ChallengeView[];
  past: ChallengeView[];
}

/** Competitive play on the phone (docs/game-competition.md). */
export function useCompetitionApi() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const call = <T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) =>
      engine.gamesHub<T>(method, path, body);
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
      records: () => call<PlayerRecords>('GET', '/v1/games/records'),
      headToHead: (userId: string) => call<HeadToHead>('GET', `/v1/games/head-to-head/${userId}`),
      roomMatch: (roomId: string) =>
        call<MatchView | null>('GET', `/v1/games/rooms/${roomId}/match`),
      dispute: (id: string, reason: string) =>
        call<MatchView>('POST', `/v1/games/matches/${id}/dispute`, { reason }),
    };
  }, [engine]);
}

/** A read kept live on `games:changed` / room updates (results, challenges, rules). */
export function useCompetitionLive<T>(read: () => Promise<T>) {
  const { engine } = useWorkspace();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await read());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [read]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    void load();
    const later = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), 300);
    };
    const offs = [engine.events.on('games', later), engine.events.on('gameRoom', later)];
    return () => offs.forEach((off) => off());
  }, [engine, load]);
  return { data, error, reload: load, setData };
}
