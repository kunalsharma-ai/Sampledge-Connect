import { THREE } from '@sampledge/game-boards/three';
import { dice, smooth, spark, type Mark, type Model } from '../galaxy/shade';
import { createClouds, createSky, setHour, uniforms } from '../mountain/light';
import { wallMaterial } from '../mountain/relief';

/** A drawn piece of land and sea on which water goes round (docs/climate-explorer.md → Drawn). */
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const wave = (x: number, y: number) => {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [a, b] = [x - i, y - j].map((k) => k * k * (3 - 2 * k)) as [number, number];
  const row = (q: number) => hash(i, q) * (1 - a) + hash(i + 1, q) * a;
  return row(j) * (1 - b) + row(j + 1) * b;
};
const many = (x: number, y: number) => {
  let v = 0;
  for (let k = 0, s = 0.5, f = 1; k < 5; k++, s *= 0.5, f *= 2.1) v += s * wave(x * f + k * 7, y * f - k * 3); // prettier-ignore
  return v;
};
export const riverZ = (x: number) => 0.18 + 0.16 * Math.sin(x * 5 + 0.6) + 0.05 * Math.sin(x * 13);
/** Height of the ground; the sea stands at 0. */
export function groundAt(x: number, z: number) {
  const shore = -0.22 + 0.1 * Math.sin(z * 4) + 0.06 * Math.sin(z * 9 + 1);
  const inland = x - shore;
  if (inland < 0) return Math.max(-0.2, inland * 0.55 - 0.004);
  const hills = 0.02 + smooth(0, 0.5, inland) * 0.1 * many(x * 5 + 3, z * 5);
  const ridge = smooth(0.28, 1, inland) * (0.2 + 0.62 * many(x * 3.2, z * 3.2 + 5) ** 1.3 * 1.3);
  const off = Math.abs(z - riverZ(x));
  const valley = smooth(0, 0.34, off) * 0.86 + 0.14;
  // The side that faces the eye stays low, so that the river can be seen.
  const front = 1 - 0.8 * smooth(0.36, 0.9, z);
  return Math.max(0.006, (hills + ridge * front) * valley - 0.012 * (1 - smooth(0.008, 0.03, off)));
}

export function createWater(light: boolean): Model {
  const l = uniforms();
  setHour(l, 10);
  const group = new THREE.Group();
  const n = light ? 130 : 280;
  const g = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, groundAt(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const time = l.seconds;
  const river = `float riverZ(float x) { return 0.18 + 0.16 * sin(x * 5.0 + 0.6) + 0.05 * sin(x * 13.0); }`;
  const noise = `float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float w2(vec2 p) { vec2 i = floor(p), k = fract(p); k = k * k * (3.0 - 2.0 * k); return mix(mix(h2(i), h2(i + vec2(1, 0)), k.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), k.x), k.y); }`;
  const land = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: l,
    vertexShader: 'varying vec3 p; varying vec3 n; void main(){ p = position; n = normal; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 sun; uniform vec3 glow; uniform float seconds; varying vec3 p; varying vec3 n; ${river} ${noise}
      void main(){ vec3 m = normalize(n); float r = w2(p.xz * 60.0) * 0.6 + w2(p.xz * 140.0) * 0.4;
        vec3 grass = mix(vec3(0.20, 0.40, 0.14), vec3(0.42, 0.55, 0.22), r);
        vec3 wood = mix(vec3(0.07, 0.22, 0.10), vec3(0.14, 0.33, 0.14), r);
        vec3 rock = mix(vec3(0.34, 0.31, 0.30), vec3(0.52, 0.48, 0.45), r);
        vec3 c = mix(grass, wood, smoothstep(0.03, 0.12, p.y + (r - 0.5) * 0.05));
        c = mix(c, rock, smoothstep(0.20, 0.33, p.y + (r - 0.5) * 0.08 + (0.75 - m.y) * 0.18));
        c = mix(c, vec3(0.95, 0.97, 1.0), smoothstep(0.44, 0.50, p.y + (r - 0.5) * 0.06 - (1.0 - m.y) * 0.08));
        c = mix(vec3(0.80, 0.72, 0.52), c, smoothstep(0.008, 0.022, p.y));
        // The river: brighter bands run down to the sea.
        float off = abs(p.z - riverZ(p.x)); float width = mix(0.024, 0.008, smoothstep(-0.2, 0.75, p.x));
        float wet = (1.0 - smoothstep(width * 0.7, width, off)) * step(0.0, p.y) * (1.0 - smoothstep(0.70, 0.82, p.x));
        float flow = 0.5 + 0.5 * sin(p.x * 90.0 + seconds * 5.0 + w2(p.xz * 40.0) * 5.0);
        c = mix(c, mix(vec3(0.10, 0.42, 0.70), vec3(0.55, 0.85, 1.0), flow * 0.55), wet);
        float s = max(0.0, dot(m, normalize(sun)));
        c *= vec3(0.36, 0.42, 0.52) + glow * s * 0.95;
        gl_FragColor = vec4(1.0 - exp(-c * 1.55), 1.0); }`,
  })); // prettier-ignore
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2, 1, 1).rotateX(-Math.PI / 2).translate(-0.4, 0, 0), new THREE.ShaderMaterial({
    uniforms: l, transparent: true,
    vertexShader: 'varying vec3 p; varying vec3 e; void main(){ p = position; e = (inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz - p; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 sun; uniform float seconds; varying vec3 p; varying vec3 e; ${noise}
      void main(){ float a = w2(p.xz * 24.0 + seconds * 0.5) + w2(p.xz * 51.0 - seconds * 0.6); float b = w2(p.zx * 30.0 + 7.0 + seconds * 0.45);
        vec3 m = normalize(vec3((a - 1.0) * 0.16, 1.0, (b - 0.5) * 0.22)); vec3 v = normalize(e);
        float shine = pow(max(0.0, dot(reflect(-normalize(sun), m), v)), 70.0); float rim = pow(1.0 - max(0.0, dot(m, v)), 3.0);
        vec3 c = mix(vec3(0.03, 0.27, 0.46), vec3(0.10, 0.52, 0.66), a * 0.4) + vec3(0.4, 0.6, 0.75) * rim * 0.5 + shine;
        gl_FragColor = vec4(c, 0.86); }`,
  })); // prettier-ignore
  sea.renderOrder = 1;
  // Cut sides: rock, and the water in front of the sea.
  const wall = (z: number, along: boolean) => {
    const at: number[] = [];
    const down: number[] = [];
    const ix: number[] = [];
    for (let k = 0; k <= n; k++) {
      const s = (k / n) * 2 - 1;
      const [x, y] = along ? [s, z] : [z, s];
      at.push(x, groundAt(x, y), y, x, -0.34, y);
      down.push(0, 1);
      if (k < n) ix.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3);
    }
    const w = new THREE.BufferGeometry();
    w.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    w.setAttribute('down', new THREE.Float32BufferAttribute(down, 1));
    w.setIndex(ix);
    const wet = new THREE.BufferGeometry();
    const wp: number[] = [];
    for (let k = 0; k <= n; k++) wp.push(at[k * 6]!, 0, at[k * 6 + 2]!, at[k * 6]!, Math.min(0, at[k * 6 + 1]!), at[k * 6 + 2]!); // prettier-ignore
    wet.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
    wet.setIndex(ix);
    group.add(
      new THREE.Mesh(w, wallMaterial(l)),
      new THREE.Mesh(wet, new THREE.MeshBasicMaterial({ color: '#1b6f96', transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false })), // prettier-ignore
    );
  };
  wall(1, true);
  wall(-1, true);
  wall(1, false);
  wall(-1, false);

  // Four streams of drops; the graphics card moves them.
  const d = dice('water cycle');
  const step = { value: 0 };
  const stream = (count: number, kind: number, put: () => [number, number, number]) => {
    const at = new Float32Array(count * 3);
    const seed = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      at.set(put(), i * 3);
      seed.set([d(), d()], i * 2);
    }
    const s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.BufferAttribute(at, 3));
    s.setAttribute('seed', new THREE.BufferAttribute(seed, 2));
    const pts = new THREE.Points(s, new THREE.ShaderMaterial({
      uniforms: { px: { value: 900 }, seconds: time, step }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec2 seed; uniform float px, seconds, step; varying vec4 c; ${river}
        float on(float a) { return 0.42 + 0.58 * (1.0 - smoothstep(0.5, 0.9, abs(step - a))); }
        void main(){ vec3 p = position; float size = 0.012; c = vec4(1.0);
          ${kind === 0
            ? `float t = fract(seconds * 0.09 + seed.x); p.y = t * 0.62; p.x += sin(t * 9.0 + seed.y * 6.0) * 0.02 + t * 0.08; size = 0.017 + 0.015 * t; c = vec4(1.0, 0.95, 0.85, sin(t * 3.14) * 0.85 * on(0.0));`
            : kind === 1
              ? `float t = fract(seconds * (seed.x > 0.5 ? 0.55 : 0.48) + seed.y); float snow = smoothstep(0.52, 0.62, position.x); t = fract(mix(t, seconds * 0.11 + seed.y, snow)); float top = 0.66; p.y = mix(top, position.y, t); p.x -= (top - p.y) * 0.10; p.x += sin(t * 14.0 + seed.x * 9.0) * 0.012 * snow; size = mix(0.016, 0.017, snow); c = vec4(mix(vec3(0.55, 0.82, 1.0), vec3(1.0), snow), 0.85 * on(3.0));`
              : kind === 2
                ? `float t = fract(seconds * 0.05 + seed.x); p.x = mix(0.72, -0.27, t); p.z = riverZ(p.x) + (seed.y - 0.5) * 0.02; p.y = position.y; size = 0.014; c = vec4(0.75, 0.93, 1.0, 0.0);`
                : `float t = fract(seconds * 0.04 + seed.x); p.x = mix(0.95, -0.25, t); p.y = -0.10 - 0.10 * seed.y - 0.03 * sin(p.x * 6.0) + 0.05 * p.x; size = 0.024; c = vec4(0.45, 0.80, 1.0, sin(t * 3.14) * 0.95 * on(4.0));`}
          vec4 v = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = max(1.5, size * px / -v.z); }`,
      fragmentShader: kind === 1
        ? 'varying vec4 c; void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float k = 1.0 - smoothstep(0.1, 1.0, length(q * vec2(2.4, 1.0))); gl_FragColor = vec4(c.rgb, c.a * k); }'
        : 'varying vec4 c; void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float k = 1.0 - smoothstep(0.2, 1.0, length(q)); gl_FragColor = vec4(c.rgb, c.a * k); }',
    })); // prettier-ignore
    pts.frustumCulled = false;
    pts.renderOrder = 3;
    group.add(pts);
  };
  const some = light ? 0.4 : 1;
  stream(Math.round(420 * some), 0, () => [-0.95 + d() * 0.65, 0, d() * 1.8 - 0.9]);
  stream(Math.round(2600 * some), 1, () => {
    const [x, z] = [0.18 + d() * 0.75, d() * 1.7 - 0.85];
    return [x, groundAt(x, z), z];
  });
  stream(Math.round(160 * some), 3, () => [0, 0, 1.004]);

  const total = light ? 26 : 54;
  const sky = createClouds(total, (i) => ({ p: new THREE.Vector3(0, 0.7, (((i * 0.618) % 1) * 2 - 1) * 0.85), size: 0.3 + ((i * 0.37) % 0.22) })); // prettier-ignore
  const heights = sky.list.map((s, i) => ({ y: 0.66 + ((i * 0.29) % 0.12), size: s.scale.x }));
  group.add(sky.group);
  const lampAt = new THREE.Vector3(-1.25, 1.15, -0.7);
  const lamp = spark('#ffdf9a', 0.95);
  const core = spark('#fff6dc', 0.42);
  lamp.position.copy(lampAt);
  core.position.copy(lampAt);
  const air = createSky(l);
  group.add(lamp, core, air, land, sea);
  const pivot = new THREE.Vector3(0, 0.22, 0);
  const NAMES: readonly (readonly [string, number, number, number])[] = [
    ['Water rises as vapour', -0.62, 0.3, 0.3], ['Clouds form', -0.42, 0.78, 0], ['Wind carries them', 0.12, 0.82, 0.2],
    ['Rain and snow', 0.62, 0.55, 0.35], ['River to the sea', 0.12, 0.04, riverZ(0.12)], ['Water under the ground', 0.35, -0.12, 1],
  ]; // prettier-ignore
  return {
    group,
    yaw: 0.3,
    pitch: 0.36,
    low: 0.06,
    closest: 0.9,
    day: true,
    turns: true,
    frame: () => ({ pivot, half: 0.98 }),
    set: (t) => void (step.value = Math.min(4, t * 5 - 0.5)),
    tick(now, camera) {
      time.value = now;
      sky.list.forEach((s, i) => {
        // From the sea to the mountains; thin at first, then dark with rain, then gone.
        const t = (((i * 0.7549) % 1) + now * 0.018) % 1;
        const x = -0.75 + t * 1.7;
        const h = heights[i]!;
        s.position.set(x, h.y + smooth(0.45, 0.9, t) * 0.08, s.position.z);
        const big = h.size * (0.55 + 0.75 * smooth(0, 0.55, t));
        s.scale.set(big, big * 0.55, 1);
        s.material.opacity = 0.92 * smooth(0, 0.16, t) * (1 - smooth(0.86, 1, t));
        s.material.color.setScalar(1 - 0.42 * smooth(0.4, 0.72, t));
      });
      air.position.copy(camera.position);
      air.scale.setScalar(Math.max(0.2, camera.far / 60));
    },
    marks: () =>
      NAMES.map(([text, x, y, z], i): Mark => ({ text, at: new THREE.Vector3(x, y, z), strong: Math.round(step.value) === Math.min(4, i) })), // prettier-ignore
  };
} // prettier-ignore
