import { THREE } from '@sampledge/game-boards/three';
import {
  MOON_R, SHADE_R, SUN_R, shadowAtMoon, shadowOnEarth, sunAndMoon, type Eclipse,
} from '@/lib/eclipses'; // prettier-ignore
import { axisOf, type Axis, type Vec } from '@/lib/solar-sky';
import { colour, createBall, place, type Maps } from './balls';

/**
 * One eclipse in 3D (docs/solar-system.md → Eclipses), in Earth radii. The shadows are worked out for
 * every point from the real places of the Sun and the Moon; only the empty way between Earth and Moon
 * is drawn shorter, along the shadow, so that both fit in one picture.
 */
export interface EclipseClock {
  id: string;
  from: number;
  to: number;
  ms: number;
  run: boolean;
}
/** Seconds the whole of it takes on screen. */
const LASTS = 34;
/** Earth to Moon as drawn: before the Earth, and behind it. */
const NEAR = 2.7;
const BEHIND = 6;
/** The camera's side when a picture opens (`turn` of the engine). */
export const ECLIPSE_TURN = 0.6;
const RAD = Math.PI / 180;

export interface Shade {
  sunAt: { value: THREE.Vector4 };
  shadeAt: { value: THREE.Vector4 };
  self: { value: THREE.Vector3 };
  blush: { value: number };
}
const shade = (blush: number): Shade => ({
  sunAt: { value: new THREE.Vector4() },
  shadeAt: { value: new THREE.Vector4() },
  self: { value: new THREE.Vector3() },
  blush: { value: blush },
});

export function eclipseScene(e: Eclipse, maps: Maps, light: boolean, still: boolean) {
  const group = new THREE.Group();
  const clock: EclipseClock = { id: e.id, from: e.from, to: e.to, ms: still ? e.peak : e.from, run: !still }; // prettier-ignore
  const solar = e.kind === 'solar';
  // Turned round the pole of the Earth's path, so that the lit side is seen a little from the side.
  const s0 = sunAndMoon(e.peak).sun;
  const yaw = -ECLIPSE_TURN + 0.5 - Math.atan2(s0[1], s0[0]);
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const turned = (v: Vec): Vec => [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
  const at = (v: Vec) => place(turned(v));
  const turnedAxis = (a: Axis): Axis => ({ north: turned(a.north), node: turned(a.node), spin: a.spin }); // prettier-ignore
  const world = (v: THREE.Vector3): Vec => [v.x, v.y, v.z];

  const onEarth = shade(0);
  const onMoon = shade(1);
  const earth = createBall('earth', maps, light, solar ? onEarth : undefined);
  const moon = createBall('moon', maps, light, solar ? undefined : onMoon);
  group.add(earth.group, moon.group);
  earth.need(light ? 100 : 400);
  moon.need(light || solar ? 100 : 400);

  const glass = (hex: string, opacity: number) =>
    new THREE.MeshBasicMaterial({ color: colour(hex), transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }); // prettier-ignore
  /** An open cone of length 1 from the origin along +y. */
  const cone = (from: number, to: number, hex: string, opacity: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(to, from, 1, light ? 48 : 96, 1, true).translate(0, 0.5, 0), glass(hex, opacity)); // prettier-ignore
    group.add(m);
    return m;
  };
  const UP = new THREE.Vector3(0, 1, 0);
  const lay = (m: THREE.Mesh, from: THREE.Vector3, along: THREE.Vector3, length: number) => {
    m.position.copy(from);
    m.quaternion.setFromUnitVectors(UP, along);
    m.scale.set(1, length, 1);
  };
  const marks: { text: string; at: THREE.Vector3; fill: string; r?: number; dot?: boolean; off?: boolean }[] = []; // prettier-ignore
  const mark = (text: string, fill: string, more: { r?: number; dot?: boolean } = {}) => {
    const m: (typeof marks)[number] = { text, at: new THREE.Vector3(), fill, ...more };
    marks.push(m);
    return m;
  };

  // How the Earth lies at a moment: the same turn `createBall` gives it.
  const basis = new THREE.Matrix4();
  const lies = (ms: number, q = new THREE.Quaternion()) => {
    const a = turnedAxis(axisOf('earth', ms));
    const [north, node] = [place(a.north), place(a.node)];
    basis.makeBasis(node, north, node.clone().cross(north));
    return q.setFromRotationMatrix(basis).multiply(new THREE.Quaternion().setFromAxisAngle(UP, a.spin * RAD)); // prettier-ignore
  };

  let draw: (eye?: THREE.Vector3) => void;
  if (solar) {
    const first = shadowOnEarth(e.peak);
    const full = cone(MOON_R, 0.012, '#ffb070', 0.06);
    const part = cone(MOON_R, first.wide, '#7fa8ff', 0.035);
    // The way of the full shadow over the ground, fixed to the ground.
    const way: THREE.Vector3[] = [];
    for (let ms = e.from; ms <= e.to; ms += 60_000) {
      const { lands } = shadowOnEarth(ms);
      if (lands) way.push(at(lands).multiplyScalar(1.003).applyQuaternion(lies(ms).invert()));
    }
    const line =
      way.length > 2
        ? new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(way), way.length, 0.0055, 5),
            new THREE.MeshBasicMaterial({ color: colour('#ffb347'), transparent: true, opacity: 0.85 }), // prettier-ignore
          )
        : null;
    if (line) group.add(line);
    const spot = mark(e.type === 'annular' ? 'A ring of Sun is seen here' : 'The Sun is fully covered here', '#ffd9a0', { r: 5, dot: true }); // prettier-ignore
    const luna = mark('Moon', '#e8ecf8');
    const lamp = mark('To the Sun', '#ffc857');
    draw = (eye) => {
      const x = shadowOnEarth(clock.ms);
      const d = at(x.d);
      const sun = at(x.sun);
      const from = at(x.near).addScaledVector(d, -NEAR);
      const reach = NEAR - (x.lands ? Math.sqrt(1 - x.miss * x.miss) : 0);
      onEarth.sunAt.value.set(sun.x, sun.y, sun.z, SUN_R);
      const m = at(x.moon);
      onEarth.shadeAt.value.set(m.x, m.y, m.z, MOON_R);
      const to = sun.clone().normalize();
      earth.set({ size: 1, at: [0, 0, 0], axis: turnedAxis(axisOf('earth', clock.ms)), turn: axisOf('earth', clock.ms).spin * RAD, sun: to, time: clock.ms / 6e4 % 9e4 }); // prettier-ignore
      const own = turnedAxis(axisOf('moon', clock.ms));
      moon.set({ size: MOON_R, at: world(from), axis: own, turn: own.spin * RAD, sun: to, time: 0 }); // prettier-ignore
      lay(full, from, d, reach);
      lay(part, from, d, reach);
      full.visible = !!x.lands;
      if (line) lies(clock.ms, line.quaternion);
      if (x.lands) spot.at.copy(at(x.lands)).multiplyScalar(1.01);
      spot.off = !x.lands || !eye || spot.at.dot(eye) < 1;
      luna.at.copy(from).addScaledVector(UP, MOON_R * 1.5);
      lamp.at.copy(to).multiplyScalar(NEAR + 1.4);
    };
  } else {
    const first = shadowAtMoon(e.peak);
    const full = cone(SHADE_R, first.full, '#ff7a4a', 0.07);
    const part = cone(SHADE_R, first.part, '#7fa8ff', 0.035);
    const ring = (r: number, hex: string, opacity: number) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.006, r + 0.006, 128).rotateX(-Math.PI / 2), glass(hex, opacity)); // prettier-ignore
      group.add(m);
      return m;
    };
    const rings = [ring(first.full, '#ff7a4a', 0.85), ring(first.part, '#8fb4ff', 0.5)];
    const names = [mark('Full shadow of the Earth', '#ffb394'), mark('Part shadow', '#a9c4ff')];
    const luna = mark('Moon', '#e8ecf8');
    const ground = mark('Earth', '#8fd3ff');
    draw = () => {
      const x = shadowAtMoon(clock.ms);
      const d = at(x.d);
      const sun = at(x.sun);
      const m = at(x.moon);
      // The shadow where the Moon crosses it is the middle of the picture.
      const home = d.clone().multiplyScalar(-BEHIND);
      const seen = at(x.off);
      onMoon.sunAt.value.set(sun.x, sun.y, sun.z, SUN_R);
      onMoon.shadeAt.value.set(0, 0, 0, SHADE_R);
      onMoon.self.value.copy(m);
      const to = sun.clone().normalize();
      earth.set({ size: 1, at: world(home), axis: turnedAxis(axisOf('earth', clock.ms)), turn: axisOf('earth', clock.ms).spin * RAD, sun: to, time: clock.ms / 6e4 % 9e4 }); // prettier-ignore
      const own = turnedAxis(axisOf('moon', clock.ms));
      moon.set({ size: MOON_R, at: world(seen), axis: own, turn: own.spin * RAD, sun: to, time: 0 }); // prettier-ignore
      lay(full, home, d, BEHIND);
      lay(part, home, d, BEHIND);
      for (const r of rings) r.quaternion.setFromUnitVectors(UP, d);
      names[0]!.at.set(0, -first.full - 0.07, 0);
      names[1]!.at.set(0, first.part + 0.07, 0);
      luna.at.copy(seen).addScaledVector(UP, MOON_R * 1.35);
      ground.at.copy(home).addScaledVector(UP, 1.25);
    };
  }
  draw();
  return {
    group, marks, clock, lift: solar ? 0.2 : 0.16,
    size: solar ? 1.75 : 1.5, near: 1.5,
    range: (solar ? [1.7, 16] : [0.8, 22]) as [number, number],
    tick(dt: number, _time: number, _dist: number, camera: THREE.PerspectiveCamera) {
      if (clock.run) {
        clock.ms += (dt / LASTS) * (e.to - e.from);
        if (clock.ms > e.to) clock.ms = e.from;
      }
      draw(camera.position);
    },
  }; // prettier-ignore
}
