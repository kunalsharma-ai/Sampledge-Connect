'use client';
import * as React from 'react';

/**
 * Keeps every open copy of SampConnect (browser tab, installed app, desktop app) on the latest
 * web build (docs/desktop-app.md → Staying up to date). It asks /build-version every few minutes
 * and whenever the window comes back; when the server runs a newer build it reloads by itself
 * while the window is hidden (tray, other tab), or offers "Reload" while you're looking at it.
 * Never during a call or a recording: those hold the update until they end.
 */
const POLL_MS = 5 * 60_000;
const MIN_GAP_MS = 30_000;
const SNOOZE_MS = 30 * 60_000;

const holds = new Set<string>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** While held (a call, a recording), the app never reloads by itself. */
export function holdAppUpdate(key: string, on: boolean) {
  const had = holds.has(key);
  if (on) holds.add(key);
  else holds.delete(key);
  if (had !== on) notify();
}

export async function fetchBuildId(): Promise<string | null> {
  try {
    const r = await fetch('/build-version', { cache: 'no-store', credentials: 'omit' });
    if (!r.ok) return null;
    const j = (await r.json()) as { buildId?: unknown };
    return typeof j.buildId === 'string' && j.buildId ? j.buildId : null;
  } catch {
    return null;
  }
}

/** True when `latest` is a different build than the one this page started with. */
export function isNewBuild(baseline: string | null, latest: string | null): boolean {
  return !!baseline && !!latest && baseline !== latest && latest !== 'development';
}

export function useAppUpdate() {
  const [ready, setReady] = React.useState(false);
  const [snoozedUntil, setSnoozedUntil] = React.useState(0);
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  const baseline = React.useRef<string | null>(null);
  const lastCheck = React.useRef(0);

  React.useEffect(() => {
    listeners.add(force);
    return () => void listeners.delete(force);
  }, []);

  React.useEffect(() => {
    if (process.env.NODE_ENV !== 'production' && !process.env.NEXT_PUBLIC_UPDATE_CHECK) return;
    let stopped = false;
    const check = async (now = false) => {
      if (stopped || (!now && Date.now() - lastCheck.current < MIN_GAP_MS)) return;
      lastCheck.current = Date.now();
      const id = await fetchBuildId();
      if (stopped || !id) return;
      if (!baseline.current) baseline.current = id;
      else if (isNewBuild(baseline.current, id)) {
        setReady(true);
        // Let the service worker pick up its new version too.
        void navigator.serviceWorker
          ?.getRegistration()
          .then((r) => r?.update())
          .catch(() => undefined);
      }
    };
    void check(true);
    const timer = window.setInterval(() => void check(), POLL_MS);
    const onBack = () => {
      if (document.visibilityState === 'visible') void check();
    };
    const onOnline = () => void check();
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    window.addEventListener('online', onOnline);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('focus', onBack);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const reload = React.useCallback(() => window.location.reload(), []);
  const held = holds.size > 0;

  // Hidden (tray, minimised, another tab) and not in a call: reload quietly, same screen.
  React.useEffect(() => {
    if (!ready || held) return;
    const tryNow = () => {
      if (document.visibilityState === 'hidden' && holds.size === 0) reload();
    };
    tryNow();
    document.addEventListener('visibilitychange', tryNow);
    return () => document.removeEventListener('visibilitychange', tryNow);
  }, [ready, held, reload]);

  return {
    /** Show the "new version" card. */
    show: ready && !held && Date.now() >= snoozedUntil,
    reload,
    later: () => {
      setSnoozedUntil(Date.now() + SNOOZE_MS);
      window.setTimeout(force, SNOOZE_MS + 1000);
    },
  };
}
