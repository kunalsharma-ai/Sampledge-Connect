import { galaxyThing } from '@sampledge/contracts';
import { THREE, createStage } from '@sampledge/game-boards/three';
import { fit, gestures, layerCanvas } from '../map-engine';
import { createInset, type Inset } from '../view-inset';
import { createFigure } from './figure';
import { createHole } from './hole';
import { createLife, createSizes } from './lives';
import { createMeeting } from './meeting';
import { createPhoto } from './photo';
import { dropHalo, mix, sky, type Model } from './shade';

/** All pictures of Galaxy Explorer on one stage (docs/galaxy-explorer.md → The engine). */
export interface GalaxyInput {
  host: HTMLElement;
  quality: 'auto' | 'low' | 'high';
  /** Without flights and turning. */
  still: boolean;
  onLoading: (busy: boolean) => void;
  /** A picture could not be fetched. */
  onFail: () => void;
  onLost: () => void;
}
export interface GalaxyEngine {
  show(id: string): void;
  /** Where the slider stands, 0 to 1. */
  part(t: number): void;
  look(o: { names: boolean; spin: boolean }): void;
  zoom(f: number): void;
  turn(dx: number, dy: number): void;
  reset(): void;
  inset(i: Inset): void;
  dispose(): void;
}
const FOV = 38;
const RAD = Math.PI / 180;
const FONT = '600 13px -apple-system, "Segoe UI", Roboto, sans-serif';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

async function make(id: string, light: boolean): Promise<Model> {
  const t = galaxyThing(id)!;
  if (t.mode === 'holes') return createHole(id, light);
  if (t.stars) return createFigure(t);
  if (id === 'meeting') return createMeeting(light);
  if (id === 'sizes') return createSizes(light);
  if (t.mode === 'stars') return createLife(id === 'giant-life', light);
  return createPhoto(id, t.name, light);
}

export function createGalaxies(input: GalaxyInput): GalaxyEngine {
  const { host, still } = input;
  let gone = false;
  const stage = createStage(host, {
    background: '#02030a', fov: FOV, want: input.quality,
    frame: (dt) => frame(dt), after: () => names(), onLost: input.onLost,
  }); // prettier-ignore
  const { scene, camera, renderer } = stage;
  renderer.toneMapping = THREE.NoToneMapping;
  stage.canvas.style.position = 'absolute';
  stage.canvas.style.inset = '0';
  stage.canvas.setAttribute('aria-hidden', 'true');
  const light = stage.quality() === 'low';
  const over = layerCanvas(host);
  over.style.touchAction = 'none';
  over.style.cursor = 'grab';
  over.setAttribute('aria-hidden', 'true');
  const inset = createInset(host);
  const far = sky(light);
  scene.add(far.points);

  let model: Model | null = null;
  let id = '';
  let wanted = '';
  let next: Model | null = null;
  let nextId = '';
  let shown = { names: true, spin: !still };
  let part = 0;
  let time = 0;
  let touched = -9;
  let veil = 1;
  let push = 0;
  const hand = { yaw: 0, pitch: 0, near: 1 };
  /** Flies in from a little farther. */
  let come = 1;

  const drop = (m: Model) => {
    scene.remove(m.group);
    m.group.traverse((x) => {
      const k = x as THREE.Mesh;
      k.geometry?.dispose();
      for (const q of [k.material].flat()) q?.dispose();
    });
    m.dispose?.();
  };
  const at = new THREE.Vector3();
  const put = () => {
    if (!model) return;
    const aspect = Math.max(0.2, camera.aspect);
    const f = model.frame(part, aspect);
    const fov = f.fov ?? FOV;
    const [w, h] = inset.free();
    const H = Math.max(1, host.clientHeight);
    const fits = f.half / Math.tan((fov / 2) * RAD) / Math.min(1, Math.min(w, h * 1.1) / H);
    const d = (f.dist ?? fits) * hand.near * mix(1, 1.35, come * come);
    const yaw = hand.yaw + (f.yaw ?? 0);
    const flat = Math.cos(hand.pitch) * d;
    at.set(Math.sin(yaw) * flat, Math.sin(hand.pitch) * d, Math.cos(yaw) * flat);
    camera.position.copy(f.pivot).add(at);
    camera.up.set(0, 1, 0);
    camera.lookAt(f.pivot);
    // On a wide screen the card stands on the left, so the picture moves over.
    if (aspect > 1.25 && f.dist === undefined) camera.translateX(-0.16 * d * Math.tan((fov / 2) * RAD) * aspect);
    camera.fov = fov;
    camera.near = Math.max(1e-4, d * 0.004);
    camera.far = d * 60 + 50;
    far.points.position.copy(camera.position);
    far.points.scale.setScalar(camera.far * 0.5);
    const px = renderer.domElement.height / 2 / Math.tan((fov / 2) * RAD);
    far.u.px!.value = px;
    far.u.most!.value = 40;
    far.u.big!.value = camera.far * 0.5;
    model.group.traverse((x) => {
      const u = ((x as THREE.Points).material as THREE.ShaderMaterial | undefined)?.uniforms;
      if (u?.px) u.px.value = px;
    });
    inset.apply(camera);
    camera.updateMatrixWorld();
  }; // prettier-ignore

  const frame = (dt: number) => {
    if (gone) return;
    if (!still) time += dt;
    inset.tick(dt, still);
    if (next) {
      veil = still ? 1 : Math.min(1, veil + dt * 4.5);
      if (veil === 1) {
        if (model) drop(model);
        model = next;
        id = nextId;
        next = null;
        model.set?.(part);
        home();
        come = still ? 0 : 1;
        scene.add(model.group);
      }
    } else if (model) veil = Math.max(0, veil - dt * 2.2);
    come = Math.max(0, come - dt * 0.7);
    if (model) {
      hand.yaw += push * dt;
      push *= Math.exp(-dt * 3);
      if (shown.spin && model.turns && time - touched > 3) hand.yaw += dt * 0.045;
      if (model.side) hand.yaw = clamp(hand.yaw, -model.side, model.side);
      // A cloud with one side sways a little, so that its depth is seen.
      if (shown.spin && model.side && !galaxyThing(id)?.steps && time - touched > 3) hand.yaw += (Math.sin(time * 0.22) * 0.3 - hand.yaw) * Math.min(1, dt * 0.6);
    }
    put();
    far.u.time!.value = time;
    model?.tick(time, camera, renderer);
  }; // prettier-ignore
  const home = () => {
    Object.assign(hand, { yaw: model?.yaw ?? 0, pitch: model?.pitch ?? 0, near: 1 });
    push = 0;
  };

  // ─── names and the veil ───────────────────────────────────────────────────
  const v = new THREE.Vector3();
  const names = () => {
    const { w, h, ratio } = fit(over, host);
    const g = over.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    g.font = FONT;
    g.textBaseline = 'middle';
    const cover = inset.covered();
    const boxes: number[][] = [];
    const marks = model && veil < 1 ? model.marks() : [];
    for (const m of [...marks.filter((x) => x.strong), ...marks.filter((x) => !x.strong)]) {
      // One thing alone has its name in the bar at the top.
      if (!shown.names || (marks.length === 1 && m.strong)) continue;
      v.copy(m.at).project(camera);
      if (v.z > 1) continue;
      const [x, y] = [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
      if (x < cover.left - 6 || x > w - cover.right + 6 || y < cover.top - 4 || y > h - cover.bottom + 4) continue; // prettier-ignore
      const wide = g.measureText(m.text).width + 14;
      const left = clamp(x - wide / 2, cover.left + 4, Math.max(cover.left + 4, w - cover.right - wide - 4)); // prettier-ignore
      const top = y - 38;
      const hits = boxes.some((b) => left < b[0]! + b[1]! && b[0]! < left + wide && Math.abs(top - b[2]!) < 23); // prettier-ignore
      if (hits) continue;
      boxes.push([left, wide, top]);
      g.beginPath();
      g.roundRect(left, top, wide, 22, 8);
      g.fillStyle = 'rgba(5,12,34,.78)';
      g.fill();
      g.fillStyle = '#fff';
      g.fillText(m.text, left + 7, top + 11.5);
    }
    if (veil > 0) {
      g.fillStyle = `rgba(2,3,10,${veil})`;
      g.fillRect(0, 0, w, h);
    }
  };

  const zoom = (f: number) => {
    touched = time;
    hand.near = clamp(hand.near / f, model?.frame(part, 1).dist === undefined ? 0.16 : 0.55, 1.9);
  };
  const drag = (dx: number, dy: number) => {
    touched = time;
    hand.yaw -= dx * 0.006;
    hand.pitch = clamp(hand.pitch + dy * 0.005, model?.side ? -0.5 : -1.5, model?.side ? 0.5 : 1.5);
  };
  const off = gestures(over, {
    down: () => {
      push = 0;
      over.style.cursor = 'grabbing';
    },
    drag,
    throw: (x) => {
      if (!still) push = clamp(-x * 0.004, -1.6, 1.6);
    },
    zoom,
    tap: () => undefined,
    hover: () => undefined,
    leave: () => (over.style.cursor = 'grab'),
  }, { wheel: true }); // prettier-ignore
  const letGo = () => (over.style.cursor = 'grab');
  over.addEventListener('pointerup', letGo);

  return {
    show(to) {
      if (wanted === to) return;
      wanted = to;
      input.onLoading(true);
      make(to, light).then(
        (m) => {
          if (gone || wanted !== to) return drop(m);
          input.onLoading(false);
          if (next) drop(next);
          next = m;
          nextId = to;
        },
        () => {
          if (gone || wanted !== to) return;
          input.onLoading(false);
          input.onFail();
        },
      );
    },
    part(t) {
      part = clamp(t, 0, 1);
      if (id === wanted) model?.set?.(part);
    },
    look: (o) => (shown = { names: o.names, spin: o.spin && !still }),
    zoom,
    turn: (dx, dy) => drag(-dx * 90, dy * 90),
    reset() {
      home();
      touched = time;
    },
    inset: (i) => void inset.set(i),
    dispose() {
      gone = true;
      off();
      over.removeEventListener('pointerup', letGo);
      over.remove();
      if (model) drop(model);
      if (next) drop(next);
      far.points.geometry.dispose();
      far.points.material.dispose();
      dropHalo();
      stage.dispose();
    },
  };
}
