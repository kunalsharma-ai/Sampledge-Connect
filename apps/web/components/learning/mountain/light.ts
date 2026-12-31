import { THREE } from '@sampledge/game-boards/three';

/** Sun, sky and clouds that all pictures of Mountain Explorer share (docs/mountain-explorer.md). */
export const smooth = (a: number, b: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
export const uniforms = () => ({
  sun: { value: new THREE.Vector3(0.6, 0.6, 0.5) },
  glow: { value: new THREE.Color(1, 1, 1) },
  high: { value: new THREE.Color(0.18, 0.42, 0.78) },
  low: { value: new THREE.Color(0.66, 0.82, 0.95) },
  day: { value: 1 },
  seconds: { value: 0 },
});
export type Light = ReturnType<typeof uniforms>;

/** Which way the sun stands at an hour, north being away from the camera. A drawing, not an almanac. */
export function sunAt(hour: number, south = false, out = new THREE.Vector3()) {
  const k = Math.max(0, Math.min(1, (hour - 6) / 12));
  const up = Math.sin(k * Math.PI) * 1.08 + 0.03;
  const round = k * Math.PI;
  return out.set(Math.cos(round) * Math.cos(up), Math.sin(up), Math.sin(round) * Math.cos(up) * (south ? -1 : 1) + 0.001).normalize(); // prettier-ignore
}
export function setHour(l: Light, hour: number, south = false) {
  sunAt(hour, south, l.sun.value);
  const noon = smooth(0.02, 0.5, l.sun.value.y);
  l.day.value = 0.45 + 0.55 * noon;
  l.glow.value.setRGB(1.12, 0.62 + 0.42 * noon, 0.36 + 0.62 * noon);
  l.high.value.setRGB(0.1 + 0.07 * noon, 0.15 + 0.24 * noon, 0.36 + 0.38 * noon);
  l.low.value.setRGB(0.96 - 0.32 * noon, 0.6 + 0.2 * noon, 0.42 + 0.5 * noon);
}

export function createSky(l: Light) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.ShaderMaterial({
    uniforms: l, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 sun; uniform vec3 glow; uniform vec3 high; uniform vec3 low; varying vec3 d;
      void main(){ vec3 v = normalize(d);
        vec3 c = mix(low, high, pow(smoothstep(-0.12, 0.85, v.y), 0.7));
        c = mix(c, low * 0.72, smoothstep(0.0, -0.5, v.y));
        float s = max(0.0, dot(v, normalize(sun)));
        c += glow * (pow(s, 900.0) * 0.9 + pow(s, 14.0) * 0.16);
        gl_FragColor = vec4(c, 1.0); }`,
  })); // prettier-ignore
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
}

let puff: THREE.Texture | null = null;
/** One soft cloud, drawn once. */
function puffPicture() {
  if (puff) return puff;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 42; i++) {
    const a = i * 2.4;
    const far = Math.sqrt(i / 42) * 40;
    const [x, y, r] = [64 + Math.cos(a) * far, 70 + Math.sin(a) * far * 0.5, 12 + ((i * 7) % 11)];
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, 'rgba(255,255,255,.2)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(0, 0, 128, 128);
  }
  puff = new THREE.CanvasTexture(c);
  return puff;
}
export function dropPuff() {
  puff?.dispose();
  puff = null;
}
/** Drawn clouds; `at` places each one, and `drift` moves it on. */
export function createClouds(n: number, at: (i: number) => { p: THREE.Vector3; size: number }) {
  const group = new THREE.Group();
  const list = Array.from({ length: n }, (_, i) => {
    const { p, size } = at(i);
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: puffPicture(), transparent: true, depthWrite: false, opacity: 0.75 }), // prettier-ignore
    );
    s.position.copy(p);
    s.scale.set(size, size * 0.55, 1);
    group.add(s);
    return s;
  });
  return { group, list };
}
