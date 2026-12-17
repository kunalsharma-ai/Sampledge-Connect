'use client';
import * as React from 'react';
import { useAccountView } from './auth';

/**
 * Listens for an app-wide "open this" event (`window.dispatchEvent(new CustomEvent(name))`),
 * but only in the account that is on screen.
 *
 * Both accounts stay mounted side by side (docs/unified-app.md), so every dialog host exists
 * twice. Dialogs render in a portal on <body>, outside the hidden account's
 * `.sc-account-hidden` frame, so when both hosts answered the same event, two copies of the
 * same dialog opened on top of each other (Recently Deleted, Appearance "Change", group info,
 * feature guides…). The hidden account ignores these events; it keeps only its own live
 * pop-ups (banners, incoming calls), which are not driven from here.
 */
export function useOnScreenEvent<T = unknown>(name: string, handler: (detail: T) => void) {
  const { visible } = useAccountView();
  const live = React.useRef({ visible, handler });
  live.current = { visible, handler };
  React.useEffect(() => {
    const on = (e: Event) => {
      if (!live.current.visible) return;
      live.current.handler((e as CustomEvent<T>).detail);
    };
    window.addEventListener(name, on);
    return () => window.removeEventListener(name, on);
  }, [name]);
}
