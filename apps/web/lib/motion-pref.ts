/**
 * Whether movement should stay off: Settings → Appearance → Animations, else the device. For
 * scripts; CSS has `html[data-motion]` and React components MotionPreference (preferences.tsx).
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return true;
  const pref = document.documentElement.getAttribute('data-motion');
  if (pref === 'reduced') return true;
  if (pref === 'full') return false;
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
