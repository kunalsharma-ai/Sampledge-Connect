import * as THREE from 'three';

/** Lighting looks. Colours: key, rim, ceiling, ground. */
const LOOKS = {
  soft: ['#fff3e6', '#dbe6ff', '#ffffff', '#b9aea6', 2.3, 1.5, 0.43],
  studio: ['#ffffff', '#ffffff', '#eef2ff', '#6f7480', 3.1, 2.6, 0.36],
  warm: ['#ffd7a3', '#ffb27a', '#ffe9cf', '#a8735a', 2.9, 2.4, 0.42],
  cool: ['#e6f0ff', '#8fb6ff', '#dfeaff', '#5a6f96', 2.6, 2.6, 0.42],
  dramatic: ['#ffe9d2', '#7fa2ff', '#b9c4ff', '#23263a', 3.6, 3.6, 0.17],
} as const;
export type LightLook = keyof typeof LOOKS;

/** A photo studio to reflect: a big soft window, a strip light and a pale ceiling. */
export function studioEnvironment(r: THREE.WebGLRenderer) {
  const s = new THREE.Scene();
  const box = (c: string, k: number, w: number, h: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(c).multiplyScalar(k),
        side: THREE.DoubleSide,
      }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  const room = new THREE.Mesh(
    new THREE.SphereGeometry(20, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader:
        'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'varying vec3 p; void main(){ float t = p.y * 0.5 + 0.5; gl_FragColor = vec4(mix(vec3(0.26, 0.23, 0.215), vec3(0.95, 0.98, 1.05), smoothstep(0.12, 0.95, t)), 1.0); }',
    }),
  );
  s.add(room);
  box('#fff6ec', 9, 5, 6, 6, 5, 9);
  box('#e8f0ff', 5, 2.2, 7, -9, 3, 4);
  box('#ffffff', 5, 3, 7, 7, 4, -9);
  const g = new THREE.PMREMGenerator(r);
  const t = g.fromScene(s, 0.02).texture;
  g.dispose();
  s.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return t;
}

/** Key, rim and fill, following the person's height. */
export function addLights(scene: THREE.Scene, look: LightLook, height: number, shadow: number) {
  const [key, rim, sky, ground, k, rk, env] = LOOKS[look];
  const a = new THREE.DirectionalLight(key, k);
  a.position.set(1.5, height * 1.45, 2.5);
  a.target.position.set(0, height * 0.55, 0);
  if (shadow) {
    a.castShadow = true;
    a.shadow.mapSize.set(shadow, shadow);
    const c = a.shadow.camera;
    [c.left, c.right, c.top, c.bottom, c.near, c.far] = [-1.15, 1.15, 1.35, -1.35, 0.4, 7];
    a.shadow.bias = -0.0003;
    a.shadow.normalBias = 0.009;
    a.shadow.radius = 4;
  }
  const b = new THREE.DirectionalLight(rim, rk);
  b.position.set(-1.9, height * 1.3, -2.3);
  const c = new THREE.DirectionalLight(rim, rk * 0.5);
  c.position.set(2.4, height, -1.8);
  const h = new THREE.HemisphereLight(sky, ground, 0.35);
  scene.add(a, a.target, b, c, h);
  scene.environmentIntensity = env;
}
