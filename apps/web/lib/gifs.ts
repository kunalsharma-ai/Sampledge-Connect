'use client';
import * as React from 'react';
import {
  EMPTY_GIF_PREFS,
  GifPrefsSchema,
  applyGifChanges,
  type GifConfig,
  type GifPage,
  type GifPrefs,
  type GifPrefsChange,
  type GifItem,
  type GifReportReason,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { toApiUrl } from './config';
import { useEngine, useEngineChange } from './engine';

/**
 * GIFs in chats (docs/gifs.md): the workspace's GIF rules, search, and your GIF library
 * (favourites, recents, recent searches), synced to every device. Library changes are applied
 * here at once, kept on this device while offline, and sent in order on reconnect.
 */

const CONFIG_KEY = 'gifConfig';
const PREFS_KEY = 'gifPrefs';
const PENDING_KEY = 'gifPending';

/** A GIF picture path from the server as a URL the browser can load. */
export function gifSrc(path: string | null | undefined): string | null {
  if (!path) return null;
  try {
    return toApiUrl(path);
  } catch {
    return null;
  }
}

/** The connection is slow or metered (data saver, 2G): grids show still frames first. */
export function gifsLowData(): boolean {
  if (typeof navigator === 'undefined') return false;
  const c = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  return !!c?.saveData || c?.effectiveType === '2g' || c?.effectiveType === 'slow-2g';
}

/** Data saver or reduced motion: GIFs start paused (tap to play). */
export function gifsStartPaused(): boolean {
  if (typeof window === 'undefined') return false;
  const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !!c?.saveData || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

type ConfigListener = (c: GifConfig | null) => void;
type PrefsListener = (p: GifPrefs) => void;
interface Slot {
  config: GifConfig | null;
  prefs: GifPrefs;
  pending: GifPrefsChange[];
  configListeners: Set<ConfigListener>;
  prefsListeners: Set<PrefsListener>;
  loaded: boolean;
  flushing: boolean;
  /** When the config was last asked for (many GIF bubbles share one request). */
  configAt: number;
}
/** One copy per account (both accounts run side by side in the unified app). */
const slots = new Map<string, Slot>();
function slot(key: string): Slot {
  let s = slots.get(key);
  if (!s)
    slots.set(
      key,
      (s = {
        config: null,
        prefs: EMPTY_GIF_PREFS,
        pending: [],
        configListeners: new Set(),
        prefsListeners: new Set(),
        loaded: false,
        flushing: false,
        configAt: 0,
      }),
    );
  return s;
}

/** What the GIF button can do here (null until known). Cached so it works offline. */
export function useGifConfig(): GifConfig | null {
  const { db, state } = useEngine();
  const { getAccessToken } = useAuth();
  const s = slot(db.name);
  const [config, setConfig] = React.useState<GifConfig | null>(s.config);
  React.useEffect(() => {
    s.configListeners.add(setConfig);
    return () => void s.configListeners.delete(setConfig);
  }, [s]);
  const publish = React.useCallback(
    (c: GifConfig) => {
      s.config = c;
      s.configListeners.forEach((l) => l(c));
      void db.meta.put({ key: CONFIG_KEY, value: c });
    },
    [db, s],
  );
  const refresh = React.useCallback(
    async (force = false) => {
      // Every GIF bubble uses this hook: one request a minute is enough unless told otherwise.
      if (!force && Date.now() - s.configAt < 60_000) return;
      s.configAt = Date.now();
      try {
        publish(
          await apiRequest<GifConfig>('GET', '/v1/gifs/config', {
            token: await getAccessToken(),
          }),
        );
      } catch {
        s.configAt = 0; // offline: keep the cached copy, ask again next time
      }
    },
    [getAccessToken, publish, s],
  );
  React.useEffect(() => {
    if (s.config) return;
    void db.meta.get(CONFIG_KEY).then((row) => {
      if (row && !s.config) {
        s.config = row.value as GifConfig;
        s.configListeners.forEach((l) => l(s.config));
      }
    });
  }, [db, s]);
  React.useEffect(() => {
    if (state.online) void refresh();
  }, [state.online, refresh]);
  useEngineChange(['tenant'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'tenant' && e.area === 'gifs')) {
      if (Date.now() - s.configAt > 1000) void refresh(true);
    }
  });
  return config;
}

/** Search, trending, categories, the workspace library and suggestions. */
export function useGifSearch() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const get = async <T>(path: string) =>
      apiRequest<T>('GET', path, { token: await getAccessToken(), timeoutMs: 12_000 });
    const qs = (o: Record<string, string | undefined>) =>
      new URLSearchParams(
        Object.entries(o).filter((e): e is [string, string] => !!e[1]),
      ).toString();
    return {
      trending: (cursor?: string) => get<GifPage>(`/v1/gifs/trending?${qs({ cursor })}`),
      search: (q: string, cursor?: string) => get<GifPage>(`/v1/gifs/search?${qs({ q, cursor })}`),
      library: (q: string, cursor?: string) =>
        get<GifPage>(`/v1/gifs/library?${qs({ q, cursor })}`),
      suggestions: (q: string) =>
        get<{ terms: string[] }>(`/v1/gifs/suggestions?${qs({ q })}`).then((r) => r.terms),
      popular: (cursor?: string) => get<GifPage>(`/v1/gifs/popular?${qs({ cursor })}`),
      categories: () =>
        get<{ items: { id: string; preview: GifItem | null }[] }>('/v1/gifs/categories'),
      report: async (
        item: GifItem,
        reason: GifReportReason,
        note = '',
        messageId: string | null = null,
      ) =>
        apiRequest<{ ok: true }>('POST', '/v1/gifs/reports', {
          token: await getAccessToken(),
          body: { item, reason, note, messageId },
        }),
    };
  }, [getAccessToken]);
}

/**
 * Your GIF library, live across devices (`gifs:changed`). `change` applies at once and is
 * queued on this device until the server has it, so favourites work offline too.
 */
export function useGifPrefs() {
  const { db, state } = useEngine();
  const { getAccessToken } = useAuth();
  const s = slot(db.name);
  const [prefs, setPrefs] = React.useState<GifPrefs>(s.prefs);
  React.useEffect(() => {
    s.prefsListeners.add(setPrefs);
    return () => void s.prefsListeners.delete(setPrefs);
  }, [s]);

  const publish = React.useCallback(
    (server: GifPrefs) => {
      // What the server has, plus what this device hasn't sent yet.
      s.prefs = s.pending.length ? applyGifChanges(server, s.pending, new Date()) : server;
      s.prefsListeners.forEach((l) => l(s.prefs));
      void db.meta.put({ key: PREFS_KEY, value: server });
    },
    [db, s],
  );

  const flush = React.useCallback(async () => {
    if (s.flushing || !s.pending.length) return;
    s.flushing = true;
    const batch = s.pending.slice(0, 100);
    try {
      const r = await apiRequest<GifPrefs>('POST', '/v1/me/gifs/changes', {
        token: await getAccessToken(),
        body: { changes: batch },
      });
      s.pending = s.pending.slice(batch.length);
      void db.meta.put({ key: PENDING_KEY, value: s.pending });
      publish(r);
    } catch (e) {
      // Refused (e.g. a GIF that no longer exists): drop it rather than retry forever.
      const status = (e as { status?: number }).status;
      if (status && status >= 400 && status < 500 && status !== 401 && status !== 429) {
        s.pending = s.pending.slice(batch.length);
        void db.meta.put({ key: PENDING_KEY, value: s.pending });
      }
    } finally {
      s.flushing = false;
    }
    if (s.pending.length && state.online) void flush();
  }, [db, getAccessToken, publish, s, state.online]);

  const refresh = React.useCallback(async () => {
    try {
      const r = await apiRequest<GifPrefs>('GET', '/v1/me/gifs', { token: await getAccessToken() });
      publish(r);
    } catch {
      /* offline: the cached copy stays */
    }
    void flush();
  }, [flush, getAccessToken, publish]);

  React.useEffect(() => {
    if (s.loaded) return;
    s.loaded = true;
    void Promise.all([db.meta.get(PREFS_KEY), db.meta.get(PENDING_KEY)]).then(([p, q]) => {
      const parsed = GifPrefsSchema.safeParse(p?.value);
      s.pending = Array.isArray(q?.value) ? (q.value as GifPrefsChange[]) : [];
      publish(parsed.success ? parsed.data : s.prefs);
    });
  }, [db, publish, s]);
  React.useEffect(() => {
    if (state.online) void refresh();
  }, [state.online, refresh]);
  useEngineChange(['gifs', 'tenant'], (e) => {
    if (e.type === 'gifs') publish(e.prefs);
    else if (e.type === 'reconnected') void refresh();
  });

  const change = React.useCallback(
    (...changes: GifPrefsChange[]) => {
      if (!changes.length) return;
      s.pending = [...s.pending, ...changes];
      s.prefs = applyGifChanges(s.prefs, changes, new Date());
      s.prefsListeners.forEach((l) => l(s.prefs));
      void db.meta.put({ key: PENDING_KEY, value: s.pending });
      if (state.online) void flush();
    },
    [db, flush, s, state.online],
  );

  return { prefs, change, synced: s.pending.length === 0 };
}

/** Workspace GIF rules and library for Settings (owners and admins). */
export function useGifAdmin() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return { call, getAccessToken };
  }, [getAccessToken]);
}
