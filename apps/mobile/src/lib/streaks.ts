import type {
  CommunityChallenge,
  EquipLocker,
  LockerView,
  NetworkStatus,
  ShareStreakInput,
  PublicStreaks,
  StreakBoard,
  StreakBoardCircle,
  StreakBoardPeriod,
  StreakLeaderboard,
  StreakPrefs,
  StreakView,
  StreaksOverview,
  UpdateStreakPrefs,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useWorkspace } from '../state/AppProvider';

/** Streaks, XP and rewards on the phone (docs/streaks.md). */
export function useStreaksApi() {
  const { engine } = useWorkspace();
  return useMemo(
    () => ({
      me: () => engine.streaks<StreaksOverview>('GET', '/v1/streaks/me'),
      flames: () => engine.streaks<Record<string, FriendFlame>>('GET', '/v1/streaks/flames'),
      user: (id: string) => engine.streaks<PublicStreaks>('GET', `/v1/streaks/users/${id}`),
      leaderboard: (q: {
        board: StreakBoard;
        period: StreakBoardPeriod;
        circle: StreakBoardCircle;
      }) =>
        engine.streaks<StreakLeaderboard>(
          'GET',
          `/v1/streaks/leaderboard?board=${q.board}&period=${q.period}&circle=${q.circle}`,
        ),
      setPrefs: (p: UpdateStreakPrefs) =>
        engine.streaks<StreakPrefs>('PUT', '/v1/streaks/prefs', p),
      restore: (kind: string) => engine.streaks<StreakView>('POST', `/v1/streaks/${kind}/restore`),
      startBreak: (days: number) =>
        engine.streaks<StreaksOverview>('POST', '/v1/streaks/break', { days }),
      endBreak: () => engine.streaks<StreaksOverview>('DELETE', '/v1/streaks/break'),
      locker: () => engine.streaks<LockerView>('GET', '/v1/streaks/locker'),
      equip: (body: EquipLocker) => engine.streaks<LockerView>('PUT', '/v1/streaks/locker', body),
      community: (id: string) =>
        engine.streaks<CommunityChallenge>('GET', `/v1/streaks/communities/${id}`),
      share: (input: ShareStreakInput) =>
        engine.streaks<NetworkStatus>('POST', '/v1/streaks/share', input),
      seen: (ids: string[]) =>
        engine.streaks<{ ok: true }>('POST', '/v1/streaks/celebrations/seen', { ids }),
    }),
    [engine],
  );
}

/** Your streaks, re-read when they change on any device or after a reconnect. */
export function useStreaks() {
  const { engine } = useWorkspace();
  const api = useStreaksApi();
  const [data, setData] = useState<StreaksOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api.me());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    void load();
    const later = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), 300);
    };
    const offs = [engine.events.on('streaks', later), engine.events.on('games', later)];
    return () => offs.forEach((off) => off());
  }, [engine, load]);
  return { data, error, reload: load, setData };
}

export type FriendFlame = { days: number; atRisk: boolean };

/** Friend-streak flames for the chat list (conversation id → days), live on changes. */
export function useFriendFlames(): Map<string, FriendFlame> {
  const { engine } = useWorkspace();
  const api = useStreaksApi();
  const [map, setMap] = useState<Map<string, FriendFlame>>(() => new Map());
  const load = useCallback(async () => {
    try {
      setMap(new Map(Object.entries(await api.flames())));
    } catch {
      // Offline or streaks off: no flames.
    }
  }, [api]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    void load();
    const off = engine.events.on('streaks', () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), 500);
    });
    return () => off();
  }, [engine, load]);
  return map;
}

/** Share a streak, badge or level as a 24-hour status (the server writes the words). */
export function useShareAchievement() {
  const api = useStreaksApi();
  const [busy, setBusy] = useState<string | null>(null);
  const share = useCallback(
    async (key: string, input: ShareStreakInput) => {
      setBusy(key);
      try {
        await api.share(input);
        Alert.alert('Shared to your status', 'Your connections can see it for 24 hours.');
      } catch (e) {
        Alert.alert((e as Error).message);
      } finally {
        setBusy(null);
      }
    },
    [api],
  );
  return { share, busy };
}

/** Someone's public streaks (frame, flair, level), as you may see them. */
export function usePublicStreaks(userId: string | null): PublicStreaks | null {
  const api = useStreaksApi();
  const [data, setData] = useState<PublicStreaks | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    api
      .user(userId)
      .then((d) => live && setData(d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, userId]);
  return data;
}
