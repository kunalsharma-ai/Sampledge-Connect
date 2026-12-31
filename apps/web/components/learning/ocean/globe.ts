import { learnFile } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';

/**
 * The Earth whose sea can be let out (docs/ocean-explorer.md → The globe). The floor lies where
 * NOAA's depths say, drawn deeper than it is so that it can be seen; the water is a second ball that
 * shrinks, so ridges come out of it first and trenches last.
 */
export const TALLER = 28;
const DOWN = (TALLER * 11_000) / 6_371_000;
const RAD = Math.PI / 180;
export const onBall = (lat: number, lon: number, r = 1, v = new THREE.Vector3()) =>
  v.set(Math.cos(lat * RAD) * Math.sin(lon * RAD) * r, Math.sin(lat * RAD) * r, Math.cos(lat * RAD) * Math.cos(lon * RAD) * r); // prettier-ignore

/** A ball whose texture place is its longitude and latitude, from −180° on. */
export function earthBall(w: number, h: number) {
  const g = new THREE.PlaneGeometry(1, 1, w, h);
  const p = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    onBall(uv.getY(i) * 180 - 90, uv.getX(i) * 360 - 180, 1, v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
const VERT = /* glsl */ `
  uniform sampler2D deep; uniform float down; uniform float level; uniform float water;
  varying vec2 at; varying vec3 n; varying vec3 eye;
  void main() {
    at = uv; n = normalize(position);
    float d = texture2D(deep, uv).r; d *= d;
    vec3 p = position * (1.0 - down * (water > 0.5 ? level : d));
    vec4 v = modelViewMatrix * vec4(p, 1.0);
    eye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz - p;
    gl_Position = projectionMatrix * v;
  }`;
const FLOOR = /* glsl */ `
  uniform sampler2D deep; uniform sampler2D floorMap; uniform sampler2D landMap; uniform float level; uniform float seconds;
  varying vec2 at; varying vec3 n; varying vec3 eye;
  void main() {
    float d = texture2D(deep, at).r;
    vec3 land = texture2D(landMap, at).rgb; land = pow(land, vec3(0.8)) * 1.12;
    vec3 sea = texture2D(floorMap, at).rgb;
    float shore = smoothstep(0.02, 0.055, d);
    vec3 c = mix(land, sea, shore);
    vec3 v = normalize(eye);
    float light = 0.42 + 0.68 * max(0.0, dot(n, normalize(v + vec3(-0.35, 0.55, 0.1))));
    // The new shore glows a little where the water stands now.
    float edge = d * d - level;
    c += vec3(0.25, 0.75, 0.8) * exp(-pow(edge * 220.0, 2.0)) * step(0.0002, level) * shore * 0.5;
    gl_FragColor = vec4(c * light + vec3(0.02, 0.09, 0.16) * pow(1.0 - max(0.0, dot(n, v)), 3.0), 1.0);
  }`;
const WATER = /* glsl */ `
  uniform sampler2D deep; uniform float level; uniform float seconds;
  varying vec2 at; varying vec3 n; varying vec3 eye;
  float wave(vec2 p) { return sin(p.x + sin(p.y * 1.7 + seconds * 0.7)) * sin(p.y * 1.3 - seconds * 0.5); }
  void main() {
    float d = texture2D(deep, at).r; d = d * d - level;
    if (d < -0.004) discard;
    vec3 v = normalize(eye);
    float thick = 1.0 - exp(-max(0.0, d) * 34.0);
    vec3 c = mix(vec3(0.10, 0.52, 0.62), vec3(0.012, 0.13, 0.30), thick);
    float r = wave(at * vec2(900.0, 450.0)) + wave(at * vec2(-420.0, 610.0) + 4.0);
    vec3 m = normalize(n + r * 0.018 * vec3(1.0, 0.6, -0.8));
    vec3 lamp = normalize(v + vec3(-0.35, 0.55, 0.1));
    float light = 0.45 + 0.66 * max(0.0, dot(m, lamp));
    float shine = pow(max(0.0, dot(reflect(-lamp, m), v)), 42.0);
    float rim = pow(1.0 - max(0.0, dot(n, v)), 3.0);
    gl_FragColor = vec4(c * light + vec3(0.75, 0.9, 1.0) * shine * 0.35 + vec3(0.10, 0.34, 0.5) * rim, mix(0.38, 0.93, thick));
  }`;

/** The thin blue line of air round a ball of size 1. */
export const airBall = () =>
  new THREE.Mesh(
    new THREE.SphereGeometry(1.045, 64, 48),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 n; varying vec3 e; void main(){ n = normalize(position); e = (inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz - position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec3 n; varying vec3 e; void main(){ float k = pow(max(0.0, -dot(n, normalize(e))) * 3.0, 2.0); gl_FragColor = vec4(vec3(0.16,0.5,0.85) * min(k, 1.0) * 0.75, 1.0); }',
    }),
  ); // prettier-ignore

export interface OceanGlobe {
  group: THREE.Group;
  /** Metres the sea has been let out. */
  level(m: number): void;
  tick(time: number): void;
  /** Metres under the sea at a place, 0 on land; null while the depths load. */
  depth(lat: number, lon: number): number | null;
}
export function createGlobe(light: boolean, sharp: number, loaded: () => void): OceanGlobe {
  const load = (path: string, colour: boolean) => {
    const t = new THREE.TextureLoader().load(learnFile(path), loaded, undefined, loaded);
    t.wrapS = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = colour ? sharp : 1;
    if (!colour) t.generateMipmaps = false;
    if (!colour) t.minFilter = THREE.LinearFilter;
    return t;
  };
  const deep = load('/learn/ocean/depth-2048.webp', false);
  const size = light ? 2048 : 4096;
  const uniforms = {
    deep: { value: deep },
    floorMap: { value: load(`/learn/ocean/floor-${size}.webp`, true) },
    landMap: { value: load(`/learn/img/satellite-${size}.webp`, true) },
    level: { value: 0 }, seconds: { value: 0 }, down: { value: DOWN },
  }; // prettier-ignore
  const ball = light ? earthBall(256, 128) : earthBall(720, 360);
  const material = (fragmentShader: string, water: number) =>
    new THREE.ShaderMaterial({ uniforms: { ...uniforms, water: { value: water } }, vertexShader: VERT, fragmentShader, transparent: !!water, depthWrite: !water }); // prettier-ignore
  const group = new THREE.Group();
  const water = new THREE.Mesh(ball, material(WATER, 1));
  water.renderOrder = 1;
  group.add(new THREE.Mesh(ball, material(FLOOR, 0)), water);
  group.add(airBall());
  let read: Uint8ClampedArray | null = null;
  return {
    group,
    level: (m) => (uniforms.level.value = m / 11_000),
    tick: (time) => (uniforms.seconds.value = time),
    depth(lat, lon) {
      const img = deep.image as HTMLImageElement | undefined;
      if (!read) {
        if (!img?.width) return null;
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(img, 0, 0);
        read = g.getImageData(0, 0, c.width, c.height).data;
      }
      const [w, h] = [img!.width, img!.height];
      const x = Math.floor((((lon + 540) % 360) / 360) * w) % w;
      const y = Math.min(h - 1, Math.max(0, Math.floor(((90 - lat) / 180) * h)));
      const v = read[(y * w + x) * 4]! / 255;
      return v < 0.02 ? 0 : v * v * 11_000;
    },
  };
}
