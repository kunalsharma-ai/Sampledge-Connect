/**
 * The 3D stand for the picture of a question (docs/games-hub.md → 3D and 2D): a flag that waves on
 * its pole, a country cut out of a block, a landmark in a frame, a row of flags to choose from, the
 * globe, a jigsaw, and the typing keyboard. Words and answers stay with the app.
 */
import type { BoardLook } from '../look.js';
import type { Exhibit, GlobeMap } from '../exhibit.js';
import { Sparks, THREE, canvasTexture, clamp01, createStage, damp } from './kit.js';
import { jigsaw } from './jigsaw.js';
import { Parts, daylight, skyTexture } from './parts.js';

export interface ExhibitPicture {
  set(show: Exhibit): void;
  zoom(k: number): void;
  home(): void;
  dispose(): void;
}
interface Room {
  look: BoardLook;
  onLost(): void;
  pick(id: string): void;
  drop(i: number, x: number, y: number, travel: number): void;
  hold(on: boolean): void;
}
export type One = {
  set(show: Exhibit): void;
  step(dt: number, time: number): void;
  zoom?(k: number): void;
  home?(): void;
};
type Stage = ReturnType<typeof createStage>;
export interface Tools {
  st: Stage;
  p: Parts;
  o: Room;
  sparks: Sparks;
  /** Widest picture there is room for, seen from `z`. */
  fit(w: number, h: number): number;
}

const SKY: Record<Exhibit['kind'], readonly string[]> = {
  flag: ['#5db7ff', '#e3f6ff'],
  flags: ['#4aa3f5', '#d6f0ff'],
  outline: ['#0e7490', '#083344'],
  picture: ['#57346b', '#24132f'],
  globe: ['#0a1030', '#1c2a66'],
  keys: ['#1b2350', '#0a0e24'],
  jigsaw: ['#f6dcb8', '#d9a878'],
};
const FOV = 32;

export function exhibitPicture(host: HTMLElement, kind: Exhibit['kind'], o: Room): ExhibitPicture {
  let one: One | null = null;
  const sparks = new Sparks(200, 0.2);
  const st = createStage(host, {
    background: SKY[kind][0]!,
    fov: FOV,
    want: o.look.quality,
    shadows: kind !== 'globe',
    frame: (dt) => {
      one?.step(dt, performance.now() / 1000);
      sparks.update(dt);
    },
    onLost: o.onLost,
  });
  st.scene.background = skyTexture(SKY[kind]);
  st.scene.add(sparks.points);
  const p = new Parts();
  const fit = (w: number, h: number) =>
    Math.max(h, w / st.camera.aspect) / 2 / Math.tan((FOV * Math.PI) / 360);
  one = MAKERS[kind]({ st, p, o, sparks, fit });
  return {
    set: (show) => one!.set(show),
    zoom: (k) => one!.zoom?.(k),
    home: () => one!.home?.(),
    dispose() {
      gone.add(st);
      st.dispose();
    },
  };
}
/** Pictures that arrive after their stage closed are dropped. */
const gone = new WeakSet<Stage>();

/** An SVG drawn on a texture. The size goes in the file: some browsers draw nothing without it. */
function svgTexture(st: Stage, svg: string, w: number, h: number, done: (t: THREE.CanvasTexture) => void, after?: (g: CanvasRenderingContext2D) => void) {
  const img = new Image();
  const sized = svg.replace(/<svg\b([^>]*)>/, (_m, a: string) => `<svg${a.replace(/\s(width|height)="[^"]*"/g, '')} width="${w}" height="${h}" preserveAspectRatio="none">`);
  img.onload = () => {
    if (gone.has(st)) return;
    const t = canvasTexture(w, h, (g) => {
      g.drawImage(img, 0, 0, w, h);
      after?.(g);
    });
    done(t);
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`;
} // prettier-ignore

function grey(g: CanvasRenderingContext2D) {
  const d = g.getImageData(0, 0, g.canvas.width, g.canvas.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = d.data[i]! * 0.3 + d.data[i + 1]! * 0.59 + d.data[i + 2]! * 0.11;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = clamp01((v / 255 - 0.5) * 1.15 + 0.5) * 255;
  }
  g.putImageData(d, 0, 0);
}

/** A cloth that ripples more the further it is from the pole. */
function cloth(w: number, h: number) {
  const geo = new THREE.PlaneGeometry(w, h, 30, 12);
  geo.translate(w / 2, 0, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const flat = Float32Array.from(pos.array);
  return {
    geo,
    wave(time: number, calm: boolean) {
      const a = calm ? 0.05 : 0.17;
      for (let i = 0; i < pos.count; i++) {
        const x = flat[i * 3]!;
        const y = flat[i * 3 + 1]!;
        const far = x / w;
        const ph = x * 1.9 - (calm ? 0 : time * 4.2) + y * 0.35;
        pos.setXYZ(i, x - far * far * 0.12, y + Math.sin(ph * 0.6) * 0.05 * far, Math.sin(ph) * a * Math.sqrt(far) * 1.6); // prettier-ignore
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    },
  };
}
const clothMat = () =>
  new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, side: THREE.DoubleSide });

function hills(t: Tools, y: number) {
  const { st, p } = t;
  const g = new THREE.Group();
  for (const [x, z, s, c] of [[-7, -7, 9, '#7ccf6b'], [6, -9, 12, '#63b95a'], [0, -3, 10, '#8fdc79'], [13, -12, 12, '#74c667']] as const) {
    const m = p.one('ball', c, [x, y - s * 0.17, z], [s * 1.7, s * 0.5, s], [0, 0, 0], { rough: 1 });
    m.castShadow = false;
    g.add(m);
  } // prettier-ignore
  const clouds = [[-5.4, 3.2, -9], [5.8, 2.4, -11], [0.6, 4.4, -13]].map(([x, h, z]) => {
    const c = p.group(
      p.one('ball', '#ffffff', [0, 0, 0], [1.9, 1, 1], [0, 0, 0], { rough: 1 }),
      p.one('ball', '#ffffff', [1, -0.12, 0], [1.4, 0.75, 0.9], [0, 0, 0], { rough: 1 }),
      p.one('ball', '#ffffff', [-1, -0.14, 0], [1.3, 0.66, 0.9], [0, 0, 0], { rough: 1 }),
    );
    c.traverse((m) => (m.castShadow = false));
    c.position.set(x!, h!, z!);
    return c;
  }); // prettier-ignore
  g.add(...clouds);
  st.scene.add(g);
  return (dt: number) => {
    if (t.o.look.calm) return;
    for (const c of clouds) {
      c.position.x += dt * 0.22;
      if (c.position.x > 13) c.position.x = -13;
    }
  };
}

const MAKERS: Record<Exhibit['kind'], (t: Tools) => One> = {
  // -------------------------------------------------------------- one flag on its pole
  flag(t) {
    const { st, p, o } = t;
    const { scene, camera } = st;
    daylight(scene, { sky: '#ffffff', ground: '#a7e08d', sun: '#fff8ec', power: 3.4, from: [-4, 8, 9], size: 7 }); // prettier-ignore
    const sky = hills(t, -2.3);
    const c = cloth(4.5, 3);
    const mat = clothMat();
    const flag = new THREE.Mesh(c.geo, mat);
    flag.castShadow = true;
    flag.position.set(-2.1, 0.42, 0);
    flag.visible = false;
    const pole = p.group(
      p.one('cyl', '#e2e8f0', [-2.2, -0.6, 0], [0.13, 5.4, 0.13], [0, 0, 0], { metal: 0.25, rough: 0.3 }),
      p.one('ball', '#fbbf24', [-2.2, 2.2, 0], 0.32, [0, 0, 0], { metal: 0.25, rough: 0.25 }),
      p.one('cyl', '#94a3b8', [-2.2, -2.5, 0], [0.8, 0.3, 0.8]),
    ); // prettier-ignore
    scene.add(flag, pole);
    let up = 0;
    let shown = '';
    return {
      set(s) {
        if (s.kind !== 'flag') return;
        const key = s.svg + (s.crop ?? '') + (s.gray ? 'g' : '');
        if (key === shown) return;
        shown = key;
        flag.visible = false;
        // An odd corner is shown as big as the whole flag: draw it twice as fine.
        const k = s.crop === undefined ? 1 : 2;
        svgTexture(st, s.svg, 768 * k, 512 * k, (tex) => {
          if (shown !== key) return tex.dispose();
          if (s.crop !== undefined) {
            tex.repeat.set(0.5, 0.5);
            tex.offset.set(s.crop % 2 ? 0.5 : 0, s.crop >= 2 ? 0 : 0.5);
          }
          mat.map?.dispose();
          mat.map = tex;
          mat.needsUpdate = true;
          flag.visible = true;
          up = o.look.calm ? 1 : 0;
        }, s.gray ? grey : undefined); // prettier-ignore
      },
      step(dt, time) {
        up = damp(up, 1, 5, dt);
        flag.position.y = -1.3 + 1.72 * up;
        c.wave(time, o.look.calm);
        sky(dt);
        const z = t.fit(5.7, 4.6);
        const sway = o.look.calm ? 0 : Math.sin(time * 0.35);
        camera.position.set(sway * 0.8, 0.1 + sway * 0.1, z);
        camera.lookAt(0.05, 0.05, 0);
      },
    };
  },

  // -------------------------------------------------------------- flags to choose from
  flags(t) {
    const { st, p, o, sparks } = t;
    const { scene, camera } = st;
    daylight(scene, { sky: '#ffffff', ground: '#a7e08d', sun: '#fff8ec', power: 3.4, from: [-4, 8, 9], size: 9 }); // prettier-ignore
    const sky = hills(t, -3.4);
    interface Stand {
      g: THREE.Group;
      mat: THREE.MeshStandardMaterial;
      frame: THREE.MeshStandardMaterial;
      c: ReturnType<typeof cloth>;
      svg: string;
      at: THREE.Vector3;
      up: number;
      out: number;
      item: (Exhibit & { kind: 'flags' })['items'][number];
    }
    let stands: Stand[] = [];
    let cols = 1;
    let rows = 1;
    let list: (Exhibit & { kind: 'flags' })['items'] = [];
    let hot = -1;
    const at = (e: PointerEvent) => {
      const r = st.canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera); // prettier-ignore
      const hit = ray.intersectObjects(stands.map((s) => s.g), true)[0]; // prettier-ignore
      if (!hit) return -1;
      return stands.findIndex((s) => {
        let x: THREE.Object3D | null = hit.object;
        while (x && x !== s.g) x = x.parent;
        return !!x;
      });
    };
    st.canvas.addEventListener('pointermove', (e) => {
      const i = at(e);
      hot = i >= 0 && list[i]?.open ? i : -1;
      st.canvas.style.cursor = hot >= 0 ? 'pointer' : '';
    });
    st.canvas.addEventListener('pointerleave', () => (hot = -1));
    st.canvas.addEventListener('click', (e) => {
      const i = at(e);
      if (i >= 0 && list[i]!.open) o.pick(list[i]!.id);
    });
    const place = () => {
      // As many side by side as fills the picture best.
      const n = Math.max(1, list.length);
      let best = 0;
      for (let k = 1; k <= n; k++) {
        const r = Math.ceil(n / k);
        const s = Math.min(st.camera.aspect / (k * 2.6), 1 / (r * 1.95));
        if (s > best) [best, cols, rows] = [s, k, r];
      }
      stands.forEach((s, i) => {
        const row = Math.floor(i / cols);
        const inRow = Math.min(cols, n - row * cols);
        s.at.set(((i % cols) - (inRow - 1) / 2) * 2.6, ((rows - 1) / 2 - row) * 1.95, 0);
      });
    };
    let was = 0;
    return {
      set(s) {
        if (s.kind !== 'flags') return;
        list = s.items;
        const same = stands.length === list.length && stands.every((x, i) => x.item.id === list[i]!.id && x.svg === list[i]!.svg); // prettier-ignore
        if (!same) {
          for (const x of stands) {
            scene.remove(x.g);
            x.mat.map?.dispose();
            x.mat.dispose();
            x.frame.dispose();
            x.c.geo.dispose();
          }
          stands = list.map((item) => {
            const c = cloth(2.1, 1.4);
            const mat = clothMat();
            const frame = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
            const board = new THREE.Mesh(p.shape('box'), frame);
            board.scale.set(2.3, 1.6, 0.12);
            board.position.z = -0.5;
            board.castShadow = true;
            const flag = new THREE.Mesh(c.geo, mat);
            flag.position.x = -1.05;
            const g = p.group(board, flag);
            g.scale.setScalar(0.001);
            scene.add(g);
            const stand: Stand = { g, mat, frame, c, svg: item.svg, at: new THREE.Vector3(), up: 0, out: 0, item }; // prettier-ignore
            svgTexture(st, item.svg, 384, 256, (tex) => {
              mat.map = tex;
              mat.needsUpdate = true;
            });
            return stand;
          });
        }
        stands.forEach((x, i) => {
          const item = list[i]!;
          if (item.state === 'good' && x.item.state !== 'good' && same)
            sparks.burst(x.g.position, item.state === 'good' ? '#fde047' : '#ffffff', 26, 3);
          x.item = item;
          x.frame.color.set(item.state === 'good' ? '#22c55e' : item.state === 'bad' ? '#ef4444' : item.state === 'on' ? '#fbbf24' : '#ffffff'); // prettier-ignore
        });
        place();
      },
      step(dt, time) {
        if (camera.aspect !== was) {
          was = camera.aspect;
          place();
        }
        stands.forEach((x, i) => {
          x.up = damp(x.up, 1, 5 - Math.min(3, i * 0.2), dt);
          const { state } = x.item;
          x.out = damp(x.out, state === 'on' ? 1 : state === 'gone' ? -0.5 : i === hot ? 0.5 : 0, 10, dt); // prettier-ignore
          const bob = o.look.calm ? 0 : Math.sin(time * 1.3 + i * 1.1) * 0.05;
          x.g.position.set(x.at.x, x.at.y + bob - (1 - x.up) * 3, x.out * 0.7);
          x.g.scale.setScalar(Math.max(0.001, x.up * (1 + x.out * 0.08)));
          x.g.rotation.y = o.look.calm ? 0 : Math.sin(time * 0.7 + i) * 0.08;
          const dim = state === 'gone' ? 0.35 : 1;
          x.mat.color.setScalar(dim);
          x.c.wave(time + i * 0.7, o.look.calm);
        });
        sky(dt);
        camera.position.set(0, 0, t.fit(cols * 2.6 + 0.2, rows * 1.95 + 0.25) + 0.4);
        camera.lookAt(0, 0, 0);
      },
    };
  },

  // -------------------------------------------------------------- a country cut from a block
  outline(t) {
    const { st, p, o } = t;
    const { scene, camera } = st;
    daylight(scene, { sky: '#e0fbff', ground: '#0e7490', sun: '#fff7e0', power: 3, from: [-5, 6, 9], size: 6 }); // prettier-ignore
    const turn = new THREE.Group();
    const back = p.one('cyl', '#0b5568', [0, 0, -0.55], [6.2, 0.3, 6.2], [Math.PI / 2, 0, 0], { rough: 0.5 }); // prettier-ignore
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.09, 10, 64), p.mat('#fbbf24', { metal: 0.25, rough: 0.3 })); // prettier-ignore
    rim.position.z = -0.4;
    const top = new THREE.MeshStandardMaterial({ color: '#4ade80', roughness: 0.45 });
    const side = new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.6 });
    scene.add(back, rim, turn);
    let shown = '';
    let land: THREE.Mesh | null = null;
    let up = 0;
    return {
      set(s) {
        if (s.kind !== 'outline') return;
        const key = `${s.rotate ?? 0}${s.d}`;
        if (key === shown) return;
        shown = key;
        if (land) {
          turn.remove(land);
          land.geometry.dispose();
        }
        const geo = new THREE.ExtrudeGeometry(shapesOf(s.d), { depth: 9, bevelEnabled: true, bevelThickness: 1.2, bevelSize: 0.5, bevelSegments: 2, curveSegments: 1 }); // prettier-ignore
        geo.translate(-50, 50, 0);
        geo.scale(0.05, 0.05, 0.05);
        land = new THREE.Mesh(geo, [top, side]);
        land.castShadow = land.receiveShadow = true;
        land.rotation.z = (-(s.rotate ?? 0) * Math.PI) / 180;
        turn.add(land);
        up = o.look.calm ? 1 : 0;
      },
      step(dt, time) {
        up = damp(up, 1, 5, dt);
        turn.position.z = -0.35 + (1 - up) * 2.5;
        turn.scale.setScalar(0.6 + 0.4 * up);
        const s = o.look.calm ? 0.25 : Math.sin(time * 0.6);
        const z = t.fit(6.7, 6.7);
        camera.position.set(s * 1.7, -1.1, z);
        camera.lookAt(0, 0, 0);
      },
    };
  },

  // -------------------------------------------------------------- a landmark in a gallery
  picture(t) {
    const { st, p, o } = t;
    const { scene, camera } = st;
    const { hemi } = daylight(scene, { sky: '#fff3e0', ground: '#4a2f5a', sun: '#ffe9c4', power: 2.6, from: [2, 7, 8], size: 7 }); // prettier-ignore
    hemi.intensity = 1.1;
    const wall = p.one('plane', '#7b4d92', [0, 0, -0.5], [40, 24, 1], [0, 0, 0], { rough: 1 });
    const floor = p.one('plane', '#a5683c', [0, -2.75, 6], [40, 14, 1], [-Math.PI / 2, 0, 0], { rough: 0.5 }); // prettier-ignore
    const skirt = p.one('box', '#f5e9dc', [0, -2.55, -0.4], [40, 0.4, 0.16]);
    const gold = { metal: 0.25, rough: 0.35 };
    const W = 5.4;
    const H = 3.6;
    const frame = p.group(
      p.one('box', '#e3a92b', [0, H / 2 + 0.16, 0], [W + 0.64, 0.32, 0.36], [0, 0, 0], gold),
      p.one('box', '#e3a92b', [0, -H / 2 - 0.16, 0], [W + 0.64, 0.32, 0.36], [0, 0, 0], gold),
      p.one('box', '#e3a92b', [-W / 2 - 0.16, 0, 0], [0.32, H, 0.36], [0, 0, 0], gold),
      p.one('box', '#e3a92b', [W / 2 + 0.16, 0, 0], [0.32, H, 0.36], [0, 0, 0], gold),
    );
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
    const art = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
    art.position.z = -0.05;
    art.receiveShadow = true;
    frame.add(art);
    frame.position.y = 0.15;
    const posts = [-1, 1].map((x) =>
      p.group(
        p.one('cyl', '#e3a92b', [x * 2.5, -2.1, 2.2], [0.12, 1.3, 0.12], [0, 0, 0], gold),
        p.one('ball', '#e3a92b', [x * 2.5, -1.4, 2.2], 0.26, [0, 0, 0], gold),
      ),
    );
    const rope = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-2.5, -1.5, 2.2), new THREE.Vector3(0, -2.5, 2.4), new THREE.Vector3(2.5, -1.5, 2.2)), 24, 0.07, 8),
      p.mat('#b91c1c', { rough: 0.8 }),
    ); // prettier-ignore
    rope.castShadow = true;
    scene.add(wall, floor, skirt, frame, ...posts, rope);
    let shown = '';
    return {
      set(s) {
        if (s.kind !== 'picture' || s.svg === shown) return;
        shown = s.svg;
        mat.map?.dispose();
        mat.map = null;
        svgTexture(st, s.svg, 1200, 800, (tex) => {
          if (shown !== s.svg) return tex.dispose();
          mat.map = tex;
          mat.needsUpdate = true;
        });
      },
      step(_dt, time) {
        const s = o.look.calm ? 0 : Math.sin(time * 0.4);
        camera.position.set(s * 1.3, 0.1, t.fit(6.7, 5) + 0.3);
        camera.lookAt(0, -0.05, 0);
      },
    };
  },

  globe: globe,
  keys: keyboard,
  jigsaw,
};

// ---------------------------------------------------------------- outlines

/** The rings of an SVG path made of straight lines. */
function rings(d: string): [number, number][][] {
  return d
    .split(/[Mm]/)
    .slice(1)
    .map((r) => {
      const n = r.match(/-?\d*\.?\d+(?:e-?\d+)?/gi)!.map(Number);
      const out: [number, number][] = [];
      for (let i = 0; i + 1 < n.length; i += 2) out.push([n[i]!, n[i + 1]!]);
      return out;
    })
    .filter((r) => r.length > 2);
}
const inside = ([x, y]: readonly [number, number], r: readonly (readonly [number, number])[]) => {
  let on = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[i]!;
    const [bx, by] = r[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on;
  }
  return on;
};
/** Islands, with the lakes and enclaves in them cut out. */
function shapesOf(d: string): THREE.Shape[] {
  const all = rings(d);
  const deep = all.map((r, i) => all.filter((q, j) => j !== i && inside(r[0]!, q)).length);
  const points = (r: [number, number][]) => r.map(([x, y]) => new THREE.Vector2(x, -y));
  const out = new Map<number, THREE.Shape>();
  all.forEach((r, i) => deep[i]! % 2 === 0 && out.set(i, new THREE.Shape(points(r))));
  all.forEach((r, i) => {
    if (deep[i]! % 2 === 0) return;
    for (const [j, s] of out)
      if (deep[j] === deep[i]! - 1 && inside(r[0]!, all[j]!)) s.holes.push(new THREE.Path(points(r))); // prettier-ignore
  });
  return [...out.values()];
}

// ---------------------------------------------------------------- the globe

/** The map file's flat picture (Natural Earth) turned back into longitude and latitude. */
function unproject(w: number, h: number) {
  const k = Math.min((w - 8) / (2 * 2.7379), (h - 8) / (2 * 1.4224));
  return (x: number, y: number): [number, number] => {
    const Y = (h / 2 - y) / k;
    let p = Y / 1.007226;
    for (let i = 0; i < 8; i++) {
      const p2 = p * p;
      const p4 = p2 * p2;
      const f = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4))) - Y; // prettier-ignore
      const df = 1.007226 + p2 * (0.015085 * 3 + p4 * (-0.044475 * 7 + 0.028874 * 9 * p2 - 0.005916 * 11 * p4)); // prettier-ignore
      p -= f / df;
    }
    const p2 = p * p;
    const p4 = p2 * p2;
    const l = (x - w / 2) / k / (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))); // prettier-ignore
    const deg = 180 / Math.PI;
    return [Math.max(-180, Math.min(180, l * deg)), Math.max(-90, Math.min(90, p * deg))];
  };
}
interface Earth {
  /** Each country as a path in degrees (x = longitude + 180, y = 90 - latitude). */
  paths: Map<string, Path2D>;
  others: Path2D[];
  /** Middle of the main body, its size, and a dot for the tiny ones. */
  mid: Map<string, [number, number]>;
  size: Map<string, number>;
  dots: Map<string, [number, number]>;
}
const earths = new WeakMap<GlobeMap, Earth>();
function earthOf(m: GlobeMap): Earth {
  const kept = earths.get(m);
  if (kept) return kept;
  const back = unproject(m.w, m.h);
  const path = (d: string) => {
    const out = new Path2D();
    for (const r of rings(d)) {
      r.forEach(([x, y], i) => {
        const [lon, lat] = back(x, y);
        if (i) out.lineTo(lon + 180, 90 - lat);
        else out.moveTo(lon + 180, 90 - lat);
      });
      out.closePath();
    }
    return out;
  };
  const e: Earth = { paths: new Map(), others: m.others.map(path), mid: new Map(), size: new Map(), dots: new Map() }; // prettier-ignore
  for (const [code, c] of Object.entries(m.countries)) {
    if (c.d) e.paths.set(code, path(c.d));
    const [x, y, w, h] = c.box ?? [...c.cap, 0, 0];
    e.mid.set(code, back(x + w / 2, y + h / 2));
    e.size.set(code, (Math.max(w, h) / m.w) * 360);
    if (c.dot || !c.d) e.dots.set(code, back(...(c.dot ?? c.cap)));
  }
  earths.set(m, e);
  return e;
}
const R = 2;
const onGlobe = (lon: number, lat: number, r = R) => {
  const a = (lat * Math.PI) / 180;
  const b = (lon * Math.PI) / 180;
  return new THREE.Vector3(r * Math.cos(a) * Math.sin(b), r * Math.sin(a), r * Math.cos(a) * Math.cos(b)); // prettier-ignore
};
const LAND = ['#7fc96a', '#93d273', '#6dbd74', '#a8d66e', '#86c98a'];

function globe(t: Tools): One {
  const { st, p, o } = t;
  const { scene, camera } = st;
  scene.add(new THREE.HemisphereLight('#ffffff', '#38508f', 1.7));
  const sun = new THREE.DirectionalLight('#fff6e0', 2.3);
  scene.add(sun);
  // Stars behind, and a soft glow round the world.
  const stars = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i++) {
    const v = onGlobe(((i * 137.5) % 360) - 180, (Math.asin(1 - (2 * (i + 0.5)) / 500) * 180) / Math.PI, 60 + (i % 7) * 6); // prettier-ignore
    stars.set([v.x, v.y, v.z], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(stars, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#dbe6ff', size: 0.35 })));
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.09, 48, 32),
    new THREE.MeshBasicMaterial({ color: '#6fb7ff', transparent: true, opacity: 0.16, side: THREE.BackSide }),
  ); // prettier-ignore
  scene.add(halo);

  const fine = st.quality() === 'low' ? 2048 : 4096;
  const sheet = () => {
    const c = document.createElement('canvas');
    c.width = fine;
    c.height = fine / 2;
    const g = c.getContext('2d')!;
    g.scale(fine / 360, fine / 360);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    // The seam (180°) faces away from longitude 0.
    tex.wrapS = THREE.RepeatWrapping;
    tex.offset.x = 0.25;
    return { c, g, tex };
  };
  const base = sheet();
  const over = sheet();
  const ball = new THREE.SphereGeometry(R, 96, 64);
  const world = new THREE.Mesh(ball, new THREE.MeshStandardMaterial({ map: base.tex, roughness: 0.55 })); // prettier-ignore
  const marks = new THREE.Mesh(new THREE.SphereGeometry(R * 1.004, 96, 64), new THREE.MeshBasicMaterial({ map: over.tex, transparent: true, depthWrite: false })); // prettier-ignore
  const pin = p.group(
    p.one('cone', '#f43f5e', [0, 0.14, 0], [0.1, 0.28, 0.1], [Math.PI, 0, 0], { rough: 0.3 }),
    p.one('ball', '#f43f5e', [0, 0.32, 0], 0.2, [0, 0, 0], { rough: 0.3, glow: 0.3 }),
    p.one('ball', '#ffffff', [0, 0.34, 0.07], 0.1),
  );
  pin.visible = false;
  scene.add(world, marks, pin);

  let earth: Earth | null = null;
  let map: GlobeMap | null = null;
  let borders = true;
  let show: (Exhibit & { kind: 'globe' }) | null = null;
  let hover: string | null = null;
  let drawn = '';
  // Where the camera is over the world, and where it wants to be.
  const cam = { lon: 0, lat: 15, far: 1 };
  const want = { lon: 10, lat: 15, far: 1 };
  let start = { lon: 10, lat: 15, far: 1 };
  let idle = true;
  let view = '';

  const paintBase = () => {
    const { g, tex } = base;
    const sea = g.createLinearGradient(0, 0, 0, 180);
    sea.addColorStop(0, '#5fb6ea');
    sea.addColorStop(0.5, '#1f7fd0');
    sea.addColorStop(1, '#5fb6ea');
    g.fillStyle = sea;
    g.fillRect(0, 0, 360, 180);
    g.strokeStyle = 'rgba(255,255,255,.16)';
    g.lineWidth = 0.12;
    g.beginPath();
    for (let x = 0; x <= 360; x += 30) (g.moveTo(x, 0), g.lineTo(x, 180));
    for (let y = 30; y < 180; y += 30) (g.moveTo(0, y), g.lineTo(360, y));
    g.stroke();
    const e = earth!;
    // A dark edge under the land lifts it off the sea.
    g.save();
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(8,47,92,.55)';
    g.lineWidth = 0.9;
    for (const x of [...e.others, ...e.paths.values()]) g.stroke(x);
    g.restore();
    g.fillStyle = borders ? '#b9c4b4' : '#86c77a';
    for (const x of e.others) g.fill(x);
    let n = 0;
    g.lineWidth = 0.14;
    g.strokeStyle = 'rgba(20,60,40,.75)';
    for (const x of e.paths.values()) {
      g.fillStyle = borders ? LAND[n++ % LAND.length]! : '#86c77a';
      g.fill(x);
      if (borders) g.stroke(x);
      else {
        g.save();
        g.strokeStyle = '#86c77a';
        g.stroke(x);
        g.restore();
      }
    }
    tex.needsUpdate = true;
  };
  const paintOver = () => {
    if (!earth || !show) return;
    const key = JSON.stringify([show.highlight, show.selected, show.right, show.wrong, hover, show.pickable, Math.round(cam.far * 6)]); // prettier-ignore
    if (key === drawn) return;
    drawn = key;
    const { g, tex } = over;
    g.clearRect(0, 0, 360, 180);
    const e = earth;
    const dot = (code: string, fill: string, r: number) => {
      const at = e.dots.get(code);
      if (!at) return;
      g.beginPath();
      // Round on the globe: wider on the map the further from the equator.
      const wide = r / Math.max(0.25, Math.cos((at[1] * Math.PI) / 180));
      g.ellipse(at[0] + 180, 90 - at[1], wide, r, 0, 0, 7);
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = r * 0.3;
      g.strokeStyle = '#ffffff';
      g.stroke();
    };
    const size = 0.75 * Math.max(0.35, cam.far);
    for (const code of e.dots.keys()) dot(code, '#3f8f4c', size);
    const mark = (code: string | null | undefined, fill: string) => {
      if (!code) return;
      const x = e.paths.get(code);
      if (x) {
        g.fillStyle = fill;
        g.fill(x);
        g.lineWidth = 0.35;
        g.strokeStyle = '#ffffff';
        g.stroke(x);
      }
      dot(code, fill, size * 1.7);
    };
    if (!show.right?.length) mark(hover, '#fde68a');
    mark(show.highlight, '#fbbf24');
    for (const c of show.selected ?? []) mark(c, '#a78bfa');
    for (const c of show.right ?? []) mark(c, '#22c55e');
    mark(show.wrong, '#f43f5e');
    tex.needsUpdate = true;
  };
  const codeAt = (e: { clientX: number; clientY: number }): string | null => {
    if (!earth) return null;
    const r = st.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera); // prettier-ignore
    const hit = ray.intersectObject(world)[0]?.point;
    if (!hit) return null;
    const lat = (Math.asin(hit.y / R) * 180) / Math.PI;
    const lon = (Math.atan2(hit.x, hit.z) * 180) / Math.PI;
    // A dot near the finger wins: those countries are too small to hit.
    let best: string | null = null;
    let near = 1.7 * Math.max(0.35, cam.far);
    for (const [code, [a, b]] of earth.dots) {
      const d = (onGlobe(a, b).angleTo(hit) * 180) / Math.PI;
      if (d < near) [near, best] = [d, code];
    }
    if (best) return best;
    const g = over.g;
    g.save();
    g.resetTransform();
    try {
      for (const [code, x] of earth.paths) if (g.isPointInPath(x, lon + 180, 90 - lat)) return code;
    } finally {
      g.restore();
    }
    return null;
  };

  const fingers = new Map<number, { x: number; y: number }>();
  let moved = false;
  const canvas = st.canvas;
  canvas.style.cursor = 'grab';
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!fingers.size) moved = false;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    o.hold(true);
    idle = false;
  });
  canvas.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) {
      const code = show?.pickable ? codeAt(e) : null;
      if (code !== hover) {
        hover = code;
        canvas.style.cursor = code ? 'pointer' : 'grab';
      }
      return;
    }
    const before = spread();
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    moved = true;
    hover = null;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) {
      const now = spread();
      if (before && now) zoom(before / now);
      return;
    }
    const k = (95 * want.far) / Math.max(1, Math.min(canvas.clientWidth, canvas.clientHeight));
    want.lon -= dx * k;
    want.lat = Math.max(-80, Math.min(80, want.lat + dy * k));
    cam.lon = want.lon;
    cam.lat = want.lat;
  });
  const lift = (e: PointerEvent) => {
    const one = fingers.size === 1;
    fingers.delete(e.pointerId);
    if (!fingers.size) o.hold(false);
    if (e.type !== 'pointerup' || moved || !one || !show?.pickable) return;
    const code = codeAt(e);
    if (code) o.pick(code);
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('pointerleave', () => (hover = null));
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    idle = false;
    zoom(e.deltaY > 0 ? 1.18 : 1 / 1.18);
  }, { passive: false }); // prettier-ignore
  const zoom = (k: number) => (want.far = Math.max(0.12, Math.min(1.15, want.far * k)));
  const look = (lon: number, lat: number, far: number) => {
    // The short way round.
    cam.lon = lon + ((((cam.lon - lon + 180) % 360) + 360) % 360) - 180;
    Object.assign(want, { lon, lat, far });
    start = { lon, lat, far };
    if (o.look.calm) Object.assign(cam, want);
  };
  return {
    zoom,
    home: () => Object.assign(want, start),
    set(s) {
      if (s.kind !== 'globe') return;
      show = s;
      if (s.map !== map || borders === !!s.noBorders) {
        map = s.map;
        borders = !s.noBorders;
        earth = earthOf(s.map);
        paintBase();
        drawn = '';
      }
      // A new question or its answer: fly there.
      const key = JSON.stringify([s.id, s.highlight, s.pin, s.focus, s.right]);
      if (key !== view) {
        view = key;
        const to = s.right?.[0] ?? s.highlight;
        const mid = to ? earth!.mid.get(to) : null;
        const size = to ? (earth!.size.get(to) ?? 20) : 0;
        idle = false;
        if (mid)
          look(mid[0], Math.max(-60, Math.min(70, mid[1])), Math.max(0.3, Math.min(0.85, size / 45 + 0.24))); // prettier-ignore
        else if (s.pin) look(s.pin[1], s.pin[0] - 11, 0.55);
        else if (s.focus) look(...(FOCUS[s.focus] ?? [10, 15, 1]));
        else {
          look(want.lon, 15, 1);
          idle = true;
        }
        pin.visible = !!s.pin;
        if (s.pin) {
          const at = onGlobe(s.pin[1], s.pin[0]);
          pin.position.copy(at);
          pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), at.clone().normalize());
        }
      }
    },
    step(dt, time) {
      if (idle && !o.look.calm && !hover) {
        want.lon += dt * 5;
        cam.lon += dt * 5;
      }
      for (const k of ['lon', 'lat', 'far'] as const) cam[k] = damp(cam[k], want[k], 5, dt);
      // Zoomed out, the whole world fits the picture.
      const far = t.fit(R * 2.25, R * 2.25);
      camera.position.copy(onGlobe(cam.lon, cam.lat, R + (far - R) * cam.far));
      camera.lookAt(0, 0, 0);
      sun.position.copy(onGlobe(cam.lon - 35, cam.lat + 25, 20));
      if (pin.visible) {
        const k = (0.45 + cam.far) * (o.look.calm ? 1 : 1 + Math.sin(time * 4) * 0.1);
        pin.scale.setScalar(k);
      }
      paintOver();
    },
  };
}
/** Where to look for a continent: longitude, latitude, how far. */
const FOCUS: Record<string, [number, number, number]> = {
  AF: [18, 3, 0.75],
  AS: [85, 32, 0.85],
  EU: [16, 53, 0.48],
  NA: [-92, 35, 0.85],
  SA: [-61, -21, 0.75],
  OC: [150, -17, 0.75],
};

// ---------------------------------------------------------------- the keyboard

function keyboard(t: Tools): One {
  const { st, p, o, sparks } = t;
  const { scene, camera } = st;
  const { hemi } = daylight(scene, { sky: '#e8ecff', ground: '#2a2f66', sun: '#ffffff', power: 2.4, from: [-5, 11, 6], size: 9 }); // prettier-ignore
  hemi.intensity = 1.15;
  scene.add(p.one('plane', '#20285c', [0, -0.62, 0], [60, 40, 1], [-Math.PI / 2, 0, 0], { rough: 0.6 })); // prettier-ignore
  interface Key {
    g: THREE.Group;
    cap: THREE.MeshStandardMaterial;
    x: number;
    z: number;
    w: number;
    down: number;
    hit: number;
    good: boolean;
  }
  const keys = new Map<string, Key[]>();
  const all: Key[] = [];
  let next = '';
  let shift = false;
  let made = '';
  let was = -1;
  let wide = 14;
  const ring = new THREE.PointLight('#fbbf24', 0, 4, 1.6);
  scene.add(ring);
  const build = (rows: (Exhibit & { kind: 'keys' })['rows']) => {
    wide = Math.max(...rows.map((r) => r.reduce((a, k) => a + (k.w ?? 1), 0)));
    const deck = new THREE.Group();
    deck.add(p.one('box', '#39428a', [0, -0.42, 0], [wide + 0.7, 0.4, rows.length + 0.7], [0, 0, 0], { rough: 0.35, metal: 0.3 })); // prettier-ignore
    deck.add(p.one('box', '#0f1433', [0, -0.21, 0], [wide + 0.3, 0.06, rows.length + 0.3]));
    scene.add(deck);
    rows.forEach((row, r) => {
      const len = row.reduce((a, k) => a + (k.w ?? 1), 0);
      let x = -len / 2;
      for (const k of row) {
        const w = k.w ?? 1;
        const label = canvasTexture(Math.round(128 * w), 128, (g) => {
          g.fillStyle = '#ffffff';
          g.fillRect(0, 0, 128 * w, 128);
          g.fillStyle = k.color;
          g.fillRect(0, 114, 128 * w, 14);
          g.fillStyle = '#141a3c';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.font = `500 ${k.label.length > 1 ? 34 : 64}px -apple-system, "Segoe UI", Roboto, sans-serif`;
          g.fillText(k.label, 64 * w, 62);
        });
        const cap = new THREE.MeshStandardMaterial({ map: label, roughness: 0.45, emissive: '#000000' }); // prettier-ignore
        const body = new THREE.MeshStandardMaterial({ color: '#c3cbea', roughness: 0.5 });
        // Narrower at the top, like a real key.
        const geo = new THREE.BoxGeometry(w - 0.1, 0.46, 0.9);
        const at = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < at.count; i++)
          if (at.getY(i) > 0) at.setXYZ(i, at.getX(i) - Math.sign(at.getX(i)) * 0.07, at.getY(i), at.getZ(i) * 0.86 - 0.02); // prettier-ignore
        geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, [body, body, cap, body, body, body]);
        m.castShadow = m.receiveShadow = true;
        const g = new THREE.Group();
        g.add(m);
        const key: Key = { g, cap, x: x + w / 2, z: r - (rows.length - 1) / 2, w, down: 0, hit: 0, good: true }; // prettier-ignore
        g.position.set(key.x, 0, key.z);
        scene.add(g);
        all.push(key);
        keys.set(k.id, [...(keys.get(k.id) ?? []), key]);
        x += w;
      }
    });
  };
  const gold = new THREE.Color('#f59e0b');
  const good = new THREE.Color('#22c55e');
  const bad = new THREE.Color('#ef4444');
  const white = new THREE.Color('#ffffff');
  const off = new THREE.Color('#000000');
  return {
    set(s) {
      if (s.kind !== 'keys') return;
      const key = JSON.stringify(s.rows);
      if (key !== made) {
        if (!made) build(s.rows);
        made = key;
      }
      next = s.next ?? '';
      shift = !!s.shift;
      if (s.down && s.down.at !== was) {
        was = s.down.at;
        for (const k of keys.get(s.down.id) ?? []) {
          k.hit = 1;
          k.good = s.down.ok;
          if (s.down.ok && !o.look.calm) sparks.burst(new THREE.Vector3(k.x, 0.4, k.z), '#86efac', 7, 1.8); // prettier-ignore
        }
      }
    },
    step(dt, time) {
      const wanted = [...(keys.get(next) ?? []), ...(shift ? (keys.get('shift') ?? []) : [])];
      const beat = o.look.calm ? 1 : 0.75 + Math.sin(time * 6) * 0.25;
      for (const k of all) {
        k.hit = Math.max(0, k.hit - dt * 6);
        k.down = damp(k.down, k.hit > 0.35 ? 1 : 0, 30, dt);
        k.g.position.y = -k.down * 0.2;
        const lit = wanted.includes(k);
        const c = k.hit > 0 ? (k.good ? good : bad) : lit ? gold : white;
        k.cap.color.copy(c);
        k.cap.emissive.copy(c === white ? off : c);
        k.cap.emissiveIntensity = c === white ? 0 : 0.35 * beat;
      }
      const w = wanted[0];
      ring.intensity = damp(ring.intensity, w ? 9 : 0, 8, dt);
      if (w) ring.position.set(damp(ring.position.x, w.x, 14, dt), 0.9, damp(ring.position.z, w.z, 14, dt)); // prettier-ignore
      const z = t.fit(wide + 1.6, 5.4);
      const sway = o.look.calm ? 0 : Math.sin(time * 0.4) * 0.35;
      camera.position.set(sway, z * 0.8, z * 0.62);
      camera.lookAt(0, 0, 0.12);
    },
  };
}
