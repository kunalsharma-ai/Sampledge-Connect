'use client';
import * as React from 'react';

/** The same words as the media query in app/site.css → Film. */
const STILL = '(prefers-reduced-motion: reduce), (max-height: 539px)';

/**
 * True when the public pages should hold still: the device asks for less motion, the person chose
 * it in Appearance, or the window is too low for a pinned scene.
 */
export function useStill(): boolean {
  return React.useSyncExternalStore(
    (on) => {
      const q = window.matchMedia(STILL);
      q.addEventListener('change', on);
      const seen = new MutationObserver(on);
      seen.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-motion'],
      });
      return () => {
        q.removeEventListener('change', on);
        seen.disconnect();
      };
    },
    () => window.matchMedia(STILL).matches || document.documentElement.dataset.motion === 'reduced',
    () => false,
  );
}
