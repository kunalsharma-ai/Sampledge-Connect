import type { THREE } from '@sampledge/game-boards/three';

/** How much of a picture lies under floating panels, in pixels from each side. */
export interface Inset {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export const NO_INSET: Inset = { left: 0, right: 0, top: 0, bottom: 0 };

/**
 * The picture fills the screen, but what it shows stands in the middle of the part that no panel
 * covers (docs/learning-hub.md → Full screen). Panels that open or close slide it over.
 */
export function createInset(host: HTMLElement) {
  let goal = NO_INSET;
  let x = 0;
  let y = 0;
  const w = () => Math.max(1, host.clientWidth);
  const h = () => Math.max(1, host.clientHeight);
  const aim = () => [(goal.left - goal.right) / 2, (goal.top - goal.bottom) / 2] as const;
  const api = {
    /** True when it changed. */
    set(i: Inset) {
      const same = (Object.keys(goal) as (keyof Inset)[]).every((k) => goal[k] === i[k]);
      goal = i;
      return !same;
    },
    /** Width and height that stay free, never less than a third of the picture. */
    free: () => [
      Math.max(w() / 3, w() - goal.left - goal.right),
      Math.max(h() / 3, h() - goal.top - goal.bottom),
    ] as const, // prettier-ignore
    /** What is covered: no name is written there. */
    covered: () => goal,
    /** Slides on; true while it moves. */
    tick(dt: number, still: boolean) {
      const [gx, gy] = aim();
      const k = still ? 1 : Math.min(1, dt * 6);
      x += (gx - x) * k;
      y += (gy - y) * k;
      if (Math.hypot(gx - x, gy - y) >= 0.4) return true;
      [x, y] = [gx, gy];
      return false;
    },
    /** Where the middle stands now, away from the middle of the whole picture. */
    shift: () => [x, y] as const,
    apply(camera: THREE.PerspectiveCamera) {
      camera.setViewOffset(w(), h(), -x, -y, w(), h());
    },
  };
  return api;
}
