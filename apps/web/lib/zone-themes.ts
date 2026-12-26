'use client';
import * as React from 'react';
import {
  EMPTY_ZONE_THEME_STATE,
  ZONE_RECENTS_MAX,
  ZONE_SAVED_COLORS_MAX,
  ZONE_IDS,
  applyZoneThemeChange,
  effectiveTrinity,
  zoneSetAt,
  zoneThemeChangeRequest,
  type FullZoneSet,
  type SavedZoneTheme,
  type Trinity,
  type ZoneId,
  type ZonePlace,
  type ZoneStyle,
  type ZoneThemeChange,
  type ZoneThemePolicy,
  type ZoneThemeState,
} from '@sampledge/contracts';
import {
  plainZone,
  resolveZone,
  zoneCollectionOf,
  type ResolvedZone,
} from '@sampledge/design-tokens';
import { useTheme, type ZoneLooks } from '@sampledge/ui';
import { apiRequest } from './api';
import { useAppearance } from './appearance';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/**
 * The Trinity Theme Studio's library on this device (docs/trinity-themes.md): themes you saved,
 * favourites, recently used, and the organization's themes and rules. Kept locally and queued
 * like chat themes, so it works offline and reaches your other devices. Which look is used where
 * is part of your appearance (`Appearance.trinity`), not of this store.
 */
const KEY = 'zoneThemes';
type Listener = (s: ZoneThemeState) => void;
/** One copy per account, like lib/chat-theme.ts. */
type Slot = {
  listeners: Set<Listener>;
  current: ZoneThemeState;
  /** The refresh under way, and whether something changed since it started. */
  loading: Promise<void> | null;
  again: boolean;
};
const slots = new Map<string, Slot>();
function slot(key: string) {
  let s = slots.get(key);
  if (!s) {
    s = { listeners: new Set(), current: EMPTY_ZONE_THEME_STATE, loading: null, again: false };
    slots.set(key, s);
  }
  return s;
}
function publish(key: string, next: ZoneThemeState) {
  const s = slot(key);
  s.current = next;
  s.listeners.forEach((l) => l(next));
}

function changeOf(a: { key: string; method: string; body?: unknown }): ZoneThemeChange | null {
  const b = (a.body ?? {}) as Record<string, unknown>;
  if (a.key === 'my-zone-theme-marks') return { op: 'marks', ...b };
  if (!a.key.startsWith('my-zone-theme:')) return null;
  const id = a.key.slice('my-zone-theme:'.length);
  if (a.method === 'DELETE') return { op: 'delete', id };
  const now = new Date().toISOString();
  return {
    op: 'save',
    theme: { ...(b as never as SavedZoneTheme), id, createdAt: now, updatedAt: now },
  };
}

const LABEL: Record<ZoneThemeChange['op'], string> = {
  save: 'Save your theme',
  delete: 'Delete your theme',
  marks: 'Change favourite themes',
};

/** Reads the library; `useZoneThemesSync` (mounted once, in the workspace) keeps it fresh. */
export function useZoneThemes() {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const [s, setS] = React.useState<ZoneThemeState>(() => slot(db.name).current);
  React.useEffect(() => {
    const own = slot(db.name);
    own.listeners.add(setS);
    setS(own.current);
    return () => void own.listeners.delete(setS);
  }, [db]);

  const store = React.useCallback(
    (next: ZoneThemeState) => {
      publish(db.name, next);
      void db.meta.put({ key: KEY, value: next });
    },
    [db],
  );
  const load = React.useCallback(async () => {
    try {
      let next = await apiRequest<ZoneThemeState>('GET', '/v1/me/zone-themes', {
        token: await getAccessToken(),
      });
      // Changes still waiting in the queue win over the server's older copy.
      for (const a of await engine.listActions()) {
        const c = a.state === 'queued' ? changeOf(a) : null;
        if (c) next = applyZoneThemeChange(next, c);
      }
      store(next);
    } catch {
      /* offline: keep the cached copy */
    }
  }, [engine, getAccessToken, store]);
  /**
   * One read at a time. A change that arrives during a read is read again afterwards: the answer
   * on its way may be from before that change.
   */
  const refresh = React.useCallback((): Promise<void> => {
    const own = slot(db.name);
    own.again = true;
    own.loading ??= (async () => {
      while (own.again) {
        own.again = false;
        await load();
      }
      own.loading = null;
    })();
    return own.loading;
  }, [db, load]);

  const change = React.useCallback(
    async (c: ZoneThemeChange) => {
      store(applyZoneThemeChange(slot(db.name).current, c));
      const r = zoneThemeChangeRequest(c);
      await engine.queueAction({ ...r, label: LABEL[c.op] });
    },
    [db, engine, store],
  );
  const save = React.useCallback(
    (name: string, zones: FullZoneSet, id = newThemeId()): string => {
      const now = new Date().toISOString();
      const before = slot(db.name).current.mine.find((t) => t.id === id);
      void change({
        op: 'save',
        theme: { id, name, zones, createdAt: before?.createdAt ?? now, updatedAt: now },
      });
      return id;
    },
    [change, db],
  );
  const remove = React.useCallback((id: string) => change({ op: 'delete', id }), [change]);
  const toggleFavourite = React.useCallback(
    (ref: string) => {
      const f = slot(db.name).current.favourites;
      return change({
        op: 'marks',
        favourites: f.includes(ref) ? f.filter((x) => x !== ref) : [ref, ...f].slice(0, 100),
      });
    },
    [change, db],
  );
  const saveColors = React.useCallback(
    (colors: string[]) => change({ op: 'marks', colors: colors.slice(0, ZONE_SAVED_COLORS_MAX) }),
    [change],
  );
  const used = React.useCallback(
    (ref: string) => {
      const r = slot(db.name).current.recent;
      if (r[0] === ref) return;
      void change({
        op: 'marks',
        recent: [ref, ...r.filter((x) => x !== ref)].slice(0, ZONE_RECENTS_MAX),
      });
    },
    [change, db],
  );

  /** The organization's rules and themes: online only, for people with `themes.manage`. */
  const admin = React.useCallback(
    async (method: 'PUT' | 'DELETE', path: string, body?: unknown) => {
      await apiRequest(method, `/v1/admin/zone-themes${path}`, {
        token: await getAccessToken(),
        body: body as never,
      });
      await refresh();
    },
    [getAccessToken, refresh],
  );
  const savePolicy = React.useCallback((p: ZoneThemePolicy) => admin('PUT', '', p), [admin]);
  const saveOrg = React.useCallback(
    (name: string, zones: FullZoneSet, id = newThemeId()) =>
      admin('PUT', `/${id}`, { name, zones }),
    [admin],
  );
  const deleteOrg = React.useCallback((id: string) => admin('DELETE', `/${id}`), [admin]);

  return {
    ...s,
    online: state.online,
    refresh,
    save,
    remove,
    toggleFavourite,
    used,
    saveColors,
    savePolicy,
    saveOrg,
    deleteOrg,
  };
}

const newThemeId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');

/** Loads the library, and follows changes from your other devices and the organization. */
export function useZoneThemesSync() {
  const { db, state } = useEngine();
  const { refresh } = useZoneThemes();
  const online = state.online;
  React.useEffect(() => {
    void db.meta.get(KEY).then((row) => {
      if (row && slot(db.name).current === EMPTY_ZONE_THEME_STATE)
        publish(db.name, { ...EMPTY_ZONE_THEME_STATE, ...(row.value as ZoneThemeState) });
    });
  }, [db]);
  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['zoneThemes', 'tenant', 'reconnected'], (e) => {
    if (e.type === 'tenant' && e.area !== 'zone_themes') return;
    void refresh();
  });
}

/** What you chose, after the organization's rules (null: the app's own look everywhere). */
export function useEffectiveTrinity(): Trinity | null {
  const { appearance, locked } = useAppearance();
  const { org, policy } = useZoneThemes();
  const mine = (appearance as { trinity?: Trinity | null }).trinity;
  return React.useMemo(
    () =>
      effectiveTrinity(mine, {
        org,
        // A brand theme the organization enforces also covers the panels.
        policy: locked ? { ...policy, personal: 'locked' } : policy,
        collectionOf: zoneCollectionOf,
      }),
    [mine, org, policy, locked],
  );
}

const DARK = '(prefers-color-scheme: dark)';
const subscribeDark = (cb: () => void) => {
  const mq = matchMedia(DARK);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
export const useSystemDark = () =>
  React.useSyncExternalStore(
    subscribeDark,
    () => matchMedia(DARK).matches,
    () => false,
  );

/** Working a zone out takes a moment, and the same few looks come back on every screen. */
const cache = new Map<string, ResolvedZone>();
export function resolveZoneCached(
  style: ZoneStyle,
  ctx: { systemDark: boolean; behind: string; moreContrast: boolean },
): ResolvedZone {
  const key = JSON.stringify([style, ctx]);
  let z = cache.get(key);
  if (!z) {
    if (cache.size > 300) cache.clear();
    cache.set(key, (z = resolveZone(style, ctx)));
  }
  return z;
}

/** Resolver for any zone style over the app's theme (studio, thumbnails). */
export function useZoneResolver() {
  const { baseTheme, highContrast } = useTheme();
  const systemDark = useSystemDark();
  const behind = baseTheme.colors.bg;
  return React.useCallback(
    (style: ZoneStyle) =>
      resolveZoneCached(style, { systemDark, behind, moreContrast: highContrast }),
    [systemDark, behind, highContrast],
  );
}

/** Three looks ready to draw. A list inside a themed main panel keeps the app's look when unset. */
export function useZoneLooks(set: Record<ZoneId, ZoneStyle | null>): ZoneLooks {
  const { baseTheme } = useTheme();
  const resolve = useZoneResolver();
  const key = JSON.stringify(ZONE_IDS.map((z) => set[z]));
  return React.useMemo(() => {
    const [nav, list, main] = (JSON.parse(key) as (ZoneStyle | null)[]).map((s) =>
      s ? resolve(s) : null,
    ) as [ResolvedZone | null, ResolvedZone | null, ResolvedZone | null];
    return { nav, list: list ?? (main ? plainZone(baseTheme) : null), main };
  }, [key, resolve, baseTheme]);
}

/** The looks of the open section. */
export function useZoneLooksAt(place: ZonePlace): ZoneLooks {
  const trinity = useEffectiveTrinity();
  return useZoneLooks(zoneSetAt(trinity, place));
}
