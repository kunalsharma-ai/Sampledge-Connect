import { OCEAN_LIFE, OCEAN_DEEPEST } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import { CAST, ground, rnd, type Creature } from './animals';
import { dot, seconds, smooth } from './shapes';

/**
 * The dive (docs/ocean-explorer.md → The dive): one way down past every stop. Stops stand equally far
 * apart in the picture; the gauge shows the real metres between them. Light goes out as it does in
 * the sea: red first, then all of it, and below that only the lamp and the animals' own light.
 */
const GAP = 24;
/** Metres of every stop, with the surface on top. */
export const STOPS = [0, ...OCEAN_LIFE.map((l) => l.depth)];
/** How far down the picture (in stops) a depth is, and back. */
export const stepOf = (m: number) => {
  let i = 0;
  while (i < STOPS.length - 2 && m > STOPS[i + 1]!) i++;
  return i + (m - STOPS[i]!) / (STOPS[i + 1]! - STOPS[i]!);
};
export const metresOf = (step: number) => {
  const i = Math.max(0, Math.min(STOPS.length - 2, Math.floor(step)));
  return STOPS[i]! + (STOPS[i + 1]! - STOPS[i]!) * Math.max(0, Math.min(1, step - i));
};
const WATER: [depth: number, colour: string][] = [
  [0, '#2fb2d6'], [40, '#1590c4'], [150, '#0b62a4'], [400, '#083a78'], [800, '#051e48'], [1300, '#030e26'], [4000, '#020816'], [OCEAN_DEEPEST, '#030610'],
]; // prettier-ignore
export const waterAt = (m: number, out = new THREE.Color()) => {
  let i = 1;
  while (i < WATER.length - 1 && m > WATER[i]![0]) i++;
  const [a, b] = [WATER[i - 1]!, WATER[i]!];
  return out.set(a[1]).lerp(new THREE.Color(b[1]), Math.max(0, Math.min(1, (m - a[0]) / (b[0] - a[0])))); // prettier-ignore
};

export interface Dive {
  group: THREE.Group;
  /** Where the camera goes for a step. */
  y(step: number): number;
  tick(step: number, time: number, dt: number, camera: THREE.PerspectiveCamera): void;
}
export function createDive(light: boolean): Dive {
  const group = new THREE.Group();
  const y = (step: number) => -step * GAP;
  const made = new Map<string, { c: Creature; holder: THREE.Group }>();
  const need = (i: number) => {
    const l = OCEAN_LIFE[i];
    if (!l || made.has(l.id)) return;
    const cast = CAST[l.id]!;
    const c = cast.make(light);
    const holder = new THREE.Group();
    holder.position.y = y(i + 1);
    c.group.scale.setScalar(cast.size);
    holder.add(c.group);
    group.add(holder);
    made.set(l.id, { c, holder });
  };

  const sun = new THREE.DirectionalLight('#dff6ff', 2.6);
  sun.position.set(2, 6, 3);
  const sky = new THREE.HemisphereLight('#c8f1ff', '#0b3a55', 2);
  const lamp = new THREE.SpotLight('#e8f4ff', 0, 40, 0.62, 0.75, 1.1);
  const fill = new THREE.PointLight('#5f86ff', 0, 26, 1.2);
  group.add(sun, sky, lamp, lamp.target, fill);

  // The surface from below, and the light that falls through it.
  const roof = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160).rotateX(Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { seconds }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float seconds; varying vec3 p;
        void main(){ vec2 q = p.xz * 0.34; float a = 0.0;
          for (int i = 0; i < 3; i++) { q = mat2(0.8, 0.6, -0.6, 0.8) * q * 1.35 + 2.0; a += abs(sin(q.x + sin(q.y + seconds * 0.8)) + sin(q.y + cos(q.x - seconds * 0.6))); }
          float net = pow(clamp(1.15 - a / 3.0, 0.0, 1.0), 3.0);
          float far = 1.0 - smoothstep(10.0, 62.0, length(p.xz));
          float disc = exp(-dot(p.xz - vec2(3.0, -9.0), p.xz - vec2(3.0, -9.0)) / 60.0);
          gl_FragColor = vec4(mix(vec3(0.24, 0.74, 0.9), vec3(1.0), net * 0.8 + disc * 0.7), far * (0.4 + 0.6 * net + disc * 0.5)); }`,
    }),
  ); // prettier-ignore
  roof.position.y = 5;
  group.add(roof);
  const beams = new THREE.Group();
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { seconds, power: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 u; varying float s; void main(){ u = uv; s = modelMatrix[3][0]; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float seconds; uniform float power; varying vec2 u; varying float s; void main(){ float a = sin(u.x * 3.14159); a *= a; a *= u.y * u.y * (0.6 + 0.4 * sin(seconds * 0.7 + s * 3.0)); gl_FragColor = vec4(vec3(0.6, 0.92, 1.0) * a * 0.2 * power, 1.0); }',
  }); // prettier-ignore
  for (let i = 0; i < (light ? 6 : 12); i++) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(1.4 + rnd(i) * 2.4, 40), beamMat);
    b.position.set((rnd(i, 2) - 0.5) * 24, -13, -7 - rnd(i, 3) * 12);
    b.rotation.z = -0.22 + rnd(i, 4) * 0.12;
    beams.add(b);
  }
  group.add(beams);

  // Marine snow, and in the dark the animals that light up for a moment.
  const n = light ? 500 : 1400;
  const at = new Float32Array(n * 3);
  const kind = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    at.set([rnd(i, 1), rnd(i, 2), rnd(i, 3)], i * 3);
    kind[i] = rnd(i, 7);
  }
  const flakes = new THREE.BufferGeometry();
  flakes.setAttribute('position', new THREE.BufferAttribute(at, 3));
  flakes.setAttribute('kind', new THREE.BufferAttribute(kind, 1));
  const snowU = { seconds, eye: { value: new THREE.Vector3() }, map: { value: dot() }, dark: { value: 0 }, dots: { value: 1 } }; // prettier-ignore
  const snow = new THREE.Points(flakes, new THREE.ShaderMaterial({
    uniforms: snowU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float seconds; uniform vec3 eye; uniform float dark; uniform float dots; attribute float kind; varying float a; varying float k;
      void main(){ vec3 box = vec3(22.0, 16.0, 20.0);
        vec3 p = position * box; p.y -= seconds * (0.12 + kind * 0.22); p.x += sin(seconds * 0.3 + kind * 40.0) * 0.5;
        p = mod(p - eye + box * 0.5, box) - box * 0.5 + eye; p.z -= 8.0;
        vec4 v = viewMatrix * vec4(p, 1.0); k = step(0.93, kind) * dark;
        float blink = pow(max(0.0, sin(seconds * (0.5 + kind) + kind * 900.0)), 12.0);
        a = mix(0.34, blink, k) * smoothstep(0.4, 2.5, -v.z);
        gl_PointSize = dots * mix(26.0, 95.0, k) * (0.5 + kind * 0.5) / max(0.6, -v.z); gl_Position = projectionMatrix * v; }`,
    fragmentShader: 'uniform sampler2D map; varying float a; varying float k; void main(){ float d = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(mix(vec3(0.72, 0.86, 0.95), vec3(0.2, 0.9, 1.0), k) * d * a, 1.0); }',
  })); // prettier-ignore
  snow.frustumCulled = false;
  group.add(snow);

  const last = STOPS.length - 1;
  const bottom = ground(60, '#5b5148', '#a99a82', 0.35, 0.7, 9);
  bottom.position.y = y(last) - 2.9;
  group.add(bottom);

  const fog = new THREE.Color();
  return {
    group,
    y,
    tick(step, time, dt, camera) {
      const m = metresOf(step);
      const near = Math.round(step) - 1;
      need(near);
      need(Math.floor(step) - 1);
      need(Math.ceil(step) - 1);
      OCEAN_LIFE.forEach((l, i) => {
        const x = made.get(l.id);
        if (!x) return;
        const on = Math.abs(step - (i + 1)) < 0.75;
        x.holder.visible = on;
        if (!on) return;
        const cast = CAST[l.id]!;
        const [px, py, pz] = cast.at ?? [0, 0, 0];
        if (!cast.still) {
          x.c.group.position.set(px + Math.sin(time * 0.23) * 0.5, py + Math.sin(time * 0.41 + i) * 0.16, pz + Math.cos(time * 0.19) * 0.35); // prettier-ignore
          x.c.group.rotation.set(
            0,
            cast.turn + Math.sin(time * 0.17) * 0.22,
            (cast.tilt ?? 0) + Math.sin(time * 0.31) * 0.05,
          );
        }
        x.c.tick?.(time, dt);
      });
      const day = Math.exp(-m / 210);
      const dark = smooth(250, 1100, m);
      sun.intensity = 3 * day;
      sky.intensity = 0.16 + 2.3 * Math.exp(-m / 330);
      // On a narrow screen the camera stands farther off; the water must not get thicker for it.
      const back = Math.max(1, camera.position.z / 11);
      lamp.intensity = 62 * dark * back ** 1.1;
      lamp.distance = 40 * back;
      fill.intensity = 7 * dark;
      const eye = camera.position;
      lamp.position.set(eye.x + 1.2, eye.y + 2.2, eye.z);
      lamp.target.position.set(0, eye.y - 0.2, 0);
      fill.position.set(-4, eye.y + 3, -5);
      waterAt(m, fog);
      const scene = group.parent as THREE.Scene;
      scene.background = fog;
      scene.fog = new THREE.FogExp2(fog, (0.028 + 0.006 * dark) / back);
      roof.visible = beams.visible = step < 3.2;
      roof.position.y = 5;
      beams.position.y = Math.min(0, eye.y);
      beamMat.uniforms.power!.value = Math.max(0, 1 - step / 3);
      bottom.visible = step > last - 0.9;
      snowU.eye.value.copy(eye);
      snowU.dark.value = dark;
      snowU.dots.value =
        typeof window === 'undefined' ? 1 : Math.min(2, window.devicePixelRatio || 1);
      (snow.material as THREE.ShaderMaterial).uniforms.eye!.value = eye;
    },
  };
}
