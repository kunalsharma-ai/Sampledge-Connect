import { MOUNTAIN_PLACES, mountainPlace, type MountainMaking } from '@sampledge/contracts';
import { THREE, createStage } from '@sampledge/game-boards/three';
import { fit, gestures, layerCanvas } from '../map-engine';
import { createInset, type Inset } from '../view-inset';
import { HEIGHTS, createClimb, metresOf, stepOf, type Climb } from './climb';
import { createForge, type Forge } from './forge';
import { createSky, dropPuff, setHour, uniforms } from './light';
import { KM10, lineX, loadLine, type Line } from './line';
import { loadRelief, type Relief } from './relief';

/** The four pictures of Mountain Explorer (docs/mountain-explorer.md → The engine) on one stage. */
export type MountainView = 'line' | 'peak' | 'climb' | 'make';
export interface MountainInput {
  host: HTMLElement;
  quality: 'auto' | 'low' | 'high';
  /** Without flights and turning. */
  still: boolean;
  onPick: (place: string) => void;
  /** The climb went on by hand; metres. */
  onHeight: (m: number) => void;
  onRelief: (r: { km: number; low: number; top: number }) => void;
  onLoading: (busy: boolean) => void;
  /** The pictures of a place could not be fetched. */
  onFail: () => void;
  onLost: () => void;
}
export interface MountainEngine {
  view(v: MountainView, id?: string): void;
  /** Hour of the day, 6 to 18. */
  hour(h: number): void;
  climb(m: number, move: boolean): void;
  make(kind: MountainMaking['id'], t: number): void;
  look(o: { names: boolean; spin: boolean; clouds: boolean; rise: number }): void;
  zoom(f: number): void;
  turn(dx: number, dy: number): void;
  reset(): void;
  inset(i: Inset): void;
  dispose(): void;
}
const FOV = 38;
const TAN = Math.tan((FOV / 2) * (Math.PI / 180));
const FONT = '600 13px -apple-system, "Segoe UI", Roboto, sans-serif';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const metres = (m: number) => `${Math.round(m).toLocaleString('en')} m`;

export function createMountains(input: MountainInput): MountainEngine {
  const { host, still } = input;
  let gone = false;
  const stage = createStage(host, {
    background: '#9cc4e6', fov: FOV, want: input.quality,
    frame: (dt) => frame(dt), after: () => names(), onLost: input.onLost,
  }); // prettier-ignore
  const { scene, camera, renderer } = stage;
  renderer.toneMapping = THREE.NoToneMapping;
  camera.near = 0.02;
  stage.canvas.style.position = 'absolute';
  stage.canvas.style.inset = '0';
  stage.canvas.setAttribute('aria-hidden', 'true');
  const light = stage.quality() === 'low';
  const sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const over = layerCanvas(host);
  over.style.touchAction = 'none';
  over.style.cursor = 'grab';
  over.setAttribute('aria-hidden', 'true');
  const inset = createInset(host);

  const l = uniforms();
  const sky = createSky(l);
  scene.add(sky);
  let view: MountainView = 'line';
  let line: Line | null = null;
  let relief: Relief | null = null;
  let reliefId = '';
  let wanted = '';
  let climb: Climb | null = null;
  let forge: Forge | null = null;
  let shown = { names: true, spin: !still, clouds: true, rise: 1 };
  let hour = 9;
  let time = 0;
  let touched = -9;
  let veil = 1;
  let after: (() => void) | null = null;
  let push = { x: 0, y: 0 };
  const along = { x: lineX(0) + 1.4, goal: lineX(0) + 1.4, dist: 0, pitch: 0.17 };
  const table = { yaw: 0.5, pitch: 0.27, dist: 0 };
  let step = 0;
  let goal = 0;
  let near = 1;
  let point: { at: THREE.Vector3; text: string } | null = null;

  const away = (half: number) => {
    const [w, h] = inset.free();
    const H = Math.max(1, host.clientHeight);
    return half / TAN / Math.min(1, Math.min(w, h * 1.1) / H);
  };
  const homeTable = () => away(view === 'make' ? 1.3 : 0.84);
  const homeLine = () => away(camera.aspect > 1.25 ? 1.5 : 1.15);
  const middle = new THREE.Vector3();
  const put = () => {
    // On a wide screen the card stands on the left, so the picture moves over.
    const aside = camera.aspect > 1.25 ? -0.2 : 0;
    if (view === 'line') {
      const d = along.dist || homeLine();
      camera.position.set(along.x + aside * 2, 0.3 + Math.sin(along.pitch) * d, Math.cos(along.pitch) * d); // prettier-ignore
      camera.lookAt(along.x + aside * 2, 0.5, 0);
    } else if (view === 'climb') {
      climb!.camera(step, near * clamp(1.05 / camera.aspect, 1, 1.55), camera, still ? 0 : time);
      if (aside) camera.translateX(-0.16 * camera.position.distanceTo(middle.set(0, camera.position.y, 0)) * 0.1); // prettier-ignore
    } else {
      const d = table.dist || homeTable();
      const y = view === 'peak' ? (relief?.tall ?? 0) * shown.rise * 0.5 : 0.12;
      const [s, c] = [Math.sin(table.yaw), Math.cos(table.yaw)];
      const flat = Math.cos(table.pitch) * d;
      middle.set(c * aside, y, -s * aside);
      camera.position.set(s * flat, Math.sin(table.pitch) * d, c * flat).add(middle);
      if (view === 'peak' && relief) {
        const p = camera.position;
        if (Math.abs(p.x) < 1 && Math.abs(p.z) < 1)
          p.y = Math.max(p.y, (relief.under(p) - relief.low) * (2 / relief.km / 1000) * shown.rise + 0.04); // prettier-ignore
      }
      camera.lookAt(middle);
    }
    camera.far = 120;
    sky.position.copy(camera.position);
    inset.apply(camera);
  };
  const sun = () => {
    const south = view === 'peak' && (mountainPlace(reliefId)?.at[0] ?? 1) < 0;
    setHour(l, view === 'peak' ? hour : view === 'make' ? 10 : 9.2, south);
  };
  const show = () => {
    for (const g of [line?.group, relief?.group, climb?.group, forge?.group]) if (g) scene.remove(g);
    if (view === 'line' && line) scene.add(line.group);
    if (view === 'peak' && relief) {
      relief.rise(shown.rise);
      relief.clouds(shown.clouds);
      scene.add(relief.group);
    }
    if (view === 'climb') scene.add((climb ??= createClimb(l, light)).group);
    if (view === 'make') scene.add((forge ??= createForge(l, light)).group);
    point = null;
    sun();
  };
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
  input.onLoading(true);
  loadLine(l, sharp).then(
    (x) => {
      if (gone) return drop(x.group);
      line = x;
      input.onLoading(false);
      if (view === 'line') show();
    },
    () => {
      if (gone) return;
      input.onLoading(false);
      input.onFail();
    },
  );
  show();

  const frame = (dt: number) => {
    if (gone) return;
    if (!still) time += dt;
    l.seconds.value = time;
    inset.tick(dt, still);
    if (after) {
      veil = Math.min(1, veil + dt * 4.5);
      if (veil === 1) {
        after();
        after = null;
      }
    } else veil = Math.max(0, veil - dt * 2.4);
    const slow = Math.exp(-dt * 3);
    if (view === 'line') {
      if (push.x) along.goal = clampLine(along.goal + push.x * dt);
      // By itself it walks slowly from the highest to the lowest and back.
      if (shown.spin && time - touched > 5) along.goal = clampLine(lineX((1 - Math.cos((time - touched - 5) * 0.05)) * 5.5) * 0.8 + 0.8 * lineX(0) * 0.2); // prettier-ignore
      along.x = still ? along.goal : along.x + (along.goal - along.x) * Math.min(1, dt * 4);
    } else if (view === 'climb') {
      const was = step;
      step = still ? goal : step + clamp((goal - step) * Math.min(1, dt * 2.6), -dt * 1.5, dt * 1.5);
      if (Math.abs(goal - step) < 0.003) step = goal;
      if (Math.abs(step - was) > 1e-4) input.onHeight(metresOf(step));
    } else {
      table.yaw += push.x * dt * 0.02;
      if (shown.spin && time - touched > 3) table.yaw += dt * (view === 'make' ? 0 : 0.06);
    }
    push = { x: Math.abs(push.x) < 0.01 ? 0 : push.x * slow, y: 0 };
    put();
    if (view === 'peak') relief?.tick(time);
    if (view === 'climb') climb!.tick(metresOf(step) / 1000, time, camera);
    if (view === 'make') forge!.tick(time);
  };
  const clampLine = (x: number) => clamp(x, lineX(0) - 0.2, lineX(MOUNTAIN_PLACES.length - 1) + 0.2);

  // ─── names and the veil ───────────────────────────────────────────────────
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
    const boxes: number[][] = [];
    /** A flag on a stick over its place. */
    const flag = (x: number, y: number, text: string, hex: string, id?: string, strong = false, stick = 26) => { // prettier-ignore
      if (!free(x, y) || (!shown.names && !strong)) return;
      const wide = g.measureText(text).width + 14;
      const left = clamp(x - wide / 2, cover.left + 4, w - cover.right - wide - 4);
      const top = y - stick - 22;
      const box = [left, top, wide, 22];
      if (boxes.some((b) => box[0]! < b[0]! + b[2]! && b[0]! < box[0]! + box[2]! && box[1]! < b[1]! + b[3]! && b[1]! < box[1]! + box[3]!)) return; // prettier-ignore
      boxes.push(box);
      if (id) spots.push({ id, x: left + wide / 2, y: top + 11 });
      g.strokeStyle = 'rgba(255,255,255,.9)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y - stick);
      g.stroke();
      g.beginPath();
      g.arc(x, y, 3.5, 0, 7);
      g.fillStyle = hex;
      g.fill();
      g.stroke();
      g.beginPath();
      g.roundRect(left, top, wide, 22, 8);
      g.fillStyle = 'rgba(5,12,34,.82)';
      g.fill();
      g.fillStyle = '#fff';
      g.fillText(text, left + 7, top + 11.5);
    };
    if (view === 'line' && line) {
      const by = MOUNTAIN_PLACES.map((p, i) => ({ p, i, s: onScreen(line!.tops[i]!, w, h) }));
      // The nearest to the middle speak first.
      by.sort((a, b) => Math.abs((a.s?.x ?? 1e5) - w / 2) - Math.abs((b.s?.x ?? 1e5) - w / 2));
      for (const { p, s } of by) if (s) flag(s.x, s.y, `${p.name}  ${p.id === 'grand-canyon' ? '' : metres(p.height)}`.trim(), p.colour, p.id); // prettier-ignore
      g.fillStyle = 'rgba(12,30,62,.78)';
      const right = w - cover.right - 58;
      g.strokeStyle = 'rgba(255,255,255,.75)';
      g.lineWidth = 3;
      for (const m of [2000, 4000, 6000, 8000]) {
        const s = onScreen(v.set(camera.position.x, m / KM10, -1.05).clone(), w, h);
        if (!s || !free(right, s.y)) continue;
        g.strokeText(metres(m), right, s.y - 8);
        g.fillText(metres(m), right, s.y - 8);
      }
    }
    if (view === 'peak' && relief) {
      const p = mountainPlace(reliefId)!;
      p.marks.forEach((k, i) => {
        const m = relief!.spot(...k.at);
        const s = m && onScreen(m.at, w, h);
        if (s) flag(s.x, s.y, k.m ? `${k.name}  ${metres(k.m)}` : k.name, p.colour, undefined, !i, i ? 16 : 30); // prettier-ignore
      });
      const n = onScreen(new THREE.Vector3(0, 0, -1.1), w, h);
      if (n && free(n.x, n.y)) {
        g.fillStyle = 'rgba(12,30,62,.85)';
        g.strokeStyle = 'rgba(255,255,255,.75)';
        g.lineWidth = 3;
        g.strokeText('North', n.x - 18, n.y);
        g.fillText('North', n.x - 18, n.y);
      }
    }
    if (point && (view === 'peak' || view === 'line')) {
      const s = onScreen(point.at, w, h);
      if (s) flag(s.x, s.y, point.text, '#ffffff', undefined, true, 14);
    }
    if (veil > 0) {
      g.fillStyle = `rgba(8,20,44,${veil})`;
      g.fillRect(0, 0, w, h);
    }
  };

  // ─── hands ────────────────────────────────────────────────────────────────
  const ray = new THREE.Raycaster();
  const hit = (x: number, y: number) => spots.find((s) => Math.abs(s.x - x) < 60 && Math.abs(s.y - y) < 14); // prettier-ignore
  const tap = (x: number, y: number) => {
    const s = hit(x, y);
    if (s) return input.onPick(s.id);
    point = null;
    if (view !== 'line' && view !== 'peak') return;
    ray.setFromCamera(new THREE.Vector2((x / host.clientWidth) * 2 - 1, 1 - (y / host.clientHeight) * 2), camera); // prettier-ignore
    if (view === 'line' && line) {
      const f = ray.intersectObjects(line.group.children, true).find((o) => Math.abs(o.point.y) > 0.001 && o.object.type === 'Mesh'); // prettier-ignore
      const i = f ? Math.round(f.point.x / (lineX(1) - lineX(0)) + (MOUNTAIN_PLACES.length - 1) / 2) : -1;
      const p = MOUNTAIN_PLACES[i];
      if (p) input.onPick(p.id);
      return;
    }
    if (!relief) return;
    // The dots stand at their true height; the picture may be drawn higher.
    ray.ray.origin.y /= shown.rise;
    ray.ray.direction.y /= shown.rise;
    ray.ray.direction.normalize();
    const f = ray.intersectObject(relief.mesh)[0];
    if (!f) return;
    const m = relief.under(f.point);
    f.point.y *= shown.rise;
    point = { at: f.point, text: `About ${metres(Math.round(m / 10) * 10)}` };
  };
  const zoom = (f: number) => {
    touched = time;
    if (view === 'line') along.dist = clamp((along.dist || homeLine()) / f, homeLine() * 0.45, homeLine() * 2.6); // prettier-ignore
    else if (view === 'climb') near = clamp(near / f, 0.6, 1.8);
    else table.dist = clamp((table.dist || homeTable()) / f, homeTable() * 0.26, homeTable() * 1.6);
  };
  const drag = (dx: number, dy: number) => {
    touched = time;
    if (view === 'line') {
      const d = along.dist || homeLine();
      along.goal = clampLine(along.goal - (dx * d * TAN * 2) / Math.max(1, host.clientHeight));
      along.pitch = clamp(along.pitch + dy * 0.003, 0.06, 0.8);
    } else if (view === 'climb') goal = clamp(goal + dy * 0.0042, 0, HEIGHTS.length - 1);
    else {
      table.yaw -= dx * 0.006;
      table.pitch = clamp(table.pitch + dy * 0.005, 0.06, 1.45);
    }
  };
  const off = gestures(over, {
    down: () => {
      push = { x: 0, y: 0 };
      over.style.cursor = 'grabbing';
    },
    drag,
    throw: (x) => {
      if (still) return;
      push = { x: view === 'line' ? clamp(-x * 0.004, -6, 6) : -x * 0.2, y: 0 };
    },
    zoom: (f) => (view === 'climb' ? climbBy(f) : zoom(f)),
    tap,
    hover: (x, y) => (over.style.cursor = hit(x, y) ? 'pointer' : 'grab'),
    leave: () => (over.style.cursor = 'grab'),
  }, { wheel: true }); // prettier-ignore
  const climbBy = (f: number) => (goal = clamp(goal + Math.log(f) * 1.6, 0, HEIGHTS.length - 1));
  const letGo = () => (over.style.cursor = 'grab');
  over.addEventListener('pointerup', letGo);
  const drop = (o: THREE.Object3D) =>
    o.traverse((x) => {
      const m = x as THREE.Mesh;
      m.geometry?.dispose();
      for (const k of [m.material].flat()) {
        const u = (k as THREE.ShaderMaterial | undefined)?.uniforms;
        for (const name of ['photo', 'high']) if (u?.[name]?.value?.isTexture) u[name]!.value.dispose(); // prettier-ignore
        k?.dispose();
      }
    });
  const home = () => {
    Object.assign(table, view === 'make' ? { yaw: 0.42, pitch: 0.4, dist: 0 } : { yaw: 0.5, pitch: 0.27, dist: 0 }); // prettier-ignore
    Object.assign(along, { goal: lineX(0) + 1.4, dist: 0, pitch: 0.17 });
    near = 1;
  };

  return {
    view(next, id) {
      wanted = next === 'peak' ? (id ?? '') : '';
      if (next === 'peak') {
        const p = mountainPlace(wanted);
        if (!p || (view === 'peak' && reliefId === p.id && !after)) return;
        input.onLoading(true);
        loadRelief(p, l, light, sharp).then(
          (r) => {
            if (gone || wanted !== p.id) return drop(r.group);
            input.onLoading(false);
            change(() => {
              if (relief) {
                scene.remove(relief.group);
                drop(relief.group);
              }
              relief = r;
              reliefId = p.id;
              view = 'peak';
              home();
              input.onRelief({ km: r.km, low: r.low, top: r.top });
            });
          },
          () => {
            if (gone || wanted !== p.id) return;
            input.onLoading(false);
            input.onFail();
          },
        );
        return;
      }
      if (next === view && !after) return;
      change(() => {
        view = next;
        home();
      });
    },
    hour(h) {
      hour = h;
      sun();
    },
    climb(m, move) {
      goal = stepOf(clamp(m, 0, HEIGHTS[HEIGHTS.length - 1]!));
      if (!move || still) step = goal;
      // A long way is not walked: it starts just before the stop.
      else if (Math.abs(goal - step) > 2.2) step = goal - Math.sign(goal - step) * 1.2;
      input.onHeight(metresOf(step));
    },
    make: (kind, t) => (forge ??= createForge(l, light)).set(kind, t),
    look(o) {
      shown = { ...o, spin: o.spin && !still };
      relief?.rise(o.rise);
      relief?.clouds(o.clouds);
      point = null;
    },
    zoom: (f) => (view === 'climb' ? climbBy(f) : zoom(f)),
    turn: (dx, dy) => (view === 'climb' ? climbBy(dy ? 1 + dy * 2 : 1 + dx) : drag(-dx * 90, dy * 90)),
    reset() {
      home();
      goal = 0;
      point = null;
      touched = time;
    },
    inset: (i) => void inset.set(i),
    dispose() {
      gone = true;
      off();
      over.removeEventListener('pointerup', letGo);
      over.remove();
      scene.remove(sky);
      for (const g of [sky, line?.group, relief?.group, climb?.group, forge?.group]) if (g) drop(g);
      dropPuff();
      stage.dispose();
    },
  };
} // prettier-ignore
