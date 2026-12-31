'use client';
import * as React from 'react';

/**
 * How somebody likes to play: the game over the whole screen, or inside the app
 * (docs/games-hub.md → Full view and normal). Kept on this device and used for every game.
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

/** What is chosen now, for a switch outside the game. */
export function usePlayScreenChoice() {
  const [view, setView] = React.useState<PlayScreen>('normal');
  React.useEffect(() => setView(readPlayScreen()), []);
  const choose = React.useCallback((v: PlayScreen) => {
    savePlayScreen(v);
    setView(v);
  }, []);
  return [view, choose] as const;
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

/** Escape leaves the full view, also from a text box. The browser does it itself when the display is filled. */
export function useEscapeFull(on: boolean, leave: () => void) {
  React.useEffect(() => {
    if (!on) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || document.fullscreenElement) return;
      // Whatever lies over the game closes first.
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      leave();
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [on, leave]);
}

/**
 * Boards that keep a size of their own look small in a large window: this draws them larger, and
 * those that are a little too tall smaller, to what fits under the game's bar. It only ever gets smaller afterwards, so the next question does not jump.
 */
export function useGrowScreen(inner: React.RefObject<HTMLElement | null>, on: boolean) {
  React.useLayoutEffect(() => {
    const el = inner.current;
    const room = el?.parentElement;
    if (!on || !el || !room) return;
    let most = 1.6;
    let win = '';
    const fit = () => {
      const now = `${innerWidth}x${innerHeight}`;
      if (now !== win) most = 1.6;
      win = now;
      el.style.removeProperty('zoom');
      // A phone is filled already, and 3D boards fill the window themselves.
      if (innerWidth < 640 || el.querySelector('canvas') || !el.offsetHeight) return;
      // The whole window under the bar, also while the board is still taller than that.
      const space = innerHeight - (room.offsetTop || 0);
      for (let z = most; z > 0.72; z -= 0.05) {
        el.style.zoom = z.toFixed(2);
        if (el.getBoundingClientRect().height <= space) return void (most = z);
      }
      // Too long in any case: it scrolls, in its own size.
      most = 1;
      el.style.removeProperty('zoom');
    };
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    window.addEventListener('resize', fit);
    return () => {
      seen.disconnect();
      window.removeEventListener('resize', fit);
      el.style.removeProperty('zoom');
    };
  }, [inner, on]);
}

/** For the game's root in full screen: its children (not a chat that floats) keep their height, and the board fits the window. */
export const FIT_SCREEN =
  '[&>*]:shrink-0 [&>*:nth-child(2)]:my-auto [&>*:not(:first-child,.fixed)]:mx-auto [&>*:not(:first-child,.fixed)]:w-full [&>*:not(:first-child,.fixed)]:max-w-[var(--play-w,100%)]';

/**
 * Boards grow with their width, so on a wide screen they would be taller than the window. This finds
 * the widest board that still fits in height, and again when the window or the game changes.
 */
export function useFitScreen(root: React.RefObject<HTMLElement | null>, on: boolean) {
  // A match shows a waiting screen first, so the root can come in later.
  const [el, setEl] = React.useState<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    if (root.current !== el) setEl(root.current);
  });
  React.useLayoutEffect(() => {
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
  }, [el, on]);
}
