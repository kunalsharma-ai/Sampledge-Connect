import { THREE } from '@sampledge/game-boards/three';
import { spherePoint } from './globe-fx';
import type { MapDot } from './map-engine';

/**
 * Things to find on the globe (docs/learning-hub.md → Earth Explorer): one glowing point each, all in
 * one draw call. A point that has a better known one close by waits until the globe is near enough.
 */
const VERT = /* glsl */ `
attribute vec3 tint;
attribute vec4 how; // size, when its rings start (below 0: none), from how near it shows, when it came
uniform float dots;
uniform float dist;
uniform float age;
varying vec3 vC;
varying float vT;
varying float vK;
void main() {
  vC = tint;
  vT = how.y;
  vK = smoothstep(how.z * 1.12, how.z, dist) * smoothstep(how.w, how.w + 0.35, age);
  vec3 n = normalize(position);
  vK *= smoothstep(0.02, 0.2, dot(n, normalize(cameraPosition - position)));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = vK > 0.01 ? dots * how.x * 2.6 : 0.0;
}`;
const FRAG = /* glsl */ `
uniform float time;
varying vec3 vC;
varying float vT;
varying float vK;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (vK < 0.01 || r > 1.0) discard;
  float t = fract(time * 0.5 + vT);
  float ring = vT < 0.0 ? 0.0 : smoothstep(0.12, 0.0, abs(r - 0.36 - t * 0.6)) * (1.0 - t);
  float core = smoothstep(0.4, 0.34, r);
  float glow = pow(1.0 - r, 2.0) * 0.55;
  vec3 c = mix(vC, vec3(1.0), smoothstep(0.24, 0.0, length(gl_PointCoord - vec2(0.44, 0.42)) * 2.0) * 0.75);
  float edge = smoothstep(0.26, 0.38, r) * core;
  c = mix(c, vec3(0.02, 0.04, 0.12), edge * 0.55);
  gl_FragColor = vec4(mix(vC, c, core), max(max(core, glow), ring) * vK);
}`;

export function createDots(scene: THREE.Scene, still: boolean) {
  const uniforms = { dots: { value: 1 }, dist: { value: 3 }, time: { value: 0.3 }, age: { value: 0 } }; // prettier-ignore
  const points = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms,
      transparent: true,
      depthWrite: false,
      // Those behind the ball fade by themselves; the ball must not cut the round ones in half.
      depthTest: false,
    }),
  );
  points.renderOrder = 6;
  points.frustumCulled = false;
  points.visible = false;
  scene.add(points);
  let all: { dot: MapDot; from: number }[] = [];

  return {
    set(dots: readonly MapDot[]) {
      const n = dots.length;
      const at = new Float32Array(n * 3);
      const tint = new Float32Array(n * 3);
      const how = new Float32Array(n * 4);
      const spots = dots.map((d) => spherePoint(...d.at));
      const one = new THREE.Color();
      all = dots.map((dot, i) => {
        const p = spots[i]!;
        let gap = Infinity;
        for (let j = 0; j < i; j++) gap = Math.min(gap, p.distanceToSquared(spots[j]!));
        gap = Math.sqrt(gap);
        const from = gap < 0.05 ? 1 + Math.max(0.05, gap * 40) : 1e3;
        at.set([p.x * 1.0028, p.y * 1.0028, p.z * 1.0028], i * 3);
        // The colours go to the screen as they are, like the map's own.
        one.set(dot.colour).convertLinearToSRGB();
        tint.set([one.r, one.g, one.b], i * 3);
        how.set([dot.size, dot.beat ? (i * 0.618) % 1 : -1, from, Math.min(1.2, i * 0.012)], i * 4);
        return { dot, from };
      });
      points.geometry.dispose();
      points.geometry = new THREE.BufferGeometry()
        .setAttribute('position', new THREE.BufferAttribute(at, 3))
        .setAttribute('tint', new THREE.BufferAttribute(tint, 3))
        .setAttribute('how', new THREE.BufferAttribute(how, 4));
      points.visible = n > 0;
      uniforms.age.value = still ? 9 : 0;
    },
    frame(dt: number, dist: number, ratio: number) {
      if (!still) uniforms.time.value += dt;
      uniforms.age.value += dt;
      uniforms.dist.value = dist;
      uniforms.dots.value = ratio;
    },
    /** Those that show from this far away. */
    seen: (dist: number) => all.filter((x) => dist <= x.from * 1.05).map((x) => x.dot),
    dispose() {
      points.geometry.dispose();
      points.material.dispose();
      points.removeFromParent();
    },
  };
}
