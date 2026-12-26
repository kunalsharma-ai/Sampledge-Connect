import {
  EMPTY_ZONE_THEME_STATE,
  ZONE_FAVOURITES_MAX,
  ZONE_RECENTS_MAX,
  effectiveTrinity,
  uuidv7,
  zoneStyleAt,
  type FullZoneSet,
  type Trinity,
  type ZoneId,
  type ZonePlace,
  type ZoneStyle,
  type ZoneThemeState,
} from '@sampledge/contracts';
import {
  resolveZone,
  zoneCollectionOf,
  zoneThemeDef,
  zonesOfTheme,
  type ResolvedZone,
} from '@sampledge/design-tokens';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { zoneTheme } from '../lib/zones';
import { useTheme } from '../theme/ThemeProvider';
import type { Theme } from '../theme/themes';
import { useApp } from './AppProvider';

/** Your saved panel themes and the organization's rules, kept on the phone (docs/trinity-themes.md). */
export function useZoneThemes() {
  const engine = useApp().workspace?.engine;
  const [lib, setLib] = useState<ZoneThemeState>(EMPTY_ZONE_THEME_STATE);
  useEffect(() => {
    if (!engine) return setLib(EMPTY_ZONE_THEME_STATE);
    let live = true;
    void engine.getZoneThemes().then((s) => live && setLib(s));
    const off = engine.events.on('zoneThemes', setLib);
    return () => {
      live = false;
      off();
    };
  }, [engine]);
  const save = useCallback(
    (name: string, zones: FullZoneSet, id = uuidv7().replace(/-/g, '').slice(0, 24)) => {
      const now = new Date().toISOString();
      const createdAt = lib.mine.find((t) => t.id === id)?.createdAt ?? now;
      void engine?.changeZoneThemes({
        op: 'save',
        theme: { id, name, zones, createdAt, updatedAt: now },
      });
      return id;
    },
    [engine, lib.mine],
  );
  const remove = useCallback(
    (id: string) => void engine?.changeZoneThemes({ op: 'delete', id }),
    [engine],
  );
  const toggleFavourite = useCallback(
    (ref: string) =>
      void engine?.changeZoneThemes({
        op: 'marks',
        favourites: lib.favourites.includes(ref)
          ? lib.favourites.filter((x) => x !== ref)
          : [ref, ...lib.favourites].slice(0, ZONE_FAVOURITES_MAX),
      }),
    [engine, lib.favourites],
  );
  const used = useCallback(
    (ref: string) =>
      void engine?.changeZoneThemes({
        op: 'marks',
        recent: [ref, ...lib.recent.filter((x) => x !== ref)].slice(0, ZONE_RECENTS_MAX),
      }),
    [engine, lib.recent],
  );
  /** A theme by reference: a library id, `org:<id>` or `my:<id>`. */
  const byRef = useCallback(
    (ref: string): { name: string; zones: FullZoneSet } | null => {
      const [kind, id] = ref.includes(':') ? (ref.split(':') as [string, string]) : ['', ref];
      if (!kind) {
        const def = zoneThemeDef(id);
        return def ? { name: def.name, zones: zonesOfTheme(def) as FullZoneSet } : null;
      }
      const t = (kind === 'my' ? lib.mine : lib.org).find((x) => x.id === id);
      if (!t) return null;
      const from = (z: ZoneId) => ({ ...t.zones[z], source: ref });
      return { name: t.name, zones: { nav: from('nav'), list: from('list'), main: from('main') } };
    },
    [lib.mine, lib.org],
  );
  return { ...lib, save, remove, toggleFavourite, used, byRef };
}

/** What you chose, after the organization's rules (null: the app's own look everywhere). */
export function useEffectiveTrinity(): Trinity | null {
  const { appearance, org: branding } = useTheme();
  const { org, policy } = useZoneThemes();
  const locked = !!branding?.enforceTheme;
  return useMemo(
    () =>
      effectiveTrinity(appearance.trinity, {
        org,
        policy: locked ? { ...policy, personal: 'locked' } : policy,
        collectionOf: zoneCollectionOf,
      }),
    [appearance.trinity, org, policy, locked],
  );
}

export interface ZoneLook {
  look: ResolvedZone;
  theme: Theme;
}
/**
 * The same few looks come back on every screen. Each stays the same object, so screens under it
 * don't draw again (a screen that sets its header while drawing would never stop).
 */
const cache = new Map<string, ZoneLook>();
const baseIds = new WeakMap<Theme, number>();
let nextBase = 0;
function baseId(t: Theme) {
  let id = baseIds.get(t);
  if (id === undefined) baseIds.set(t, (id = nextBase++));
  return id;
}

/** Works out any zone style over the app's own theme. */
export function useZoneResolver(): (style: ZoneStyle) => ZoneLook {
  const { baseTheme, highContrast } = useTheme();
  const systemDark = useColorScheme() !== 'light';
  return useCallback(
    (style) => {
      const ctx = { systemDark, behind: baseTheme.colors.background, moreContrast: highContrast };
      const key = JSON.stringify([baseId(baseTheme), style, ctx]);
      let found = cache.get(key);
      if (!found) {
        if (cache.size > 300) cache.clear();
        const look = resolveZone(style, ctx);
        cache.set(key, (found = { look, theme: zoneTheme(look, baseTheme) }));
      }
      return found;
    },
    [systemDark, baseTheme, highContrast],
  );
}

/** Finds the look of a panel in a place, or null for the app's own. */
export function useZoneLookAt(): (zone: ZoneId, place: ZonePlace) => ZoneLook | null {
  const trinity = useEffectiveTrinity();
  const resolve = useZoneResolver();
  return useCallback(
    (zone, place) => {
      const style = zoneStyleAt(trinity, zone, place);
      return style ? resolve(style) : null;
    },
    [trinity, resolve],
  );
}
