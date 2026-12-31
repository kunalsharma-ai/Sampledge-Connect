import type { MountainMaking } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import { createClouds, smooth, type Light } from './light';

/**
 * How mountains are made (docs/mountain-explorer.md → How they are made): a slab of layered ground
 * that folds, breaks, is cut or grows a volcano as the slider goes from 0 to 1. A drawing.
 */
type Kind = MountainMaking['id'];
const DEEP = 0.72;
const rnd = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const noise = (x: number, y: number) => {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map((k) => k * k * (3 - 2 * k)) as [number, number];
  return (rnd(i, j) * (1 - u) + rnd(i + 1, j) * u) * (1 - v) + (rnd(i, j + 1) * (1 - u) + rnd(i + 1, j + 1) * u) * v; // prettier-ignore
};
const rough = (x: number, z: number) => noise(x * 3, z * 3) * 0.55 + noise(x * 7, z * 7) * 0.3 + noise(x * 15, z * 15) * 0.15; // prettier-ignore
const jag = (x: number, z: number) => 1 - Math.abs(rough(x, z) * 2 - 1);

/** Height of the ground and of a layer inside it (0 bottom .. 1 top) at a time. */
export interface Ground {
  x: [number, number];
  /** Moves a point of the slab sideways. */
  move(x: number, y: number, t: number): number;
  top(x: number, z: number, t: number): number;
  bottom(x: number, t: number): number;
  /** Which layer is at a part of the way up, for the colours of the cut. */
  layer(x: number, z: number, y: number, s: number, t: number): number;
}
const flat = (y: number) => (y + 0.36) / 0.72;
const river = (z: number) => Math.sin(z * 2.3) * 0.14 + Math.sin(z * 5.1) * 0.04;
/** How deep the canyon is at a distance from its river: steps of hard and soft rock. */
const cutAt = (x: number, z: number, t: number) => {
  const wide = 0.05 + 0.85 * smooth(0.25, 1, t) ** 1.2;
  const depth = 0.58 * smooth(0, 0.8, t);
  const off = Math.abs(x - river(z)) + (rough(x * 1.3, z * 1.3) - 0.5) * 0.34 * smooth(0.3, 1, t);
  const k = Math.max(0, Math.min(1, (off - 0.03) / wide));
  const steps = Math.floor(k * 5) / 5 + smooth(0.55, 1, (k * 5) % 1) / 5;
  return depth * (1 - Math.min(1, steps));
};
export const GROUNDS: Record<Kind, Ground[]> = {
  fold: [{
    x: [-1.75, 1.75],
    move: (x, _y, t) => x * (1 - 0.3 * smooth(0.05, 1, t)),
    top(x, z, t) {
      const k = smooth(0.05, 1, t);
      const mid = Math.exp(-((x / 0.75) ** 2));
      const wave = (Math.sin(x * 7.2 + 0.6) * 0.5 + 0.5) * Math.exp(-((x / 1.05) ** 2));
      const wear = smooth(0.35, 1, t) * (jag(x * 1.2, z * 1.6) - 0.45) * 0.5 * mid;
      return 0.36 + k * (mid * 0.5 + wave * 0.2) + wear + rough(x, z) * 0.02;
    },
    bottom: (x, t) => -0.36 - smooth(0.05, 1, t) * 0.24 * Math.exp(-((x / 0.8) ** 2)),
    layer: (x, _z, _y, s, t) => s + smooth(0.05, 1, t) * 0.16 * Math.sin(x * 7.2 + 0.6) * Math.exp(-((x / 1.05) ** 2)) * Math.sin(s * Math.PI), // prettier-ignore
  }],
  volcano: [{
    x: [-1.5, 1.5],
    move: (x) => x,
    top(x, z, t) {
      const r = Math.hypot(x, z - DEEP);
      const h = 0.95 * smooth(0.12, 1, t);
      const w = 0.2 + 0.95 * smooth(0.12, 1, t);
      const cone = h * Math.max(0, 1 - r / w) ** 1.45;
      const mouth = h * 0.12 * (1 - smooth(0.02, 0.1, r));
      const gullies = cone * 0.13 * (noise(Math.atan2(z - DEEP, x) * 6 + 20, r * 2) - 0.5) * smooth(0.05, 0.3, r); // prettier-ignore
      return 0.2 + cone - mouth + gullies + rough(x, z) * 0.02;
    },
    bottom: () => -0.6,
    layer(x, _z, y, _s, t) {
      if (y < 0.2) return (y + 0.6) / 0.8;
      return 1.02 + (y - 0.2 + Math.abs(x) * 0.62) * 5 * (0.4 + 0.6 * smooth(0.12, 1, t));
    },
  }],
  block: [-1, 1].map((side): Ground => {
    // How far a side has gone up or down.
    const gone = (x: number, t: number) => {
      const k = smooth(0.12, 1, t);
      return side > 0 ? -k * (0.3 - (x - 0.12) * 0.1) : k * 0.5 * smooth(-1.5, 0.12, x) ** 1.3;
    };
    return {
      x: side < 0 ? [-1.5, 0.12] : [0.12, 1.5],
      // The crack leans: the valley slides down on the wall of the mountain, and they always touch.
      move: (x, y) => x - 0.4 * y * Math.max(0, 1 - Math.abs(x - 0.12) / 1.1),
      top: (x, z, t) => 0.36 + gone(x, t) + rough(x, z) * 0.016 + (side > 0 ? 0 : smooth(0.12, 1, t) * (jag(x * 1.3, z * 1.5) - 0.6) * 0.5 * smooth(-1.4, -0.1, x)),
      bottom: () => -0.7,
      layer: (x, _z, y, _s, t) => Math.max(0, flat(y - gone(x, t))),
    };
  }),
  canyon: [{
    x: [-1.6, 1.6],
    move: (x) => x,
    top: (x, z, t) => 0.36 - cutAt(x, z, t) + rough(x, z) * 0.012,
    bottom: () => -0.36,
    layer: (_x, _z, y) => flat(y),
  }],
}; // prettier-ignore

export interface Forge {
  group: THREE.Group;
  set(kind: Kind, t: number): void;
  tick(time: number): void;
}
export function createForge(l: Light, light: boolean): Forge {
  const group = new THREE.Group();
  const own = { t: { value: 0 }, kind: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms: { ...l, ...own }, side: THREE.DoubleSide,
    vertexShader: 'attribute float lay; attribute float roof; varying float a; varying float r; varying vec3 p; varying vec3 n; void main(){ a = lay; r = roof; p = position; n = normal; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float seconds; uniform float t; uniform float kind; uniform vec3 sun; uniform vec3 glow; uniform float day; varying float a; varying float r; varying vec3 p; varying vec3 n;
      float h2(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
      float nz(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      vec3 rock(float s){
        float k = clamp(s, 0.0, 0.999) * 7.0; float i = floor(k);
        vec3 c = i < 1. ? vec3(.36,.27,.30) : i < 2. ? vec3(.55,.36,.32) : i < 3. ? vec3(.76,.55,.38) : i < 4. ? vec3(.62,.42,.34) : i < 5. ? vec3(.86,.72,.50) : i < 6. ? vec3(.58,.52,.46) : vec3(.78,.62,.44);
        float f = fract(k); return c * (0.90 + 0.1 * smoothstep(0.0, 0.08, f)) * (0.93 + 0.12 * nz(vec2(p.x * 22.0, s * 90.0)));
      }
      void main(){
        vec3 q = normalize(n); if (!gl_FrontFacing) q = -q; if (r > 0.5 && q.y < 0.0) q = -q;
        float b = nz(p.xz * 14.0) * 0.6 + nz(p.xz * 34.0) * 0.4;
        vec3 c; float hot = 0.0;
        if (r > 0.5) {
          float steep = 1.0 - q.y;
          vec3 grass = mix(vec3(.28,.46,.20), vec3(.46,.58,.28), b);
          vec3 stone = kind > 2.5 ? rock(a) : mix(vec3(.40,.36,.34), vec3(.60,.55,.50), b);
          c = mix(grass, stone, max(smoothstep(0.16, 0.42, steep), kind > 2.5 ? smoothstep(0.33, 0.22, p.y) : smoothstep(0.5, 0.74, p.y + b * 0.1)));
          if (kind > 0.5 && kind < 1.5) {
            float up = smoothstep(0.24, 0.42, p.y); c = mix(c, mix(vec3(.25,.22,.22), vec3(.42,.36,.33), b), up);
            vec2 d = p.xz - vec2(0.0, ${DEEP.toFixed(2)}); float way = atan(d.y, d.x) * 5.0; float run = nz(vec2(way, 3.0)) * nz(vec2(way * 2.3 + 9.0, length(d) * 3.0));
            hot = smoothstep(0.30, 0.46, run) * smoothstep(0.75, 0.05, length(d)) * smoothstep(0.1, 0.3, t);
            hot = max(hot, smoothstep(0.085, 0.04, length(d)));
          } else if (kind < 2.5) c = mix(c, vec3(.95,.97,1.0) * (0.92 + 0.08 * b), smoothstep(0.80, 0.98, p.y + b * 0.12) * (1.0 - smoothstep(0.55, 0.8, steep)));
          else {
            float w = abs(p.x - (sin(p.z * 2.3) * 0.14 + sin(p.z * 5.1) * 0.04));
            c = mix(vec3(.16,.50,.62) + 0.12 * nz(vec2(p.x * 40.0, p.z * 14.0 + seconds * 3.0)), c, smoothstep(0.022, 0.032, w));
          }
        } else {
          float d = a; if (kind > 0.5 && kind < 1.5) d = p.y < 0.2 ? (p.y + 0.6) / 0.8 : 1.02 + (p.y - 0.2 + abs(p.x) * 0.62) * 5.0 * (0.4 + 0.6 * smoothstep(0.12, 1.0, t));
          c = rock(d > 1.0 ? fract(d) * 0.55 + 0.05 : d);
          if (d > 1.0) c = fract(d) > 0.55 ? vec3(.32,.29,.29) * (0.9 + 0.2 * b) : vec3(.52,.36,.30) * (0.9 + 0.2 * b);
          if (kind > 0.5 && kind < 1.5) {
            float pool = length((p.xy - vec2(0.0, -0.32)) * vec2(1.0, 2.1)) + (nz(p.xy * 9.0) - 0.5) * 0.06;
            float grow = 0.16 + 0.22 * smoothstep(0.0, 0.25, t);
            hot = smoothstep(grow, grow - 0.03, pool);
            float neck = abs(p.x + (nz(vec2(p.y * 7.0, 1.0)) - 0.5) * 0.05);
            hot = max(hot, smoothstep(0.036, 0.022, neck) * step(-0.32, p.y) * smoothstep(p.y - 0.06, p.y, -0.32 + 2.2 * smoothstep(0.02, 0.24, t)));
          }
        }
        float s = max(0.0, dot(q, normalize(sun)));
        c *= vec3(.46,.50,.58) * (0.6 + 0.4 * day) + glow * s * 0.75 + (r > 0.5 ? 0.0 : 0.22);
        float beat = nz(p.xy * 12.0 + p.zz * 9.0 - vec2(0.0, seconds * 1.4));
        c = mix(c, mix(vec3(.95,.24,.04), vec3(1.0,.82,.28), beat), hot);
        gl_FragColor = vec4(c, 1.0);
      }`,
  }); // prettier-ignore
  const [nx, ns, nz] = light ? [90, 16, 34] : [170, 24, 64];
  interface Slab {
    mesh: THREE.Mesh;
    ground: Ground;
    kind: Kind;
  }
  const build = (kind: Kind, ground: Ground): Slab => {
    const g = new THREE.BufferGeometry();
    const index: number[] = [];
    let from = 0;
    const roof: number[] = [];
    const face = (a: number, b: number, top: number) => {
      for (let j = 0; j <= b; j++)
        for (let i = 0; i <= a; i++) {
          roof.push(top);
          if (i < a && j < b) {
            const k = from + j * (a + 1) + i;
            index.push(k, k + a + 1, k + 1, k + 1, k + a + 1, k + a + 2);
          }
        }
      from += (a + 1) * (b + 1);
    };
    face(nx, nz, 1);
    face(nx, ns, 0);
    face(nx, ns, 0);
    face(nz, ns, 0);
    face(nz, ns, 0);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(from * 3), 3));
    g.setAttribute('lay', new THREE.BufferAttribute(new Float32Array(from), 1));
    g.setAttribute('roof', new THREE.Float32BufferAttribute(roof, 1));
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, material);
    mesh.frustumCulled = false;
    return { mesh, ground, kind };
  };
  const shape = ({ mesh, ground: o }: Slab, t: number) => {
    const p = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const lay = mesh.geometry.attributes.lay as THREE.BufferAttribute;
    let k = 0;
    const [x0, x1] = o.x;
    const dot = (x: number, z: number, s: number) => {
      const [a, b] = [o.bottom(x, t), o.top(x, z, t)];
      const y = a + (b - a) * s;
      p.setXYZ(k, o.move(x, y, t), y, z);
      lay.setX(k++, o.layer(x, z, y, s, t));
    };
    const X = (i: number) => x0 + (x1 - x0) * (i / nx);
    const Z = (i: number) => -DEEP + 2 * DEEP * (i / nz);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) dot(X(i), Z(j), 1);
    for (const z of [DEEP, -DEEP]) for (let j = 0; j <= ns; j++) for (let i = 0; i <= nx; i++) dot(X(i), z, 1 - j / ns); // prettier-ignore
    for (const x of [x0, x1]) for (let j = 0; j <= ns; j++) for (let i = 0; i <= nz; i++) dot(x, Z(i), 1 - j / ns); // prettier-ignore
    p.needsUpdate = lay.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  };

  // What pushes, pulls, spits and smokes.
  const arrows = new THREE.Group();
  const arrow = [-1, 1].map((side) => {
    const a = new THREE.Group();
    const red = new THREE.MeshBasicMaterial({ color: '#ffd166' });
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 18).rotateZ(-Math.PI / 2), red);
    tip.position.x = 0.2;
    a.add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.26, 12).rotateZ(Math.PI / 2), red), tip); // prettier-ignore
    a.userData.side = side;
    arrows.add(a);
    return a;
  });
  const n = light ? 60 : 160;
  const sparks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.013, 0), new THREE.MeshBasicMaterial({ color: '#ffb02e' }), n); // prettier-ignore
  sparks.frustumCulled = false;
  const smoke = createClouds(light ? 6 : 12, () => ({ p: new THREE.Vector3(), size: 0.3 }));
  smoke.list.forEach((s) => s.material.color.set('#8b8580'));
  group.add(arrows, sparks, smoke.group);

  let slabs: Slab[] = [];
  let kind: Kind = 'fold';
  let now = -1;
  const m = new THREE.Matrix4();
  return {
    group,
    set(next, t) {
      if (next !== kind || !slabs.length) {
        for (const s of slabs) {
          group.remove(s.mesh);
          s.mesh.geometry.dispose();
        }
        kind = next;
        slabs = GROUNDS[kind].map((o) => build(kind, o));
        group.add(...slabs.map((s) => s.mesh));
        own.kind.value = (['fold', 'volcano', 'block', 'canyon'] as const).indexOf(kind);
        now = -1;
      }
      if (t === now) return;
      now = own.t.value = t;
      for (const s of slabs) shape(s, t);
    },
    tick(time) {
      const push = kind === 'fold' || kind === 'block';
      arrows.visible = push;
      if (push)
        for (const a of arrow) {
          const side = a.userData.side as number;
          const wide = kind === 'fold' ? 1.75 * (1 - 0.3 * smooth(0.05, 1, now)) : 1.62;
          a.position.set(side * (wide + 0.36 + Math.sin(time * 2.2) * 0.05 * (kind === 'fold' ? -1 : 1)), 0, 0); // prettier-ignore
          a.rotation.y = (kind === 'fold') === side > 0 ? Math.PI : 0;
        }
      const fire = kind === 'volcano' && now > 0.1;
      sparks.visible = smoke.group.visible = fire;
      if (!fire) return;
      const top = GROUNDS.volcano[0]!.top(0, DEEP, now);
      for (let i = 0; i < n; i++) {
        const age = (time * 0.55 + rnd(i, 1)) % 1;
        const a = rnd(i, 2) * Math.PI * 2;
        const v = 0.1 + rnd(i, 3) * 0.3;
        const size = 1 - age * 0.7;
        const y = top + age * (0.95 + rnd(i, 4) * 0.6) - age * age * 1.5;
        m.makeScale(size, size, size).setPosition(Math.cos(a) * v * age, y, DEEP + Math.sin(a) * v * age); // prettier-ignore
        sparks.setMatrixAt(i, m);
      }
      sparks.instanceMatrix.needsUpdate = true;
      smoke.list.forEach((s, i) => {
        const age = (time * 0.1 + i / smoke.list.length) % 1;
        s.position.set(age * 0.55 + Math.sin(i * 3) * 0.05, top + 0.08 + age * 0.95, DEEP - 0.05);
        s.scale.set(0.22 + age * 0.75, 0.18 + age * 0.55, 1);
        s.material.opacity = 0.75 * Math.min(1, age * 6) * (1 - age);
      });
    },
  };
}
