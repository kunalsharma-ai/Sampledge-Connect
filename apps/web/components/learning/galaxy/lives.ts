import { GALAXY_SIZES } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import { bell, dice, glow, mix, smooth, spark, sun, type Model } from './shade';

const ORIGIN = new THREE.Vector3();
const round = (d: () => number) => {
  const z = d() * 2 - 1;
  const a = d() * 6.2832;
  const s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), z, s * Math.sin(a)] as const;
};
/** A drawn life in five parts of equal length: cloud, star, giant, the end, what is left. */
export function createLife(big: boolean, light: boolean): Model {
  const d = dice(big ? 'giant life' : 'sun life');
  const group = new THREE.Group();
  const star = sun(light);
  const c = (hex: string) => new THREE.Color(hex);
  const YOUNG = c('#ff8a4a');
  const MAIN = c(big ? '#9dbcff' : '#ffd27a');
  const RED = c(big ? '#ff4a1e' : '#ff7a40');
  const LEFT = c(big ? '#cfe4ff' : '#e6f0ff');
  const tint = new THREE.Color();
  const r = big ? { main: 0.42, red: 1.02, left: 0.045 } : { main: 0.27, red: 0.86, left: 0.05 };

  const dust = light ? 2600 : 9000;
  const from = new Float32Array(dust * 3);
  const dustAt = new Float32Array(dust * 3);
  const dustTint = new Uint8Array(dust * 3);
  const dustLook = new Float32Array(dust * 2);
  for (let i = 0; i < dust; i++) {
    const [x, y, z] = round(d);
    const far = 0.35 + 1.25 * d() ** 0.6;
    const wave = 1 + 0.35 * Math.sin(x * 5 + y * 3) * Math.cos(z * 4 + x * 2);
    from.set([x * far * wave * 1.15, y * far * wave * 0.8, z * far * wave], i * 3);
    dustTint.set(d() < 0.4 ? [255, 120, 150] : d() < 0.5 ? [110, 140, 255] : [220, 150, 120], i * 3);
    dustLook.set(d() < 0.25 ? [0.3 + 0.3 * d(), 0.05] : [0.04 + 0.1 * d() ** 3, 0.09], i * 2);
  }
  const cloud = glow(dustAt, dustTint, dustLook);

  // What the star throws off at its end, in threads and shells.
  const gas = light ? 5000 : 22000;
  const way = new Float32Array(gas * 3);
  const gasAt = new Float32Array(gas * 3);
  const gasTint = new Uint8Array(gas * 3);
  const gasLook = new Float32Array(gas * 2);
  for (let i = 0; i < gas; i++) {
    const [x, y, z] = round(d);
    const knot = Math.sin(x * 9 + Math.sin(y * 7) * 2) * Math.sin(y * 8 + Math.sin(z * 6) * 2) * Math.sin(z * 9 + x * 3);
    const waist = big ? 1 : 0.62 + 0.55 * Math.abs(y);
    const s = (big ? 0.62 + 0.38 * Math.abs(knot) ** 0.4 + bell(d) * 0.1 : 0.84 + knot * 0.13 + bell(d) * 0.05) * waist;
    way.set([x * s, y * s, z * s], i * 3);
    const k = Math.min(1, Math.max(0, (s / waist - 0.7) / 0.3));
    gasTint.set(big
      ? d() < 0.35 ? [120, 190, 255] : d() < 0.55 ? [255, 120, 70] : [255, 205, 130]
      : [Math.round(mix(90, 255, k)), Math.round(mix(235, 110, k)), Math.round(mix(215, 90, k))], i * 3);
    gasLook.set(d() < 0.2 ? [0.2 + 0.15 * d(), 0.04] : [(light ? 0.034 : 0.022) + 0.035 * d() ** 3, 0.1 + 0.16 * Math.abs(knot)], i * 2);
  }
  const shell = glow(gasAt, gasTint, gasLook);
  const flash = spark('#fff4e0', 1);
  const beams = new THREE.Group();
  if (big)
    for (const up of [1, -1]) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.17, 1.7, 40, 1, true).translate(0, -0.85, 0).rotateX(up > 0 ? Math.PI : 0),
        new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
          vertexShader: `varying float h; void main() { h = abs(position.y) / 1.7; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `varying float h; void main() { gl_FragColor = vec4(0.45, 0.72, 1.0, pow(1.0 - h, 2.0) * 0.5); }`,
        }),
      );
      beams.add(cone);
    }
  beams.rotation.z = 0.5;
  const spin = new THREE.Group();
  spin.add(beams);
  group.add(cloud.points, shell.points, star.group, spin, flash);

  const set = (t: number) => {
    const s = t * 5;
    const fall = smooth(0, 1.15, s);
    for (let i = 0; i < dust * 3; i += 3) {
      const [x, y, z] = [from[i]!, from[i + 1]!, from[i + 2]!];
      const near = mix(1, 0.05, fall ** 1.6);
      // Falling in it begins to turn, and flattens.
      const a = (fall * 3.4) / (0.35 + Math.hypot(x, z));
      dustAt[i] = (x * Math.cos(a) - z * Math.sin(a)) * near;
      dustAt[i + 1] = y * near * mix(1, 0.35, fall);
      dustAt[i + 2] = (x * Math.sin(a) + z * Math.cos(a)) * near;
    }
    cloud.at.needsUpdate = true;
    cloud.u.gain!.value = (light ? 2.1 : 1) * (1 - smooth(0.85, 1.35, s));
    cloud.points.visible = s < 1.4;

    const born = smooth(0.45, 1.1, s);
    const red = smooth(2, 2.75, s);
    const end = big ? smooth(3, 3.06, s) : smooth(3, 3.75, s);
    tint.copy(YOUNG).lerp(MAIN, smooth(0.7, 1.25, s)).lerp(RED, red).lerp(LEFT, big ? end : smooth(3.2, 3.9, s));
    const size = mix(mix(r.main * born, r.red, red), r.left, end);
    star.set(size, tint, born * mix(1, 0.75, red), mix(1, 0.12, red) * (1 - end) + end);

    const out = big ? smooth(3, 5, s) ** 0.55 : smooth(3, 5, s) ** 0.8;
    const wide = big ? 0.15 + out * 1.75 : r.red * 0.75 + out * 0.95;
    for (let i = 0; i < gas * 3; i++) gasAt[i] = way[i]! * wide;
    shell.at.needsUpdate = true;
    shell.points.visible = s > 3;
    shell.u.gain!.value = (light ? 2.6 : 1) * smooth(3, big ? 3.05 : 3.5, s) * mix(big ? 1.9 : 1, big ? 0.8 : 0.55, out);
    const burst = big ? smooth(2.97, 3.04, s) * (1 - smooth(3.05, 3.7, s)) : 0;
    flash.visible = burst > 0.01;
    flash.material.opacity = burst;
    flash.scale.setScalar(1.5 + burst * 6.5);
    spin.visible = big && s > 4;
    spin.scale.setScalar(smooth(4, 4.35, s) || 0.001);
  };
  set(0);
  return {
    group, yaw: 0.3, pitch: 0.25, turns: true, set,
    frame: () => ({ pivot: ORIGIN, half: 1.75 }),
    tick(time) {
      star.tick(time);
      cloud.u.time!.value = shell.u.time!.value = time;
      spin.rotation.y = time * 2.6;
    },
    marks: () => [],
  };
} // prettier-ignore

/** Stars on one line at one scale; the camera draws back from the smallest to the largest. */
export function createSizes(light: boolean): Model {
  const group = new THREE.Group();
  const suns = GALAXY_SIZES.map(([, wide, tint]) => {
    const s = sun(light);
    // Largest = 10, so that numbers stay handy.
    const r = (wide / 764) * 10;
    s.set(r, new THREE.Color(tint), 0.55, wide > 100 ? 0.12 : wide > 20 ? 0.45 : 1);
    group.add(s.group);
    return { ...s, r, x: 0 };
  });
  suns.forEach((s, i) => {
    const b = suns[i - 1];
    if (b) s.x = b.x + b.r + s.r + 0.35 * Math.min(s.r, b.r * 4);
    s.group.position.set(s.x, s.r, 0);
  });
  const pivot = new THREE.Vector3();
  const tops = suns.map((s) => new THREE.Vector3(s.x, s.r * 2, 0));
  let t = 0;
  let half = 1;
  return {
    group, yaw: 0, pitch: 0.1, side: 1.1, turns: false,
    set: (x) => (t = x),
    frame(_t, aspect) {
      const k = Math.min(suns.length - 1.0001, t * (suns.length - 1));
      const [a, b] = [suns[Math.floor(k)]!, suns[Math.floor(k) + 1]!];
      const f = smooth(0, 1, k % 1);
      const wide = (r: number) => r * (aspect < 1 ? 1.75 : 1.85);
      half = Math.exp(mix(Math.log(wide(a.r)), Math.log(wide(b.r)), f));
      // Keeps the smaller one in sight while the picture grows.
      const g = wide(b.r) - wide(a.r) < 1e-6 ? f : (half - wide(a.r)) / (wide(b.r) - wide(a.r));
      pivot.set(mix(a.x, b.x, g) - half * 0.12, mix(a.r, b.r, g), 0);
      return { pivot, half };
    },
    tick(time) {
      for (const s of suns) {
        s.group.visible = s.r < half * 40;
        s.tick(time);
      }
    },
    marks: () => suns.map((s, i) => ({ s, i })).filter(({ s }) => s.r > half * 0.035 && s.r < half * 2.2)
      .map(({ s, i }) => ({ at: tops[i]!, text: GALAXY_SIZES[i]![0], strong: s.r > half * 0.3 })).reverse(),
  };
} // prettier-ignore
