'use client';
import * as React from 'react';

/**
 * How somebody likes to play: the game over the whole screen, or inside the app
 * (docs/games-hub.md → Full screen). Kept on this device and used for every game.
 */
export type PlayScreen = 'full' | 'normal';
const KEY = 'sc.games.screen';

export function readPlayScreen(): PlayScreen {
  try {
    return localStorage.getItem(KEY) === 'full' ? 'full' : 'normal';
  } catch {
    return 'normal';
  }
}
function savePlayScreen(v: PlayScreen) {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* private mode: it holds until the game is closed */
  }
}

const keepNormal = () => savePlayScreen('normal');

/**
 * Over the app's menus (up to 40), under dialogs (50 and up), so those can still be answered.
 * Goes with `data-play-full` on the same element: it lifts the app's main area over the menus.
 */
export const FULL_SCREEN =
  'fixed inset-0 z-[48] m-0 max-w-none overflow-y-auto bg-bg lg:max-w-none';

/**
 * Something over the whole screen. It always fills the window by itself; where the browser allows it,
 * the window fills the display too. An iPhone allows that only for videos, and a dashboard may not
 * pass it on to the page inside it: there it still covers everything SampConnect has.
 * The page is what goes full screen, not the game or the book, so dialogs stay visible.
 * `onOut`: somebody left with Escape or the browser's own button.
 */
export function useWholeScreen(onOut?: () => void) {
  const [full, setFull] = React.useState(false);
  /** The browser went full screen for this, so leaving it gives it back. */
  const asked = React.useRef(false);

  const enter = React.useCallback(() => {
    setFull(true);
    // Whoever had the browser in full screen already keeps it that way afterwards.
    if (document.fullscreenElement) return;
    const go = document.documentElement.requestFullscreen?.();
    void go?.then(
      () => {
        asked.current = true;
      },
      () => undefined,
    );
  }, []);
  const giveBack = React.useCallback(() => {
    if (asked.current && document.fullscreenElement)
      void document.exitFullscreen().catch(() => undefined);
    asked.current = false;
  }, []);
  const leave = React.useCallback(() => {
    setFull(false);
    giveBack();
  }, [giveBack]);

  React.useEffect(() => giveBack, [giveBack]);
  const out = React.useRef(onOut);
  out.current = onOut;
  React.useEffect(() => {
    // Escape or the browser's own button.
    const on = () => {
      if (document.fullscreenElement || !asked.current) return;
      asked.current = false;
      setFull(false);
      out.current?.();
    };
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  return { full, enter, leave };
}

/** Full screen for a game, as somebody left it the last time. */
export function usePlayScreen() {
  const { full, enter, leave } = useWholeScreen(keepNormal);
  React.useEffect(() => {
    if (readPlayScreen() === 'full') enter();
  }, [enter]);
  const toggle = React.useCallback(() => {
    savePlayScreen(full ? 'normal' : 'full');
    if (full) leave();
    else enter();
  }, [full, enter, leave]);
  return { full, toggle };
}

/** For the game's root in full screen: its children keep their height, and the board fits the window. */
export const FIT_SCREEN =
  '[&>*]:shrink-0 [&>*:not(:first-child)]:mx-auto [&>*:not(:first-child)]:w-full [&>*:not(:first-child)]:max-w-[var(--play-w,100%)]';

/**
 * Boards grow with their width, so on a wide screen they would be taller than the window. This finds
 * the widest board that still fits in height, and again when the window or the game changes.
 */
export function useFitScreen(root: React.RefObject<HTMLElement | null>, on: boolean) {
  React.useLayoutEffect(() => {
    const el = root.current;
    if (!on || !el) return;
    let last = '';
    const fit = () => {
      const now = `${el.clientWidth}x${el.clientHeight}:${el.scrollHeight}`;
      if (now === last) return;
      const at = el.scrollTop;
      const widest = el.clientWidth;
      for (const c of el.children) (c as HTMLElement).style.removeProperty('zoom');
      // A phone is narrow already: there the page scrolls.
      if (widest < 640) return void el.style.removeProperty('--play-w');
      /** What does not fit, in px. How to play stands last, and may wait below the edge. */
      const over = (w: number) => {
        el.style.setProperty('--play-w', `${w}px`);
        const end = el.lastElementChild;
        const rest = end instanceof HTMLDetailsElement ? end.offsetHeight + 16 : 0;
        return el.scrollHeight - rest - el.clientHeight;
      };
      let best = widest;
      let least = over(widest);
      // Some boards stop growing before the window ends, so every step is tried until one fits.
      for (let w = widest - 48; w >= 380 && least > 1; w -= 48) {
        const o = over(w);
        if (o < least) [best, least] = [w, o];
      }
      over(best);
      // Flat boards with a size of their own fit at no width: those are drawn smaller.
      const card = el.children[1] as HTMLElement | undefined;
      if (card && least > 1 && !(card instanceof HTMLDetailsElement))
        card.style.zoom = String(Math.max(0.7, 1 - least / card.offsetHeight));
      el.scrollTop = at;
      last = `${el.clientWidth}x${el.clientHeight}:${el.scrollHeight}`;
    };
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    for (const c of el.children) seen.observe(c);
    // The board comes in after the frame.
    const more = new MutationObserver(() => {
      for (const c of el.children) seen.observe(c);
      fit();
    });
    more.observe(el, { childList: true });
    return () => {
      seen.disconnect();
      more.disconnect();
      el.style.removeProperty('--play-w');
      for (const c of el.children) (c as HTMLElement).style.removeProperty('zoom');
    };
  }, [root, on]);
}
