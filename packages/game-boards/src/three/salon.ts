/**
 * The salon in 3D (docs/games-adventure.md): Snip Studio's client, and the stage where Style Match
 * and Salon Rush stand their guests. The camera has a very long lens and looks straight at the
 * picture, so a spot in the 800 × 500 drawing is the same spot here: taps, the dotted outline and
 * the words stay on the flat layer above.
 */
import type { BoardLook } from '../look.js';
import { Sparks, THREE, canvasTexture, createStage, damp } from './kit.js';
import { Crowd, Parts, bakedMats, daylight, skyTexture } from './parts.js';

const FOV = 18;
const TALL = 10; // units up the picture; 50 pixels each
const FAR = TALL / 2 / Math.tan((FOV * Math.PI) / 360);

interface Room {
  look: BoardLook;
  frame(): void;
  onLost(): void;
}
function studio(host: HTMLElement, o: Room, sky: readonly string[], ratio = 1.6) {
  const st = createStage(host, { background: sky[0]!, fov: FOV, want: o.look.quality, shadows: true, frame: (dt) => step(dt), onLost: o.onLost }); // prettier-ignore
  const { scene, camera } = st;
  const p = new Parts();
  scene.background = skyTexture(sky);
  const { hemi } = daylight(scene, { sky: '#ffffff', ground: '#e9d5ff', sun: '#fff0dd', power: 2.3, from: [-5, 9, 13], size: 10 }); // prettier-ignore
  hemi.intensity = 1.7;
  camera.position.set(0, 0, FAR);
  camera.lookAt(0, 0, 0);
  const sparks = new Sparks(260, 0.34);
  scene.add(sparks.points);
  let each: (dt: number, time: number) => void = () => {};
  const step = (dt: number) => {
    // A narrow picture still shows the whole width.
    const back = FAR * Math.max(1, ratio / camera.aspect);
    if (Math.abs(camera.position.z - back) > 0.01) camera.position.z = back;
    each(dt, performance.now());
    sparks.update(dt);
    o.frame();
  };
  return { st, scene, p, sparks, run: (f: typeof each) => (each = f) };
}
/** The place at depth `z` that is seen at x, y of the picture's own plane. */
const seen = (x: number, y: number, z: number) =>
  new THREE.Vector3((x * (FAR - z)) / FAR, (y * (FAR - z)) / FAR, z);

// ---------------------------------------------------------------- Snip Studio

export interface SnipShot {
  /** Which tufts are there, and the colour of the hair. */
  hair: readonly boolean[];
  cols: number;
  colour: string;
  skin: string;
  happy: boolean;
  /** Bubbles left (cells) and the hand (pixels) with its tool. */
  bubbles: readonly { x: number; y: number }[];
  hand: { x: number; y: number } | null;
  tool: 'scissors' | 'sponge' | null;
  snip: boolean;
  falling: readonly { x: number; y: number; a: number }[];
}
export interface SnipPicture {
  dispose(): void;
}
export function snipPicture(
  host: HTMLElement,
  /** Where a cell stands in the drawing (pixels). */
  at: { x(col: number): number; y(row: number): number },
  shot: () => SnipShot | null,
  o: Room,
): SnipPicture {
  const { st, scene, p, run } = studio(host, o, ['#f8d7ea', '#e4d6fb', '#c9b6f3']);
  const [px, py] = [(x: number) => (x - 400) / 50, (y: number) => (250 - y) / 50];
  const mx = px(at.x(11.5));
  const my = py(at.y(12.5));

  // The salon behind: mirror with bulbs, shelf with bottles.
  const wall = p.group(
    p.one('box', '#f3e8ff', [0, 0, -7], [30, 20, 0.4]),
    ...Array.from({ length: 9 }, (_, i) => p.one('box', '#e9d5ff', [-12 + i * 3, 0, -6.75], [1.4, 20, 0.1])),
    p.one('box', '#c08457', [mx, 0.2, -5.4], [9.6, 11.6, 0.5]),
    p.one('box', '#dff3ff', [mx, 0.2, -5.1], [8.6, 10.6, 0.1], [0, 0, 0], { rough: 0.1, metal: 0.3 }),
    p.one('box', '#f5fbff', [mx - 2, 1, -5.02], [0.9, 13, 0.02], [0, 0, -0.5], { clear: 0.5 }),
  ); // prettier-ignore
  scene.add(wall);
  const bulbs = Array.from({ length: 12 }, (_, i) => {
    const m = p.one('ball', '#fff3b0', [mx + (i % 2 ? 4.5 : -4.5), 4.6 - Math.floor(i / 2) * 1.8, -4.9], 0.5, [0, 0, 0], { glow: 1.4 }); // prettier-ignore
    m.castShadow = false;
    scene.add(m);
    return m;
  });

  // The client.
  const skin = new THREE.MeshStandardMaterial({ color: '#e5ae86', roughness: 0.55 });
  const body = new THREE.Group();
  const flesh = (k: 'ball' | 'cyl', a: [number, number, number], s: [number, number, number]) => {
    const m = p.one(k, '#ffffff', a, s);
    m.material = skin;
    return m;
  };
  body.add(
    flesh('ball', [0, 0, 0], [3.76, 4.4, 3.5]),
    flesh('ball', [-1.88, -0.08, 0], [0.55, 0.85, 0.5]),
    flesh('ball', [1.88, -0.08, 0], [0.55, 0.85, 0.5]),
    flesh('cyl', [0, -2.4, -0.2], [1.3, 1.8, 1.2]),
    flesh('ball', [0, -0.42, 1.74], [0.42, 0.38, 0.42]),
  );
  const cape = new THREE.Mesh(
    p.lathe('cape', [[3.6, -4.4], [3.3, -3.2], [2.5, -1.4], [1.1, -0.35], [0.78, 0], [0.7, 0.16]], 40),
    p.mat('#7c3aed', { rough: 0.5 }),
  ); // prettier-ignore
  cape.position.set(0, -2.7, -0.2);
  cape.castShadow = cape.receiveShadow = true;
  const collar = p.one('ring', '#c4b5fd', [0, -2.62, -0.2], [1.8, 1.8, 1.6], [Math.PI / 2, 0, 0]);
  body.add(cape, collar);
  const eyes = new THREE.Group();
  const pupils = [-1, 1].map((k) => {
    const pupil = p.group(
      p.one('ball', '#1f2937', [0, 0, 0], [0.27, 0.3, 0.14]),
      p.one('ball', '#ffffff', [0.05, 0.07, 0.06], 0.08, [0, 0, 0], { glow: 0.8 }),
    );
    pupil.position.set(k * 0.68, 0.03, 1.8);
    eyes.add(p.one('ball', '#ffffff', [k * 0.68, 0.04, 1.6], [0.46, 0.54, 0.36]), pupil);
    return pupil;
  });
  const brows = [-1, 1].map((k) => p.one('ball', '#3b2a20', [k * 0.68, 0.52, 1.64], [0.56, 0.12, 0.16], [0, 0, k * -0.08])); // prettier-ignore
  const cheeks = [-1, 1].map((k) => p.one('ball', '#f9a8b4', [k * 1.02, -0.62, 1.34], [0.5, 0.3, 0.2], [0, k * 0.6, 0], { clear: 0.65 })); // prettier-ignore
  const smile = p.one('arch', '#9f1239', [0, -0.78, 1.62], [0.95, 0.7, 0.9], [0, 0, Math.PI]);
  body.add(eyes, ...brows, ...cheeks, smile);
  body.position.set(mx, my, 0);
  scene.add(body);

  // Hair: one lock per tuft, leaning the way it grows.
  const N = 720;
  const lock = p.lathe('lock', [[0, -0.34], [0.13, -0.27], [0.21, -0.08], [0.22, 0.08], [0.15, 0.24], [0, 0.31]], st.quality() === 'low' ? 6 : 9); // prettier-ignore
  const hairMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62 });
  const hair = new THREE.InstancedMesh(lock, hairMat, N);
  hair.castShadow = hair.receiveShadow = true;
  hair.frustumCulled = false;
  scene.add(hair);
  const foam = new THREE.InstancedMesh(p.shape('ball'), new THREE.MeshStandardMaterial({ color: '#f1faff', roughness: 0.12, transparent: true, opacity: 0.8 }), 90); // prettier-ignore
  foam.frustumCulled = false;
  scene.add(foam);

  // Tools in the hand.
  const blade = (k: number) => {
    const g = p.group(
      p.one('box', '#e2e8f0', [k * 0.05, 0.62, 0], [0.16, 1.2, 0.06], [0, 0, 0], {
        metal: 0.7,
        rough: 0.25,
      }),
      p.one('ring', '#db2777', [k * 0.26, -0.5, 0], [0.62, 0.62, 1.1]),
      p.one('box', '#db2777', [k * 0.1, -0.14, 0], [0.13, 0.4, 0.09], [0, 0, k * -0.35]),
    );
    return g;
  };
  const [ba, bb] = [blade(-1), blade(1)];
  const scissors = p.group(ba, bb, p.one('cyl', '#475569', [0, 0, 0.05], [0.13, 0.12, 0.13], [Math.PI / 2, 0, 0])); // prettier-ignore
  const sponge = p.group(
    p.one('box', '#fde047', [0, 0, 0], [1.1, 0.7, 0.5]),
    p.one('box', '#22c55e', [0, 0, -0.26], [1.1, 0.7, 0.12]),
    ...([[-0.3, 0.12], [0.1, -0.16], [0.34, 0.14]] as const).map(([x, y]) => p.one('ball', '#eab308', [x, y, 0.24], 0.13)),
  ); // prettier-ignore
  scene.add(scissors, sponge);

  const d = new THREE.Object3D();
  const base = new THREE.Color();
  const tint = new THREE.Color();
  let open = 0.3;
  let now = '';
  run((dt, time) => {
    const s = shot();
    if (!s) return;
    if (now !== s.skin) skin.color.set((now = s.skin));
    bulbs.forEach((b, i) => b.scale.setScalar(Math.floor(time / 500 + i) % 2 ? 0.56 : 0.46));
    const shut = Math.floor(time / 140) % 26 === 0;
    eyes.scale.y = shut ? 0.12 : 1;
    pupils.forEach((q, i) => (q.position.x = (i ? 0.68 : -0.68) + Math.sin(time / 900) * 0.06));
    smile.scale.y = damp(smile.scale.y, s.happy ? 1.05 : 0.45, 8, dt);
    for (const c of cheeks) c.scale.y = s.happy ? 0.36 : 0.28;
    let n = 0;
    const put = (color: number) => {
      d.updateMatrix();
      hair.setMatrixAt(n, d.matrix);
      hair.setColorAt(n, tint.copy(base).offsetHSL(0, 0, color));
      n++;
    };
    base.set(s.colour);
    s.hair.forEach((is, i) => {
      if (!is || n >= N) return;
      const [col, row] = [i % s.cols, Math.floor(i / s.cols)];
      const x = px(at.x(col));
      const y = py(at.y(row));
      const [dx, dy] = [(x - mx) / 3.1, (y - my) / 3.4];
      // Over the face it lies on the skin; further out it curves away behind the head.
      const z = 1.75 * Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy)) - 0.15 + ((col * 7 + row * 5) % 3) * 0.07; // prettier-ignore
      d.position.copy(seen(x, y, z));
      const sway = Math.sin(time / 700 + col * 0.4 + row * 0.3) * 0.04;
      d.rotation.set(-dy * 0.5, dx * 0.6, -(col - 11.5) * 0.06 + (((col * 7 + row * 13) % 5) - 2) * 0.13 + sway); // prettier-ignore
      d.scale.setScalar(1.06);
      put((((col * 5 + row * 11) % 7) - 3) * 0.012);
    });
    for (const f of s.falling) {
      if (n >= N) break;
      d.position.copy(seen(px(f.x), py(f.y), 2.3));
      d.rotation.set(f.a, f.a * 0.7, f.a);
      d.scale.setScalar(0.85);
      put(0);
    }
    hair.count = n;
    hair.instanceMatrix.needsUpdate = true;
    if (hair.instanceColor) hair.instanceColor.needsUpdate = true;

    let m = 0;
    for (const b of s.bubbles)
      for (let k = 0; k < 6; k++) {
        const a = (k / 5) * Math.PI * 2;
        const r = k === 5 ? 0 : 0.3;
        d.position.copy(seen(px(at.x(b.x)) + Math.cos(a) * r, py(at.y(b.y)) + Math.sin(a) * r, 2.05 + (k === 5 ? 0.1 : 0))); // prettier-ignore
        d.rotation.set(0, 0, 0);
        d.scale.setScalar((k === 5 ? 0.62 : 0.44) + Math.sin(time / 260 + b.x + k) * 0.04);
        d.updateMatrix();
        if (m < 90) foam.setMatrixAt(m++, d.matrix);
      }
    foam.count = m;
    foam.instanceMatrix.needsUpdate = true;

    scissors.visible = s.tool === 'scissors' && !!s.hand;
    sponge.visible = s.tool === 'sponge' && !!s.hand;
    if (s.hand) {
      const h = seen(px(s.hand.x), py(s.hand.y), 3);
      open = damp(open, s.snip ? 0.04 : 0.32, 26, dt);
      ba.rotation.z = open;
      bb.rotation.z = -open;
      scissors.position.set(h.x + 0.34, h.y - 0.5, 3);
      scissors.rotation.z = 0.5;
      sponge.position.set(h.x, h.y, 3);
      sponge.rotation.set(0.25, -0.3, Math.sin(time / 120) * 0.12);
    }
  });
  return { dispose: () => st.dispose() };
}

// ---------------------------------------------------------------- Style Match and Salon Rush

export interface Guest {
  /** A drawing of the person on nothing (a data address), or null for an empty place. */
  pic: string | null;
  /** Hidden behind the curtain (Style Match, once the look may not be seen). */
  shut?: boolean;
  /** Being worked on now, and all done. */
  busy?: boolean;
  happy?: boolean;
}
export interface Showroom {
  set(guests: readonly Guest[], queue?: readonly string[]): void;
  cheer(place: number, color?: string): void;
  dispose(): void;
}
/** `n` places side by side, each as wide as its share of the picture. */
export function showroom(
  host: HTMLElement,
  kind: 'style' | 'rush',
  n: number,
  o: Room,
  ratio: number,
): Showroom {
  const style = kind === 'style';
  const { st, scene, p, sparks, run } = studio(host, o, style ? ['#1e1147', '#5b21b6', '#db2777'] : ['#fbd3e6', '#f5e1fb', '#d9c4fa'], ratio); // prettier-ignore
  const W = TALL * ratio;
  const place = (i: number) => ((i + 0.5) / n - 0.5) * W;
  const FLOOR = -3.6;
  const gap = W / n;

  // The room.
  const set = new THREE.Group();
  set.add(
    p.one('box', style ? '#3b1678' : '#c4a5f5', [0, FLOOR - 0.4, 0], [W * 2, 0.8, 16]),
    p.one('box', style ? '#2a0f5e' : '#fbe4f1', [0, 2, -7.4], [W * 2, 24, 0.4]),
  );
  if (style) {
    for (let i = -8; i <= 8; i++) set.add(p.one('cyl', i % 2 ? '#a21caf' : '#86198f', [i * 1.15, 2, -6.9], [1.3, 16, 1])); // prettier-ignore
    for (let i = -6; i <= 6; i++) set.add(p.one('ball', '#fde68a', [i * 1.6, FLOOR + 0.02, 3.4], 0.26, [0, 0, 0], { glow: 1.6 })); // prettier-ignore
  } else {
    for (let i = -7; i <= 7; i++) set.add(p.one('box', i % 2 ? '#f9d0e6' : '#fdf0f7', [i * 1.7, 2, -7.1], [1.7, 24, 0.1])); // prettier-ignore
    for (let x = -9; x < 9; x++) for (let z = 0; z < 5; z++) if ((x + z) % 2) set.add(p.one('box', '#ede4ff', [x * 1.3, FLOOR + 0.005, z * 1.3 - 2.6], [1.3, 0.02, 1.3])); // prettier-ignore
  }
  for (let i = 0; i < n; i++) {
    const x = place(i);
    if (style) {
      set.add(
        p.one('cyl', '#fbbf24', [x, FLOOR + 0.2, 0], [4, 0.4, 3], [0, 0, 0], { metal: 0.4, rough: 0.35 }), // prettier-ignore
        p.one('cyl', '#f5f3ff', [x, FLOOR + 0.5, 0], [3.6, 0.3, 2.7]),
      );
      continue;
    }
    // A mirror and a chair at each place.
    set.add(
      p.one('box', '#e0b07a', [x, 1.3, -6.4], [3.5, 5.6, 0.3]),
      p.one('box', '#dff3ff', [x, 1.3, -6.2], [3, 5.1, 0.1], [0, 0, 0], { rough: 0.1, metal: 0.3 }),
      ...[-1, 1].flatMap((k) => [2.9, 1.3, -0.3].map((y) => p.one('ball', '#fff3b0', [x + k * 1.75, y, -6.1], 0.3, [0, 0, 0], { glow: 1.4 }))), // prettier-ignore
      p.one('cyl', '#94a3b8', [x, FLOOR + 0.1, 0], [2.2, 0.2, 2.2], [0, 0, 0], { metal: 0.6, rough: 0.3 }), // prettier-ignore
      p.one('cyl', '#94a3b8', [x, FLOOR + 0.6, 0], [0.4, 1, 0.4], [0, 0, 0], { metal: 0.6, rough: 0.3 }), // prettier-ignore
      p.one('box', '#db2777', [x, FLOOR + 1.25, 0.1], [2.7, 0.5, 1.9]),
      p.one('box', '#be185d', [x, FLOOR + 2.5, -0.95], [2.5, 2.4, 0.4]),
      p.one('ball', '#be185d', [x, FLOOR + 3.9, -0.95], [1.3, 0.7, 0.5]),
      ...[-1, 1].map((k) => p.one('box', '#f9a8d4', [x + k * 1.45, FLOOR + 1.95, 0.2], [0.3, 0.3, 1.6])), // prettier-ignore
    );
  }
  scene.add(set);

  // People: cut out of card, with a white edge all round.
  const pics = new Map<string, THREE.CanvasTexture>();
  const cutout = (src: string) => {
    let t = pics.get(src);
    if (t) return t;
    t = canvasTexture(512, 512, () => {});
    pics.set(src, t);
    const img = new Image();
    img.onload = () => {
      const c = (t!.image as HTMLCanvasElement).getContext('2d')!;
      const edge = document.createElement('canvas');
      edge.width = edge.height = 512;
      const e = edge.getContext('2d')!;
      e.drawImage(img, 12, 12, 488, 488);
      e.globalCompositeOperation = 'source-in';
      e.fillStyle = '#fffaf5';
      e.fillRect(0, 0, 512, 512);
      for (let a = 0; a < 16; a++) c.drawImage(edge, Math.cos((a * Math.PI) / 8) * 8, Math.sin((a * Math.PI) / 8) * 8); // prettier-ignore
      c.drawImage(img, 12, 12, 488, 488);
      t!.needsUpdate = true;
    };
    img.src = src;
    if (pics.size > 90) {
      const old = pics.keys().next().value!;
      if (!figures.some((f) => f.src === old)) (pics.get(old)!.dispose(), pics.delete(old));
    }
    return t;
  };
  const card = new THREE.PlaneGeometry(1, 1);
  const figure = (x: number, y: number, z: number, size: number) => {
    const g = new THREE.Group();
    const front = new THREE.MeshStandardMaterial({ alphaTest: 0.5, roughness: 0.7, side: THREE.DoubleSide }); // prettier-ignore
    const back = new THREE.MeshStandardMaterial({ alphaTest: 0.5, color: '#d9c7b8', side: THREE.DoubleSide }); // prettier-ignore
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(card, i ? back : front);
      m.position.z = -i * 0.05;
      m.castShadow = i === 3;
      g.add(m);
    }
    g.position.set(x, y, z);
    g.scale.setScalar(size);
    g.visible = false;
    scene.add(g);
    return { g, front, back, src: '', x, y, size, pop: 0, spin: 0 };
  };
  type Figure = ReturnType<typeof figure>;
  const size = Math.min(style ? 6.6 : 5, gap * 0.98);
  const stand = style ? FLOOR + 0.62 : FLOOR + 1.45;
  const figures: Figure[] = Array.from({ length: n }, (_, i) => figure(place(i), stand + size / 2 - size * 0.02, style ? 0 : 0.35, size)); // prettier-ignore
  const waiting: Figure[] = style ? [] : Array.from({ length: 6 }, (_, i) => figure(-W / 2 + 1.1 + i * 1.5, 3.95, 1.2, 1.5)); // prettier-ignore
  const wear = (f: Figure, src: string | null) => {
    if (!src) {
      f.g.visible = false;
      f.src = '';
      return false;
    }
    if (f.src === src) return false;
    const fresh = !f.src;
    f.src = src;
    f.front.map = f.back.alphaMap = null;
    const t = cutout(src);
    f.front.map = t;
    f.back.map = t;
    f.front.needsUpdate = f.back.needsUpdate = true;
    f.g.visible = true;
    f.pop = 1;
    f.spin = fresh ? 1 : 0;
    return true;
  };

  // A curtain for each place in Style Match.
  const curtains = style
    ? figures.map((f) => {
        const g = new THREE.Group();
        const half = [-1, 1].map((k) => {
          const h = new THREE.Group();
          for (let i = 0; i < 4; i++) h.add(p.one('cyl', i % 2 ? '#7c3aed' : '#6d28d9', [k * (0.45 + i * 0.86), 0, 0], [1, 7.4, 0.8])); // prettier-ignore
          g.add(h);
          return h;
        });
        g.add(p.one('box', '#fbbf24', [0, 3.8, 0], [7.4, 0.34, 0.9]));
        g.position.set(f.x, 0.6, 1.4);
        scene.add(g);
        return { half, open: 1, want: 1 };
      })
    : [];

  // Scissors, bubbles and sparkle round a guest being worked on.
  const mats = bakedMats({ rough: 0.4 });
  const bits = new Crowd(p.group(p.one('star', '#fde047', [0, 0, 0], 0.5, [0, 0, 0], { glow: 1 })), 60, mats, false); // prettier-ignore
  scene.add(bits.group);
  let state: readonly Guest[] = [];
  run((dt, time) => {
    bits.begin();
    figures.forEach((f, i) => {
      const s = state[i];
      f.pop = Math.max(0, f.pop - dt * 2.6);
      f.spin = Math.max(0, f.spin - dt * 1.9);
      const hop = o.look.calm ? 0 : Math.sin(f.pop * Math.PI);
      f.g.position.y = f.y + hop * 0.45 + (s?.happy ? Math.abs(Math.sin(time / 170)) * 0.22 : 0);
      f.g.rotation.y = o.look.calm ? 0 : f.spin ** 2 * Math.PI * 2 + Math.sin(time / 1500 + i) * 0.16; // prettier-ignore
      f.g.rotation.z = s?.busy ? Math.sin(time / 70) * 0.03 : 0;
      f.g.scale.set(f.size * (1 - hop * 0.05), f.size * (1 + hop * 0.07), f.size);
      if (s?.busy || s?.happy)
        for (let k = 0; k < 7; k++) {
          const a = time / 420 + (k / 7) * Math.PI * 2;
          bits.put(f.x + Math.cos(a) * size * 0.52, f.y + Math.sin(a * 1.7 + k) * size * 0.32, Math.sin(a) * 1.6 + 0.4, a, s.happy ? 0.95 : 0.7); // prettier-ignore
        }
    });
    waiting.forEach((f, i) => {
      f.pop = Math.max(0, f.pop - dt * 3);
      f.g.position.y = f.y + Math.sin(f.pop * Math.PI) * 0.3 + Math.sin(time / 500 + i) * 0.04;
    });
    bits.end();
    for (const c of curtains) {
      c.open = o.look.calm ? c.want : damp(c.open, c.want, 6, dt);
      c.half.forEach((h, k) => {
        // Bunched up at the side when it is open.
        h.scale.x = 1 - c.open * 0.72;
        h.position.x = (k ? 1 : -1) * c.open * 2.65;
      });
    }
  });
  return {
    set(guests, queue = []) {
      state = guests;
      guests.forEach((g, i) => {
        wear(figures[i]!, g.pic);
        if (curtains[i]) curtains[i]!.want = g.shut ? 0 : 1;
      });
      waiting.forEach((f, i) => wear(f, queue[i] ?? null));
    },
    cheer(i, color) {
      for (const c of color ? [color] : ['#fde047', '#f472b6', '#67e8f9'])
        sparks.burst(new THREE.Vector3(place(i), 0.5, 2), c, 26, 6, 3);
    },
    dispose() {
      for (const t of pics.values()) t.dispose();
      st.dispose();
    },
  };
}
