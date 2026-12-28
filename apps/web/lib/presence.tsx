'use client';
import * as React from 'react';
import {
  DEFAULT_PRESENCE_SETTINGS,
  PRESENCE_LOOKUP_MAX,
  presenceLine,
  type PresenceSettings,
  type PresenceView,
} from '@sampledge/contracts';
import { PresenceProvider, usePresence, type PresenceSource } from '@sampledge/ui';
import type { SyncEngine } from '@sampledge/offline';
import { useEngine, type DirectoryEntry } from './engine';
import { AccountStatusLayer } from './account-status';
import { useAuth } from './auth';
import { apiRequest } from './api';

/**
 * Live presence for every avatar on the page (docs/presence.md). Seeded from the directory,
 * kept current by `presence:update` pushes, and filled in on demand (batched GET /v1/presence)
 * for people outside the directory. Everything here is already filtered by the server.
 */
class PresenceStore implements PresenceSource {
  private views = new Map<string, PresenceView>();
  /** When a live push last arrived per person: a REST snapshot can be older than that. */
  private pushedAt = new Map<string, number>();
  private listeners = new Set<() => void>();
  private pending = new Set<string>();
  private asked = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly fetchMany: (ids: string[]) => Promise<PresenceView[]>) {}

  get = (id: string) => this.views.get(id);
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  want = (id: string) => {
    if (this.views.has(id) || this.asked.has(id)) return;
    this.asked.add(id);
    this.pending.add(id);
    this.timer ??= setTimeout(() => void this.flush(), 60);
  };
  private async flush() {
    this.timer = null;
    const ids = [...this.pending].slice(0, PRESENCE_LOOKUP_MAX);
    for (const id of ids) this.pending.delete(id);
    if (this.pending.size) this.timer = setTimeout(() => void this.flush(), 60);
    try {
      this.setMany(await this.fetchMany(ids));
    } catch {
      for (const id of ids) this.asked.delete(id); // try again next time it is shown
    }
  }
  set(v: PresenceView) {
    this.pushedAt.set(v.userId, Date.now());
    const cur = this.views.get(v.userId);
    if (cur && JSON.stringify(cur) === JSON.stringify(v)) return;
    this.views.set(v.userId, v);
    this.emit();
  }
  /** A REST snapshot: never overrides a live push that may be newer than the request. */
  setMany(vs: PresenceView[]) {
    let changed = false;
    const fresh = Date.now() - 10_000;
    for (const v of vs) {
      if ((this.pushedAt.get(v.userId) ?? 0) > fresh) continue;
      const cur = this.views.get(v.userId);
      if (cur && JSON.stringify(cur) === JSON.stringify(v)) continue;
      this.views.set(v.userId, v);
      changed = true;
    }
    if (changed) this.emit();
  }
  /** After a reconnect, refetch what is on screen (pushes may have been missed). */
  refetchKnown() {
    for (const id of this.views.keys()) {
      this.asked.delete(id);
      this.pending.add(id);
    }
    this.timer ??= setTimeout(() => void this.flush(), 60);
  }
  private emit() {
    for (const l of this.listeners) l();
  }
}

/** Lets a screen that loaded presence in bulk (Team status) hand it to the shared store. */
const SeedContext = React.createContext<((views: PresenceView[]) => void) | null>(null);
export function usePresenceSeed() {
  return React.useContext(SeedContext);
}

const SettingsContext = React.createContext<{
  settings: PresenceSettings;
  setSettings(next: PresenceSettings): void;
} | null>(null);

/**
 * Reports whether you are using SampConnect in this tab: input inside the app (pointer, keys,
 * scroll, touch) counts as active; no input for your Away delay counts as idle; a hidden tab
 * counts as background once the Away delay passes. Nothing outside SampConnect is observed.
 */
function useActivityReporter(engine: SyncEngine, awayAfterMinutes: number) {
  React.useEffect(() => {
    const awayMs = awayAfterMinutes * 60_000;
    let last = Date.now();
    let hiddenSince: number | null = document.visibilityState === 'hidden' ? Date.now() : null;
    const evaluate = () => {
      const now = Date.now();
      if (hiddenSince !== null && now - hiddenSince >= awayMs) engine.setActivity('background');
      else if (now - last >= awayMs) engine.setActivity('idle');
      else engine.setActivity('active');
    };
    let throttle = 0;
    const onInput = () => {
      const now = Date.now();
      last = now;
      if (now - throttle < 1000) return;
      throttle = now;
      evaluate();
    };
    const onVisibility = () => {
      hiddenSince = document.visibilityState === 'hidden' ? Date.now() : null;
      if (hiddenSince === null) last = Date.now();
      evaluate();
    };
    const events = [
      'pointerdown',
      'pointermove',
      'keydown',
      'wheel',
      'touchstart',
      'focus',
    ] as const;
    for (const e of events) window.addEventListener(e, onInput, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    const t = setInterval(evaluate, 15_000);
    evaluate();
    return () => {
      for (const e of events) window.removeEventListener(e, onInput);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(t);
    };
  }, [engine, awayAfterMinutes]);
}

export function PresenceLayer({ children }: { children: React.ReactNode }) {
  const { engine, directory } = useEngine();
  const { session, getAccessToken } = useAuth();
  const tokenRef = React.useRef(getAccessToken);
  tokenRef.current = getAccessToken;
  const store = React.useMemo(
    () =>
      new PresenceStore(async (ids) => {
        const r = await apiRequest<{ items: PresenceView[] }>(
          'GET',
          `/v1/presence?userIds=${ids.map(encodeURIComponent).join(',')}`,
          { token: await tokenRef.current() },
        );
        return r.items;
      }),
    [engine],
  );

  // The directory carries everyone's presence at fetch time.
  React.useEffect(() => {
    store.setMany(
      [...directory.values()]
        .map((u: DirectoryEntry) => u.presence)
        .filter((p): p is PresenceView => !!p),
    );
  }, [directory, store]);

  const [settings, setLocal] = React.useState<PresenceSettings>(DEFAULT_PRESENCE_SETTINGS);
  React.useEffect(() => {
    let alive = true;
    void tokenRef
      .current()
      .then((token) => apiRequest<PresenceSettings>('GET', '/v1/me/presence-settings', { token }))
      .then((s) => alive && setLocal(s))
      .catch(() => undefined);
    const off = engine.onPresence((e) => {
      if (e.type === 'view') store.set(e.view);
      else setLocal(e.settings);
    });
    const offChange = engine.onChange((e) => e.type === 'reconnected' && store.refetchKnown());
    return () => {
      alive = false;
      off();
      offChange();
    };
  }, [engine, store, session?.user.userId]);

  const setSettings = React.useCallback(
    (next: PresenceSettings) => {
      setLocal(next);
      void engine.queueAction({
        key: 'my-presence-settings',
        method: 'PUT',
        path: '/v1/me/presence-settings',
        body: next,
        label: 'Update presence privacy',
      });
    },
    [engine],
  );

  useActivityReporter(engine, settings.awayAfterMinutes);
  const seed = React.useCallback((views: PresenceView[]) => store.setMany(views), [store]);

  return (
    <SettingsContext.Provider value={{ settings, setSettings }}>
      <SeedContext.Provider value={seed}>
        <PresenceProvider value={store}>
          <AccountStatusLayer>{children}</AccountStatusLayer>
        </PresenceProvider>
      </SeedContext.Provider>
    </SettingsContext.Provider>
  );
}

export function usePresenceSettings() {
  const ctx = React.useContext(SettingsContext);
  if (!ctx) throw new Error('usePresenceSettings outside PresenceLayer');
  return ctx;
}

/** Re-renders every 30s so "last seen 5 min ago" stays true. */
function useTick(ms = 30_000) {
  const [, set] = React.useState(0);
  React.useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

/** "Available now", "Away · active 12 min ago", "Offline · Last seen today at 10:45 AM". */
export function usePresenceLine(userId: string | null | undefined): string | null {
  useTick();
  const v = usePresence(userId);
  return presenceLine(v);
}

export { usePresence };
