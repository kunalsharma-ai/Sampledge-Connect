'use client';
import * as React from 'react';
import type {
  ActivityDay,
  CommunityChallenge,
  EquipLocker,
  LockerView,
  FriendStreakView,
  PublicStreaks,
  StreakBoard,
  StreakBoardCircle,
  StreakBoardPeriod,
  StreakLeaderboard,
  StreakPrefs,
  StreakView,
  NetworkStatus,
  ShareStreakInput,
  StreaksOverview,
  UpdateStreakPrefs,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

/** Streaks, XP and rewards client (docs/streaks.md). */
export function useStreaksApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      me: () => call<StreaksOverview>('GET', '/v1/streaks/me'),
      activity: (days = 371) => call<ActivityDay[]>('GET', `/v1/streaks/activity?days=${days}`),
      friends: () => call<FriendStreakView[]>('GET', '/v1/streaks/friends'),
      flames: () =>
        call<Record<string, { days: number; atRisk: boolean }>>('GET', '/v1/streaks/flames'),
      user: (id: string) => call<PublicStreaks>('GET', `/v1/streaks/users/${id}`),
      leaderboard: (q: {
        board: StreakBoard;
        period: StreakBoardPeriod;
        circle: StreakBoardCircle;
      }) => call<StreakLeaderboard>('GET', `/v1/streaks/leaderboard?${new URLSearchParams(q)}`),
      setPrefs: (p: UpdateStreakPrefs) => call<StreakPrefs>('PUT', '/v1/streaks/prefs', p),
      restore: (kind: string) => call<StreakView>('POST', `/v1/streaks/${kind}/restore`),
      startBreak: (days: number) => call<StreaksOverview>('POST', '/v1/streaks/break', { days }),
      endBreak: () => call<StreaksOverview>('DELETE', '/v1/streaks/break'),
      community: (id: string) => call<CommunityChallenge>('GET', `/v1/streaks/communities/${id}`),
      locker: () => call<LockerView>('GET', '/v1/streaks/locker'),
      equip: (body: EquipLocker) => call<LockerView>('PUT', '/v1/streaks/locker', body),
      share: (input: ShareStreakInput) => call<NetworkStatus>('POST', '/v1/streaks/share', input),
      seen: (ids?: string[]) =>
        call<{ ok: true }>('POST', '/v1/streaks/celebrations/seen', ids ? { ids } : {}),
    };
  }, [getAccessToken]);
}
export type StreaksApi = ReturnType<typeof useStreaksApi>;

/** Your streaks, kept live across devices (`streaks:changed`). */
export function useStreaks() {
  const api = useStreaksApi();
  const [data, setData] = React.useState<StreaksOverview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try {
      setData(await api.me());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  React.useEffect(() => void load(), [load]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEngineChange(['streaks', 'games'], () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 300);
  });
  return { data, error, reload: load, setData };
}

/** Someone's public streaks (profile tab), as you may see them. */
export function usePublicStreaks(userId: string | null) {
  const api = useStreaksApi();
  const [data, setData] = React.useState<PublicStreaks | null>(null);
  React.useEffect(() => {
    if (!userId) return;
    let live = true;
    api
      .user(userId)
      .then((d) => live && setData(d))
      .catch(() => live && setData(null));
    return () => {
      live = false;
    };
  }, [api, userId]);
  return data;
}

export type FriendFlame = { days: number; atRisk: boolean };

/**
 * Friend-streak flames for the chat list: conversation id → days (and whether today still
 * needs a message). One small request, refreshed when streaks change.
 */
export function useFriendFlames(enabled = true): Map<string, FriendFlame> {
  const api = useStreaksApi();
  const [map, setMap] = React.useState<Map<string, FriendFlame>>(() => new Map());
  const load = React.useCallback(async () => {
    if (!enabled) return;
    try {
      setMap(new Map(Object.entries(await api.flames())));
    } catch {
      // Offline or streaks off: the list simply shows no flames.
    }
  }, [api, enabled]);
  React.useEffect(() => void load(), [load]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEngineChange(['streaks'], () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 500);
  });
  return map;
}
