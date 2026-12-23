'use client';
import * as React from 'react';
import {
  DEFAULT_LAUNCH_GREETING,
  DEFAULT_SEASON_POLICY,
  DEFAULT_SEASON_PREFS,
  activeSeason,
  calendyDate,
  countryOfTimeZone,
  featureUsable,
  type ActiveSeason,
  type LaunchGreetingPrefs,
  type MySeasons,
  type SeasonPrefs,
} from '@sampledge/contracts';
import { useTheme } from '@sampledge/ui';
import { useMyEntitlements } from '@/components/plans/usage';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { DEVICE_ZONE, useNow } from './calendy';
import { useEngine, useEngineChange } from './engine';

/**
 * Occasion themes on the web (docs/occasion-themes.md). The console's rules are kept on this
 * device, so the right look (and greeting) is there from the first moment, also offline.
 */
interface Store {
  rules: Pick<MySeasons, 'policy' | 'countries'>;
  /** What this person's plan and workspace allow. */
  themes: boolean;
  greeting: boolean;
}
const KEY = 'sampledge.seasons';
const FALLBACK: Store = {
  rules: { policy: DEFAULT_SEASON_POLICY, countries: [countryOfTimeZone(DEVICE_ZONE)] },
  themes: true,
  greeting: true,
};
let store: Store | null = null;
const listeners = new Set<() => void>();
export function seasonStore(): Store {
  if (store) return store;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Store | null;
    store = v?.rules?.policy ? v : FALLBACK;
  } catch {
    store = FALLBACK;
  }
  return store;
}
function update(patch: Partial<Store>) {
  const next = { ...seasonStore(), ...patch };
  if (JSON.stringify(next) === JSON.stringify(store)) return;
  store = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* kept for this visit only */
  }
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useSeasonStore = () =>
  React.useSyncExternalStore(subscribe, seasonStore, () => FALLBACK);

/** Keeps the rules fresh: at start, after a reconnect, and when the console changes them. */
export function SeasonsSync() {
  const { getAccessToken } = useAuth();
  const { state } = useEngine();
  const mine = useMyEntitlements({ skipUsage: true });
  React.useEffect(() => {
    if (mine)
      update({
        themes: featureUsable(mine, 'personalisation.occasion_themes'),
        greeting: featureUsable(mine, 'personalisation.greeting'),
      });
  }, [mine]);
  const load = React.useCallback(async () => {
    try {
      const r = await apiRequest<MySeasons>(
        'GET',
        `/v1/calendy/seasons?tz=${encodeURIComponent(DEVICE_ZONE)}`,
        { token: await getAccessToken() },
      );
      update({ rules: { policy: r.policy, countries: r.countries } });
    } catch {
      /* offline: the last rules stay */
    }
  }, [getAccessToken]);
  React.useEffect(() => {
    if (state.online) void load();
  }, [state.online, load]);
  useEngineChange(['calendy', 'reconnected'], (e) => {
    if (e.type !== 'calendy' || e.scope !== 'events') void load();
  });
  return null;
}

export function useSeasonPrefs(): { season: SeasonPrefs; greeting: LaunchGreetingPrefs } {
  const { appearance } = useTheme();
  return {
    season: { ...DEFAULT_SEASON_PREFS, ...appearance.season },
    greeting: { ...DEFAULT_LAUNCH_GREETING, ...appearance.launchGreeting },
  };
}

/** The occasion on right now for this person, or null. */
export function useActiveSeason(): ActiveSeason | null {
  const s = useSeasonStore();
  const { season } = useSeasonPrefs();
  const today = calendyDate(useNow(), DEVICE_ZONE);
  return React.useMemo(
    () =>
      s.themes
        ? activeSeason(today, s.rules.policy, s.rules.countries, { theme: season.theme })
        : null,
    [s, today, season.theme],
  );
}
