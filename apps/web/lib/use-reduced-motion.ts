'use client';
import * as React from 'react';
import { prefersReducedMotion } from './motion-pref';

const listen = (f: () => void) => {
  const m = matchMedia('(prefers-reduced-motion: reduce)');
  m.addEventListener('change', f);
  const seen = new MutationObserver(f);
  seen.observe(document.documentElement, { attributeFilter: ['data-motion'] });
  return () => {
    m.removeEventListener('change', f);
    seen.disconnect();
  };
};
/** `prefersReducedMotion`, live: follows Settings → Appearance → Animations and the device. */
export const useReducedMotion = () =>
  React.useSyncExternalStore(listen, prefersReducedMotion, () => true);
