import * as THREE from 'three';
import type {
  Avatar3dSpec,
  AvatarAnimation,
  AvatarExpression,
  AvatarPose,
} from '@sampledge/contracts';
import { Figure } from './figure';
import { FACE_UNITS, type FaceWeights } from './face';
import { addLights, studioEnvironment } from './light';
import { blink, breathe, EXPRESSIONS, LOOP_S, POSE_PROPS, poseAt } from './poses';
import { heartEyes, holdProp, type Held } from './props';
import { sharedAssets } from './snapshot';
import { buildPlace } from './stage';

export type Focus = 'body' | 'top' | 'face' | 'feet';
/** Centre of the view and how much of the person it shows, in body heights. */
const FOCUS: Record<Focus, { y: number; span: number }> = {
  body: { y: 0.51, span: 1.16 },
  top: { y: 0.74, span: 0.68 },
  face: { y: 0.925, span: 0.27 },
  feet: { y: 0.16, span: 0.46 },
};
const FOV = 24;
const { clamp, damp, degToRad } = THREE.MathUtils;

export interface Scene {
  stage: string;
  background: readonly [string, string];
}
export interface Act {
  pose: AvatarPose;
  expression: AvatarExpression;
  motion: AvatarAnimation;
}

/**
 * The live avatar of the studio: turn it all the way round, zoom from head to toe, and watch it
 * breathe, blink and move. Draws only while it is on the screen, and lowers its own resolution
 * on slower devices. With reduced motion it stands still and draws only when something changes.
 */
export class LiveAvatar {
  private readonly r: THREE.WebGLRenderer;
  private readonly env: THREE.Texture;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(FOV, 1, 0.05, 30);
  private readonly turner = new THREE.Group();
  private lights: THREE.Object3D[] = [];
  private lit = '';
  private place: Awaited<ReturnType<typeof buildPlace>> | null = null;
  private placed = '';
  private fig: Figure | null = null;
  private held: Held | null = null;
  private hearts: { dispose(): void } | null = null;
  private act: Act = { pose: 'portrait', expression: 'neutral', motion: 'idle' };
  private from: THREE.Quaternion[] | null = null;
  private fromRoot = new THREE.Vector3();
  private since = 0;
  private face: FaceWeights = {};
  private wanted: Avatar3dSpec | null = null;
  private building = false;
  private view = { yaw: 0, tilt: 0, zoom: 1, y: 0.51, span: 1.16 };
  private goal = { yaw: 0, tilt: 0, zoom: 1, y: 0.51, span: 1.16 };
  private frame = 0;
  private last = 0;
  private clock = 0;
  private ratio: number;
  private slow = 0;
  private quick = 0;
  private visible = true;
  private dead = false;
  private readonly offs: (() => void)[] = [];

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly on: { busy?: (b: boolean) => void; error?: (e: unknown) => void },
    private still: boolean,
  ) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.r.toneMappingExposure = 0.92;
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFShadowMap;
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.env = studioEnvironment(this.r);
    this.scene.environment = this.env;
    this.scene.add(this.turner);
    const size = new ResizeObserver(() => this.resize());
    size.observe(canvas.parentElement!);
    const seen = new IntersectionObserver((e) => {
      this.visible = e.at(-1)!.isIntersecting;
      this.draw();
    });
    seen.observe(canvas);
    const tab = () => this.draw();
    document.addEventListener('visibilitychange', tab);
    const lost = (e: Event) => {
      e.preventDefault();
      this.on.error?.(new Error('3D stopped on this device'));
    };
    canvas.addEventListener('webglcontextlost', lost);
    this.offs.push(
      () => size.disconnect(),
      () => seen.disconnect(),
      () => document.removeEventListener('visibilitychange', tab),
      () => canvas.removeEventListener('webglcontextlost', lost),
      this.touch(),
    );
    this.resize();
  }

  // ------------------------------------------------------------------ what to show

  /** Shows this person. Only the newest wish is built when several come quickly. */
  setPerson(spec: Avatar3dSpec) {
    this.wanted = spec;
    if (!this.building) void this.build();
  }
  private async build() {
    this.building = true;
    this.on.busy?.(true);
    while (this.wanted && !this.dead) {
      const spec = this.wanted;
      this.wanted = null;
      try {
        const next = await Figure.build(sharedAssets(), spec);
        if (this.dead) {
          next.dispose();
          break;
        }
        this.swap(next);
      } catch (e) {
        if (!this.wanted) this.on.error?.(e);
      }
    }
    this.building = false;
    if (!this.dead) this.on.busy?.(false);
  }
  private swap(next: Figure) {
    this.held?.dispose();
    this.hearts?.dispose();
    this.fig?.dispose();
    this.fig = next;
    this.turner.add(next.group);
    this.from = null;
    this.light(next.spec.light);
    this.hold();
    this.draw();
  }
  private light(look: string) {
    const key = `${look}|${this.fig!.rig.height.toFixed(2)}`;
    if (key === this.lit) return;
    this.lit = key;
    for (const l of this.lights) {
      l.removeFromParent();
      if (l instanceof THREE.DirectionalLight) l.dispose();
    }
    const had = new Set(this.scene.children);
    addLights(this.scene, look as never, this.fig!.rig.height, 1024);
    this.lights = this.scene.children.filter((c) => !had.has(c));
  }
  setScene(s: Scene) {
    const key = [s.stage, s.stage === 'studio' ? s.background.join() : ''].join('|');
    if (key === this.placed) return;
    this.placed = key;
    buildPlace(s.stage, s.background).then(
      (p) => {
        if (this.dead || this.placed !== key) return p.dispose();
        this.place?.dispose();
        this.place = p;
        this.scene.add(p.group);
        this.draw();
      },
      (e) => this.on.error?.(e),
    );
  }
  setAct(a: Act) {
    const prop = POSE_PROPS[a.pose] !== POSE_PROPS[this.act.pose];
    const eyes = a.expression !== this.act.expression;
    if (a.pose !== this.act.pose || a.motion !== this.act.motion) this.remember();
    this.act = a;
    if (prop || eyes) this.hold();
    this.draw();
  }
  private hold() {
    this.held?.dispose();
    this.hearts?.dispose();
    this.held = this.hearts = null;
    if (!this.fig) return;
    this.held = holdProp(this.fig, POSE_PROPS[this.act.pose] ?? null);
    if (this.act.expression === 'heart-eyes') this.hearts = heartEyes(this.fig);
  }
  setStill(still: boolean) {
    this.still = still;
    this.draw();
  }
  focus(f: Focus) {
    Object.assign(this.goal, FOCUS[f], { zoom: 1, tilt: 0 });
    // Back to the front, the short way round.
    this.goal.yaw = Math.round(this.goal.yaw / 360) * 360;
    this.draw();
  }
  zoomBy(k: number) {
    this.goal.zoom = clamp(this.goal.zoom * k, 0.75, 4.5);
    this.draw();
  }
  turnBy(deg: number) {
    this.goal.yaw += deg;
    this.draw();
  }

  // ------------------------------------------------------------------ fingers and mouse

  private touch() {
    const c = this.canvas;
    const at = new Map<number, [number, number]>();
    const gap = () => {
      const [a, b] = [...at.values()];
      return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
    };
    const down = (e: PointerEvent) => {
      at.set(e.pointerId, [e.clientX, e.clientY]);
      c.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      const p = at.get(e.pointerId);
      if (!p) return;
      const before = gap();
      const [dx, dy] = [e.clientX - p[0], e.clientY - p[1]];
      at.set(e.pointerId, [e.clientX, e.clientY]);
      if (at.size === 1) {
        this.goal.yaw += (dx / c.clientWidth) * 260;
        this.goal.tilt = clamp(this.goal.tilt + (dy / c.clientHeight) * 50, -6, 32);
      } else if (before) this.goal.zoom = clamp((this.goal.zoom * gap()) / before, 0.75, 4.5);
      this.draw();
    };
    const up = (e: PointerEvent) => at.delete(e.pointerId);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      this.zoomBy(Math.exp(-clamp(e.deltaY, -80, 80) * 0.003));
    };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', wheel, { passive: false });
    return () => {
      c.removeEventListener('pointerdown', down);
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up);
      c.removeEventListener('pointercancel', up);
      c.removeEventListener('wheel', wheel);
    };
  }

  // ------------------------------------------------------------------ drawing

  private resize() {
    const box = this.canvas.parentElement!;
    const [w, h] = [box.clientWidth, box.clientHeight];
    if (!w || !h) return;
    this.r.setPixelRatio(this.ratio);
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.draw();
  }
  /** Asks for a picture; keeps going by itself while there is movement. */
  private draw() {
    if (this.frame || this.dead) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.tick);
  }
  private readonly tick = (now: number) => {
    this.frame = 0;
    if (this.dead || !this.visible || document.hidden) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 0;
    if (this.last) this.pace(now - this.last);
    this.last = now;
    const moving = this.step(dt);
    this.r.render(this.scene, this.cam);
    if (moving || !this.still) this.frame = requestAnimationFrame(this.tick);
  };
  /** Fewer pixels when frames come too slowly, more again when there is time to spare. */
  private pace(ms: number) {
    if (ms > 400) return;
    this.slow = ms > 34 ? this.slow + 1 : Math.max(0, this.slow - 1);
    this.quick = ms < 18 ? this.quick + 1 : 0;
    const most = Math.min(window.devicePixelRatio || 1, 2);
    if (this.slow > 20 && this.ratio > 0.8) this.ratio = Math.max(0.8, this.ratio * 0.8);
    else if (this.quick > 600 && this.ratio < most) this.ratio = Math.min(most, this.ratio * 1.2);
    else return;
    this.slow = this.quick = 0;
    this.r.setPixelRatio(this.ratio);
  }
  /** Where every bone is now, to move on from there instead of jumping. */
  private remember() {
    if (!this.fig || this.still) return;
    this.from = this.fig.rig.bones.map((b) => b.quaternion.clone());
    this.fromRoot.copy(this.fig.rig.bones[0]!.position);
    this.since = 0;
  }
  private step(dt: number) {
    const v = this.view;
    const g = this.goal;
    let far = 0;
    for (const k of ['yaw', 'tilt', 'zoom', 'y', 'span'] as const) {
      v[k] = this.still || !dt ? (this.still ? g[k] : v[k]) : damp(v[k], g[k], 7, dt);
      far = Math.max(far, Math.abs(v[k] - g[k]) / (k === 'yaw' || k === 'tilt' ? 60 : 1));
    }
    this.turner.rotation.y = degToRad(v.yaw);
    const f = this.fig;
    const tall = f ? Math.max(f.rig.height, f.crown) : 1.7;
    const size = (tall * v.span) / v.zoom;
    // Narrow screens show the whole person too.
    const wide = v.span > 1 ? 0.95 : v.span > 0.6 ? 0.62 : v.span * 1.1;
    const need = Math.max(size, (tall * wide * 0.9) / v.zoom / this.cam.aspect);
    const dist = need / 2 / Math.tan(degToRad(FOV / 2));
    const y = tall * v.y;
    const a = degToRad(v.tilt + 3);
    this.cam.position.set(0, Math.max(0.12, y + Math.sin(a) * dist), Math.cos(a) * dist);
    this.cam.lookAt(0, y, 0);
    if (!f) return far > 0.002;
    this.clock += dt;
    const loop = LOOP_S[this.act.motion];
    const t = this.still ? 0 : (this.clock / loop) % 1;
    const p = poseAt(this.act.pose, this.act.motion === 'none' ? 0 : t, this.act.motion);
    f.rig.apply(this.still ? p : breathe(p, this.clock));
    this.since += dt;
    if (this.from) {
      const k = THREE.MathUtils.smootherstep(this.since, 0, 0.45);
      if (k >= 1) this.from = null;
      else {
        f.rig.bones.forEach((b, i) => {
          const to = b.quaternion.clone();
          b.quaternion.copy(this.from![i]!).slerp(to, k);
        });
        const to = f.rig.bones[0]!.position.clone();
        f.rig.bones[0]!.position.copy(this.fromRoot).lerp(to, k);
      }
    }
    this.held?.follow();
    const look = EXPRESSIONS[this.act.expression];
    const now: FaceWeights = {};
    for (const u of FACE_UNITS) {
      const to = look.face[u] ?? 0;
      const w = this.still || !dt ? to : damp(this.face[u] ?? 0, to, 9, dt);
      if (w > 0.001) now[u] = w;
    }
    this.face = now;
    f.setFace(this.still ? now : blink(now, this.clock));
    f.look(...(look.gaze ?? [0, 0]));
    return far > 0.002 || !!this.from;
  }

  /** The picture on the stage now, for sharing. */
  picture() {
    this.r.render(this.scene, this.cam);
    return this.canvas.toDataURL('image/jpeg', 0.92);
  }
  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.frame);
    this.offs.forEach((f) => f());
    this.held?.dispose();
    this.hearts?.dispose();
    this.fig?.dispose();
    this.place?.dispose();
    for (const l of this.lights) if (l instanceof THREE.DirectionalLight) l.dispose();
    this.env.dispose();
    this.r.dispose();
    this.r.forceContextLoss();
  }
}
