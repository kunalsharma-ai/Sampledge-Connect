/**
 * The chess board in 3D (docs/games-hub.md → Chess): turned pieces on a wooden, marble or glowing
 * board, with real shadows. Drag beside a piece to walk round the table, scroll or pinch to come
 * closer. It only draws while something moves, so a long think costs the device nothing.
 */
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ChessInput, ChessPicture, ChessScene } from '../chess.js';
import { HORSE, OUTLINES, type ChessTheme, type PieceKind } from '../chess-pieces.js';
import type { BoardLook } from '../look.js';
import { Sparks, THREE, canvasTexture, createStage, damp } from './kit.js';
import { skyTexture } from './parts.js';

const EDGE = 0.62; // the frame round the 8 × 8 squares
const TOP = 0; // height of the playing surface
const x3 = (sq: number) => (sq & 7) - 3.5;
const z3 = (sq: number) => (sq >> 3) - 3.5;

interface Model {
  g: THREE.Group;
  letter: string;
  /** Where it is going, and how far along the way it is. */
  from: THREE.Vector3;
  to: THREE.Vector3;
  k: number;
  hop: number;
  /** Leaving the board (1 → 0). */
  fade: number | null;
  tip: number;
}

export function chessPicture(
  stage: HTMLElement,
  input: ChessInput,
  theme: ChessTheme,
  look: BoardLook,
  /** 3D stopped working: carry on flat. */
  failed: () => void,
): ChessPicture {
  const host = document.createElement('div');
  host.className = 'gb-3d on';
  stage.prepend(host);
  const calm = look.calm;
  let sceneNow: ChessScene | null = null;
  let awake = 0; // seconds left to draw
  const st = createStage(host, {
    background: theme.room[1],
    fov: 36,
    want: look.quality,
    shadows: true,
    frame: (dt) => frame(dt),
    onLost: () => setTimeout(failed, 0),
  });
  const { scene, camera, renderer, canvas } = st;
  canvas.style.cursor = 'pointer';
  // Keeps the woods and marbles in their own colours instead of bleaching them.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.8;
  scene.background = skyTexture([...theme.room]);
  const wake = (s = 0.6) => {
    awake = Math.max(awake, s);
    st.setRunning(true);
  };

  // ------------------------------------------------ light
  const rich = st.quality() !== 'low';
  if (rich) {
    const pm = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pm.fromScene(room, 0.04).texture;
    scene.environmentIntensity = theme.stuff === 'glow' ? 0.25 : 0.32;
    room.dispose();
    pm.dispose();
  }
  const glow = theme.stuff === 'glow';
  scene.add(new THREE.HemisphereLight('#ffffff', theme.table, glow ? 0.5 : rich ? 0.35 : 1.3));
  const sun = new THREE.DirectionalLight('#fff1dc', glow ? 1 : 2.7);
  sun.position.set(-5.5, 11, 4.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 2, far: 24 }); // prettier-ignore
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(
    glow ? '#ff5fc4' : '#cfe0ff',
    glow ? 1.2 : rich ? 0.6 : 1.1,
  );
  fill.position.set(7, 5, -7);
  scene.add(fill);

  // ------------------------------------------------ table and board
  const table = new THREE.Mesh(
    new THREE.CircleGeometry(26, 48),
    new THREE.MeshStandardMaterial({ color: theme.table, roughness: 0.55, metalness: 0.1 }),
  );
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.56;
  table.receiveShadow = true;
  scene.add(table);
  scene.fog = new THREE.Fog(theme.room[1], 16, 34);

  const size = 8 + EDGE * 2;
  const art = canvasTexture(2048, 2048, (g) => paintBoard(g, theme));
  art.anisotropy = 8;
  const rough = theme.stuff === 'marble' ? 0.18 : theme.stuff === 'wood' ? 0.42 : 0.5;
  const face = new THREE.MeshStandardMaterial({
    map: art,
    roughness: rough,
    metalness: 0.02,
    ...(glow ? { emissive: '#ffffff', emissiveMap: art, emissiveIntensity: 0.55 } : {}),
  });
  const rim = new THREE.MeshStandardMaterial({ color: theme.frame, roughness: 0.4, metalness: theme.metal ?? 0.05 }); // prettier-ignore
  const slab = new THREE.Mesh(new THREE.BoxGeometry(size, 0.42, size), [rim, rim, face, rim, rim, rim]); // prettier-ignore
  slab.position.y = TOP - 0.21;
  slab.castShadow = slab.receiveShadow = true;
  const foot = new THREE.Mesh(new THREE.BoxGeometry(size + 0.36, 0.14, size + 0.36), rim);
  foot.position.y = -0.49;
  foot.castShadow = foot.receiveShadow = true;
  scene.add(slab, foot);

  // ------------------------------------------------ marks on the squares
  const flatGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const tile = (color: string, opacity: number) => {
    const m = new THREE.Mesh(
      flatGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    );
    m.position.y = TOP + 0.006;
    m.visible = false;
    scene.add(m);
    return m;
  };
  const lastA = tile('#facc15', 0.36);
  const lastB = tile('#facc15', 0.5);
  const hintA = tile('#38bdf8', 0.5);
  const hintB = tile('#38bdf8', 0.7);
  const selM = tile('#22c55e', 0.6);
  const curM = tile('#f59e0b', 0.6);
  const checkM = tile('#ef4444', 0.8);
  const dotGeo = new THREE.CircleGeometry(0.15, 28).rotateX(-Math.PI / 2);
  const ringGeo = new THREE.RingGeometry(0.4, 0.48, 40).rotateX(-Math.PI / 2);
  const dotMat = new THREE.MeshBasicMaterial({ color: glow ? '#8be9fd' : '#16a34a', transparent: true, opacity: 0.8, depthWrite: false }); // prettier-ignore
  const hitMat = new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.85, depthWrite: false }); // prettier-ignore
  const dots = Array.from({ length: 28 }, () => {
    const m = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(dotGeo, dotMat);
    m.position.y = TOP + 0.012;
    m.visible = false;
    scene.add(m);
    return m;
  });
  const put = (m: THREE.Object3D, sq: number | null | undefined) => {
    m.visible = sq !== null && sq !== undefined;
    if (m.visible) {
      m.position.x = x3(sq!);
      m.position.z = z3(sq!);
    }
  };
  const sparks = new Sparks(160, 0.16);
  scene.add(sparks.points);

  // ------------------------------------------------ pieces
  const skin = (white: boolean) => {
    const color = white ? theme.white : theme.black;
    return new THREE.MeshPhysicalMaterial({
      color,
      roughness: theme.stuff === 'marble' ? 0.22 : 0.36,
      metalness: theme.metal ?? 0,
      clearcoat: rich ? 0.55 : 0,
      clearcoatRoughness: 0.25,
      ...(glow ? { emissive: color, emissiveIntensity: 0.32 } : {}),
    });
  };
  const mats = { w: skin(true), b: skin(false) };
  const shapes = makeShapes(look.chessPieces, st.quality() === 'low' ? 24 : 44);
  const men = new Map<number, Model>();
  const newMan = (letter: string): THREE.Group => {
    const g = new THREE.Group();
    const white = letter === letter.toUpperCase();
    for (const geo of shapes[letter.toLowerCase() as PieceKind]) {
      const m = new THREE.Mesh(geo, white ? mats.w : mats.b);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    // Knights look across the board, turned a little so the horse is seen from the side.
    if (letter.toLowerCase() === 'n') g.rotation.y = white ? -0.75 : Math.PI - 0.75;
    else g.rotation.y = white ? 0 : Math.PI;
    scene.add(g);
    return g;
  };

  // ------------------------------------------------ camera
  const HOME = { pitch: 0.84, zoom: 1 };
  const cam = { az: 0, pitch: HOME.pitch, zoom: 1 };
  const want = { az: 0, pitch: HOME.pitch, zoom: 1 };
  let side = 0;
  let first = true;
  const corner = new THREE.Vector3();
  const aim = new THREE.Vector3();
  let shake = 0;
  /** How far away the camera must be for the whole board to fit the picture. */
  let drop = 0; // how far the picture is moved up or down to sit in the middle
  const reach = () => {
    let lo = 6;
    let hi = 60;
    for (let i = 0; i < 14; i++) {
      const d = (lo + hi) / 2;
      seat(d);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      let low = 9;
      let high = -9;
      let wide = 0;
      for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [-0.3, 0.9]) {
        corner.set((x * size) / 2, y, (z * size) / 2).project(camera);
        wide = Math.max(wide, Math.abs(corner.x));
        low = Math.min(low, corner.y);
        high = Math.max(high, corner.y);
      }
      drop = (low + high) / 2;
      if (wide < 0.985 && high - low < 1.95) hi = d;
      else lo = d;
    }
    return hi;
  }; // prettier-ignore
  const seat = (d: number) => {
    aim.set(0, 0.1, 0);
    camera.position.set(
      Math.sin(cam.az) * Math.cos(cam.pitch) * d,
      Math.sin(cam.pitch) * d,
      Math.cos(cam.az) * Math.cos(cam.pitch) * d,
    );
    camera.lookAt(aim);
  };
  let fitted = { key: '', d: 14 };
  const look3 = (dt: number) => {
    const quick = calm ? 40 : 7;
    cam.az = damp(cam.az, want.az, quick, dt);
    cam.pitch = damp(cam.pitch, want.pitch, quick, dt);
    cam.zoom = damp(cam.zoom, want.zoom, quick, dt);
    const key = `${camera.aspect.toFixed(3)}.${cam.pitch.toFixed(3)}.${cam.az.toFixed(3)}`;
    if (key !== fitted.key) fitted = { key, d: reach() };
    seat(fitted.d / cam.zoom);
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[9]! += drop;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    if (shake > 0.004) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake = damp(shake, 0, 7, dt);
    }
    if (Math.abs(cam.az - want.az) + Math.abs(cam.pitch - want.pitch) + Math.abs(cam.zoom - want.zoom) > 0.002) wake(0.2); // prettier-ignore
  };

  let clock = 0;
  const frame = (dt: number) => {
    clock += dt;
    awake -= dt;
    let busy = false;
    for (const [id, m] of men) {
      if (m.fade !== null) {
        m.fade -= dt * 3.2;
        if (m.fade <= 0) {
          scene.remove(m.g);
          men.delete(id);
          continue;
        }
        const f = Math.max(0.01, m.fade);
        m.g.scale.setScalar(f);
        m.g.position.y = TOP + (1 - f) * 0.7;
        m.g.rotation.y += dt * 9;
        busy = true;
        continue;
      }
      if (m.k < 1) {
        m.k = Math.min(1, m.k + dt * 2.9);
        const e = 1 - (1 - m.k) ** 3;
        m.g.position.lerpVectors(m.from, m.to, e);
        m.g.position.y = TOP + Math.sin(Math.PI * e) * m.hop + lifted(id);
        busy = true;
      } else {
        const y = TOP + lifted(id);
        if (Math.abs(m.g.position.y - y) > 0.002) {
          m.g.position.y = damp(m.g.position.y, y, 16, dt);
          busy = true;
        }
      }
      const tip = sceneNow?.mate !== null && sceneNow?.mate === at(id) ? 1 : 0;
      if (Math.abs(m.tip - tip) > 0.002) {
        m.tip = damp(m.tip, tip, 5, dt);
        m.g.rotation.z = m.tip * 1.45;
        busy = true;
      }
    }
    if (checkM.visible) {
      (checkM.material as THREE.MeshBasicMaterial).opacity = calm ? 0.7 : 0.5 + Math.sin(clock * 7) * 0.3; // prettier-ignore
      busy = !calm || busy;
    }
    sparks.update(dt);
    look3(dt);
    if (busy) awake = Math.max(awake, 0.25);
    if (awake <= 0) st.setRunning(false);
  };
  const at = (id: number) => sceneNow?.pieces.find((p) => p.id === id)?.sq;
  const lifted = (id: number) => (sceneNow?.sel !== null && sceneNow?.sel === at(id) ? 0.22 : 0);

  // ------------------------------------------------ pointing at squares
  const ray = new THREE.Raycaster();
  const spot = new THREE.Vector2();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP);
  const hitAt = new THREE.Vector3();
  const aimAt = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    spot.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(spot, camera);
  };
  const onBoard = (): number | null => {
    if (!ray.ray.intersectPlane(ground, hitAt)) return null;
    const c = Math.floor(hitAt.x + 4);
    const r = Math.floor(hitAt.z + 4);
    return c < 0 || c > 7 || r < 0 || r > 7 ? null : r * 8 + c;
  };
  /** The square pressed: a piece where it is seen, else the board under the finger. */
  const pressed = (e: PointerEvent): number | null => {
    aimAt(e);
    const under = onBoard();
    // While a piece is picked up, the square under the finger is what is meant.
    if (sceneNow?.sel !== null && under !== null && sceneNow?.targets.some((t) => t.to === under))
      return under;
    let best: { id: number; d: number } | null = null;
    for (const [id, m] of men) {
      if (m.fade !== null) continue;
      const h = ray.intersectObject(m.g, true)[0];
      if (h && (!best || h.distance < best.d)) best = { id, d: h.distance };
    }
    return best ? (at(best.id) ?? under) : under;
  };
  const fingers = new Map<number, { x: number; y: number }>();
  let act: { sq: number | null; x: number; y: number; mode: 'wait' | 'piece' | 'turn' | 'zoom'; gap: number } | null = null; // prettier-ignore
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const down = (e: PointerEvent) => {
    if (e.button > 0) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone
    }
    if (fingers.size === 2 && act) {
      if (act.mode === 'piece') input.drop(act.sq!, null);
      act.mode = 'zoom';
      act.gap = spread();
      return;
    }
    act = { sq: pressed(e), x: e.clientX, y: e.clientY, mode: 'wait', gap: 0 };
  };
  const carried = () => men.get(sceneNow?.pieces.find((p) => p.sq === act?.sq)?.id ?? -1);
  const move = (e: PointerEvent) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!act) return;
    if (act.mode === 'zoom') {
      const g = spread();
      if (g && act.gap) want.zoom = Math.min(2.4, Math.max(0.75, (want.zoom * g) / act.gap));
      act.gap = g || act.gap;
      return wake();
    }
    const dx = e.clientX - act.x;
    const dy = e.clientY - act.y;
    if (act.mode === 'wait') {
      if (Math.hypot(dx, dy) < 7) return;
      act.mode = act.sq !== null && input.mine(act.sq) ? 'piece' : 'turn';
      if (act.mode === 'piece') input.lift(act.sq!);
    }
    if (act.mode === 'piece') {
      aimAt(e);
      const m = carried();
      if (m && ray.ray.intersectPlane(ground, hitAt)) {
        m.k = 1;
        m.g.position.set(
          Math.max(-4.6, Math.min(4.6, hitAt.x)),
          TOP + 0.4,
          Math.max(-4.6, Math.min(4.6, hitAt.z)),
        );
        put(curM, onBoard());
      }
    } else {
      act.x = e.clientX;
      act.y = e.clientY;
      want.az -= dx * 0.007;
      want.pitch = Math.min(1.5, Math.max(0.38, want.pitch + dy * 0.006));
    }
    wake();
  };
  const up = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    const a = act;
    if (!a) return;
    if (a.mode === 'zoom') {
      if (!fingers.size) act = null;
      return;
    }
    act = null;
    if (a.mode === 'wait') {
      if (e.type === 'pointerup' && a.sq !== null) input.tap(a.sq);
    } else if (a.mode === 'piece') {
      aimAt(e);
      const to = e.type === 'pointerup' ? onBoard() : null;
      act = a;
      const m = carried();
      act = null;
      // It carries on from where the hand let go.
      if (m) m.from.copy(m.g.position);
      input.drop(a.sq!, to);
    }
    wake();
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    want.zoom = Math.min(2.4, Math.max(0.75, want.zoom * Math.exp(-e.deltaY * 0.0011)));
    wake();
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false });
  const ro = new ResizeObserver(() => wake());
  ro.observe(host);

  const home = () => {
    // The nearest way round to your own side.
    const turns = Math.round((want.az - side) / (Math.PI * 2));
    want.az = side + turns * Math.PI * 2;
    want.pitch = HOME.pitch;
    want.zoom = HOME.zoom;
  };

  return {
    draw(s, quick) {
      const before = sceneNow;
      sceneNow = s;
      const angle = s.bottom === 'w' ? 0 : Math.PI;
      if (first || angle !== side) {
        side = angle;
        home();
        if (first) {
          cam.az = calm ? want.az : want.az + 0.5;
          cam.pitch = calm ? want.pitch : 0.6;
          cam.zoom = 1;
          first = false;
        }
      }
      const left = new Set(men.keys());
      for (const p of s.pieces) {
        let m = men.get(p.id);
        const to = new THREE.Vector3(x3(p.sq), TOP, z3(p.sq));
        if (!m) {
          m = { g: newMan(p.letter), letter: p.letter, from: to.clone(), to, k: 1, hop: 0, fade: null, tip: 0 }; // prettier-ignore
          m.g.position.copy(to);
          men.set(p.id, m);
        } else if (m.letter !== p.letter) {
          const old = m.g;
          m.g = newMan(p.letter);
          m.g.position.copy(old.position);
          m.letter = p.letter;
          scene.remove(old);
          sparks.burst(new THREE.Vector3(to.x, 0.8, to.z), '#fde68a', 26, 3, 2);
        }
        left.delete(p.id);
        if (m.to.distanceToSquared(to) > 0.001 || (m.k >= 1 && (Math.abs(m.g.position.x - to.x) > 0.01 || Math.abs(m.g.position.z - to.z) > 0.01))) {
          m.from.copy(m.g.position).setY(TOP);
          m.to = to;
          m.k = quick ? 0.999 : 0;
          const far = m.from.distanceTo(to);
          m.hop = p.letter.toLowerCase() === 'n' ? 1.15 : Math.min(0.55, 0.16 + far * 0.06);
        }
      } // prettier-ignore
      for (const id of left) {
        const m = men.get(id)!;
        if (m.fade !== null) continue;
        m.fade = quick ? 0.01 : 1;
        if (!quick)
          sparks.burst(new THREE.Vector3(m.to.x, 0.5, m.to.z), m.letter === m.letter.toUpperCase() ? theme.white : theme.black, 22, 3.4, 1.6); // prettier-ignore
      }
      put(lastA, s.last?.from);
      put(lastB, s.last?.to);
      put(hintA, s.hint?.from);
      put(hintB, s.hint?.to);
      put(selM, s.sel);
      put(curM, s.cursor);
      put(checkM, s.check ?? s.mate);
      dots.forEach((d, i) => {
        const t = s.targets[i];
        put(d, t?.to);
        d.geometry = t?.take ? ringGeo : dotGeo;
        d.material = t?.take ? hitMat : dotMat;
      });
      if (!calm && s.check !== null && before?.check !== s.check) shake = 0.12;
      if (s.mate !== null && before && before.mate === null) {
        shake = calm ? 0 : 0.2;
        for (const c of ['#fde047', '#f472b6', '#60a5fa'])
          sparks.burst(new THREE.Vector3(x3(s.mate), 1, z3(s.mate)), c, 40, 5, 4);
        if (!calm) {
          want.zoom = 1.12;
          want.az += 0.35;
        }
      }
      wake(s.mate !== null ? 2.5 : 0.8);
    },
    resetView() {
      home();
      wake();
    },
    dispose() {
      ro.disconnect();
      canvas.removeEventListener('wheel', wheel);
      for (const list of Object.values(shapes)) for (const g of list) g.dispose();
      for (const x of [mats.w, mats.b, dotMat, hitMat, dotGeo, ringGeo, flatGeo]) x.dispose();
      scene.environment?.dispose();
      st.dispose();
      host.remove();
    },
  };
}

/** Every piece's parts, made once: turned bodies, crowns, crosses, battlements and horses. */
function makeShapes(set: BoardLook['chessPieces'], around: number) {
  const out = {} as Record<PieceKind, THREE.BufferGeometry[]>;
  for (const k of ['p', 'r', 'n', 'b', 'q', 'k'] as const) {
    const line = OUTLINES[set][k];
    const list: THREE.BufferGeometry[] = [
      new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), set === 'modern' ? around * 2 : around), // prettier-ignore
    ];
    const top = line.at(-1)![1];
    if (k === 'k') {
      list.push(new THREE.BoxGeometry(0.09, 0.3, 0.09).translate(0, top + 0.12, 0));
      list.push(new THREE.BoxGeometry(0.25, 0.09, 0.09).translate(0, top + 0.15, 0));
    }
    if (k === 'q')
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const r = set === 'modern' ? 0.235 : 0.215;
        const y = set === 'modern' ? 1.1 : 1.18;
        list.push(new THREE.SphereGeometry(0.036, 12, 8).translate(Math.cos(a) * r, y, Math.sin(a) * r)); // prettier-ignore
      }
    if (k === 'r') {
      const n = 6;
      const arc = (Math.PI * 2) / n;
      for (let i = 0; i < n; i++) {
        // A block of the battlement: a slice of a ring.
        const s = new THREE.Shape();
        s.absarc(0, 0, 0.265, i * arc, i * arc + arc * 0.62, false);
        s.absarc(0, 0, 0.17, i * arc + arc * 0.62, i * arc, true);
        const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false, curveSegments: 6 });
        list.push(g.rotateX(-Math.PI / 2).translate(0, top - 0.005, 0));
      }
    } // prettier-ignore
    if (k === 'n') {
      const s = new THREE.Shape();
      for (const c of HORSE[set])
        if (c[0] === 'Q') s.quadraticCurveTo(c[1], c[2], c[3], c[4]);
        else if (c[0] === 'M') s.moveTo(c[1], c[2]);
        else s.lineTo(c[1], c[2]);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.06, bevelSegments: 5, curveSegments: 10 }); // prettier-ignore
      g.translate(0, 0, -0.07);
      // Thin at the muzzle, full at the neck.
      const p = g.attributes.position!;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const fat = 1.45 - Math.max(0, y - 0.3) * 0.75 + Math.min(0, p.getX(i)) * 0.7;
        p.setZ(i, p.getZ(i) * Math.max(0.55, fat));
      }
      g.computeVertexNormals();
      // Facing away from its own player.
      list.push(g.rotateY(-Math.PI / 2));
      for (const x of [-1, 1])
        list.push(new THREE.ConeGeometry(0.035, 0.12, 8).translate(0.045 * x, 1.02, 0.0));
    }
    out[k] = list;
  }
  return out;
}

/** The board's top: frame, squares and letters, drawn once. */
function paintBoard(g: CanvasRenderingContext2D, t: ChessTheme) {
  const N = 2048;
  const u = N / (8 + EDGE * 2);
  let q = 7;
  const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
  g.fillStyle = t.frame;
  g.fillRect(0, 0, N, N);
  const wood = (x: number, y: number, w: number, h: number, dark: boolean, down: boolean) => {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    for (let i = 0; i < 26; i++) {
      const p = r();
      g.strokeStyle = dark ? `rgba(30,10,0,${0.05 + r() * 0.12})` : `rgba(120,70,20,${0.05 + r() * 0.13})`;
      g.lineWidth = 1 + r() * 5;
      g.beginPath();
      const bend = (r() - 0.5) * 30;
      if (down) {
        g.moveTo(x + p * w, y);
        g.quadraticCurveTo(x + p * w + bend, y + h / 2, x + p * w + bend * 0.3, y + h);
      } else {
        g.moveTo(x, y + p * h);
        g.quadraticCurveTo(x + w / 2, y + p * h + bend, x + w, y + p * h + bend * 0.3);
      }
      g.stroke();
    }
    g.restore();
  }; // prettier-ignore
  const veins = (x: number, y: number, dark: boolean) => {
    g.save();
    g.beginPath();
    g.rect(x, y, u, u);
    g.clip();
    for (let i = 0; i < 5; i++) {
      g.strokeStyle = dark ? `rgba(255,255,255,${0.05 + r() * 0.16})` : `rgba(80,90,105,${0.04 + r() * 0.13})`; // prettier-ignore
      g.lineWidth = 0.8 + r() * 4;
      g.beginPath();
      let a = x + r() * u;
      let b = y;
      g.moveTo(a, b);
      while (b < y + u) {
        a += (r() - 0.45) * u * 0.4;
        b += r() * u * 0.3;
        g.lineTo(a, b);
      }
      g.stroke();
    }
    g.restore();
  };
  if (t.stuff === 'wood') {
    wood(0, 0, N, EDGE * u, true, false);
    wood(0, N - EDGE * u, N, EDGE * u, true, false);
    wood(0, 0, EDGE * u, N, true, true);
    wood(N - EDGE * u, 0, EDGE * u, N, true, true);
  }
  for (let i = 0; i < 64; i++) {
    const dark = ((i >> 3) + (i & 7)) % 2 === 1;
    const x = (EDGE + (i & 7)) * u;
    const y = (EDGE + (i >> 3)) * u;
    g.fillStyle = dark ? t.dark : t.light;
    g.fillRect(x, y, u + 1, u + 1);
    if (t.stuff === 'wood') {
      g.fillStyle = `rgba(${dark ? '40,15,0' : '150,90,30'},${r() * 0.12})`;
      g.fillRect(x, y, u, u);
      wood(x, y, u, u, dark, i % 3 === 0);
    } else if (t.stuff === 'marble') veins(x, y, dark);
    else if (t.stuff === 'glow') {
      g.strokeStyle = 'rgba(139,233,253,.35)';
      g.lineWidth = 3;
      g.strokeRect(x + 2, y + 2, u - 4, u - 4);
    }
  }
  g.strokeStyle = t.ink;
  g.globalAlpha = 0.7;
  g.lineWidth = 5;
  g.strokeRect(EDGE * u - 8, EDGE * u - 8, 8 * u + 16, 8 * u + 16);
  g.globalAlpha = 1;
  g.fillStyle = t.ink;
  g.font = `800 ${u * 0.27}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let k = 0; k < 8; k++)
    for (const flip of [false, true]) {
      // Each player reads the letters the right way up.
      const put = (text: string, x: number, y: number) => {
        g.save();
        g.translate(x, y);
        if (flip) g.rotate(Math.PI);
        g.fillText(text, 0, 0);
        g.restore();
      };
      const a = (EDGE + k + 0.5) * u;
      const near = N - (EDGE / 2) * u + 4;
      const far = (EDGE / 2) * u - 4;
      put('abcdefgh'[k]!, a, flip ? far : near);
      put(String(8 - k), flip ? near : far, a);
    }
}
