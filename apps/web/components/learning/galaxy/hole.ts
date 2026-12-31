import { THREE } from '@sampledge/game-boards/three';
import { noise, type Model } from './shade';
import { holeAway } from './words';

/**
 * A black hole that does not turn, seen by following every ray of light backwards through its
 * bent space (radius of the edge of no return = 1). Light bends, falls in or goes round as it
 * would; the gas and its colours are drawn.
 */
export const HOLES: Record<string, { disk: number; inner: string; outer: string; jet: number; mate: string; mateSize: number }> = {
  bh27: { disk: 0, inner: '#ffffff', outer: '#ffffff', jet: 0, mate: '#dfeaff', mateSize: 0.012 },
  cygnus: { disk: 1, inner: '#f4f8ff', outer: '#5f8dff', jet: 0.35, mate: '#7fa8ff', mateSize: 0.17 },
  sgra: { disk: 0.8, inner: '#fff0cf', outer: '#ff7a24', jet: 0, mate: '#ffffff', mateSize: 0 },
  m87star: { disk: 1.05, inner: '#ffe9c0', outer: '#ff5a12', jet: 1, mate: '#ffffff', mateSize: 0 },
}; // prettier-ignore
const FRAG = (light: boolean) => `precision highp float;
uniform vec3 eye, inner, outer, mate; uniform mat3 look; uniform vec2 open, shift; uniform float time, disk, jet, mateSize; varying vec2 at;
${noise(light ? 3 : 4)}
float cell(vec3 v, float n, float some) {
  // Stars on the faces of a cube round everything.
  vec3 a = abs(v); vec2 q; float f;
  if (a.x > a.y && a.x > a.z) { q = v.yz / a.x; f = v.x > 0.0 ? 1.0 : 2.0; }
  else if (a.y > a.z) { q = v.xz / a.y; f = v.y > 0.0 ? 3.0 : 4.0; }
  else { q = v.xy / a.z; f = v.z > 0.0 ? 5.0 : 6.0; }
  q *= n; vec2 i = floor(q);
  float h = h3(vec3(i, f * 17.0)), g = h3(vec3(i.yx, f * 31.0 + 4.0));
  if (h > some) return 0.0;
  vec2 c = i + 0.25 + 0.5 * vec2(g, fract(g * 57.0));
  float r = length(q - c);
  return smoothstep(0.2 * (0.35 + g), 0.0, r) * (0.25 + 1.4 * g * g * g);
}
vec3 far(vec3 v) {
  vec3 c = vec3(0.86, 0.92, 1.0) * cell(v, 46.0, 0.24) + vec3(1.0, 0.86, 0.7) * cell(v.yzx, 27.0, 0.17) * 1.5 + vec3(0.8) * cell(v.zxy, 90.0, 0.3) * 0.5;
  // The band of the galaxy.
  float b = dot(v, normalize(vec3(0.32, 0.86, 0.4)));
  float band = exp(-b * b * 13.0);
  float n = fbm(v * 3.4), m = fbm(v * 8.0 + 4.0);
  c += band * (0.25 + 1.3 * n * n) * mix(vec3(0.30, 0.25, 0.32), vec3(0.62, 0.48, 0.34), n) * (1.0 - 0.85 * smoothstep(0.48, 0.7, m) * smoothstep(0.35, 0.0, abs(b))) * 0.55;
  if (mateSize > 0.0) {
    vec3 where = normalize(vec3(0.62, 0.22, -0.75));
    float r = acos(clamp(dot(v, where), -1.0, 1.0)) / mateSize;
    c += mate * (smoothstep(1.0, 0.93, r) * (1.25 - 0.4 * r) + 0.55 * exp(-max(r - 1.0, 0.0) * 1.7) + 0.05 / (0.3 + r * r));
  }
  return c;
}
void main() {
  vec3 v = normalize(look * vec3((at + shift) * open, -1.0));
  vec3 p = eye;
  vec3 h = cross(p, v);
  float h2 = dot(h, h);
  float rim = max(length(eye) * 1.05, 16.0);
  vec3 c = vec3(0.0); float seen = 1.0;
  bool lost = false;
  p += v * 0.02 * h3(vec3(at * 917.0, 1.0));
  for (int i = 0; i < STEPS; i++) {
    float r = length(p);
    if (r < 1.0) { lost = true; break; }
    if (r > rim && dot(p, v) > 0.0) break;
    float s = clamp(r * 0.11, 0.035, 2.4);
    if (abs(p.y) < 0.6 && r < 14.0) s = min(s, 0.3);
    vec3 a = -1.5 * h2 * p / (r * r * r * r * r);
    vec3 q = p + v * s + a * s * s * 0.5;
    v += a * s;
    if (disk > 0.0 && p.y * q.y < 0.0) {
      vec3 x = mix(p, q, p.y / (p.y - q.y));
      float d = length(x);
      if (d > 2.6 && d < 12.0) {
        float turn = atan(x.z, x.x) + time * 2.4 / pow(d, 1.5);
        vec3 w = vec3(cos(turn) * 2.6, d * 2.9, sin(turn) * 2.6);
        float gas = fbm(w) * 0.75 + fbm(w * vec3(2.7, 1.7, 2.7) + 5.0) * 0.5;
        float k = smoothstep(2.6, 3.1, d) * smoothstep(12.0, 5.5, d) * (0.12 + 1.5 * gas * gas) * disk;
        // Gas that comes towards us shines brighter, gas near the hole loses light climbing out.
        float beta = min(0.62, sqrt(0.5 / max(d - 1.0, 0.8)));
        float g = sqrt(max(1.0 - 1.5 / d, 0.05)) / (1.0 - beta * dot(normalize(cross(x, vec3(0.0, 1.0, 0.0))), normalize(v)));
        float heat = pow(3.0 / d, 0.8);
        c += seen * k * pow(g, 3.2) * mix(outer, inner, clamp(heat * g * 0.92 - 0.12, 0.0, 1.0)) * (0.5 + 1.8 * heat);
        seen *= 1.0 - min(k * 0.85, 0.9);
      }
    }
    if (jet > 0.0) {
      float up = abs(q.y), out_ = length(q.xz) / (0.22 + 0.09 * up);
      if (up > 1.3) c += seen * jet * vec3(0.42, 0.62, 1.0) * exp(-out_ * out_) * exp(-up * 0.09) * s * 0.10 * (0.6 + 0.8 * n3(vec3(q.xz * 3.0, up * 1.2 - time * 2.0)));
    }
    p = q;
  }
  if (!lost) c += seen * far(normalize(v));
  c = 1.0 - exp(-c * 1.35);
  gl_FragColor = vec4(pow(c, vec3(1.0 / 1.9)), 1.0);
}`;

export function createHole(id: string, light: boolean): Model {
  const o = HOLES[id]!;
  const rgb = (hex: string) => {
    const c = new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);
    return new THREE.Vector3(c.r, c.g, c.b);
  };
  const u = {
    eye: { value: new THREE.Vector3(0, 3, 20) }, look: { value: new THREE.Matrix3() }, open: { value: new THREE.Vector2(1, 1) },
    shift: { value: new THREE.Vector2() }, time: { value: 0 }, disk: { value: o.disk }, jet: { value: o.jet },
    inner: { value: rgb(o.inner) }, outer: { value: rgb(o.outer) }, mate: { value: rgb(o.mate) }, mateSize: { value: o.mateSize },
  }; // prettier-ignore
  const full = new THREE.BufferGeometry();
  full.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const VERT = 'varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const own = new THREE.Scene();
  const eye = new THREE.Camera();
  const trace = new THREE.Mesh(full, new THREE.ShaderMaterial({ defines: { STEPS: light ? 90 : 170 }, uniforms: u, vertexShader: VERT, fragmentShader: FRAG(light), depthTest: false, depthWrite: false }));
  trace.frustumCulled = false;
  own.add(trace);
  // Drawn small and stretched: following light is a lot of work for a phone.
  const film = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  const show = new THREE.Mesh(full, new THREE.ShaderMaterial({
    uniforms: { film: { value: film.texture } }, vertexShader: VERT, depthTest: false, depthWrite: false,
    fragmentShader: 'uniform sampler2D film; varying vec2 at; void main() { gl_FragColor = texture2D(film, at * 0.5 + 0.5); }',
  }));
  show.frustumCulled = false;
  show.renderOrder = -4;
  const group = new THREE.Group();
  group.add(show);
  const size = new THREE.Vector2();
  const pivot = new THREE.Vector3();
  let t = 0;
  return {
    group, yaw: 0.5, pitch: o.disk ? 0.16 : 0.1, turns: true,
    set: (x) => (t = x),
    frame: () => ({ pivot, half: 1, dist: holeAway(t) }),
    tick(time, camera, renderer) {
      u.time.value = time;
      u.eye.value.copy(camera.position);
      u.look.value.setFromMatrix4(camera.matrixWorld);
      const m = camera.projectionMatrix.elements;
      u.open.value.set(1 / m[0]!, 1 / m[5]!);
      u.shift.value.set(m[8]!, m[9]!);
      renderer.getDrawingBufferSize(size);
      // About half a million rays, a quarter of that where quality is simple.
      const k = Math.min(1, Math.sqrt((light ? 130_000 : 620_000) / (size.x * size.y)));
      const [w, h] = [Math.max(2, Math.round(size.x * k)), Math.max(2, Math.round(size.y * k))];
      if (film.width !== w || film.height !== h) film.setSize(w, h);
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(film);
      renderer.render(own, eye);
      renderer.setRenderTarget(was);
    },
    marks: () => [],
    dispose() {
      film.dispose();
      (trace.material as THREE.ShaderMaterial).dispose();
      full.dispose();
    },
  };
} // prettier-ignore
