import { embedQuiet } from './embed';

/**
 * Vibrate where the browser allows it. Browsers refuse (and log an error) until the person has
 * tapped or clicked the page once, so this waits for that instead of calling too early.
 */
export function vibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator) || embedQuiet()) return;
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } })
    .userActivation;
  if (activation && !activation.hasBeenActive) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* not allowed here */
  }
}
