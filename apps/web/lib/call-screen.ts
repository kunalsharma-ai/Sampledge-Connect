'use client';
import * as React from 'react';

/**
 * A call screen (incoming call, voice or video call) came up over the app.
 *
 * Profile cards, full profiles and Followers / Following / Connections lists are modal
 * dialogs. When one was still open under a call screen, it kept the page's focus and made
 * everything outside it unclickable (the browser passed the clicks through to the hidden
 * profile): Accept and End did nothing, and pressing End opened that profile's Connections list
 * over the call. Call screens announce themselves with this event and those layers close.
 */
export const CALL_SCREEN_EVENT = 'sc:call-screen';

/** Call screens up right now, over both accounts on the page. */
let openScreens = 0;
const watchers = new Set<() => void>();
const watch = (cb: () => void) => {
  watchers.add(cb);
  return () => void watchers.delete(cb);
};
const countScreens = (by: 1 | -1) => {
  openScreens += by;
  // app/globals.css moves toasts and message pop-ups off the call's buttons.
  document.documentElement.toggleAttribute('data-call-screen', openScreens > 0);
  watchers.forEach((cb) => cb());
};

/** Announces a call screen while `open` (once each time it comes up). */
export function useAnnounceCallScreen(open: boolean) {
  React.useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new CustomEvent(CALL_SCREEN_EVENT));
    countScreens(1);
    return () => countScreens(-1);
  }, [open]);
}

/**
 * Whether a call screen covers the app. Tips and prompts in the corners wait for it to close:
 * they would sit on top of the hang-up and answer buttons.
 */
export function useCallScreenOpen(): boolean {
  return React.useSyncExternalStore(
    watch,
    () => openScreens > 0,
    () => false,
  );
}

/** Runs `close` whenever a call screen comes up (in either account). */
export function useCloseOnCallScreen(close: () => void) {
  const ref = React.useRef(close);
  ref.current = close;
  React.useEffect(() => {
    const on = () => ref.current();
    window.addEventListener(CALL_SCREEN_EVENT, on);
    return () => window.removeEventListener(CALL_SCREEN_EVENT, on);
  }, []);
}

/**
 * When a call ends (or you leave it) while its screen is showing, land in that call's chat,
 * where the "call ended" line and its minutes are, not on whatever was open before the call.
 * A call you had minimized leaves you where you are.
 */
export function useReturnToChatAfterCall(
  screen: { conversationId: string; minimized: boolean } | null,
  openChat: (conversationId: string) => void,
) {
  const last = React.useRef<{ conversationId: string; minimized: boolean } | null>(null);
  const open = React.useRef(openChat);
  open.current = openChat;
  const conversationId = screen?.conversationId ?? null;
  const minimized = screen?.minimized ?? false;
  React.useEffect(() => {
    const was = last.current;
    last.current = conversationId ? { conversationId, minimized } : null;
    if (was && !conversationId && !was.minimized) open.current(was.conversationId);
  }, [conversationId, minimized]);
}
