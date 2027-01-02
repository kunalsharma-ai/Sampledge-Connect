'use client';
import * as React from 'react';
import dynamic from 'next/dynamic';
import { isStaleBuildError } from './client-errors';
import { API_URL } from './config';

const AGAIN_MS = 3000;
const serverAnswers = () =>
  fetch(`${API_URL}/health/live`, { cache: 'no-store' }).then(
    (r) => r.ok,
    () => false,
  );
/** The connection is back, or it is time to look again. */
const backOrSoon = () =>
  new Promise<void>((done) => {
    const go = () => {
      clearTimeout(timer);
      window.removeEventListener('online', go);
      done();
    };
    const timer = setTimeout(go, AGAIN_MS);
    window.addEventListener('online', go);
  });

/**
 * Loads a part that sits around the whole app. Without a connection it waits and tries again:
 * an error here would take the whole app down. With the server there and the file gone (an
 * update), the error goes on and the page reloads once (components/error-boundary.tsx).
 */
export const steady =
  <T,>(load: () => Promise<T>) =>
  async (): Promise<T> => {
    for (;;) {
      try {
        return await load();
      } catch (e) {
        if (!isStaleBuildError(e) || (await serverAnswers())) throw e;
        await backOrSoon();
      }
    }
  };

/**
 * A window or sheet whose code loads the first time it is needed, not with the app
 * (docs/navigation.md → Loading sections). `needed` reads the props: until it says yes once,
 * nothing is loaded or drawn. After that it stays mounted, so closing animations still play.
 */
export function onDemand<P extends object>(
  load: () => Promise<React.ComponentType<P>>,
  needed: (props: P) => boolean,
): React.FC<P> {
  const Part = dynamic<P>(steady(load), { ssr: false });
  return function OnDemand(props: P) {
    const now = needed(props);
    const [used, setUsed] = React.useState(now);
    if (now && !used) setUsed(true);
    return used || now ? <Part {...props} /> : null;
  };
}

/** Runs once when the browser has nothing better to do, a while after the screen is usable. */
export function whenIdle(run: () => void, waitMs = 2000): () => void {
  let idle = 0;
  const timer = setTimeout(() => {
    if (typeof requestIdleCallback === 'function')
      idle = requestIdleCallback(run, { timeout: 8000 });
    else run();
  }, waitMs);
  return () => {
    clearTimeout(timer);
    if (idle) cancelIdleCallback(idle);
  };
}
