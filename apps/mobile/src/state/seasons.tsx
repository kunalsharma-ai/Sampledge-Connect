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
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useMyEntitlements } from '../components/PlanBits';
import { useTheme } from '../theme/ThemeProvider';
import { useWorkspace } from './AppProvider';
import { useNow } from './hooks';
import { DEVICE_ZONE } from './useCalendy';

/**
 * Occasion themes on the phone (docs/occasion-themes.md). The console's rules are kept on this
 * phone, so the right look and greeting are there from the first moment, also offline.
 */
interface Store {
  rules: Pick<MySeasons, 'policy' | 'countries'>;
  /** What this person's plan and workspace allow. */
  themes: boolean;
  greeting: boolean;
}
const KEY = 'seasons.v1';
const PATH = `/v1/calendy/seasons?tz=${encodeURIComponent(DEVICE_ZONE)}`;
let store: Store | null = null;
const listeners = new Set<() => void>();

export function seasonStore(): Store {
  if (store) return store;
  try {
    const v = JSON.parse(Storage.getItemSync(KEY) ?? 'null') as Store | null;
    if (v?.rules?.policy) return (store = v);
  } catch {
    /* unreadable: start from the defaults */
  }
  return (store = {
    rules: { policy: DEFAULT_SEASON_POLICY, countries: [countryOfTimeZone(DEVICE_ZONE)] },
    themes: true,
    greeting: true,
  });
}
function update(patch: Partial<Store>) {
  const next = { ...seasonStore(), ...patch };
  if (JSON.stringify(next) === JSON.stringify(store)) return;
  store = next;
  Storage.setItemSync(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}
export const useSeasonStore = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    seasonStore,
    seasonStore,
  );

/** Keeps the rules fresh: at start, after a reconnect, and when the console changes them. */
export function SeasonsSync() {
  const { engine } = useWorkspace();
  const { e: mine } = useMyEntitlements();
  useEffect(() => {
    if (mine)
      update({
        themes: featureUsable(mine, 'personalisation.occasion_themes'),
        greeting: featureUsable(mine, 'personalisation.greeting'),
      });
  }, [mine]);
  useEffect(() => {
    const show = (r: MySeasons | undefined) =>
      r && update({ rules: { policy: r.policy, countries: r.countries } });
    void engine.calendyLoad<MySeasons>(PATH).then(show);
    return engine.events.on('calendy', () => void engine.calendyCached<MySeasons>(PATH).then(show));
  }, [engine]);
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
  const today = calendyDate(new Date(useNow(60_000)), DEVICE_ZONE);
  return useMemo(
    () =>
      s.themes
        ? activeSeason(today, s.rules.policy, s.rules.countries, { theme: season.theme })
        : null,
    [s, today, season.theme],
  );
}
