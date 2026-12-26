'use client';
import * as React from 'react';
import {
  proudMoment,
  readNotificationPrefs,
  welcomeSound,
  type AchievementList,
  type MyBirthdayToday,
  type NotificationPrefs,
  type StreakMoments,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { DEVICE_ZONE } from './calendy';
import { playUiSound, stopUiSound } from './notification-sounds';

/** What the welcome animation remembers and looks up (docs/occasion-themes.md). */
const INTRO = 'sampledge.introSeen';
const TURN = 'sampledge.welcomeTurn';
const CHEERED = 'sampledge.welcomeCheered';
const SOUND = 'sampledge.soundPrefs';

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* kept for this visit only */
  }
}
const remember = (key: string, id: string, keep: number) => {
  const list = read<string[]>(key, []);
  if (!list.includes(id)) write(key, [id, ...list].slice(0, keep));
};

/** The full introduction plays once per person on this device. */
export const introSeen = (userId: string) => read<string[]>(INTRO, []).includes(userId);
export const markIntroSeen = (userId: string) => remember(INTRO, userId, 20);

/** Counts welcomes here, so the words change every time. */
export function nextTurn(): number {
  const n = read<number>(TURN, 0);
  write(TURN, n + 1);
  return n;
}

export interface WelcomeNews {
  birthday: boolean;
  achievement: ReturnType<typeof proudMoment>;
}
/**
 * Birthday and new achievements, asked while the logo draws itself. The welcome never waits for
 * this: what arrives late is celebrated by the app as usual.
 */
export async function loadWelcomeNews(token: () => Promise<string | null>): Promise<WelcomeNews> {
  const get = async <T>(path: string): Promise<T | null> => {
    try {
      return await apiRequest<T>('GET', path, { token: await token() });
    } catch {
      return null; // offline, or switched off for this account
    }
  };
  const [today, moments, list] = await Promise.all([
    get<MyBirthdayToday>(`/v1/celebrations/me/today?tz=${encodeURIComponent(DEVICE_ZONE)}`),
    get<StreakMoments>('/v1/streaks/moments'),
    get<AchievementList>('/v1/celebrations/achievements'),
  ]);
  return {
    birthday: !!today?.celebrating,
    achievement: proudMoment(
      moments?.celebrations ?? [],
      list?.items ?? [],
      read<string[]>(CHEERED, []),
    ),
  };
}
/** This achievement had its welcome: it isn't celebrated a second time. */
export async function cheered(
  a: NonNullable<WelcomeNews['achievement']>,
  token: () => Promise<string | null>,
) {
  remember(CHEERED, a.id, 50);
  if (a.from !== 'streaks') return;
  try {
    await apiRequest('POST', '/v1/streaks/celebrations/seen', {
      token: await token(),
      body: { ids: [a.id] },
    });
  } catch {
    /* it may show once more in the app */
  }
}

/**
 * Notification settings load with the account; the welcome starts before that, so the last ones
 * are kept here for its sound (mute, volume, quiet periods).
 */
export const keepSoundPrefs = (p: NotificationPrefs) => write(SOUND, p);
export function playWelcomeSound(on: boolean | undefined) {
  const s = welcomeSound(on, readNotificationPrefs(read<unknown>(SOUND, {})));
  if (s) playUiSound(s.id, s.volume);
  return !!s;
}
export const stopWelcomeSound = stopUiSound;

// While the welcome is on screen, other full-screen moments wait for it.
let playing = false;
const watchers = new Set<() => void>();
export function setWelcomePlaying(on: boolean) {
  if (playing === on) return;
  playing = on;
  watchers.forEach((w) => w());
}
export const useWelcomePlaying = () =>
  React.useSyncExternalStore(
    (w) => {
      watchers.add(w);
      return () => void watchers.delete(w);
    },
    () => playing,
    () => false,
  );
