/**
 * Any scene of the Games hub and Brain Arena as a 3D table (docs/games-hub.md → 3D and 2D):
 * boards, cards, letters, answers and the host. The scene comes from the same rules as the flat
 * picture; this file only draws it and says which part was tapped.
 *
 * Pieces of one kind are one instanced draw, so a 14 × 14 board costs a handful of draws, and
 * nothing is drawn while nothing moves.
 */
import type { Scene } from '@sampledge/contracts';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BoardLook } from '../look.js';
import { Sparks, THREE, canvasTexture, createStage, damp, easeOutBack } from './kit.js';
import { PROPS, SOLIDS_3D, makeHost } from './table-models.js';
import { ROOMS, isPicture, styleOf, type Piece } from './table-style.js';
import { planOf, type Plan, type SceneParts, type Spot } from './table-layout.js';
import { Parts, bake, skyTexture } from './parts.js';

export interface TableInput {
  /** Something was tapped. */
  act(action: unknown): void;
  failed(): void;
  /** Height the picture wants, for the width it has. */
  height(px: number): void;
  maxHeight(): number;
}
export interface TablePicture {
  set(scene: Scene, disabled: boolean): SceneParts;
  /** The part the keyboard is on (`g0:12`, `b1`, `hero`). */
  focus(id: string | null): void;
  dispose(): void;
}

const FONT = '"Inter Variable", system-ui, -apple-system, Roboto, sans-serif';
const M = () => new THREE.Matrix4();

/** Pieces of one kind, drawn in one go. */
class Batch {
  mesh: THREE.InstancedMesh | null = null;
  n = 0;
  idle = 0;
  constructor(
    private scene: THREE.Scene,
    readonly geo: THREE.BufferGeometry,
    readonly mat: THREE.Material,
    private shadow: boolean,
    /** The geometry belongs to this batch alone. */
    readonly own: boolean,
  ) {}
  put(m: THREE.Matrix4, c: THREE.Color) {
    const room = this.mesh?.instanceMatrix.count ?? 0;
    if (this.n >= room) {
      const next = new THREE.InstancedMesh(this.geo, this.mat, Math.max(8, room * 2));
      next.castShadow = this.shadow;
      next.receiveShadow = true;
      next.frustumCulled = false;
      const old = this.mesh;
      for (let i = 0; i < room; i++) {
        next.setMatrixAt(i, (old!.getMatrixAt(i, tmp), tmp));
        next.setColorAt(i, (old!.getColorAt(i, hue), hue));
      }
      if (old) {
        this.scene.remove(old);
        old.dispose();
      }
      this.mesh = next;
      this.scene.add(next);
    }
    this.mesh!.setMatrixAt(this.n, m);
    this.mesh!.setColorAt(this.n, c);
    this.n++;
  }
  end() {
    if (!this.mesh) return;
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.idle = this.n ? 0 : this.idle + 1;
    this.n = 0;
  }
  free() {
    if (this.mesh) this.scene.remove(this.mesh);
    this.mesh?.dispose();
    if (this.own) this.geo.dispose();
    (this.mat as THREE.MeshStandardMaterial).map?.dispose();
    this.mat.dispose();
  }
}
const tmp = new THREE.Matrix4();
const hue = new THREE.Color();

interface Man {
  spot: Spot;
  key: string;
  face: string;
  /** What was here before, while it turns over. */
  was: Piece | null;
  t: number;
  how: 'pop' | 'drop' | 'fall' | 'flip' | 'rise' | 'glide' | 'none';
  from: { x: number; z: number };
  color: THREE.Color;
  press: number;
  lift: number;
  gone: boolean;
}

export function tablePicture(
  stage: HTMLElement,
  game: string,
  look: BoardLook,
  input: TableInput,
): TablePicture {
  const style = styleOf(game);
  const room = ROOMS[style.room];
  const calm = look.calm;
  const quick = game.startsWith('brain-') ? 2.2 : 1;
  const host = document.createElement('div');
  host.className = 'gb-3d on';
  host.style.cssText = 'position:absolute;inset:0';
  stage.prepend(host);

  let awake = 0;
  const st = createStage(host, {
    background: room.table,
    fov: 27,
    want: look.quality,
    shadows: true,
    sharp: 1.6,
    frame: (dt) => frame(dt),
    onLost: () => setTimeout(input.failed, 0),
  });
  const { scene, camera, renderer, canvas } = st;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  // A finger can still scroll the page; sideways it turns the table.
  canvas.style.touchAction = 'pan-y';
  const wake = (s = 0.5) => {
    awake = Math.max(awake, s);
    st.setRunning(true);
  };
  const dark = room.props === 'stars';

  // ------------------------------------------------ light and room
  scene.background = skyTexture(room.sky);
  scene.add(new THREE.HemisphereLight('#ffffff', room.table, room.fill * 1.25));
  const sun = new THREE.DirectionalLight(room.light, room.sun);
  sun.castShadow = true;
  const fine = st.quality() === 'high' ? 2048 : 1024;
  sun.shadow.mapSize.set(fine, fine);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const p = new Parts();
  const table = new THREE.Mesh(
    new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: tableTop(room.table, style.room), roughness: 0.85 }),
  );
  table.receiveShadow = true;
  scene.add(table);
  const props = new THREE.Group();
  scene.add(props);
  const robot = makeHost(p);
  robot.g.visible = false;
  scene.add(robot.g);
  const sparks = new Sparks(260, 0.3);
  scene.add(sparks.points);

  // ------------------------------------------------ batches
  const batches = new Map<string, Batch>();
  const shared = {
    tile: new RoundedBoxGeometry(1, 1, 1, 3, 0.1).translate(0, 0.5, 0),
    disc: new THREE.CylinderGeometry(0.47, 0.5, 1, 32).translate(0, 0.5, 0),
    ball: new THREE.SphereGeometry(0.5, 24, 16).translate(0, 0.5, 0),
    box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    bowl: new THREE.LatheGeometry([[0, 0.12], [0.3, 0.14], [0.42, 0.3], [0.44, 0.42], [0.5, 0.42], [0.5, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 28), // prettier-ignore
    plane: new THREE.PlaneGeometry(1, 1),
    flat: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    ring: frameGeometry(),
  };
  const solidMat = () => new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.02 });
  const glowMat = () => new THREE.MeshBasicMaterial({ toneMapped: false });
  const batch = (key: string, geo: () => THREE.BufferGeometry, mat: () => THREE.Material, shadow = true, own = false) => {
    let b = batches.get(key);
    if (!b) batches.set(key, (b = new Batch(scene, geo(), mat(), shadow, own)));
    return b;
  }; // prettier-ignore
  const models = new Map<string, { own: THREE.BufferGeometry | null; tint: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null }>(); // prettier-ignore
  const modelOf = (name: string) => {
    let m = models.get(name);
    if (m) return m;
    const g = SOLIDS_3D[name]!(p);
    const own = new THREE.Group();
    const tint = new THREE.Group();
    for (const c of [...g.children] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[])
      (c.material.color.getHexString() === 'ffffff' ? tint : own).add(c);
    const a = own.children.length ? bake(own) : null;
    m = { own: a?.solid ?? null, glow: a?.glow ?? null, tint: tint.children.length ? bake(tint).solid : null }; // prettier-ignore
    models.set(name, m);
    return m;
  }; // prettier-ignore
  const white = new THREE.Color('#ffffff');
  const putModel = (name: string, m: THREE.Matrix4, tint: THREE.Color, glow = false) => {
    const { own, tint: t, glow: g } = modelOf(name);
    const mat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.04 }); // prettier-ignore
    if (own) batch(`${name}:o`, () => own, mat).put(m, white);
    if (g) batch(`${name}:g`, () => g, () => new THREE.MeshBasicMaterial({ vertexColors: true })).put(m, white); // prettier-ignore
    if (t)
      batch(`${name}:t${glow ? '*' : ''}`, () => t, glow ? () => lit() : mat, !glow).put(m, tint);
  };
  /** Shines in its own colour, still round. */
  const lit = () => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.3, emissive: '#ffffff', emissiveIntensity: 0.55 }); // prettier-ignore
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor.rgb;\n#endif\n#ifdef USE_INSTANCING_COLOR\ntotalEmissiveRadiance *= vColor.rgb;\n#endif',
      );
    };
    return m;
  };
  const sharp = st.quality() === 'high' ? 1.6 : 1;
  /** Words, numbers and card faces lying on a tile. */
  const label = (text: string, fg: string, font: number) =>
    batch(
      `L|${text}|${fg}|${font}`,
      () => shared.flat,
      () => {
        const N = 128 * sharp;
        const t = canvasTexture(N, N, (g) => {
          if (text.startsWith('card:')) return card(g, N, text.slice(5), fg);
          if (text === 'back') return cardBack(g, N);
          if (text.startsWith('dom:')) return domino(g, N, N, text.slice(4), true);
          g.font = `800 ${N * font}px ${FONT}`;
          const wide = g.measureText(text).width;
          if (wide > N * 0.9) g.font = `800 ${(N * font * N * 0.9) / wide}px ${FONT}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillStyle = fg;
          g.fillText(text, N / 2, N * 0.53);
        });
        return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }); // prettier-ignore
      },
      false,
    );
  /** An emoji standing up, facing you. */
  const standee = (text: string) =>
    batch(
      `S|${text}`,
      () => shared.plane,
      () => {
        const N = 160 * sharp;
        const t = canvasTexture(N, N, (g) => {
          g.font = `${N * 0.78}px ${FONT}`;
          const wide = g.measureText(text).width;
          if (wide > N * 0.96) g.font = `${(N * 0.78 * N * 0.96) / wide}px ${FONT}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(text, N / 2, N * 0.55);
        });
        return new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.35, transparent: true, toneMapped: false }); // prettier-ignore
      },
    );
  /** The words on an answer. */
  const words = (s: NonNullable<Spot['slab']>, w: number, d: number) =>
    batch(
      `W|${s.text}|${s.hint}|${w.toFixed(2)}|${d.toFixed(2)}`,
      () => shared.flat,
      () => {
        const k = Math.min(110, 1100 / Math.max(w, d)) * sharp;
        const t = canvasTexture(Math.ceil(w * k), Math.ceil(d * k), (g) => {
          if (/^\d\|\d$/.test(s.text)) return domino(g, w * k, d * k, s.text);
          const px = s.font * k;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillStyle = '#ffffff';
          g.font = `700 ${px}px ${FONT}`;
          const lines = wrap(g, s.text, (w - 0.3) * k);
          const all = lines.length * px * 1.25 + (s.hint ? px * 0.9 : 0);
          let y = (d * k - all) / 2 + px * 0.65;
          for (const l of lines) {
            g.fillText(l, (w * k) / 2, y);
            y += px * 1.25;
          }
          if (s.hint) {
            g.font = `600 ${px * 0.62}px ${FONT}`;
            g.globalAlpha = 0.85;
            g.fillText(s.hint, (w * k) / 2, y - px * 0.18);
          }
        });
        return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }); // prettier-ignore
      },
      false,
    );
  const pen = document.createElement('canvas').getContext('2d')!;
  const measure = (text: string, font: number, width: number) => {
    pen.font = `700 100px ${FONT}`;
    const f = font / 100;
    const lines = wrap(pen, text, width / f);
    return { lines: lines.length, wide: Math.max(...lines.map((l) => pen.measureText(l).width)) * f }; // prettier-ignore
  };

  // ------------------------------------------------ the things of this scene
  const men = new Map<string, Man>();
  let plan: Plan | null = null;
  let now: Scene | null = null;
  let locked = true;
  let focused: string | null = null;
  let over: string | null = null;
  let touched: Spot | null = null;
  const fixed = new THREE.Group(); // trays and captions
  scene.add(fixed);
  let fixedKey = '';
  let screenMesh: THREE.Group | null = null;
  let screenKey = '';
  let mood = { t: 0, good: true };
  let shape = '';
  let wideNow = true;

  const faceOf = (c: Piece) => c.text + '|' + c.stand + '|' + (c.model ?? '') + '|' + (c.text || c.model ? '' : c.base === 'cube' ? c.color : ''); // prettier-ignore
  const plain = (f: string) => f === '|||';

  const build = () => {
    if (!now) return null;
    wideNow = host.clientWidth > 520;
    const next = planOf(now, style, room.slabs, room.tray, wideNow, measure);
    plan = next;
    const seen = new Set<string>();
    const left: { face: string; x: number; z: number; used: boolean }[] = [];
    const fresh: Man[] = [];
    const first = !men.size;
    for (const s of next.spots) {
      seen.add(s.id);
      const face = faceOf(s.piece) + (s.slab ? s.slab.text + s.slab.hint : '');
      const key = `${face}/${s.piece.base}/${s.piece.color}/${s.piece.stones}/${s.piece.tint}`;
      const m = men.get(s.id);
      if (!m || m.gone) {
        const man: Man = { spot: s, key, face, was: null, t: first && calm ? 1 : -order(s) * 0.018, how: s.slab || !first ? 'rise' : 'rise', from: { x: s.x, z: s.z }, color: new THREE.Color(s.piece.color), press: 0, lift: 0, gone: false }; // prettier-ignore
        men.set(s.id, man);
        continue;
      }
      if (m.key !== key) {
        const old = m.spot;
        if (m.face !== face && !plain(m.face)) left.push({ face: m.face, x: old.x, z: old.z, used: false }); // prettier-ignore
        m.was = old.piece;
        m.t = 0;
        m.how = m.face === face && !m.spot.slab ? 'none' : s.slab ? 'flip' : style.enter;
        if (style.enter === 'flip' && !s.slab && (m.face !== face || s.piece.base !== old.piece.base || s.piece.color !== old.piece.color)) m.how = 'flip'; // prettier-ignore
        if (style.enter !== 'flip' && plain(face)) m.how = 'none';
        // It spreads out from the finger.
        if (touched && !s.slab && m.how === 'flip') m.t = -Math.min(0.9, Math.hypot(s.x - touched.x, s.z - touched.z) * 0.05); // prettier-ignore
        if (m.face !== face) fresh.push(m);
        [m.key, m.face] = [key, face];
      }
      m.spot = s;
    }
    if (style.glide)
      for (const m of fresh) {
        if (plain(m.face)) continue;
        let best: (typeof left)[number] | null = null;
        let far = 1e9;
        for (const l of left) {
          if (l.used || l.face !== m.face) continue;
          const dx = Math.abs(l.x - m.spot.x);
          const dz = m.spot.z - l.z;
          if (style.enter === 'fall' && dz < -1.1 * m.spot.u) continue;
          const far2 = dx * (style.enter === 'fall' ? 3 : 1) + Math.abs(dz);
          if (far2 < far) [far, best] = [far2, l];
        }
        if (!best) continue;
        best.used = true;
        m.how = 'glide';
        m.from = { x: best.x, z: best.z };
        m.t = 0;
      }
    if (style.burst && !calm && !first) {
      const rows = new Map<number, Man[]>();
      for (const m of fresh) {
        const s = m.spot;
        const boom = m.face.includes('blast') || m.face.includes('💥');
        const old = m.was;
        if (boom || (style.enter !== 'none' && old && !plain(faceOf(old)) && !left.find((l) => l.used && l.x === s.x && l.z === s.z)))
          pop(s, boom ? '#fb923c' : old!.tint !== '#ffffff' && old!.model ? old!.tint : old!.color, boom ? 40 : 9);
        else if (old?.model === 'octa') pop(s, old.tint, 26);
        if (style.enter === 'none' && s.id.startsWith('g0') && old?.base === 'cube') rows.set(s.row, [...(rows.get(s.row) ?? []), m]);
      } // prettier-ignore
      for (const row of rows.values()) if (row.length >= 7) for (const m of row) pop(m.spot, m.was!.color, 10); // prettier-ignore
    }
    for (const [id, m] of men)
      if (!seen.has(id)) {
        men.delete(id);
        if (style.burst && !calm && !plain(m.face) && !m.spot.slab)
          pop(m.spot, m.spot.piece.color, 5);
      }
    dressRoom(next);
    const sig = `${next.w.toFixed(2)}.${next.d.toFixed(2)}.${wideNow}`;
    if (sig !== shape) {
      shape = sig;
      const w = host.clientWidth || stage.clientWidth || 360;
      input.height(Math.round(Math.min(input.maxHeight(), Math.max(230, tallFor(next) * w))));
      fitted.key = '';
    }
    return next;
  };
  const order = (s: Spot) => (s.slab ? s.col * 4 : s.row + s.col);
  const spotAt = new THREE.Vector3();
  const pop = (s: Spot, color: string, n: number) =>
    sparks.burst(spotAt.set(s.x, 0.5 * s.u, s.z), color, n, 2.6 * Math.max(0.6, s.u), 1.6);

  // ------------------------------------------------ trays, captions, the screen and the props
  const dressRoom = (n: Plan) => {
    const key = JSON.stringify([n.trays, n.w, n.d]);
    if (key !== fixedKey) {
      fixedKey = key;
      for (const c of [...fixed.children] as THREE.Mesh[]) {
        fixed.remove(c);
        c.geometry.dispose();
        const m = c.material as THREE.MeshStandardMaterial;
        m.map?.dispose();
        m.dispose();
      }
      for (const t of n.trays) {
        const mat = new THREE.MeshStandardMaterial({ color: t.color ?? room.tray, roughness: 0.6 });
        const m = new THREE.Mesh(
          t.round ? new THREE.CylinderGeometry(t.w / 2, t.w / 2 + 0.1, 0.24, 56) : new RoundedBoxGeometry(t.w, 0.24, t.d, 3, 0.1), // prettier-ignore
          mat,
        );
        m.position.set(t.x, -0.13, t.z);
        m.castShadow = m.receiveShadow = true;
        fixed.add(m);
        if (t.label) {
          const s = n.w / 10;
          const l = new THREE.Mesh(
            new THREE.PlaneGeometry(Math.max(t.w, 3 * s), 0.6 * s).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ map: caption(t.label, Math.max(t.w, 3 * s) / (0.6 * s), room.sky[0]!), transparent: true, depthWrite: false, toneMapped: false }), // prettier-ignore
          );
          l.position.set(t.x, -0.2, t.z + t.d / 2 + 0.36 * s);
          fixed.add(l);
        }
      }
      const R = Math.max(n.w, n.d);
      table.scale.set(R * 3.4, 1, R * 3.4);
      table.position.y = -0.26;
      scene.fog = new THREE.Fog(room.sky.at(-1)!, R * 3, R * 6);
      sun.position.set(-R * 0.45, R * 1.25, R * 0.4);
      const k = R * 0.85;
      Object.assign(sun.shadow.camera, { left: -k, right: k, top: k, bottom: -k, near: 0.1, far: R * 3 }); // prettier-ignore
      sun.shadow.camera.updateProjectionMatrix();
      props.clear();
      if (st.quality() !== 'low') {
        const list = PROPS[room.props]!;
        const s = R * 0.12;
        [
          [-0.62, -0.34],
          [0.63, -0.42],
          [-0.7, 0.1],
          [0.72, 0.06],
          [-0.36, -0.68],
          [0.4, -0.7],
        ].forEach(([x, z], i) => {
          // prettier-ignore
          const o = SOLIDS_3D[list[i % list.length]!]!(p);
          o.position.set(x! * n.w * 1.06 + Math.sign(x!) * s * 0.7, -0.26, Math.min(z! * n.d * 1.05, z! * n.d - s)); // prettier-ignore
          o.scale.setScalar(s * (0.85 + (i % 3) * 0.16));
          o.rotation.y = i * 1.7;
          o.traverse((c) => ((c as THREE.Mesh).castShadow = true));
          props.add(o);
        });
      }
    }
    const h = n.host;
    robot.g.visible = !!h;
    if (h) {
      robot.g.position.set(h.x, 0, h.z);
      Object.assign(robot.g.userData, { s: h.s, y: (h.y ?? 0) - 0.2 });
    }
    const sk = n.screen ? JSON.stringify(n.screen) : '';
    if (sk !== screenKey) {
      screenKey = sk;
      if (screenMesh) {
        scene.remove(screenMesh);
        screenMesh.traverse((c) => {
          const m = c as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
          if (!m.isMesh) return;
          m.geometry.dispose();
          m.material.map?.dispose();
          m.material.dispose();
        });
        screenMesh = null;
      }
      const s = n.screen;
      if (s) {
        const g = new THREE.Group();
        const back = new THREE.Mesh(
          new RoundedBoxGeometry(s.w + 0.24, s.h + 0.24, 0.3, 3, 0.12),
          new THREE.MeshStandardMaterial({ color: dark ? '#5b62c9' : '#3b3f8f', roughness: 0.35 }),
        );
        back.castShadow = true;
        const k = Math.min(110, 1200 / s.w) * sharp;
        const face = canvasTexture(Math.ceil(s.w * k), Math.ceil(s.h * k), (c) => {
          c.fillStyle = s.bg;
          c.fillRect(0, 0, s.w * k, s.h * k);
          c.fillStyle = s.fg;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          let px = s.font * k;
          c.font = `700 ${px}px ${FONT}`;
          if (s.picture) {
            const wide = c.measureText(s.text).width;
            if (wide > s.w * k * 0.92) px *= (s.w * k * 0.92) / wide;
            c.font = `${px}px ${FONT}`;
            return c.fillText(s.text, (s.w * k) / 2, (s.h * k) / 2 + px * 0.05);
          }
          const lines = wrap(c, s.text, (s.w - 0.8) * k);
          lines.forEach((l, i) => c.fillText(l, (s.w * k) / 2, (s.h * k) / 2 + (i - (lines.length - 1) / 2) * px * 1.3)); // prettier-ignore
        });
        const front = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshBasicMaterial({ map: face, toneMapped: false })); // prettier-ignore
        front.position.z = 0.152;
        const lean = new THREE.Group();
        lean.add(back, front);
        lean.position.y = s.h / 2;
        g.add(lean);
        g.position.set(s.x, -0.1, s.z);
        g.rotation.x = -0.8;
        g.userData.t = calm ? 1 : 0;
        scene.add(g);
        screenMesh = g;
      }
    }
  };

  // ------------------------------------------------ camera
  const cam = { az: calm ? 0 : 0.35, pitch: style.pitch };
  const want = { az: 0, pitch: style.pitch };
  const corner = new THREE.Vector3();
  let drop = 0;
  const fitted = { key: '', d: 14 };
  const seat = (d: number) => {
    camera.position.set(
      Math.sin(cam.az) * Math.cos(cam.pitch) * d,
      Math.sin(cam.pitch) * d,
      Math.cos(cam.az) * Math.cos(cam.pitch) * d,
    );
    camera.lookAt(0, 0, 0);
  };
  const reach = (n: Plan) => {
    let lo = 2;
    let hi = 260;
    for (let i = 0; i < 16; i++) {
      const d = (lo + hi) / 2;
      seat(d);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      let low = 9;
      let high = -9;
      let wide = 0;
      for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [-0.2, z < 0 ? n.tall : 0.5]) {
        corner.set(x * (n.w / 2 + 0.35), y, z * (n.d / 2 + 0.35)).project(camera);
        wide = Math.max(wide, Math.abs(corner.x));
        low = Math.min(low, corner.y);
        high = Math.max(high, corner.y);
      }
      drop = (low + high) / 2;
      if (wide < 0.97 && high - low < 1.92) hi = d;
      else lo = d;
    }
    return hi;
  }; // prettier-ignore
  /** How tall the picture should be for its width. */
  const tallFor = (n: Plan) =>
    ((n.d + 0.9) * Math.sin(style.pitch) + n.tall * Math.cos(style.pitch) + 0.3) / (n.w + 0.9);
  const view = (dt: number) => {
    const rate = calm ? 60 : 7;
    cam.az = damp(cam.az, want.az, rate, dt);
    cam.pitch = damp(cam.pitch, want.pitch, rate, dt);
    const key = `${camera.aspect.toFixed(3)}.${cam.pitch.toFixed(3)}.${cam.az.toFixed(3)}.${shape}`;
    if (key !== fitted.key && plan) {
      fitted.key = key;
      fitted.d = reach(plan);
    }
    seat(fitted.d);
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[9]! += drop;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
    if (Math.abs(cam.az - want.az) + Math.abs(cam.pitch - want.pitch) > 0.002) wake(0.2);
  };

  // ------------------------------------------------ one frame
  const A = M();
  const B = M();
  const C = M();
  const col = new THREE.Color();
  const goal = new THREE.Color();
  const grey = new THREE.Color(dark ? '#1b2142' : '#8b93a7');
  const rot = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const none = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const size = new THREE.Vector3();
  let clock = 0;
  /** A part of a piece: placed inside the piece's own frame A. */
  const part = (x: number, y: number, z: number, sx: number, sy: number, sz: number, q = none) => C.multiplyMatrices(A, B.compose(pos.set(x, y, z), q, size.set(sx, sy, sz))); // prettier-ignore

  const frame = (dt: number) => {
    clock += dt;
    awake -= dt;
    let busy = false;
    view(dt);
    const rich = st.quality() === 'high' && !calm;
    for (const m of men.values()) {
      const s = m.spot;
      if (m.t < 1) {
        const secs = m.how === 'glide' ? 0.26 : m.how === 'fall' ? 0.42 : m.how === 'flip' ? 0.36 : 0.3; // prettier-ignore
        m.t = calm ? 1 : Math.min(1, m.t + (dt * quick) / secs);
        busy = true;
      }
      const t = Math.max(0, m.t);
      const isOver = !locked && s.action !== undefined && (over === s.id || focused === s.id);
      const up = isOver ? 0.1 * s.u : 0;
      if (Math.abs(m.lift - up) > 0.002) {
        m.lift = damp(m.lift, up, 18, dt);
        busy = true;
      }
      if (m.press > 0.01) {
        m.press = damp(m.press, 0, 11, dt);
        busy = true;
      }
      draw(m, t, rich);
      goal.set(m.how === 'flip' && t < 0.5 && m.was ? m.was.color : s.piece.color);
      if (s.dim) goal.lerp(grey, 0.55);
      if (m.how === 'flip' && !s.dim) m.color.copy(goal);
      else if (Math.abs(m.color.r - goal.r) + Math.abs(m.color.g - goal.g) + Math.abs(m.color.b - goal.b) > 0.01) {
        m.color.lerp(goal, calm ? 1 : 1 - Math.exp(-16 * quick * dt));
        busy = true;
      } // prettier-ignore
    }
    for (const [k, b] of batches) {
      b.end();
      if (b.idle > 200 && /^[LWS]/.test(k) && batches.size > 60) {
        b.free();
        batches.delete(k);
      }
    }
    if (screenMesh && screenMesh.userData.t < 1) {
      const t = (screenMesh.userData.t = Math.min(1, screenMesh.userData.t + dt * 3.4 * quick));
      screenMesh.scale.set(1, Math.max(0.02, easeOutBack(t)), 1);
      busy = true;
    }
    if (robot.g.visible) busy = dance(dt) || busy;
    sparks.update(dt);
    if (busy || rich) awake = Math.max(awake, 0.2);
    if (awake <= 0) st.setRunning(false);
  };

  const dance = (dt: number) => {
    const s = (robot.g.userData.s as number) ?? 1;
    mood.t = Math.max(0, mood.t - dt);
    const on = calm ? 0 : Math.min(1, mood.t * 1.6);
    const hop = mood.good ? Math.abs(Math.sin(clock * 9)) * 0.35 * on : 0;
    robot.g.scale.setScalar(s);
    robot.g.position.y = (robot.g.userData.y as number) + hop * s;
    robot.head.rotation.set(0.12, mood.good ? 0 : Math.sin(clock * 16) * 0.35 * on, Math.sin(clock * 1.7) * 0.07); // prettier-ignore
    robot.arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * (0.15 + (mood.good ? 2.2 * on : 0) + Math.sin(clock * 2.1) * 0.06))); // prettier-ignore
    const blink = clock % 3.7 < 0.12 ? 0.15 : 1;
    for (const e of robot.eyes) e.scale.y = 0.17 * blink * (mood.good || !on ? 1 : 0.5);
    return on > 0;
  };

  const draw = (m: Man, t: number, rich: boolean) => {
    const s = m.spot;
    const now = s.piece;
    const turning = m.how === 'flip' && t < 1;
    const c = turning && t < 0.5 && m.was ? m.was : now;
    const u = s.u;
    let y = m.lift - m.press * 0.12 * u;
    let x = s.x;
    let z = s.z;
    let turn = 0;
    // The whole piece moves when it is the piece; otherwise only what stands on the tile does.
    const loose = !!(c.model || c.stand);
    let tx = 0;
    let ty = 0;
    let tz = 0;
    let grow = 1;
    let rise = 1;
    if (t < 1) {
      const e = 1 - (1 - t) ** 3;
      if (m.how === 'glide') {
        const gx = (m.from.x - s.x) * (1 - e);
        const gz = (m.from.z - s.z) * (1 - e);
        const gy = Math.sin(Math.PI * e) * (style.hop ?? 0.06) * u;
        if (loose) [tx, ty, tz] = [gx, gy, gz];
        else [x, y, z] = [x + gx, y + gy + 0.02, z + gz];
      } else if (m.how === 'fall') {
        const far = (s.row + 1.4) * u;
        tz = -far * (1 - bounce(t));
      } else if (m.how === 'drop') ty = 2.4 * u * (1 - bounce(t));
      else if (m.how === 'pop') grow = Math.max(0.01, easeOutBack(t));
      else if (m.how === 'rise') rise = Math.max(0.01, easeOutBack(t));
      else if (turning) {
        turn = t < 0.5 ? -t * Math.PI : (1 - t) * Math.PI;
        y += Math.sin(Math.PI * t) * 0.42 * u;
      }
    }
    const h = c.h * u * (c.base === 'card' ? 1 : 1);
    const px = s.w * c.size;
    let pz = s.d * c.size;
    if (c.base === 'card') {
      // Cards are longer than their square and lie over the row behind.
      pz = u * 1.3;
      z += 0.17 * u;
      y += s.row * 0.018 * u;
    }
    rot.set(turn, 0, 0);
    A.compose(pos.set(x, y + (turn ? h / 2 : 0), z), quat.setFromEuler(rot), size.set(1, rise, 1));
    const y0 = turn ? -h / 2 : 0;
    if (c.base) {
      const kind = c.base === 'cube' || c.base === 'card' ? 'tile' : c.base;
      const mat = c.glow && !c.model ? '*' : '';
      const key = s.slab && kind === 'tile' ? `slab:${px.toFixed(2)}:${pz.toFixed(2)}:${h.toFixed(2)}` : kind + mat; // prettier-ignore
      if (s.slab && kind === 'tile')
        batch(key, () => new RoundedBoxGeometry(px, h, pz, 4, Math.min(0.16 * u, h * 0.45)).translate(0, h / 2, 0), solidMat, true, true).put(part(0, y0, 0, 1, 1, 1), m.color); // prettier-ignore
      else
        batch(key, () => shared[kind as 'tile'], mat ? lit : solidMat).put(part(0, y0, 0, px, kind === 'bowl' ? u : h, pz), m.color); // prettier-ignore
    }
    if (s.slab && (s.slab.text || s.slab.hint)) {
      if (!turning || t >= 0.5)
        words(s.slab, s.w, s.d).put(part(0, y0 + h + 0.006, 0, s.w, 1, s.d), s.dim ? col.set('#b6bccb') : white);
    } // prettier-ignore
    const top = y0 + (c.base === 'bowl' ? 0.14 * u : h) + 0.004;
    if (c.tint === 'back' && c.base) label('back', '#fff', 0.5).put(part(0, top, 0, px * 0.94, 1, pz * 0.94), white); // prettier-ignore
    else if (c.text) label(c.text, c.fg, c.font).put(part(tx, top + ty + (c.model ? 0.35 * u : 0), tz, px * grow, 1, pz * grow), s.dim ? col.set('#aab1c2') : white); // prettier-ignore
    if (c.corner) label(c.corner, c.base === 'bowl' ? '#fff7e0' : c.fg, 0.8).put(c.base === 'bowl' ? part(0, 0.44 * u, 0.42 * u, 0.36 * u, 1, 0.36 * u) : part(-0.3 * u, top + 0.002, -0.3 * u, 0.3 * u, 1, 0.3 * u), white); // prettier-ignore
    if (c.model) {
      const k = u * c.scale * grow * (s.dim ? 0.9 : 1);
      col.set(c.tint);
      if (s.dim) col.lerp(grey, 0.5);
      if (rich && GEM.has(c.model)) {
        rot.set(0, clock * 0.8 + s.col * 0.6 + s.row * 0.4, 0);
        quat.setFromEuler(rot);
      } else quat.identity();
      const bob = rich && c.model === 'balloon' ? Math.sin(clock * 2 + s.col) * 0.05 * u : 0;
      putModel(c.model, part(tx, top + ty + bob, tz, k, k, k, quat), col, c.glow);
    }
    if (c.stand) {
      const k = Math.max(
        0.01,
        (c.model === 'dome' ? 0.46 : 0.78) * u * grow * Math.abs(Math.cos(turn)),
      );
      const lean = camera.quaternion;
      B.compose(pos.set(x + tx, y + top - y0 + ty + k * 0.42 + (c.model === 'dome' ? 0.3 * u : 0), z + tz + 0.06 * u), lean, size.set(k, k * rise, k)); // prettier-ignore
      standee(c.stand).put(B, s.dim ? col.set('#9aa3b8') : white);
    }
    for (let i = 0; i < c.stones; i++) {
      const a = i * 2.4;
      const r = i === 0 ? 0 : 0.1 + 0.062 * Math.sqrt(i) * 1.4;
      const lay = i > 9 ? 0.1 : 0;
      putModel('stone', part(Math.cos(a) * r * (lay ? 0.6 : 1) * u, (0.13 + lay) * u, Math.sin(a) * r * (lay ? 0.6 : 1) * u, u * 0.8, u * 0.8, u * 0.8), col.set(STONES[i % STONES.length]!)); // prettier-ignore
    }
    const ring = focused === s.id ? '#fde047' : c.bare ? null : s.ring;
    if (ring) {
      const flat = !s.slab && c.base !== 'disc' && c.base !== 'bowl';
      batch(s.slab || flat ? 'ring' : 'round', () => (s.slab || flat ? shared.ring : new THREE.TorusGeometry(0.5, 0.045, 8, 40).rotateX(Math.PI / 2)), glowMat, false, true).put(part(0, y0 + h * 0.6, 0, px * 1.04, 1.2 * u, pz * 1.04), col.set(ring)); // prettier-ignore
    }
    if (s.edges && style.wall) {
      const w = style.wall * u;
      const wall = batch('wall', () => shared.box, solidMat);
      col.set(style.wallColor ?? '#334155');
      const th = 0.12 * u;
      const L = u + th;
      B.identity();
      const add = (dx: number, dz: number, sx: number, sz: number) => wall.put(B.compose(pos.set(s.x + dx, 0, s.z + dz), none, size.set(sx, w * rise, sz)), col); // prettier-ignore
      if (s.edges.t) add(0, -u / 2, L, th);
      if (s.edges.b) add(0, u / 2, L, th);
      if (s.edges.l) add(-u / 2, 0, th, L);
      if (s.edges.r) add(u / 2, 0, th, L);
    }
  };

  // ------------------------------------------------ pointing
  const ray = new THREE.Raycaster();
  const spot = new THREE.Vector2();
  const box = new THREE.Box3();
  const hit = new THREE.Vector3();
  const under = (e: PointerEvent | MouseEvent): Spot | null => {
    if (!plan) return null;
    const r = canvas.getBoundingClientRect();
    spot.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(spot, camera);
    let best: Spot | null = null;
    let far = 1e9;
    for (const s of plan.spots) {
      if (s.action === undefined && s.alt === undefined) continue;
      const y = Math.max(0.12, s.piece.h + (s.piece.model || s.piece.stand ? 0.3 : 0)) * (s.slab || s.id[0] === 'p' ? 1 : s.u); // prettier-ignore
      box.min.set(s.x - s.w / 2, -0.05, s.z - s.d / 2);
      box.max.set(s.x + s.w / 2, y, s.z + s.d / 2);
      if (ray.ray.intersectBox(box, hit)) {
        const d = hit.distanceToSquared(camera.position);
        if (d < far) [far, best] = [d, s];
      }
    }
    return best;
  };
  let act: { s: Spot | null; x: number; y: number; turn: boolean; id: number; held: number } | null = null; // prettier-ignore
  const send = (s: Spot, a: unknown) => {
    if (locked || a === undefined) return;
    touched = s;
    const m = men.get(s.id);
    if (m) m.press = 1;
    wake();
    input.act(a);
  };
  const down = (e: PointerEvent) => {
    if (e.button > 0) return;
    const s = under(e);
    act = { s, x: e.clientX, y: e.clientY, turn: false, id: e.pointerId, held: 0 };
    // A race against the clock counts the press, not the release.
    if (s && (s.id === 'hero' || (now?.buttonLayout === 'pads' && s.slab))) {
      send(s, s.action);
      act.s = null;
      return;
    }
    if (s && s.alt !== undefined && e.pointerType !== 'mouse')
      act.held = window.setTimeout(() => {
        if (!act || act.turn) return;
        act.s = null;
        send(s, s.alt);
      }, 420);
    if (s) {
      const m = men.get(s.id);
      if (m && !locked) m.press = 0.6;
      wake();
    }
  };
  const move = (e: PointerEvent) => {
    if (!act) {
      if (e.pointerType !== 'mouse') return;
      const s = under(e);
      const id = s && !locked && s.action !== undefined ? s.id : null;
      if (id !== over) {
        over = id;
        canvas.style.cursor = id ? 'pointer' : 'default';
        wake();
      }
      return;
    }
    const dx = e.clientX - act.x;
    const dy = e.clientY - act.y;
    if (!act.turn) {
      if (Math.hypot(dx, dy) < 9) return;
      act.turn = true;
      clearTimeout(act.held);
      try {
        canvas.setPointerCapture(act.id);
      } catch {
        // the pointer is already gone
      }
    }
    want.az = Math.max(-0.75, Math.min(0.75, want.az - dx * 0.005));
    want.pitch = Math.max(0.7, Math.min(1.5, want.pitch + dy * 0.005));
    act.x = e.clientX;
    act.y = e.clientY;
    wake();
  };
  const up = (e: PointerEvent) => {
    const a = act;
    act = null;
    if (!a) return;
    clearTimeout(a.held);
    if (a.turn || e.type !== 'pointerup' || !a.s) return;
    // The scene may have moved on under the finger: the tap counts for what is there now.
    const s = plan?.spots.find((q) => q.id === a.s!.id);
    if (s) send(s, s.action);
  };
  const menu = (e: MouseEvent) => {
    e.preventDefault();
    if ((e as PointerEvent).pointerType === 'touch') return;
    const s = under(e);
    if (s?.alt !== undefined) send(s, s.alt);
  };
  const home = () => {
    [want.az, want.pitch] = [0, style.pitch];
    wake();
  };
  const out = () => {
    over = null;
    wake(0.2);
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', out);
  canvas.addEventListener('contextmenu', menu);
  canvas.addEventListener('dblclick', home);
  const ro = new ResizeObserver(() => {
    if (host.clientWidth > 520 !== wideNow) build();
    wake(0.3);
  });
  ro.observe(host);

  return {
    set(next, disabled) {
      const before = now;
      now = next;
      locked = disabled;
      const n = build()!;
      if (before) {
        const tone = (s: Scene) => (s.buttons?.some((b) => b.tone === 'bad') || s.statusTone === 'bad' ? 'bad' : s.buttons?.some((b) => b.tone === 'good') || s.statusTone === 'good' ? 'good' : ''); // prettier-ignore
        const [a, b] = [tone(before), tone(next)];
        if (b && b !== a) {
          mood = { t: 1.3, good: b === 'good' };
          const right = n.spots.find((s) => s.slab && s.ring === '#86efac');
          if (b === 'good' && !calm)
            for (const c of ['#fde047', '#f472b6', '#60a5fa', '#4ade80'])
              sparks.burst(spotAt.set(right?.x ?? 0, 0.8, right?.z ?? 0), c, 16, n.w * 0.42, 3);
        }
      }
      wake(0.4);
      return n.has;
    },
    focus(id) {
      focused = id;
      wake(0.3);
    },
    dispose() {
      ro.disconnect();
      if (act) clearTimeout(act.held);
      for (const b of batches.values()) b.free();
      for (const g of Object.values(shared)) g.dispose();
      for (const m of models.values()) for (const g of Object.values(m)) g?.dispose();
      st.dispose();
      host.remove();
    },
  };
}

const GEM = new Set(['octa', 'star', 'cut', 'plus', 'heart']);
const STONES = ['#f8d38a', '#7dd3fc', '#fca5a5', '#86efac', '#d8b4fe'];
/** Down, and two small bounces. */
const bounce = (t: number) => {
  const n = 7.5625;
  if (t < 1 / 2.75) return n * t * t;
  if (t < 2 / 2.75) return n * (t -= 1.5 / 2.75) * t + 0.75;
  if (t < 2.5 / 2.75) return n * (t -= 2.25 / 2.75) * t + 0.9375;
  return n * (t -= 2.625 / 2.75) * t + 0.984375;
};
function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(' ')) {
      const next = line ? `${line} ${w}` : w;
      if (line && g.measureText(next).width > width) {
        out.push(line);
        line = w;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}
/** The table: lighter under the lamp, with boards, weave or waves in it. */
function tableTop(color: string, room: string) {
  return canvasTexture(1024, 1024, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, 1024, 1024);
    let q = 11;
    const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
    if (room === 'wood' || room === 'sand')
      for (let i = 0; i < 420; i++) {
        const y = r() * 1024;
        g.strokeStyle = `rgba(${r() < 0.5 ? '60,30,10' : '255,225,180'},${0.03 + r() * 0.07})`;
        g.lineWidth = 0.6 + r() * 2.4;
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(340, y + (r() - 0.5) * 26, 680, y + (r() - 0.5) * 26, 1024, y);
        g.stroke();
      }
    else
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.02 + r() * 0.05})`;
        g.beginPath();
        g.ellipse(r() * 1024, r() * 1024, 2 + r() * 9, 1 + r() * 4, r() * 3, 0, 7);
        g.fill();
      }
    const l = g.createRadialGradient(512, 512, 20, 512, 512, 330);
    l.addColorStop(0, 'rgba(255,255,255,.34)');
    l.addColorStop(0.5, 'rgba(255,255,255,.08)');
    l.addColorStop(1, 'rgba(0,0,20,.32)');
    g.fillStyle = l;
    g.fillRect(0, 0, 1024, 1024);
  });
}
/** A square frame lying round a tile. */
function frameGeometry() {
  const s = new THREE.Shape();
  const box = (q: THREE.Shape | THREE.Path, r: number, c: number) => {
    q.moveTo(-r + c, -r);
    q.lineTo(r - c, -r);
    q.quadraticCurveTo(r, -r, r, -r + c);
    q.lineTo(r, r - c);
    q.quadraticCurveTo(r, r, r - c, r);
    q.lineTo(-r + c, r);
    q.quadraticCurveTo(-r, r, -r, r - c);
    q.lineTo(-r, -r + c);
    q.quadraticCurveTo(-r, -r, -r + c, -r);
  };
  box(s, 0.52, 0.12);
  const hole = new THREE.Path();
  box(hole, 0.45, 0.08);
  s.holes.push(hole);
  return new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false, curveSegments: 5 }).rotateX(-Math.PI / 2); // prettier-ignore
}
function caption(text: string, ratio: number, sky: string) {
  const H = 64;
  return canvasTexture(Math.ceil(H * ratio), H, (g) => {
    g.font = `800 40px ${FONT}`;
    const wide = g.measureText(text).width;
    const W = H * ratio;
    if (wide > W * 0.96) g.font = `800 ${(40 * W * 0.96) / wide}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(15,23,42,.55)';
    g.strokeText(text, W / 2, H / 2);
    g.fillStyle = sky.startsWith('#1') || sky.startsWith('#3') ? '#e0e7ff' : '#ffffff';
    g.fillText(text, W / 2, H / 2);
  });
}
function card(g: CanvasRenderingContext2D, N: number, face: string, fg: string) {
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const suit = face.slice(-1);
  const rank = face.slice(0, -1);
  // The label is stretched to the card's shape, so draw it squeezed.
  g.scale(1, 0.72);
  g.font = `800 ${N * 0.36}px ${FONT}`;
  g.fillText(rank, N * 0.24, N * 0.22);
  g.font = `${N * 0.3}px ${FONT}`;
  g.fillText(suit, N * 0.75, N * 0.22);
  g.font = `${N * 0.62}px ${FONT}`;
  g.fillText(suit, N * 0.5, N * 0.88);
}
function cardBack(g: CanvasRenderingContext2D, N: number) {
  g.fillStyle = 'rgba(255,255,255,.16)';
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 5; x++) {
      const a = N * (0.14 + x * 0.18);
      const b = N * (0.14 + y * 0.18);
      g.beginPath();
      g.moveTo(a, b - N * 0.075);
      g.lineTo(a + N * 0.075, b);
      g.lineTo(a, b + N * 0.075);
      g.lineTo(a - N * 0.075, b);
      g.fill();
    }
  g.strokeStyle = 'rgba(255,255,255,.6)';
  g.lineWidth = N * 0.03;
  g.strokeRect(N * 0.05, N * 0.05, N * 0.9, N * 0.9);
}
/** A domino's pips on both halves. */
function domino(g: CanvasRenderingContext2D, W: number, H: number, text: string, lying = false) {
  if (lying) {
    // Drawn standing, then turned on its side.
    g.translate(0, H);
    g.rotate(-Math.PI / 2);
  }
  const [a, b] = text.split('|').map(Number) as [number, number];
  g.fillStyle = '#fffbea';
  g.fillRect(W * 0.04, H * 0.03, W * 0.92, H * 0.94);
  g.fillStyle = '#0f172a';
  g.fillRect(W * 0.14, H * 0.49, W * 0.72, H * 0.02);
  const at: Record<number, number[]> = { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }; // prettier-ignore
  [a, b].forEach((n, half) => {
    for (const i of at[n]!) {
      g.beginPath();
      g.arc(W * (0.26 + (i % 3) * 0.24), H * (half * 0.48 + 0.12 + Math.floor(i / 3) * 0.13), W * 0.085, 0, 7); // prettier-ignore
      g.fill();
    }
  });
}
export { isPicture };
