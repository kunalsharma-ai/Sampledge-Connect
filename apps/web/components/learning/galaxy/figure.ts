import type { GalaxyThing } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import { mix, smooth, spark, type Model } from './shade';

const RAD = Math.PI / 180;
const toward = (ra: number, dec: number) =>
  new THREE.Vector3(Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD)); // prettier-ignore

/**
 * Where the stars of a constellation stand, with the Sun at 0: x to the west, y to the north, -z
 * away from us, all in units of the farthest one.
 */
export function placeStars(thing: GalaxyThing) {
  const stars = thing.stars!;
  const look = stars.reduce((s, [, ra, dec]) => s.add(toward(ra, dec)), new THREE.Vector3()).normalize(); // prettier-ignore
  const west = look
    .clone()
    .cross(new THREE.Vector3(0, 0, 1))
    .normalize();
  const north = west.clone().cross(look);
  const far = Math.max(...stars.map((s) => s[3]));
  return stars.map(([, ra, dec, ly]) => {
    const p = toward(ra, dec).multiplyScalar(ly / far);
    return new THREE.Vector3(p.dot(west), p.dot(north), -p.dot(look));
  });
}

/** A constellation at its real distances: from the Sun at first, then from the side. */
export function createFigure(thing: GalaxyThing): Model {
  const group = new THREE.Group();
  const at = placeStars(thing);
  const line = (points: THREE.Vector3[], hex: string, k: number) => {
    const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: k, depthWrite: false })); // prettier-ignore
    group.add(l);
    return l;
  };
  line(thing.lines!.flatMap((l) => l.slice(1).flatMap((b, i) => [at[l[i]!]!, at[b]!])), '#7fb6ff', 0.75); // prettier-ignore
  const O = new THREE.Vector3();
  const rays = line(at.flatMap((p) => [O, p]), '#ffd98a', 0);
  const lights = at.map((p, i) => {
    const s = spark(thing.stars![i]![5], 1);
    const core = spark('#ffffff', 1);
    s.position.copy(p);
    core.position.copy(p);
    group.add(s, core);
    return { s, core, k: 1.35 - thing.stars![i]![4] * 0.2 };
  });
  const home = spark('#ffd98a', 1);
  group.add(home);
  const pivot = new THREE.Vector3(0, 0, -0.5);
  // How wide the figure is in our sky, from its middle.
  const wide = Math.max(...at.map((p) => Math.abs(p.x / p.z)));
  const high = Math.max(...at.map((p) => Math.abs(p.y / p.z)));
  let t = 0;
  const v = new THREE.Vector3();
  return {
    group, yaw: 0, pitch: 0, turns: false,
    set: (x) => {
      t = x;
      rays.material.opacity = 0.3 * smooth(0.12, 0.6, t);
    },
    frame(_t, aspect) {
      const k = smooth(0, 1, t);
      const need = Math.max(high * 1.75, (wide * 1.35) / aspect);
      return {
        pivot, half: 0.62, yaw: k * 80 * RAD, dist: mix(0.5, 1.75 * Math.max(1, 1 / aspect), smooth(0, 1, k)),
        fov: mix((Math.atan(need) * 2) / RAD, 38, k),
      };
    },
    tick(_time, camera) {
      const tan = Math.tan((camera.fov / 2) * RAD);
      for (const { s, core, k } of lights) {
        const size = camera.position.distanceTo(v.copy(s.position).applyMatrix4(group.matrixWorld)) * tan * 0.15 * k;
        s.scale.setScalar(size);
        core.scale.setScalar(size * 0.38);
      }
      home.visible = t > 0.1;
      home.scale.setScalar(camera.position.length() * tan * 0.2 * smooth(0.1, 0.4, t));
    },
    marks: () => [
      ...(t > 0.25 ? [{ at: O, text: 'You are here: Sun and Earth', strong: true }] : []),
      ...at.map((p, i) => {
        const [name, , , ly] = thing.stars![i]!;
        return { at: p, text: t > 0.2 ? `${name}  ${Math.round(ly).toLocaleString('en')} ly` : name };
      }),
    ],
  };
} // prettier-ignore
