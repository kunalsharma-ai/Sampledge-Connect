/**
 * The Work | Connect switch animation (docs/navigation.md → "Switch animation").
 *
 * Only a person's own tap on the switch plays it. A link, notification, Back or shortcut that
 * moves the menu to the other side switches quietly, so the app never flashes on its own.
 * The animation is a picture laid over the app: it never blocks clicks and never delays the
 * switch itself (the menu and screen change at once underneath it).
 */
import type { MenuSide } from '../components/workspace/modules';

export interface SideTransition {
  /** Increases on every play, so a quick second tap restarts the animation cleanly. */
  id: number;
  to: MenuSide;
  /** Where the tap was (viewport px): the Connect burst starts there. */
  x: number;
  y: number;
}

/** How long each side's animation runs, in ms. The overlay is removed after this. */
export const SIDE_TRANSITION_MS: Record<MenuSide, number> = {
  work: 560,
  social: 680,
  business: 600,
};

/**
 * With reduced motion (device setting or Appearance → Motion) a gentler picture plays instead of
 * nothing: a soft colour wash and the side's chip fading in and out, no movement or scaling.
 */
export const SIDE_TRANSITION_GENTLE_MS = 520;

/** How long a play lasts: the full picture, or the gentle one under reduced motion. */
export function sideTransitionMs(to: MenuSide, gentle: boolean): number {
  return gentle ? SIDE_TRANSITION_GENTLE_MS : SIDE_TRANSITION_MS[to];
}

let seq = 0;
const listeners = new Set<(t: SideTransition) => void>();

export function playSideTransition(to: MenuSide, origin?: { x: number; y: number } | null) {
  const w = typeof window === 'undefined' ? 0 : window.innerWidth;
  const h = typeof window === 'undefined' ? 0 : window.innerHeight;
  const t: SideTransition = { id: ++seq, to, x: origin?.x ?? w / 2, y: origin?.y ?? h / 2 };
  listeners.forEach((l) => l(t));
}

export function onSideTransition(l: (t: SideTransition) => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Radius that covers the whole viewport from (x, y): the farthest corner. */
export function coverRadius(x: number, y: number, w: number, h: number): number {
  const dx = Math.max(x, w - x);
  const dy = Math.max(y, h - y);
  return Math.ceil(Math.hypot(dx, dy));
}

/**
 * Fixed sparkle layout for the Connect burst: evenly spread angles with a little deterministic
 * wobble (no Math.random, so every play looks the same and tests are stable).
 */
export function sparkles(
  count = 18,
): { angle: number; dist: number; size: number; delay: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const wobble = ((i * 37) % 11) / 11; // 0..1, fixed
    return {
      angle: Math.round((360 / count) * i + wobble * 14),
      dist: Math.round(150 + wobble * 190),
      size: Math.round(10 + ((i * 5) % 4) * 4),
      delay: Math.round(wobble * 90),
    };
  });
}
