import { THREE } from '@sampledge/game-boards/three';
import { bell, dice, glow, mix, smooth, type Model } from './shade';

/**
 * Two spirals that meet. Every point feels the pull of both galaxies, step by step, and the galaxies
 * feel each other's; the points do not pull (the method of Toomre and Toomre, 1972). Worked out
 * once on the device and kept as pictures in time.
 */
export const KEPT = 72;
const STEPS = 9;
const DT = 0.034;
const SOFT = 0.055;
interface Body {
  x: number[];
  v: number[];
  mass: number;
  /** The tilt of its disc. */
  tilt: THREE.Euler;
  wide: number;
}
/** Pull towards a galaxy whose dark halo makes the orbits of stars equally fast far out. */
const pull = (mass: number, r2: number) => mass / ((r2 + SOFT) * Math.sqrt(r2 + SOFT) + 0.35 * r2);

export function workOut(each: number) {
  const d = dice('two galaxies');
  const a: Body = { x: [-1.75, 0.16, 0.5], v: [0.4, -0.03, -0.2], mass: 0.8, tilt: new THREE.Euler(0.5, 0, 0.35), wide: 0.62 };
  const b: Body = { x: [1.4, -0.13, -0.4], v: [-0.32, 0.025, 0.16], mass: 1, tilt: new THREE.Euler(-0.35, 0, -0.75), wide: 0.78 };
  const n = each * 2;
  const p = new Float32Array(n * 3);
  const v = new Float32Array(n * 3);
  const tint = new Uint8Array(n * 3);
  const look = new Float32Array(n * 2);
  const at = new THREE.Vector3();
  const go = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const g = i < each ? a : b;
    const old = d() < 0.24;
    const r = old ? Math.abs(bell(d)) * 0.16 + 0.004 : 0.07 + (g.wide - 0.07) * d() ** 0.72;
    // Two arms that wind outwards.
    const arm = (Math.floor(d() * 2) * Math.PI + Math.log(r / 0.05) * 2.3 + bell(d) * 0.75) * (old ? 0 : 1);
    const o = old || d() < 0.3 ? d() * 6.2832 : arm;
    at.set(Math.cos(o) * r, bell(d) * (old ? 0.07 * Math.exp(-r * 5) + 0.01 : 0.012), Math.sin(o) * r);
    const speed = Math.sqrt(pull(g.mass, r * r) * r * r);
    // The arms trail: stars run against the way they open.
    go.set(Math.sin(o) * speed, 0, -Math.cos(o) * speed);
    at.applyEuler(g.tilt);
    go.applyEuler(g.tilt);
    p.set([at.x + g.x[0]!, at.y + g.x[1]!, at.z + g.x[2]!], i * 3);
    v.set([go.x + g.v[0]!, go.y + g.v[1]!, go.z + g.v[2]!], i * 3);
    const hot = !old && d() < 0.06;
    tint.set(old ? [255, 214, 160] : hot ? [255, 130, 180] : g === a ? [165, 198, 255] : [205, 216, 255], i * 3);
    look.set([hot ? 0.026 : 0.017, hot ? 0.5 : old ? 0.36 : 0.32], i * 2);
  }
  const frames = new Float32Array(KEPT * n * 3);
  const middles = new Float32Array(KEPT * 6);
  for (let k = 0; k < KEPT; k++) {
    frames.set(p, k * n * 3);
    middles.set([...a.x, ...b.x], k * 6);
    for (let s = 0; s < STEPS; s++) {
      const dx = [0, 1, 2].map((q) => b.x[q]! - a.x[q]!);
      const r2 = dx[0]! ** 2 + dx[1]! ** 2 + dx[2]! ** 2;
      const f = pull(1, r2);
      // Halos that pass through each other slow each other down.
      const drag = 0.75 * Math.exp(-r2 / 0.55);
      for (let q = 0; q < 3; q++) {
        const between = b.v[q]! - a.v[q]!;
        a.v[q]! += DT * (f * b.mass * dx[q]! + drag * between * 0.55);
        b.v[q]! += DT * (-f * a.mass * dx[q]! - drag * between * 0.45);
      }
      for (let i = 0; i < n * 3; i += 3) {
        const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!];
        const [ax, ay, az] = [a.x[0]! - x, a.x[1]! - y, a.x[2]! - z];
        const [bx, by, bz] = [b.x[0]! - x, b.x[1]! - y, b.x[2]! - z];
        const fa = pull(a.mass, ax * ax + ay * ay + az * az) * DT;
        const fb = pull(b.mass, bx * bx + by * by + bz * bz) * DT;
        v[i]! += fa * ax + fb * bx;
        v[i + 1]! += fa * ay + fb * by;
        v[i + 2]! += fa * az + fb * bz;
        p[i]! += v[i]! * DT;
        p[i + 1]! += v[i + 1]! * DT;
        p[i + 2]! += v[i + 2]! * DT;
      }
      for (let q = 0; q < 3; q++) {
        a.x[q]! += a.v[q]! * DT;
        b.x[q]! += b.v[q]! * DT;
      }
    }
  }
  return { frames, middles, tint, look, n };
} // prettier-ignore

export function createMeeting(light: boolean): Model {
  const { frames, middles, tint, look, n } = workOut(light ? 3200 : 13000);
  const now = frames.slice(0, n * 3);
  const dots = glow(now, tint, look);
  dots.u.gain!.value = light ? 1.7 : 0.8;
  const group = new THREE.Group();
  group.add(dots.points);
  const one = new THREE.Vector3();
  const two = new THREE.Vector3();
  const pivot = new THREE.Vector3();
  let t = 0;
  const set = (x: number) => {
    t = x;
    const k = Math.min(KEPT - 1.001, x * (KEPT - 1));
    const [i, f] = [Math.floor(k), k % 1];
    const [p, q] = [i * n * 3, (i + 1) * n * 3];
    for (let j = 0; j < n * 3; j++) now[j] = frames[p + j]! * (1 - f) + frames[q + j]! * f;
    dots.at.needsUpdate = true;
    const m = (o: number) => mix(middles[i * 6 + o]!, middles[(i + 1) * 6 + o]!, f);
    one.set(m(0), m(1), m(2));
    two.set(m(3), m(4), m(5));
    pivot.copy(one).multiplyScalar(0.8).add(two).divideScalar(1.8);
  };
  set(0);
  return {
    group, yaw: 0.25, pitch: 0.62, turns: true, set,
    frame: () => ({ pivot, half: mix(mix(1.65, 1.35, smooth(0, 0.3, t)), 1.75, smooth(0.3, 0.9, t)) }),
    tick: (time) => (dots.u.time!.value = time),
    marks: () => one.distanceTo(two) > 0.5
      ? [{ at: one, text: 'Milky Way', strong: true }, { at: two, text: 'Andromeda', strong: true }] : [],
  };
} // prettier-ignore
