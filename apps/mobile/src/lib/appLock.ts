/**
 * App lock with Face ID, Touch ID or the phone's fingerprint/face unlock. A device preference
 * (kept outside the account cache), off by default. The decision logic is pure so it is tested.
 */
export interface AppLockPrefs {
  enabled: boolean;
  /** Lock after the app has been in the background this many seconds (0 = immediately). */
  afterSeconds: 0 | 60 | 300 | 900;
}

export const APP_LOCK_KEY = 'security.appLock';
export const DEFAULT_APP_LOCK: AppLockPrefs = { enabled: false, afterSeconds: 60 };
export const APP_LOCK_DELAYS: { value: AppLockPrefs['afterSeconds']; label: string }[] = [
  { value: 0, label: 'Immediately' },
  { value: 60, label: 'After 1 minute' },
  { value: 300, label: 'After 5 minutes' },
  { value: 900, label: 'After 15 minutes' },
];

export function parseAppLock(raw: string | null | undefined): AppLockPrefs {
  if (!raw) return DEFAULT_APP_LOCK;
  try {
    const v = JSON.parse(raw) as Partial<AppLockPrefs>;
    const after = APP_LOCK_DELAYS.some((d) => d.value === v.afterSeconds)
      ? (v.afterSeconds as AppLockPrefs['afterSeconds'])
      : DEFAULT_APP_LOCK.afterSeconds;
    return { enabled: v.enabled === true, afterSeconds: after };
  } catch {
    return DEFAULT_APP_LOCK;
  }
}

/** Whether coming back to the app should ask to unlock. `backgroundedAt` null = cold start. */
export function shouldLock(
  prefs: AppLockPrefs,
  backgroundedAt: number | null,
  now: number,
): boolean {
  if (!prefs.enabled) return false;
  if (backgroundedAt === null) return true;
  return now - backgroundedAt >= prefs.afterSeconds * 1000;
}
