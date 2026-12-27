'use client';
import * as React from 'react';
import { TYPING_IDLE_MS, TYPING_REFRESH_MS, type TypingActivity } from '@sampledge/contracts';
import type { TypingPerson } from '@sampledge/ui';
import type { SyncEngine } from '@sampledge/offline';
import type { DirectoryEntry } from './engine';
import { avatarOf, nameOf } from '@/components/workspace/helpers';

/**
 * Typing dots, the sending half (docs/presence.md → Typing). Call `ping()` on every keystroke:
 * it says "typing" once, repeats it every TYPING_REFRESH_MS while the person keeps writing (so
 * the dots never lapse mid-sentence), and says "stopped" after TYPING_IDLE_MS of quiet, on
 * send (`stop()`), when the chat changes (`resetKey`) and when the page is closed.
 * Never a push notification: this only reaches people with the chat open.
 */
export function useTypingSignal(onTyping: (typing: boolean) => void, resetKey?: string | null) {
  const sendRef = React.useRef(onTyping);
  sendRef.current = onTyping;
  // The function that said "typing", so "stopped" reaches the same chat after a switch.
  const activeSend = React.useRef<((typing: boolean) => void) | null>(null);
  const lastSent = React.useRef(0);
  const idle = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = React.useCallback(() => {
    if (idle.current) clearTimeout(idle.current);
    idle.current = null;
    const send = activeSend.current;
    activeSend.current = null;
    lastSent.current = 0;
    send?.(false);
  }, []);

  const ping = React.useCallback(() => {
    const now = Date.now();
    if (!activeSend.current || now - lastSent.current >= TYPING_REFRESH_MS) {
      activeSend.current = sendRef.current;
      lastSent.current = now;
      sendRef.current(true);
    }
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(stop, TYPING_IDLE_MS);
  }, [stop]);

  React.useEffect(() => stop, [resetKey, stop]);
  React.useEffect(() => {
    window.addEventListener('pagehide', stop);
    return () => window.removeEventListener('pagehide', stop);
  }, [stop]);

  return { ping, stop };
}

/** Says "recording" or "uploading a file" for as long as `activity` is set. */
export function useActivitySignal(
  activity: TypingActivity | null,
  onTyping: (typing: boolean, activity?: TypingActivity) => void,
  resetKey?: string | null,
) {
  const sendRef = React.useRef(onTyping);
  sendRef.current = onTyping;
  React.useEffect(() => {
    if (!activity) return;
    const send = sendRef.current; // "stopped" reaches the same chat after a switch
    send(true, activity);
    const t = setInterval(() => send(true, activity), TYPING_REFRESH_MS);
    return () => {
      clearInterval(t);
      send(false);
    };
  }, [activity, resetKey]);
}

/** What the only person in `ids` is doing when it isn't writing. */
export function useTypingActivity(
  engine: SyncEngine,
  conversationId: string | null | undefined,
  ids: readonly string[],
): TypingActivity | undefined {
  const only = ids.length === 1 ? ids[0]! : null;
  const read = () =>
    conversationId && only ? engine.typingActivity(conversationId, only) : undefined;
  return React.useSyncExternalStore(
    React.useCallback((fn: () => void) => engine.onTyping(fn), [engine]),
    read,
    () => undefined,
  );
}

/**
 * Ids of the people typing in a chat right now. The component redraws only when that changes:
 * the engine says so, there is no timer here (a timer in the workspace redrew the whole app
 * twice a second).
 */
export function useTypingIds(
  engine: SyncEngine,
  conversationId: string | null | undefined,
): string[] {
  const key = React.useSyncExternalStore(
    React.useCallback((fn: () => void) => engine.onTyping(fn), [engine]),
    () => (conversationId ? engine.typingIn(conversationId).join(',') : ''),
    () => '',
  );
  return React.useMemo(() => (key ? key.split(',') : []), [key]);
}

/**
 * Typing dots, the showing half: who is typing in `conversationId` right now (not you, not
 * people you hide), with names and photos for `<TypingBubble>` / `<TypingIndicator>`.
 */
export function useTypingPeople(
  engine: SyncEngine,
  conversationId: string | null | undefined,
  me: string,
  directory: Map<string, DirectoryEntry>,
  hide?: (userId: string) => boolean,
): TypingPerson[] {
  const ids = useTypingIds(engine, conversationId).filter((id) => id !== me && !hide?.(id));
  const activity = useTypingActivity(engine, conversationId, ids);
  return ids.map((id) => ({
    id,
    name: nameOf(id, directory),
    src: avatarOf(id, directory),
    activity,
  }));
}
