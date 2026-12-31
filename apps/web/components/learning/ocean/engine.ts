import { OCEAN_PLACES, oceanPlace } from '@sampledge/contracts';
import { THREE, createStage } from '@sampledge/game-boards/three';
import { ease, fit, gestures, layerCanvas, wrap } from '../map-engine';
import { createInset, type Inset } from '../view-inset';
import { loadBlock, type Block } from './block';
import { STOPS, createDive, metresOf, stepOf, type Dive } from './dive';
import { createGlobe, onBall } from './globe';
import { dropShared, seconds } from './shapes';

/** The three pictures of Ocean Explorer (docs/ocean-explorer.md → The engine) on one stage. */
export type OceanView = 'globe' | 'place' | 'dive';
export interface OceanPoint {
  lat: number;
  lon: number;
  /** Metres under the sea; 0 on land. */
  depth: number;
}
export interface OceanInput {
  host: HTMLElement;
  quality: 'auto' | 'low' | 'high';
  /** Without flights and turning. */
  still: boolean;
  onPick: (place: string) => void;
  /** Somebody touched the sea floor. */
  onPoint: (p: OceanPoint | null) => void;
  /** The dive went on by hand; metres. */
  onDepth: (m: number) => void;
  onBlock: (b: { times: number; km: number; low: number }) => void;
  onLoading: (done: number, all: number) => void;
  onLost: () => void;
}
export interface OceanEngine {
  view(v: OceanView, id?: string): void;
  /** Metres of water let out. */
  level(m: number): void;
  dive(m: number, fly: boolean): void;
  zoom(f: number): void;
  turn(dx: number, dy: number): void;
  reset(): void;
  names(on: boolean): void;
  spin(on: boolean): void;
  inset(i: Inset): void;
  dispose(): void;
}
const FOV = 40;
const TAN = Math.tan((FOV / 2) * (Math.PI / 180));
const FONT = '600 13px -apple-system, "Segoe UI", Roboto, sans-serif';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function createOcean(input: OceanInput): OceanEngine {
  const { host, still } = input;
  let gone = false;
  const stage = createStage(host, {
    background: '#030a1c', fov: FOV, want: input.quality,
    frame: (dt) => frame(dt), after: () => names(), onLost: input.onLost,
  }); // prettier-ignore
  const { scene, camera, renderer } = stage;
  renderer.toneMapping = THREE.NoToneMapping;
  camera.near = 0.02;
  stage.canvas.style.position = 'absolute';
  stage.canvas.style.inset = '0';
  stage.canvas.setAttribute('aria-hidden', 'true');
  const light = stage.quality() === 'low';
  const over = layerCanvas(host);
  over.style.touchAction = 'none';
  over.style.cursor = 'grab';
  over.setAttribute('aria-hidden', 'true');
  const inset = createInset(host);

  let done = 0;
  const all = 3;
  const globe = createGlobe(light, Math.min(8, renderer.capabilities.getMaxAnisotropy()), () => !gone && input.onLoading(++done, all)); // prettier-ignore
  input.onLoading(0, all);
  const space = new THREE.Group();
  const dots = new Float32Array(1500 * 3);
  for (let i = 0; i < 1500; i++) {
    const v = onBall((Math.asin(((i + 0.5) / 1500) * 2 - 1) * 180) / Math.PI, i * 137.508, 40);
    dots.set(
      [v.x + Math.sin(i * 9.1) * 3, v.y + Math.sin(i * 5.3) * 3, v.z + Math.cos(i * 7.7) * 3],
      i * 3,
    );
  }
  const far = new THREE.BufferGeometry();
  far.setAttribute('position', new THREE.BufferAttribute(dots, 3));
  space.add(globe.group, new THREE.Points(far, new THREE.PointsMaterial({ color: '#9db8e8', size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.55 }))); // prettier-ignore
  const night = new THREE.Color('#030a1c');

  let view: OceanView = 'globe';
  let block: Block | null = null;
  let blockId = '';
  let wanted = '';
  let dive: Dive | null = null;
  let showNames = true;
  let spin = !still;
  let touched = 0;
  let level = 0;
  let levelNow = 0;
  let time = 0;
  /** Darkens the picture while one view gives way to another. */
  let veil = 1;
  let after: (() => void) | null = null;

  const ball = { lat: 12, lon: 150, dist: 0 };
  const table = { yaw: 0.55, pitch: 0.62, dist: 0 };
  let push = { x: 0, y: 0 };
  let flight: { from: typeof ball; to: typeof ball; t: number; s: number } | null = null;
  let step = 0;
  let goal = 0;
  let point: { at: THREE.Vector3; text: string } | null = null;

  /** How far off something of this half size fills the free part of the picture. */
  const away = (half: number) => {
    const [w, h] = inset.free();
    const H = Math.max(1, host.clientHeight);
    return half / TAN / Math.min(1, Math.min(w, h * 1.02) / H);
  };
  const homeBall = () => away(1.16);
  const homeTable = () => away(1.28);
  const put = () => {
    if (view === 'globe') {
      onBall(ball.lat, ball.lon, ball.dist || homeBall(), camera.position);
      camera.lookAt(0, 0, 0);
    } else if (view === 'place') {
      const d = table.dist || homeTable();
      camera.position.set(Math.sin(table.yaw) * Math.cos(table.pitch) * d, Math.sin(table.pitch) * d, Math.cos(table.yaw) * Math.cos(table.pitch) * d); // prettier-ignore
      // Beside the card on a wide screen, as in the dive.
      const s = camera.aspect > 1.25 ? -0.2 : 0;
      const [x, z] = [Math.cos(table.yaw) * s, -Math.sin(table.yaw) * s];
      camera.position.x += x;
      camera.position.z += z;
      camera.lookAt(x, 0, z);
    } else {
      const y = dive!.y(step);
      const wide = clamp(1.15 / camera.aspect, 1, 1.25);
      // On a wide screen the card stands on the left: what swims there moves over.
      const x = camera.aspect > 1.25 ? -0.95 : 0;
      camera.position.set(x + Math.sin(time * 0.11) * (still ? 0 : 0.35), y + 0.25 + Math.sin(time * 0.27) * (still ? 0 : 0.12), away(3.1) * 0.86 * wide); // prettier-ignore
      camera.lookAt(x, y, 0);
    }
    camera.far = view === 'dive' ? 120 : 100;
    inset.apply(camera);
  };
  const show = () => {
    for (const g of [space, block?.group, dive?.group]) if (g) scene.remove(g);
    if (view === 'globe') scene.add(space);
    if (view === 'place' && block) scene.add(block.group);
    if (view === 'dive') {
      dive ??= createDive(light);
      scene.add(dive.group);
    } else {
      scene.background = night;
      scene.fog = null;
    }
    // The animals are lit by lamps and want the film look; the maps bring their own colours.
    renderer.toneMapping = view === 'dive' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    point = null;
  };
  show();
  const change = (go: () => void) => {
    if (still) {
      go();
      show();
      return;
    }
    after = () => {
      go();
      show();
    };
  };

  const frame = (dt: number) => {
    if (gone) return;
    if (!still) time += dt;
    seconds.value = time;
    inset.tick(dt, still);
    if (after) {
      veil = Math.min(1, veil + dt * 4.5);
      if (veil === 1) {
        after();
        after = null;
      }
    } else veil = Math.max(0, veil - dt * 2.4);
    levelNow = still || Math.abs(level - levelNow) < 2 ? level : levelNow + (level - levelNow) * Math.min(1, dt * 3.2); // prettier-ignore
    if (view === 'globe') {
      if (flight) {
        flight.t = Math.min(1, flight.t + dt / flight.s);
        const k = ease(flight.t);
        const { from: a, to: b } = flight;
        ball.lat = a.lat + (b.lat - a.lat) * k;
        ball.lon = a.lon + wrap(b.lon - a.lon) * k;
        ball.dist = a.dist + (b.dist - a.dist) * k + Math.sin(k * Math.PI) * 0.35;
        if (flight.t === 1) flight = null;
      } else {
        ball.lon = wrap(ball.lon + push.x * dt);
        ball.lat = clamp(ball.lat + push.y * dt, -84, 84);
        const slow = Math.exp(-dt * 3.2);
        push = { x: push.x * slow, y: push.y * slow };
        if (spin && time - touched > 3) ball.lon = wrap(ball.lon + dt * 2.2);
      }
      globe.level(levelNow);
      globe.tick(time);
    } else if (view === 'place') {
      table.yaw += push.x * dt * 0.02;
      push = { x: push.x * Math.exp(-dt * 3), y: 0 };
      if (spin && time - touched > 3) table.yaw += dt * 0.07;
      block?.level(levelNow);
      block?.tick(time);
    } else {
      const go = still ? 1 : Math.min(1, dt * 2.4);
      const was = step;
      step += clamp(goal - step, -dt * 3.2, dt * 3.2) * (still ? 1 / Math.max(dt * 3.2, 1e-3) : 1) * (Math.abs(goal - step) < 0.4 ? Math.min(1, go * 2.2) : 1); // prettier-ignore
      if (still || Math.abs(goal - step) < 0.004) step = goal;
      if (Math.abs(step - was) > 1e-4) input.onDepth(metresOf(step));
    }
    put();
    if (view === 'dive') dive!.tick(step, time, dt, camera);
  };

  // ─── names, pins and the veil ─────────────────────────────────────────────
  const v = new THREE.Vector3();
  let spots: { id: string; x: number; y: number }[] = [];
  const onScreen = (p: THREE.Vector3, w: number, h: number) => {
    v.copy(p).project(camera);
    return v.z < 1 ? { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h } : null;
  };
  const names = () => {
    const { w, h, ratio } = fit(over, host);
    const g = over.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    g.font = FONT;
    g.textBaseline = 'middle';
    spots = [];
    const cover = inset.covered();
    const free = (x: number, y: number) => x > cover.left - 6 && x < w - cover.right + 6 && y > cover.top - 4 && y < h - cover.bottom + 4; // prettier-ignore
    const boxes: [number, number, number, number][] = [];
    const pin = (x: number, y: number, text: string, hex: string, id?: string, strong = false) => {
      if (!free(x, y)) return;
      const r = 5 + (still ? 0 : Math.sin(time * 2.4 + x) * 0.7);
      g.beginPath();
      g.arc(x, y, r + 4, 0, 7);
      g.fillStyle = `${hex}44`;
      g.fill();
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fillStyle = hex;
      g.strokeStyle = '#fff';
      g.lineWidth = 1.5;
      g.fill();
      g.stroke();
      if (id) spots.push({ id, x, y });
      if (!showNames && !strong) return;
      const wide = g.measureText(text).width;
      const left = x + 13 + wide > w - cover.right ? x - 13 - wide : x + 13;
      const box: [number, number, number, number] = [left - 6, y - 11, wide + 12, 22];
      if (!strong && boxes.some((b) => box[0] < b[0] + b[2] && b[0] < box[0] + box[2] && box[1] < b[1] + b[3] && b[1] < box[1] + box[3])) return; // prettier-ignore
      boxes.push(box);
      g.beginPath();
      g.roundRect(...box, 8);
      g.fillStyle = 'rgba(5,12,34,.78)';
      g.fill();
      g.fillStyle = '#fff';
      g.fillText(text, left, y + 0.5);
    };
    if (view === 'globe') {
      const eye = camera.position;
      for (const p of OCEAN_PLACES) {
        const at = onBall(p.mark?.at[0] ?? p.at[0], p.mark?.at[1] ?? p.at[1], 1);
        if (at.dot(eye) < 1.12) continue;
        const s = onScreen(at, w, h);
        if (s) pin(s.x, s.y, p.name, p.colour, p.id);
      }
    }
    if (view === 'place' && block) {
      const p = oceanPlace(blockId);
      const m = p?.mark && block.spot(...p.mark.at);
      const s = m && onScreen(m.at, w, h);
      if (s) pin(s.x, s.y, p!.mark!.name, p!.colour, undefined, true);
      // Which way is north.
      const n = onScreen(new THREE.Vector3(0, -0.36, -1.12), w, h);
      if (n && free(n.x, n.y)) {
        g.fillStyle = '#cfe4ff';
        g.fillText('North', n.x - 18, n.y);
      }
    }
    if (point && view !== 'dive' && (view === 'place' || point.at.dot(camera.position) > 1)) {
      const s = onScreen(point.at, w, h);
      if (s) pin(s.x, s.y, point.text, '#ffffff', undefined, true);
    }
    if (veil > 0) {
      g.fillStyle = `rgba(3,10,28,${veil})`;
      g.fillRect(0, 0, w, h);
    }
  };

  // ─── hands ────────────────────────────────────────────────────────────────
  const ray = new THREE.Raycaster();
  const aim = (x: number, y: number) => ray.setFromCamera(new THREE.Vector2((x / host.clientWidth) * 2 - 1, 1 - (y / host.clientHeight) * 2), camera); // prettier-ignore
  const hit = (x: number, y: number) => spots.find((s) => Math.hypot(s.x - x, s.y - y) < 20);
  const far100 = (m: number) => `${(m < 200 ? Math.round(m / 10) * 10 : Math.round(m / 100) * 100).toLocaleString('en')} m`; // prettier-ignore
  const tap = (x: number, y: number) => {
    if (view === 'dive') return;
    const s = hit(x, y);
    if (s) return input.onPick(s.id);
    aim(x, y);
    if (view === 'globe') {
      const p = ray.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), 1), new THREE.Vector3()); // prettier-ignore
      if (!p) return clearPoint();
      const [lat, lon] = [(Math.asin(p.y) * 180) / Math.PI, (Math.atan2(p.x, p.z) * 180) / Math.PI];
      const depth = globe.depth(lat, lon);
      if (depth === null) return;
      point = { at: p, text: depth ? `About ${far100(depth)} deep` : 'Land' };
      return input.onPoint({ lat, lon, depth });
    }
    const f = block && ray.intersectObject(block.mesh)[0];
    if (!f) return clearPoint();
    const m = block!.under(f.point);
    point = { at: f.point, text: m < 0 ? `About ${far100(-m)} deep` : `About ${far100(m)} above the sea` }; // prettier-ignore
    input.onPoint(null);
  };
  const clearPoint = () => {
    point = null;
    input.onPoint(null);
  };
  const limits = () => (view === 'globe' ? [1.22, homeBall() * 1.7] : [1.25, homeTable() * 1.6]) as [number, number]; // prettier-ignore
  const zoom = (f: number) => {
    touched = time;
    if (view === 'dive') {
      goal = clamp(goal - Math.log(f) * 1.1, 0, STOPS.length - 1);
      return;
    }
    flight = null;
    const it = view === 'globe' ? ball : table;
    it.dist = clamp((it.dist || (view === 'globe' ? homeBall() : homeTable())) / f, ...limits());
  };
  const drag = (dx: number, dy: number) => {
    touched = time;
    if (view === 'globe') {
      flight = null;
      const k = (((ball.dist || homeBall()) - 1) * TAN * 2 * 57.3) / Math.max(1, host.clientHeight);
      ball.lon = wrap(ball.lon - (dx * k) / Math.max(0.3, Math.cos((ball.lat * Math.PI) / 180)));
      ball.lat = clamp(ball.lat + dy * k, -84, 84);
    } else if (view === 'place') {
      table.yaw -= dx * 0.006;
      table.pitch = clamp(table.pitch + dy * 0.005, 0.1, 1.45);
    } else goal = clamp(goal - dy * 0.0042, 0, STOPS.length - 1);
  };
  const off = gestures(over, {
    down: () => {
      push = { x: 0, y: 0 };
      over.style.cursor = 'grabbing';
    },
    drag,
    throw: (x, y) => {
      if (still) return;
      const k = ((ball.dist || homeBall()) - 1) * 0.05;
      push = view === 'place' ? { x: -x * 0.2, y: 0 } : { x: clamp(-x * k, -90, 90), y: clamp(y * k, -60, 60) }; // prettier-ignore
    },
    zoom: (f) => zoom(f),
    tap,
    hover: (x, y) => (over.style.cursor = hit(x, y) ? 'pointer' : 'grab'),
    leave: () => (over.style.cursor = 'grab'),
  }, { wheel: true }); // prettier-ignore
  const free = () => (over.style.cursor = 'grab');
  over.addEventListener('pointerup', free);

  const fly = (lat: number, lon: number, dist: number, s: number) => {
    if (still) return void Object.assign(ball, { lat, lon, dist });
    flight = { from: { ...ball, dist: ball.dist || homeBall() }, to: { lat, lon, dist: dist || homeBall() }, t: 0, s }; // prettier-ignore
  };
  const drop = (o: THREE.Object3D) =>
    o.traverse((x) => {
      const m = x as THREE.Mesh;
      m.geometry?.dispose();
      for (const k of [m.material].flat()) k?.dispose();
    });

  return {
    view(next, id) {
      wanted = next === 'place' ? (id ?? '') : '';
      if (next === 'place') {
        const p = oceanPlace(wanted);
        if (!p || (view === 'place' && blockId === p.id)) return;
        const open = (b: Block) => {
          if (gone || wanted !== p.id) return drop(b.group);
          change(() => {
            if (block) {
              scene.remove(block.group);
              drop(block.group);
            }
            block = b;
            blockId = p.id;
            view = 'place';
            Object.assign(table, { yaw: 0.55, pitch: 0.62, dist: 0 });
            input.onBlock({ times: b.times, km: b.km, low: b.low });
          });
        };
        const from = view === 'globe' && !still;
        if (from) fly(p.at[0], p.at[1], 1.55, 1.5);
        const t0 = performance.now();
        loadBlock(p, light).then(
          (b) => setTimeout(() => open(b), from ? Math.max(0, 1300 - (performance.now() - t0)) : 0),
          () => !gone && wanted === p.id && input.onPoint(null),
        );
        return;
      }
      if (next === view && !after) return;
      change(() => {
        view = next;
        if (next === 'globe') Object.assign(ball, { dist: 0 });
      });
    },
    level: (m) => (level = clamp(m, 0, 11_000)),
    dive(m, move) {
      goal = stepOf(clamp(m, 0, STOPS[STOPS.length - 1]!));
      // A long way is not swum: it starts just before the stop.
      if (!move || still) step = goal;
      else if (Math.abs(goal - step) > 2.5) step = goal - Math.sign(goal - step) * 1.4;
      input.onDepth(metresOf(step));
    },
    zoom,
    turn: (dx, dy) => drag(-dx * 90, dy * 90),
    reset() {
      if (view === 'globe') fly(12, 150, 0, 1.1);
      else if (view === 'place') Object.assign(table, { yaw: 0.55, pitch: 0.62, dist: 0 });
      else goal = 0;
      clearPoint();
    },
    names: (on) => (showNames = on),
    spin: (on) => (spin = on && !still),
    inset: (i) => void inset.set(i),
    dispose() {
      gone = true;
      off();
      over.removeEventListener('pointerup', free);
      over.remove();
      for (const g of [space, block?.group, dive?.group]) if (g) drop(g);
      dropShared();
      stage.dispose();
    },
  };
}
