'use client';
import * as React from 'react';
import { mySpaceLayout, type MySpacePrefs, type MySpaceSummary } from '@sampledge/contracts';
import { useNet } from './network';
import type { HomeLook } from '@/components/home/mood-hero';

/**
 * MySpace (docs/home.md → MySpace). Prefs live in Appearance → home.myspace, so Customise
 * MySpace is saved to the account, reaches every device live and queues offline like the rest
 * of the dashboard look.
 */
export function useMySpacePrefs(look: HomeLook) {
  const prefs: MySpacePrefs = look.prefs.myspace ?? {};
  const set = React.useCallback(
    (patch: Partial<MySpacePrefs> | null) =>
      look.setPrefs({ myspace: patch ? { ...prefs, ...patch } : undefined }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look.setPrefs, JSON.stringify(prefs)],
  );
  const layout = React.useMemo(() => mySpaceLayout(prefs), [prefs]);
  return { prefs, set, layout };
}
export type MySpacePrefsApi = ReturnType<typeof useMySpacePrefs>;

/** Radar, Memory Lane, events and trending in one call; refetched when they could change. */
export function useMySpaceSummary(enabled: boolean) {
  return useNet<MySpaceSummary>(enabled ? '/v1/network/myspace' : null, [
    'connections',
    'follows',
    'blocks',
    'posts',
    'statuses',
    'communities',
  ]);
}

/**
 * Mounts its children once they are near the screen, so widgets further down (games,
 * streaks, avatar, feed pages) only ask the server when someone scrolls to them.
 */
export function useNearScreen<T extends Element>(margin = '400px') {
  const ref = React.useRef<T>(null);
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    if (near) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return setNear(true);
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near, margin]);
  return { ref, near };
}
