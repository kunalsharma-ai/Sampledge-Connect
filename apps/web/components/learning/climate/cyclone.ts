import { THREE } from '@sampledge/game-boards/three';
import { dice, smooth, type Mark, type Model } from '../galaxy/shade';
import { createSky, setHour, uniforms } from '../mountain/light';

/** A drawn storm in four parts of equal length, cut open like a cake (docs/climate-explorer.md → Drawn). */
export const EYE = 0.15;
/** How far it has grown, how wide its eye is open, and how much of it is left. */
export const stormAt = (t: number) => ({
  spin: smooth(0.14, 0.54, t),
  /** The slice that is taken out so that one can look inside. */
  open: smooth(0.6, 0.66, t) * (1 - smooth(0.76, 0.81, t)),
  eye: smooth(0.36, 0.54, t) * (1 - smooth(0.8, 0.95, t)),
  left: 1 - smooth(0.78, 1, t) * 0.88,
});

export function createCyclone(light: boolean): Model {
  const l = uniforms();
  setHour(l, 9);
  const group = new THREE.Group();
  const d = dice('cyclone');
  const u = {
    ...l,
    open: { value: 0 }, px: { value: 900 }, spin: { value: 0 }, eye: { value: 0 }, left: { value: 1 }, land: { value: 3 },
  }; // prettier-ignore
  const n = light ? 3600 : 11000;
  const polar = new Float32Array(n * 4);
  const from = new Float32Array(n * 3);
  const at = new Float32Array(n * 3);
  const rows = Array.from({ length: n }, () => {
    const wall = d() < 0.24;
    const r = wall ? EYE + 0.02 + 0.09 * d() : EYE + 0.08 + 0.95 * d() ** 1.25;
    // High in the wall of the eye, low and thin at the rim.
    const roof = 0.5 - 0.34 * smooth(0.2, 1.05, r);
    const h = wall ? 0.03 + 0.5 * d() : d() < 0.72 ? roof * (0.82 + 0.2 * d()) : 0.05 + roof * d() * 0.8;
    // Two arms wind out; between them lie gaps with less cloud.
    const arm = Math.floor(d() * 2) * Math.PI - Math.log(r / EYE) * 2.5;
    const loose = wall ? d() * 6.283 : d() < 0.14 ? d() * 6.283 : arm + (d() + d() + d() - 1.5) * (0.5 + 0.34 / (r + 0.3));
    return { r, h, a: loose, s: (wall ? 0.075 : 0.045 + 0.075 * d()) * (light ? 1.5 : 1) };
  }).sort((x, y) => x.h - y.h);
  const HEAPS = Array.from({ length: 9 }, (_, i) => [Math.cos(i * 2.4) * (0.2 + 0.09 * i), Math.sin(i * 2.4) * (0.2 + 0.09 * i)] as const); // prettier-ignore
  rows.forEach((p, i) => {
    polar.set([p.r, p.a, p.h, p.s], i * 4);
    const [x, z] = HEAPS[Math.floor(d() * HEAPS.length)]!;
    const h = d() ** 0.8 * 0.4;
    const wide = 0.055 + 0.1 * smooth(0.26, 0.4, h);
    const a = d() * 6.283;
    const r = Math.sqrt(d()) * wide;
    from.set([x + Math.cos(a) * r, 0.04 + h, z + Math.sin(a) * r], i * 3);
  });
  const cloud = new THREE.BufferGeometry();
  cloud.setAttribute('position', new THREE.BufferAttribute(at, 3));
  cloud.setAttribute('polar', new THREE.BufferAttribute(polar, 4));
  cloud.setAttribute('heap', new THREE.BufferAttribute(from, 3));
  // Against the clock seen from above, as north of the equator, the arms trailing behind; the wall
  // round the eye is faster, the arms keep their shape.
  const TURN = 'float turn(float r) { return seconds * mix(0.42, 0.15, smoothstep(0.24, 0.3, r)); }';
  const puffs = new THREE.Points(cloud, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 polar; attribute vec3 heap; uniform float px, seconds, spin, eye, left, open; varying vec4 c; varying float seed; ${TURN}
      void main(){
        float r = polar.x; r = mix(r * mix(0.55, 1.0, r), r, eye);
        float a = -(polar.y + turn(polar.x));
        vec3 storm = vec3(cos(a) * r, polar.z, sin(a) * r);
        vec3 p = mix(heap, storm, smoothstep(0.0, 1.0, clamp(spin * 1.35 - polar.x * 0.3, 0.0, 1.0)));
        p.y = mix(p.y * 0.45 + 0.03, p.y, left);
        seed = fract(polar.x * 71.0 + polar.y * 3.7);
        // A slice towards the eye of the viewer is taken out of the grown storm.
        float ang = atan(p.z, p.x); 
        float hide = step(1.07 - open * 0.66, ang) * step(ang, 1.07 + open * 0.66) * step(0.01, open) * step(0.02, length(p.xz));
        // Between the arms the cloud lies lower and in shade.
        float arm = 0.5 + 0.5 * cos(2.0 * (polar.y + log(polar.x / ${EYE}) * 2.5));
        float dim = mix(1.0, mix(0.62, 1.0, arm), spin * step(0.27, polar.x));
        float bright = 0.40 + 0.62 * smoothstep(0.02, 0.46, p.y) + 0.22 * (seed - 0.5);
        c = vec4(mix(vec3(0.52, 0.60, 0.72), vec3(1.0), clamp(bright, 0.0, 1.0)) * (0.55 + 0.5 * clamp(bright, 0.0, 1.0)) * dim, (0.34 + 0.3 * seed) * step(seed, left + 0.02) * (1.0 - hide));
        vec4 v = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v;
        gl_PointSize = c.a > 0.0 ? min(220.0, polar.w * (1.0 + 0.5 * (1.0 - left)) * px / -v.z) : 0.0;
      }`,
    fragmentShader: `varying vec4 c; varying float seed; void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0;
      float r = length(q) + 0.07 * sin(atan(q.y, q.x) * 3.0 + seed * 40.0); float k = 1.0 - smoothstep(0.15, 1.0, r); if (k < 0.01) discard;
      gl_FragColor = vec4(c.rgb * (1.0 - q.y * 0.10), c.a * k); }`,
  })); // prettier-ignore
  puffs.frustumCulled = false;
  puffs.renderOrder = 3;

  // Air inside: red climbs and flows out on top, blue sinks in the eye, white streams in below.
  const m = light ? 420 : 1100;
  const seeds = new Float32Array(m * 3);
  for (let i = 0; i < m; i++) seeds.set([d(), d(), d()], i * 3);
  const flow = new THREE.BufferGeometry();
  flow.setAttribute('position', new THREE.BufferAttribute(new Float32Array(m * 3), 3));
  flow.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
  const winds = new THREE.Points(flow, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 seed; uniform float px, seconds, spin, eye, left, open; varying vec4 c;
      void main(){ float t = fract(seconds * 0.10 + seed.x); vec3 p; float a = seed.y * 6.2832;
        if (seed.z < 0.16) { float r = seed.y * ${(EYE * 0.6).toFixed(3)}; a = seed.x * 40.0; p = vec3(cos(a) * r, mix(0.48, 0.05, t), sin(a) * r); c = vec4(0.35, 0.68, 1.0, sin(t * 3.14) * eye); }
        else {
          float r; float y; float heat;
          if (t < 0.45) { float k = t / 0.45; r = mix(1.05, ${(EYE + 0.05).toFixed(2)}, k); y = 0.035 + 0.02 * seed.z; heat = k; }
          else if (t < 0.7) { float k = (t - 0.45) / 0.25; r = ${(EYE + 0.05).toFixed(2)} + 0.02 * k; y = mix(0.04, 0.55, k); heat = 1.0; }
          else { float k = (t - 0.7) / 0.3; r = mix(${(EYE + 0.07).toFixed(2)}, 1.0, k); y = 0.56 - 0.12 * k; heat = 1.0 - k; }
          // Mostly shown in the slice that is cut out, where nothing hides it.
          a = mix(0.5, 1.64, seed.y) - (1.0 - smoothstep(0.1, 1.0, r)) * 0.2;
          p = vec3(cos(a) * r, y, sin(a) * r); c = vec4(mix(vec3(0.95, 0.98, 1.0), vec3(1.0, 0.42, 0.20), heat), smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.9, t));
        }
        c.a *= open * 0.95;
        vec4 v = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = max(2.0, 0.021 * px / -v.z); }`,
    fragmentShader: 'varying vec4 c; void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float k = 1.0 - smoothstep(0.35, 1.0, length(q)); if (k * c.a < 0.01) discard; gl_FragColor = vec4(c.rgb, c.a * k); }',
  })); // prettier-ignore
  winds.frustumCulled = false;
  winds.renderOrder = 4;

  const sea = new THREE.Mesh(new THREE.CircleGeometry(9, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: 'varying vec3 p; varying vec3 e; void main(){ p = position; e = (inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz - p; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 sun; uniform vec3 low; uniform float seconds, land, spin, left; varying vec3 p; varying vec3 e;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float w2(vec2 p) { vec2 i = floor(p), k = fract(p); k = k * k * (3.0 - 2.0 * k); return mix(mix(h2(i), h2(i + vec2(1, 0)), k.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), k.x), k.y); }
      void main(){ float far = length(p.xz);
        float a = w2(p.xz * 18.0 + seconds * 0.4) + w2(p.xz * 43.0 - seconds * 0.5); float b = w2(p.zx * 25.0 + 7.0 + seconds * 0.4);
        float calm = smoothstep(1.0, 5.0, far); vec3 m = normalize(vec3((a - 1.0) * 0.2 * (1.0 - calm), 1.0, (b - 0.5) * 0.24 * (1.0 - calm))); vec3 v = normalize(e);
        float shine = pow(max(0.0, dot(reflect(-normalize(sun), m), v)), 60.0) * (1.0 - calm);
        vec3 c = mix(vec3(0.02, 0.20, 0.36), vec3(0.07, 0.42, 0.54), a * 0.42) + shine * 0.5;
        // Warm water under the storm.
        c += vec3(0.42, 0.12, 0.0) * exp(-far * far * 1.5) * 0.45 * left;
        // Land that the storm reaches at last. Drawn.
        float x = p.x - land + (w2(p.xz * 2.2) - 0.5) * 0.5 + (w2(p.xz * 7.0) - 0.5) * 0.14; float dry = smoothstep(-0.01, 0.02, x);
        float r = w2(p.xz * 11.0) * 0.6 + w2(p.xz * 37.0) * 0.4;
        vec3 g = mix(vec3(0.13, 0.28, 0.12), vec3(0.44, 0.46, 0.24), r); g = mix(vec3(0.82, 0.75, 0.56), g, smoothstep(0.02, 0.09, x));
        c = mix(c, g, dry); c *= 1.0 - 0.45 * (1.0 - smoothstep(0.2, 1.15, far)) * spin * left;
        gl_FragColor = vec4(mix(c, low, smoothstep(1.6, 7.5, far)), 1.0); }`,
  })); // prettier-ignore
  const sky = createSky(l);
  group.add(sky, sea, puffs, winds);
  const pivot = new THREE.Vector3(0, 0.12, 0);
  let part = 0;
  return {
    group,
    yaw: 0.45,
    pitch: 0.86,
    low: 0.1,
    closest: 0.8,
    day: true,
    turns: false,
    frame: () => ({ pivot, half: 0.98 }),
    set(t) {
      part = t;
      const s = stormAt(t);
      u.spin.value = s.spin;
      u.eye.value = s.eye;
      u.left.value = s.left;
      u.open.value = s.open;
      u.land.value = 3.4 - 4.6 * smooth(0.66, 0.98, t);
    },
    tick(time, camera) {
      l.seconds.value = time;
      sky.position.copy(camera.position);
      sky.scale.setScalar(Math.max(0.2, camera.far / 60));
    },
    marks() {
      const list: Mark[] = [];
      if (part < 0.3) list.push({ at: new THREE.Vector3(0.2, 0.48, 0), text: 'Thunderclouds', strong: true });
      if (part > 0.3 && part < 0.78) list.push({ at: new THREE.Vector3(0.55, 0.05, 0.85), text: 'Damp air streams in', strong: true });
      if (part > 0.5 && part < 0.78) list.push({ at: new THREE.Vector3(0, 0.56, 0), text: 'Eye', strong: true });
      if (part > 0.64 && part < 0.78) list.push({ at: new THREE.Vector3(0.12, 0.3, 0.2), text: 'Warm air climbs' });
      if (part > 0.8) list.push({ at: new THREE.Vector3(0.6, 0.03, 0.3), text: 'Land', strong: true });
      return list;
    },
  };
} // prettier-ignore
