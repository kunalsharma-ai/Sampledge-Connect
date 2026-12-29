import type { LearnContinent, LearnCountry } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import { CONTINENT_COLOURS } from './continents';
import { spherePoint } from './globe-fx';
import type { MapLayers, Project } from './map-paint';

/**
 * What stands on the globe for every country alike (docs/learning-hub.md → World Explorer): a beating
 * point at its capital, in its continent's colour, and towers whose height is to scale with the
 * number of people. Points that are close together wait until the globe is near enough for both.
 */
const VERT = /* glsl */ `
attribute vec3 tint;
attribute vec2 beat; // when it starts, from how near it shows
uniform float dots;
uniform float dist;
uniform float show;
varying vec3 vC;
varying float vT;
varying float vK;
void main() {
  vC = tint;
  vT = beat.x;
  vK = show * smoothstep(beat.y * 1.12, beat.y, dist);
  vec3 n = normalize(position);
  // Fades before it reaches the edge of the ball.
  vK *= smoothstep(0.02, 0.22, dot(n, normalize(cameraPosition - position)));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = dots * (vK > 0.01 ? 26.0 : 0.0);
}`;
const FRAG = /* glsl */ `
uniform float time;
varying vec3 vC;
varying float vT;
varying float vK;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (vK < 0.01 || r > 1.0) discard;
  float t = fract(time * 0.45 + vT);
  float ring = smoothstep(0.13, 0.0, abs(r - 0.22 - t * 0.72)) * (1.0 - t);
  float core = smoothstep(0.26, 0.17, r);
  float edge = smoothstep(0.36, 0.26, r) * (1.0 - core);
  vec3 c = mix(vC, vec3(1.0), core * smoothstep(0.15, 0.0, r) * 0.8);
  gl_FragColor = vec4(mix(c, vec3(0.02, 0.04, 0.12), edge * 0.7), max(max(core, edge * 0.7), ring) * vK);
}`;

const colour = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as const;
};
/** The most crowded country's tower, in radii of the globe; all others are measured by it. */
const TALLEST = 0.36;

export function createMarks(scene: THREE.Scene, countries: LearnCountry[], still: boolean) {
  const all = countries.map((c) => ({
    code: c.code,
    at: c.capitals[0]?.at ?? c.at,
    tint: colour(CONTINENT_COLOURS[c.continents[0] as LearnContinent] ?? '#7dd3fc'),
    pop: c.pop?.v ?? 0,
    from: 1e3,
  }));
  // A point that has another one close by waits until the globe is near enough for both.
  const spots = all.map((m) => spherePoint(...m.at));
  all.forEach((m, i) => {
    let gap = Infinity;
    for (let j = 0; j < i; j++) gap = Math.min(gap, spots[i]!.distanceTo(spots[j]!));
    if (gap < 0.075) m.from = 1 + Math.max(0.12, gap * 30);
  });
  const n = all.length;
  const at = new Float32Array(n * 3);
  const tint = new Float32Array(n * 3);
  const beat = new Float32Array(n * 2);
  all.forEach((m, i) => {
    const p = spots[i]!.clone().multiplyScalar(1.0025);
    at.set([p.x, p.y, p.z], i * 3);
    tint.set(m.tint, i * 3);
    beat.set([(i * 0.618) % 1, m.from], i * 2);
  });
  const uniforms = {
    dots: { value: 1 },
    dist: { value: 3 },
    show: { value: 0 },
    time: { value: 0.3 },
  };
  const points = new THREE.Points(
    new THREE.BufferGeometry()
      .setAttribute('position', new THREE.BufferAttribute(at, 3))
      .setAttribute('tint', new THREE.BufferAttribute(tint, 3))
      .setAttribute('beat', new THREE.BufferAttribute(beat, 2)),
    new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms,
      transparent: true,
      depthWrite: false,
    }),
  );
  points.renderOrder = 5;
  scene.add(points);

  // Towers are only made when somebody asks for them.
  let towers: THREE.InstancedMesh | null = null;
  const tall = all.filter((m) => m.pop > 0);
  const most = Math.max(1, ...tall.map((m) => m.pop));
  let up = 0;
  const raise = () => {
    if (!towers) {
      const g = new THREE.BoxGeometry(0.011, 1, 0.011).translate(0, 0.5, 0);
      const shade = new Float32Array(g.getAttribute('position').count * 3);
      for (let i = 0; i < shade.length / 3; i++) {
        const top = g.getAttribute('position').getY(i) > 0.5 ? 1 : 0.35;
        const side = Math.abs(g.getAttribute('normal').getX(i)) > 0.5 ? 0.8 : 1;
        shade.fill(top * side, i * 3, i * 3 + 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(shade, 3));
      towers = new THREE.InstancedMesh(
        g,
        new THREE.MeshBasicMaterial({ vertexColors: true }),
        tall.length,
      );
      tall.forEach((m, i) => towers!.setColorAt(i, new THREE.Color().setRGB(...m.tint)));
      towers.frustumCulled = false;
      towers.renderOrder = 3;
      scene.add(towers);
    }
    const one = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const size = new THREE.Vector3();
    const top = new THREE.Vector3(0, 1, 0);
    tall.forEach((m, i) => {
      const p = spherePoint(...m.at);
      turn.setFromUnitVectors(top, p);
      const h = Math.max(0.0008, (m.pop / most) * TALLEST) * up;
      towers!.setMatrixAt(i, one.compose(p, turn, size.set(1, Math.max(1e-5, h), 1)));
    });
    towers.instanceMatrix.needsUpdate = true;
  };

  return {
    /** True while something grows or fades: then the names have to be drawn again as well. */
    frame(dt: number, dist: number, dots: number, layers: MapLayers) {
      if (!still) uniforms.time.value += dt;
      uniforms.dots.value = dots;
      uniforms.dist.value = dist;
      const want = layers.markers ? 1 : 0;
      uniforms.show.value += (want - uniforms.show.value) * (still ? 1 : Math.min(1, dt * 5));
      points.visible = uniforms.show.value > 0.02;
      const goal = layers.towers ? 1 : 0;
      if (up !== goal) {
        up = still ? goal : goal > up ? Math.min(1, up + dt / 1.3) : Math.max(0, up - dt / 0.5);
        raise();
        towers!.visible = up > 0;
      }
      return Math.abs(want - uniforms.show.value) > 0.02 || up !== goal;
    },
    /** The country whose point lies under a finger. */
    near(x: number, y: number, project: Project, layers: MapLayers, dist: number): string | null {
      if (!layers.markers) return null;
      let best: string | null = null;
      let least = 16;
      for (const m of all) {
        if (dist > m.from) continue;
        const p = project(...m.at);
        const d = p ? Math.hypot(p[0] - x, p[1] - y) : Infinity;
        if (d < least) [best, least] = [m.code, d];
      }
      return best;
    },
    dispose() {
      points.geometry.dispose();
      points.material.dispose();
      points.removeFromParent();
      towers?.geometry.dispose();
      (towers?.material as THREE.Material | undefined)?.dispose();
      towers?.dispose();
      towers?.removeFromParent();
    },
  };
}
