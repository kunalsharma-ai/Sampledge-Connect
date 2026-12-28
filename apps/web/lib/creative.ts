'use client';
import * as React from 'react';
import {
  EMPTY_CREATIVE_PREFS,
  pushCreativeRecent,
  toggleCreativeFavourite,
  type CreativePrefs,
} from '@sampledge/contracts';
import type * as Library from '@sampledge/contracts/emoji-library';
import { useAppearance } from './appearance';

export type EmojiLibraryModule = typeof Library;
let loaded: EmojiLibraryModule | null = null;
let loading: Promise<EmojiLibraryModule> | null = null;

/** The full emoji library, fetched the first time a picker opens and kept for the page. */
export function useEmojiLibrary(): EmojiLibraryModule | null {
  const [lib, setLib] = React.useState(loaded);
  React.useEffect(() => {
    if (lib) return;
    let on = true;
    loading ??= import('@sampledge/contracts/emoji-library');
    loading.then(
      (m) => {
        loaded = m;
        if (on) setLib(m);
      },
      () => {
        // Offline before it was ever loaded: try again at the next open.
        loading = null;
      },
    );
    return () => {
      on = false;
    };
  }, [lib]);
  return lib;
}

/**
 * Whether this device can draw an emoji itself. Checked only for recent ones. Those it can't
 * draw are left out of the plain emoji lists (their 3D pictures still show).
 */
const drawable = new Map<string, boolean>();
let probe: CanvasRenderingContext2D | null = null;
export function canDraw(x: { e: string; recent: boolean }): boolean {
  if (!x.recent || typeof document === 'undefined') return true;
  let ok = drawable.get(x.e);
  if (ok === undefined) {
    if (!probe) {
      const c = document.createElement('canvas');
      c.width = c.height = 24;
      probe = c.getContext('2d', { willReadFrequently: true });
      if (probe) {
        probe.textBaseline = 'top';
        probe.font = '18px sans-serif';
      }
    }
    // A device without the emoji draws a one-colour box; real emoji have colours.
    const colours = (s: string) => {
      if (!probe) return true;
      probe.clearRect(0, 0, 24, 24);
      probe.fillText(s, 0, 2);
      const d = probe.getImageData(0, 0, 24, 24).data;
      for (let i = 0; i < d.length; i += 4)
        if (
          d[i + 3]! > 40 &&
          (Math.abs(d[i]! - d[i + 1]!) > 12 || Math.abs(d[i + 1]! - d[i + 2]!) > 12)
        )
          return true;
      return false;
    };
    ok = colours(x.e);
    drawable.set(x.e, ok);
  }
  return ok;
}

/** Fetches the library while the page is idle, so the first picker opens at once. */
export function preloadEmojiLibrary(): void {
  if (loaded || loading) return;
  const go = () => {
    loading ??= import('@sampledge/contracts/emoji-library');
    loading.then(
      (m) => void (loaded = m),
      () => void (loading = null),
    );
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 8000 });
  else setTimeout(go, 3000);
}

/** Recents, favourites, collections and skin tone; saved with your appearance (syncs, offline). */
export function useCreativePrefs() {
  const { appearance, choose } = useAppearance();
  const prefs = appearance.creative ?? EMPTY_CREATIVE_PREFS;
  const live = React.useRef(prefs);
  live.current = prefs;
  const update = React.useCallback(
    (fn: (p: CreativePrefs) => CreativePrefs) => {
      live.current = fn(live.current);
      choose({ creative: live.current });
    },
    [choose],
  );
  return {
    prefs,
    update,
    used: React.useCallback((ref: string) => update((p) => pushCreativeRecent(p, ref)), [update]),
    favourite: React.useCallback(
      (ref: string) => update((p) => toggleCreativeFavourite(p, ref)),
      [update],
    ),
  };
}
