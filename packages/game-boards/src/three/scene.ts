/**
 * 3D scenes for the real-time games (docs/games-hub.md → 3D and 2D). A scene only draws: the
 * rules, the clock, input, sounds and score line are the board's, exactly as in 2D, so a run is
 * worth the same in both.
 */
import type { AdventureEvent, GameRun } from '@sampledge/contracts';
import type { Aim } from '../aim.js';
import type { BoardLook } from '../look.js';
import { THREE, createStage, damp, type Stage } from './kit.js';
import { festiveCatchScene } from './festive-catch.js';
import { racingScene } from './racing.js';
import { tilesScene } from './tiles.js';
import { worldScene } from './world.js';

export interface Frame3<S> {
  s: S;
  p: S;
  /** How far between the two (0..1), seconds since the last frame, time and fractional step. */
  k: number;
  dt: number;
  time: number;
  tick: number;
  aim?: Aim | null;
  /** What the keyboard stands on (games where you choose a thing). */
  cursor?: number | null;
}
/** What a scene does every frame, and what lies under a finger (0..1 across and down). */
export interface Step<S> {
  (f: Frame3<S>): void;
  pick?(x: number, y: number): number | null;
}
export interface SceneParts {
  st: Stage;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  look: BoardLook;
}
export interface SceneDef<S extends GameRun> {
  background: string;
  fov: number;
  /** Builds the world and returns what to do every frame. */
  build(x: SceneParts, first: S): Step<S>;
}
export interface Scene3d<S> {
  update(f: Frame3<S>): void;
  pick?(x: number, y: number): number | null;
  dispose(): void;
}

const SCENES = {
  festivecatch: festiveCatchScene,
  racing: racingScene,
  world: worldScene,
  tiles: tilesScene,
};
export type SceneId = keyof typeof SCENES;

export function openScene<S extends GameRun>(
  id: SceneId,
  host: HTMLElement,
  first: S,
  o: { look: BoardLook; frame(): void; onLost(): void },
): Scene3d<S> {
  const def = SCENES[id]() as unknown as SceneDef<S>;
  let step: Step<S> | null = null;
  const st = createStage(host, {
    background: def.background,
    fov: def.fov,
    want: o.look.quality,
    shadows: true,
    frame: () => o.frame(),
    onLost: o.onLost,
  });
  step = def.build({ st, scene: st.scene, camera: st.camera, look: o.look }, first);
  return { update: (f) => step?.(f), pick: step.pick, dispose: () => st.dispose() };
}

/** Events a scene hasn't acted on yet. */
export function news() {
  const seen = new Set<string>();
  let started = false;
  return (ev: readonly AdventureEvent[]) => {
    const fresh = ev.filter((e) => {
      const k = `${e.at}.${e.k}.${e.x}.${e.y}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    // What happened before the scene opened isn't news.
    if (!started) {
      started = true;
      return [];
    }
    return fresh;
  };
}

/** A camera that is knocked about for a moment (off when the player wants less movement). */
export function shaker(camera: THREE.Camera, calm: boolean) {
  let power = 0;
  return {
    hit: (n: number) => (power = calm ? 0 : Math.max(power, n)),
    step(dt: number) {
      if (power < 0.004) return;
      camera.position.x += (Math.random() - 0.5) * power;
      camera.position.y += (Math.random() - 0.5) * power;
      power = damp(power, 0, 7, dt);
    },
  };
}
