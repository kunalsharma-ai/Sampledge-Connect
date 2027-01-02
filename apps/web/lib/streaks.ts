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
  BadgeInfo,
  DayDetail,
  RedeemResult,
  RewardTxn,
  RewardTxnPage,
  RewardTxnQuery,
  RewardsSummary,
  StreakDetails,
  StreakId,
  StreakHistory,
  StreakMoments,
  CompanyEngagement,
  CompanyEngagementView,
  ACHIEVEMENT_REPORT_REASONS,
  AchievementComment,
  AchievementCompare,
  AchievementPerson,
  AchievementPost,
  AchievementProfile,
  AchievementReaction,
  ChallengePeople,
  CreateDuel,
  SimilarPerson,
  SphereHighlights,
  SpherePage,
  SphereQuery,
  StreakDuel,
} from '@sampledge/contracts';
import { isPlanBlock, uuidv7 } from '@sampledge/contracts';
import { ApiFailure, OPEN_ACHIEVEMENT_EVENT, apiRequest } from './api';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

export type AchievementReportReason = (typeof ACHIEVEMENT_REPORT_REASONS)[number];
const query = (q: object) =>
  new URLSearchParams(
    Object.entries(q)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)]),
  ).toString();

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
        group?: string;
        category?: string;
        q?: string;
        limit?: number;
      }) => call<StreakLeaderboard>('GET', `/v1/streaks/leaderboard?${query(q)}`),
      // StreakSphere (docs/streaks.md → StreakSphere)
      feed: (q: SphereQuery = {}) => call<SpherePage>('GET', `/v1/streaks/sphere?${query(q)}`),
      highlights: () => call<SphereHighlights>('GET', '/v1/streaks/sphere/highlights'),
      similar: () => call<SimilarPerson[]>('GET', '/v1/streaks/sphere/similar'),
      post: (id: string) => call<AchievementPost>('GET', `/v1/streaks/sphere/posts/${id}`),
      removePost: (id: string) => call('DELETE', `/v1/streaks/sphere/posts/${id}`),
      react: (id: string, reaction: AchievementReaction | null) =>
        reaction
          ? call<AchievementPost>('PUT', `/v1/streaks/sphere/posts/${id}/reaction`, { reaction })
          : call<AchievementPost>('DELETE', `/v1/streaks/sphere/posts/${id}/reaction`),
      reactions: (id: string) =>
        call<{ person: AchievementPerson; reaction: AchievementReaction }[]>(
          'GET',
          `/v1/streaks/sphere/posts/${id}/reactions`,
        ),
      comments: (id: string) =>
        call<AchievementComment[]>('GET', `/v1/streaks/sphere/posts/${id}/comments`),
      comment: (id: string, text: string) =>
        call<AchievementComment>('POST', `/v1/streaks/sphere/posts/${id}/comments`, {
          clientId: crypto.randomUUID(),
          text,
        }),
      removeComment: (id: string) => call('DELETE', `/v1/streaks/sphere/comments/${id}`),
      report: (target: 'post' | 'comment', id: string, reason: AchievementReportReason) =>
        call('POST', `/v1/streaks/sphere/${target}s/${id}/report`, { reason }),
      achiever: (id: string) => call<AchievementProfile>('GET', `/v1/streaks/sphere/people/${id}`),
      compare: (id: string) =>
        call<AchievementCompare>('GET', `/v1/streaks/sphere/people/${id}/compare`),
      track: (id: string, on: boolean) =>
        call<{ tracking: boolean }>(on ? 'PUT' : 'DELETE', `/v1/streaks/sphere/people/${id}/track`),
      challengePeople: (id: string) =>
        call<ChallengePeople>('GET', `/v1/streaks/sphere/challenges/${id}/people`),
      duels: () => call<StreakDuel[]>('GET', '/v1/streaks/sphere/duels'),
      createDuel: (body: CreateDuel) => call<StreakDuel>('POST', '/v1/streaks/sphere/duels', body),
      answerDuel: (id: string, answer: 'accept' | 'decline' | 'cancel') =>
        call<StreakDuel>('POST', `/v1/streaks/sphere/duels/${id}/${answer}`),
      history: () => call<StreakHistory>('GET', '/v1/streaks/history'),
      moments: () => call<StreakMoments>('GET', '/v1/streaks/moments'),
      company: () => call<CompanyEngagementView>('GET', '/v1/streaks/company'),
      setCompany: (body: CompanyEngagement) =>
        call<CompanyEngagementView>('PUT', '/v1/streaks/company', body),
      setPrefs: (p: UpdateStreakPrefs) => call<StreakPrefs>('PUT', '/v1/streaks/prefs', p),
      restore: (kind: string) => call<StreakView>('POST', `/v1/streaks/${kind}/restore`),
      startBreak: (days: number) => call<StreaksOverview>('POST', '/v1/streaks/break', { days }),
      endBreak: () => call<StreaksOverview>('DELETE', '/v1/streaks/break'),
      community: (id: string) => call<CommunityChallenge>('GET', `/v1/streaks/communities/${id}`),
      locker: () => call<LockerView>('GET', '/v1/streaks/locker'),
      equip: (body: EquipLocker) => call<LockerView>('PUT', '/v1/streaks/locker', body),
      share: (input: ShareStreakInput) => call<NetworkStatus>('POST', '/v1/streaks/share', input),
      checkin: async () =>
        apiRequest<{ counted: boolean }>('POST', '/v1/streaks/checkin', {
          token: await getAccessToken(),
          quiet: true,
        }),
      details: () => call<StreakDetails>('GET', '/v1/streaks/details'),
      day: (day: string) => call<DayDetail>('GET', `/v1/streaks/days/${day}`),
      badge: (id: string) =>
        call<{ badge: BadgeInfo; earnedAt: string | null; points: number; txn: RewardTxn | null }>(
          'GET',
          `/v1/streaks/badges/${encodeURIComponent(id)}`,
        ),
      rewards: () => call<RewardsSummary>('GET', '/v1/rewards/summary'),
      transactions: (q: RewardTxnQuery = {}) =>
        call<RewardTxnPage>(
          'GET',
          `/v1/rewards/transactions?${new URLSearchParams(
            Object.entries(q)
              .filter(([, v]) => v !== undefined && v !== '')
              .map(([k, v]) => [k, String(v)]),
          )}`,
        ),
      transaction: (id: string) => call<RewardTxn>('GET', `/v1/rewards/transactions/${id}`),
      redeem: (item: string, kind?: StreakId) =>
        call<RedeemResult>('POST', '/v1/rewards/unlock', { clientId: uuidv7(), item, kind }),
      seen: (ids?: string[]) =>
        call<{ ok: true }>('POST', '/v1/streaks/celebrations/seen', ids ? { ids } : {}),
    };
  }, [getAccessToken]);
}
export type StreaksApi = ReturnType<typeof useStreaksApi>;

/** Your streaks, kept live across devices (`streaks:changed`). */
export function useStreaks(enabled = true) {
  const api = useStreaksApi();
  const [data, setData] = React.useState<StreaksOverview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    if (!enabled) return;
    try {
      setData(await api.me());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, enabled]);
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

/** A server read kept live across devices (re-read on `streaks:changed` / `games:changed`). */
function useLive<T>(read: () => Promise<T>) {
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
  useEngineChange(['streaks', 'games'], () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 300);
  });
  return { data, error, reload: load };
}

/** Rewards wallet: balances, pending, expired, redeem options, latest history. */
export function useRewards() {
  const api = useStreaksApi();
  return useLive(api.rewards);
}

/** Breaks, freezes, recoveries, milestones and ranks. */
export function useStreakHistory() {
  const api = useStreaksApi();
  return useLive(api.history);
}

/** Streak challenges between you and someone else, kept live. */
export function useDuels() {
  const api = useStreaksApi();
  return useLive(api.duels);
}

/** Open an achievement in StreakSphere from anywhere in the app (a card in a chat). */
export const openAchievement = (postId: string) =>
  window.dispatchEvent(new CustomEvent(OPEN_ACHIEVEMENT_EVENT, { detail: postId }));

/** Moments to show on any screen, kept live. */
export function useStreakMoments() {
  const api = useStreaksApi();
  return useLive(api.moments);
}

/** Streak details: period streaks, milestones, runs and active days. */
export function useStreakDetails() {
  const api = useStreaksApi();
  return useLive(api.details);
}

/**
 * Daily check-in: count the check-in streak once a day when the app is open (on start and
 * when the tab comes back on a new day). The server counts it once per local day.
 */
export function useDailyCheckin(enabled = true) {
  const api = useStreaksApi();
  React.useEffect(() => {
    if (!enabled) return;
    let last = '';
    const run = () => {
      const d = new Date();
      const day = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (day === last || document.visibilityState === 'hidden') return;
      last = day;
      void api.checkin().catch((e: unknown) => {
        // Not in the plan: asked again tomorrow, not at every look at the app.
        if (!(e instanceof ApiFailure && isPlanBlock(e.error.details))) last = '';
      });
    };
    run();
    document.addEventListener('visibilitychange', run);
    const id = setInterval(run, 30 * 60_000);
    return () => {
      document.removeEventListener('visibilitychange', run);
      clearInterval(id);
    };
  }, [api, enabled]);
}
