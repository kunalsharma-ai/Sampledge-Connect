import type {
  BattleView,
  CreateBattleRequest,
  CreateTeamRequest,
  TeamBoardPeriod,
  TeamBoardRow,
  TeamSettings,
  TeamView,
} from '@sampledge/contracts';
import { useMemo } from 'react';
import { useWorkspace } from '../state/AppProvider';

export interface TeamsList {
  settings: TeamSettings;
  canCreate: boolean;
  mine: TeamView[];
  invites: TeamView[];
  teams: TeamView[];
}
export interface BattlesList {
  pending: BattleView[];
  active: BattleView[];
  past: BattleView[];
}

/** Teams, the team board and team battles on the phone (docs/game-teams.md). */
export function useTeamsApi() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const call = <T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) =>
      engine.gamesHub<T>(method, path, body);
    const team = (id: string) => `/v1/games/teams/${encodeURIComponent(id)}`;
    return {
      list: () => call<TeamsList>('GET', '/v1/games/teams'),
      create: (body: CreateTeamRequest) => call<TeamView>('POST', '/v1/games/teams', body),
      view: (id: string) => call<TeamView>('GET', team(id)),
      join: (id: string) => call<TeamView>('POST', `${team(id)}/join`),
      leave: (id: string) => call<unknown>('POST', `${team(id)}/leave`),
      invite: (id: string, userIds: string[]) =>
        call<TeamView>('POST', `${team(id)}/invite`, { userIds }),
      decline: (id: string) => call<unknown>('POST', `${team(id)}/decline`),
      chat: (id: string) => call<{ conversationId: string }>('POST', `${team(id)}/chat`),
      board: (period: TeamBoardPeriod) =>
        call<{ period: TeamBoardPeriod; rows: TeamBoardRow[] }>(
          'GET',
          `/v1/games/teams/board?period=${period}`,
        ),
      battles: () => call<BattlesList>('GET', '/v1/games/teams/battles'),
      challenge: (body: CreateBattleRequest) =>
        call<BattleView>('POST', '/v1/games/teams/battles', body),
      answer: (id: string, action: 'accept' | 'decline' | 'cancel') =>
        call<BattleView>('POST', `/v1/games/teams/battles/${encodeURIComponent(id)}/${action}`),
    };
  }, [engine]);
}
