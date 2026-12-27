/**
 * Worlds (docs/games-hub.md → 3D and 2D): a game says once what stands where, and both pictures
 * are drawn from it. In 3D every thing is a model (three/models.ts), in 2D a drawing (`sprites`).
 * Metres; x is right, y is up and z comes towards you.
 */
import type { AdventureEvent, GameRun } from '@sampledge/contracts';
import type { Aim } from './aim.js';
import { H, W, sky, type Ctx } from './kit.js';

export interface Thing {
  /** Its model in 3D and its drawing in 2D. */
  m: string;
  x: number;
  y: number;
  z: number;
  /** Turns (radians) and size; `wide` and `tall` stretch it. */
  rx?: number;
  ry?: number;
  rz?: number;
  s?: number;
  wide?: number;
  tall?: number;
  /** Only in one of the two pictures (a hero is many parts in 3D and one drawing in 2D). */
  only?: '2d' | '3d';
  /** Drawn first in 2D, straight onto the picture (a table top with depth). */
  paint?(c: Ctx, to: Project): void;
}
export interface Look {
  x: number;
  y: number;
  z: number;
  /** Where it looks. */
  tx: number;
  ty: number;
  tz: number;
  fov?: number;
}
export interface Moment<S> {
  s: S;
  p: S;
  k: number;
  time: number;
  tick: number;
  aim?: Aim | null;
}
export interface Backdrop {
  /** Sky from top to bottom, and the light. */
  sky: readonly string[];
  sun: string;
  ground: string;
  power?: number;
  fill?: number;
  /** Fades to the last sky colour between these distances. */
  fog?: readonly [number, number];
  stars?: boolean;
  snow?: boolean;
  /** Where the sun stands, seen from what the camera looks at. */
  from?: readonly [number, number, number];
}
export interface Burst {
  x: number;
  y: number;
  z: number;
  color: string;
  n?: number;
  speed?: number;
  shake?: number;
}
/** How the 2D picture is laid out. */
export type Flat =
  /** From behind: things shrink with distance to `horizon` (0..1 of the height). */
  | { kind: 'chase'; horizon: number; zoom: number }
  /** From the side or from above, `scale` pixels a metre, `drop` pixels lower. `given`: drawn in the order the things come in, not back to front. */
  | { kind: 'front' | 'top'; scale: number; lift?: number; drop?: number; given?: boolean };
export interface World<S extends GameRun> {
  back(s: S): Backdrop;
  things(f: Moment<S>): Thing[];
  camera(f: Moment<S>): Look;
  /** Another place to look from in 2D. */
  camera2?(f: Moment<S>): Look;
  flat: Flat;
  sprites: Record<string, Sprite>;
  /** Behind everything in 2D. */
  under?(c: Ctx, f: Moment<S>, to: Project): void;
  /** Puffs of colour in 3D (2D has the painter's `fx`). */
  bursts?(e: AdventureEvent, s: S): Burst | null;
}
/** Draws one thing standing at 0, 0; `u` is pixels a metre. */
export type Sprite = (c: Ctx, u: number, t: Thing, time: number) => void;
export type Project = (
  x: number,
  y: number,
  z: number,
) => { x: number; y: number; u: number } | null;

export function projector(flat: Flat, look: Look): Project {
  if (flat.kind === 'chase')
    return (x, y, z) => {
      const deep = look.z - z;
      if (deep < 1.2) return null;
      const u = (flat.zoom * W) / deep;
      return { x: W / 2 + (x - look.x) * u, y: H * flat.horizon + (look.y - y) * u, u };
    };
  const u = flat.scale;
  if (flat.kind === 'front')
    return (x, y) => ({ x: W / 2 + (x - look.tx) * u, y: H / 2 - (y - look.ty) * u, u });
  return (x, y, z) => ({
    x: W / 2 + (x - look.tx) * u,
    y: H / 2 + (flat.drop ?? 0) + (z - look.tz) * u - y * u * (flat.lift ?? 0.6),
    u,
  });
}
/** The 2D picture of a world. */
export function drawWorld<S extends GameRun>(c: Ctx, w: World<S>, f: Moment<S>) {
  const to = projector(w.flat, w.camera2?.(f) ?? w.camera(f));
  sky(c, [...w.back(f.s).sky]);
  w.under?.(c, f, to);
  const list = w.things(f).filter((t) => t.only !== '3d' && w.sprites[t.m]);
  if (w.flat.kind === 'chase' || (w.flat.kind === 'top' && !w.flat.given))
    list.sort((a, b) => a.z - b.z);
  for (const t of list) {
    const at = to(t.x, t.y, t.z);
    if (!at || at.x < -300 || at.x > W + 300 || at.u < 0.8) continue;
    t.paint?.(c, to);
    c.save();
    c.translate(at.x, at.y);
    if (t.rz) c.rotate(-t.rz);
    if (t.wide || t.tall) c.scale(t.wide ?? 1, t.tall ?? 1);
    w.sprites[t.m]!(c, at.u * (t.s ?? 1), t, f.time);
    c.restore();
  }
}
