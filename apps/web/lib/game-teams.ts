'use client';
import * as React from 'react';
import type {
  BattleView,
  CreateBattleRequest,
  CreateTeamRequest,
  TeamBoardPeriod,
  TeamBoardRow,
  TeamSettings,
  TeamView,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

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
export interface TeamsAdminView {
  settings: TeamSettings;
  version: number;
  history: { version: number; by: string; at: string }[];
}

/** Teams, team leaderboard and team battles (docs/game-teams.md). */
export function useTeamsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const team = (id: string) => `/v1/games/teams/${encodeURIComponent(id)}`;
    return {
      list: (q = '') =>
        call<TeamsList>('GET', `/v1/games/teams${q ? `?q=${encodeURIComponent(q)}` : ''}`),
      create: (body: CreateTeamRequest) => call<TeamView>('POST', '/v1/games/teams', body),
      view: (id: string) => call<TeamView>('GET', team(id)),
      update: (id: string, body: Partial<Omit<CreateTeamRequest, 'clientId'>>) =>
        call<TeamView>('PUT', team(id), body),
      close: (id: string) => call<{ ok: true }>('DELETE', team(id)),
      join: (id: string) => call<TeamView>('POST', `${team(id)}/join`),
      leave: (id: string) => call<{ ok: true }>('POST', `${team(id)}/leave`),
      decline: (id: string) => call<{ ok: true }>('POST', `${team(id)}/decline`),
      invite: (id: string, userIds: string[]) =>
        call<TeamView>('POST', `${team(id)}/invite`, { userIds }),
      remove: (id: string, userId: string) =>
        call<TeamView>('POST', `${team(id)}/remove`, { userId }),
      captain: (id: string, userId: string) =>
        call<TeamView>('POST', `${team(id)}/captain`, { userId }),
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
      admin: () => call<TeamsAdminView>('GET', '/v1/games/admin/teams'),
      setAdmin: (s: TeamSettings) => call<TeamsAdminView>('PUT', '/v1/games/admin/teams', s),
    };
  }, [getAccessToken]);
}
