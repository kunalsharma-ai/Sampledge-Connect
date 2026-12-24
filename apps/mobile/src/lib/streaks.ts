import {
  uuidv7,
  type BadgeInfo,
  type CommunityChallenge,
  type DayDetail,
  type RedeemResult,
  type RewardTxn,
  type RewardTxnPage,
  type RewardTxnQuery,
  type RewardsSummary,
  type StreakDetails,
  type ActivityDay,
  type StreakHistory,
  type StreakId,
  type StreakMoments,
  type EquipLocker,
  type LockerView,
  type NetworkStatus,
  type ShareStreakInput,
  type PublicStreaks,
  type StreakBoard,
  type StreakBoardCircle,
  type StreakBoardPeriod,
  type StreakLeaderboard,
  type StreakPrefs,
  type StreakView,
  type StreaksOverview,
  type UpdateStreakPrefs,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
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
        group?: string;
      }) =>
        engine.streaks<StreakLeaderboard>(
          'GET',
          `/v1/streaks/leaderboard?board=${q.board}&period=${q.period}&circle=${q.circle}${q.group ? `&group=${q.group}` : ''}`,
        ),
      history: () => engine.streaks<StreakHistory>('GET', '/v1/streaks/history'),
      moments: () => engine.streaks<StreakMoments>('GET', '/v1/streaks/moments'),
      calendar: () => engine.streaks<ActivityDay[]>('GET', '/v1/streaks/activity?days=371'),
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
      checkin: () => engine.streaks<{ counted: boolean }>('POST', '/v1/streaks/checkin'),
      details: () => engine.streaks<StreakDetails>('GET', '/v1/streaks/details'),
      day: (day: string) => engine.streaks<DayDetail>('GET', `/v1/streaks/days/${day}`),
      badge: (id: string) =>
        engine.streaks<{
          badge: BadgeInfo;
          earnedAt: string | null;
          points: number;
          txn: RewardTxn | null;
        }>('GET', `/v1/streaks/badges/${encodeURIComponent(id)}`),
      rewards: () => engine.streaks<RewardsSummary>('GET', '/v1/rewards/summary'),
      transactions: (q: RewardTxnQuery = {}) =>
        engine.streaks<RewardTxnPage>(
          'GET',
          `/v1/rewards/transactions?${Object.entries(q)
            .filter(([, v]) => v !== undefined && v !== '')
            .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
            .join('&')}`,
        ),
      transaction: (id: string) =>
        engine.streaks<RewardTxn>('GET', `/v1/rewards/transactions/${id}`),
      redeem: (item: string, kind?: StreakId) =>
        engine.streaks<RedeemResult>('POST', '/v1/rewards/redeem', {
          clientId: uuidv7(),
          item,
          kind,
        }),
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

/** Any streaks read, re-read when streaks or games change on any device. */
function useLive<T>(read: () => Promise<T>) {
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
    const offs = [engine.events.on('streaks', later), engine.events.on('games', later)];
    return () => offs.forEach((off) => off());
  }, [engine, load]);
  return { data, error, reload: load };
}

/** Rewards wallet: balances, pending, expired, redeem options, latest history. */
export function useRewards() {
  const api = useStreaksApi();
  return useLive(api.rewards);
}

/** Streak details: period streaks, milestones, runs and active days. */
export function useStreakDetails() {
  const api = useStreaksApi();
  return useLive(api.details);
}

/** Breaks, freezes, recoveries, milestones and ranks. */
export function useStreakHistory() {
  const api = useStreaksApi();
  return useLive(api.history);
}

/** Moments to show on any screen, kept live. */
export function useStreakMoments() {
  const api = useStreaksApi();
  return useLive(api.moments);
}

/**
 * Daily check-in (docs/streaks.md → Daily check-in): once a day when the app is open or comes
 * back to the front. The server counts it once per day in your time zone.
 */
export function useDailyCheckin(enabled = true) {
  const api = useStreaksApi();
  useEffect(() => {
    if (!enabled) return;
    let last = '';
    const run = () => {
      const d = new Date();
      const day = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (day === last || AppState.currentState !== 'active') return;
      last = day;
      void api.checkin().catch(() => {
        last = '';
      });
    };
    run();
    const sub = AppState.addEventListener('change', run);
    const id = setInterval(run, 30 * 60_000);
    return () => {
      sub.remove();
      clearInterval(id);
    };
  }, [api, enabled]);
}
