'use client';
import * as React from 'react';
import dynamic from 'next/dynamic';

/**
 * A window or sheet whose code loads the first time it is needed, not with the app
 * (docs/navigation.md → Loading sections). `needed` reads the props: until it says yes once,
 * nothing is loaded or drawn. After that it stays mounted, so closing animations still play.
 */
export function onDemand<P extends object>(
  load: () => Promise<React.ComponentType<P>>,
  needed: (props: P) => boolean,
): React.FC<P> {
  const Part = dynamic<P>(load, { ssr: false });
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
