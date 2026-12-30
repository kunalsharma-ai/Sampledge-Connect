/**
 * Shared Three.js plumbing for the 3D games (docs/games-3d.md): one renderer per game screen,
 * adaptive quality, a frame loop that sleeps when nobody can see it, and full cleanup.
 *
 * Only loaded with a 3D game (the games load this module with `import()`), so the rest of the
 * app never downloads Three.js.
 */
import * as THREE from 'three';

export { THREE };

/** Can this device draw the 3D games? (Three.js needs WebGL 2.) */
export function webglSupport(): 'ok' | 'none' {
  if (typeof document === 'undefined') return 'none';
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return 'none';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return 'ok';
  } catch {
    return 'none';
  }
}

export type Quality = 'low' | 'medium' | 'high';
const PIXEL_RATIO: Record<Quality, number> = { low: 1, medium: 1.25, high: 2 };
const order: Quality[] = ['low', 'medium', 'high'];

/** A first guess from the device; the frame-time watcher corrects it while playing. */
function guessQuality(renderer: THREE.WebGLRenderer): Quality {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  // Software rendering (no GPU): keep it light.
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return 'low';
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 4;
  if (cores <= 4 || mem <= 2) return 'medium';
  return 'high';
}

export interface StageOptions {
  /** Background colour. */
  background: string;
  fov?: number;
  /** What the player picked; `auto` (default) follows the device and its frame rate. */
  want?: Quality | 'auto';
  /** Never coarser than this many dots per pixel (pictures that mostly stand still). */
  sharp?: number;
  /** Real shadows (Medium and High). */
  shadows?: boolean;
  /** Called every frame with seconds since the last frame (capped). */
  frame: (dt: number) => void;
  /** After the picture is drawn (words over it). */
  after?: (dt: number) => void;
  onQuality?: (q: Quality) => void;
  /** The GPU dropped the context (driver reset, too many tabs): show a way back. */
  onLost?: () => void;
}

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  quality: () => Quality;
  /** Keep drawing (default) or stop the loop, e.g. while a dialog covers the game. */
  setRunning(on: boolean): void;
  dispose(): void;
}

/**
 * Creates the renderer in `host` and starts the loop. The loop pauses when the tab is hidden
 * or the game is scrolled out of view, caps work at the display's refresh rate and lowers the
 * pixel ratio when frames run slow (and raises it again when there is room).
 */
export function createStage(host: HTMLElement, o: StageOptions): Stage {
  const renderer = new THREE.WebGLRenderer({
    antialias: o.want !== 'low',
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'none';
  canvas.setAttribute('data-testid', 'webgl-canvas');
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(o.background);
  const camera = new THREE.PerspectiveCamera(o.fov ?? 60, 1, 0.1, 400);

  const auto = !o.want || o.want === 'auto';
  let quality: Quality = auto ? guessQuality(renderer) : (o.want as Quality);
  const applyQuality = () => {
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, Math.max(o.sharp ?? 0, PIXEL_RATIO[quality])),
    );
    if (o.shadows) {
      const on = quality !== 'low';
      if (renderer.shadowMap.enabled !== on) {
        renderer.shadowMap.enabled = on;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        scene.traverse((x) => {
          const m = (x as THREE.Mesh).material;
          for (const k of Array.isArray(m) ? m : m ? [m] : []) k.needsUpdate = true;
        });
      }
    }
    o.onQuality?.(quality);
  };
  applyQuality();

  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  let visible = true;
  const io = new IntersectionObserver(([e]) => {
    visible = !!e?.isIntersecting;
    wake();
  });
  io.observe(host);

  let running = true;
  let raf = 0;
  let last = 0;
  // Frame-time watcher: average over ~2 s windows.
  let acc = 0;
  let frames = 0;
  let fastWindows = 0;
  const loop = (now: number) => {
    raf = 0;
    if (!running || !visible || document.hidden || lost) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    o.frame(dt);
    renderer.render(scene, camera);
    o.after?.(dt);
    acc += dt;
    frames += 1;
    if (auto && acc >= 2) {
      const avg = acc / frames;
      const i = order.indexOf(quality);
      if (avg > 1 / 45 && i > 0) {
        quality = order[i - 1]!;
        applyQuality();
        fastWindows = 0;
      } else if (avg < 1 / 58 && i < order.length - 1) {
        // Three smooth windows in a row before trying sharper.
        if (++fastWindows >= 3) {
          quality = order[i + 1]!;
          applyQuality();
          fastWindows = 0;
        }
      } else fastWindows = 0;
      acc = 0;
      frames = 0;
    }
    raf = requestAnimationFrame(loop);
  };
  const wake = () => {
    if (!raf && running && visible && !document.hidden && !lost) {
      last = 0;
      raf = requestAnimationFrame(loop);
    }
  };
  document.addEventListener('visibilitychange', wake);

  let lost = false;
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    o.onLost?.();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  wake();

  return {
    renderer,
    scene,
    camera,
    canvas,
    quality: () => quality,
    setRunning(on) {
      running = on;
      wake();
    },
    dispose() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', wake);
      canvas.removeEventListener('webglcontextlost', onLost);
      ro.disconnect();
      io.disconnect();
      disposeTree(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/** Frees every geometry, material and texture under an object (except `keep`: shared parts). */
export function disposeTree(root: THREE.Object3D, keep?: Set<unknown>) {
  const seen = new Set<unknown>(keep);
  const free = (x: { dispose?: () => void } | null | undefined) => {
    if (!x || seen.has(x)) return;
    seen.add(x);
    x.dispose?.();
  };
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    free(m.geometry);
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      if (seen.has(mat)) continue; // shared or already freed: its textures stay too
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) free(v);
      free(mat);
    }
  });
  const bg = (root as THREE.Scene).background;
  if (bg instanceof THREE.Texture) free(bg);
}

/** A texture drawn on a canvas (labels, patterns). */
export function canvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A soft round glow (for halos, orbs and particles). */
export function glowTexture(color = '#ffffff'): THREE.CanvasTexture {
  return canvasTexture(128, 128, (g) => {
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, color);
    grd.addColorStop(0.25, color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  });
}

/** A text label that always faces the camera. */
export function labelSprite(
  lines: { text: string; size: number; color?: string; bold?: boolean }[],
  opts: { bg?: string; border?: string; width?: number; scale?: number } = {},
): THREE.Sprite {
  const W = opts.width ?? 256;
  const H = lines.reduce((a, l) => a + l.size * 1.25, 0) + 24;
  const tex = canvasTexture(W, H, (g) => {
    if (opts.bg) {
      g.fillStyle = opts.bg;
      roundRect(g, 4, 4, W - 8, H - 8, 18);
      g.fill();
      if (opts.border) {
        g.lineWidth = 4;
        g.strokeStyle = opts.border;
        g.stroke();
      }
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let y = 12;
    for (const l of lines) {
      g.font = `${l.bold === false ? 500 : 800} ${l.size}px -apple-system, "Segoe UI", Roboto, sans-serif`;
      g.fillStyle = l.color ?? '#ffffff';
      g.fillText(l.text, W / 2, y + (l.size * 1.25) / 2);
      y += l.size * 1.25;
    }
  });
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const s = new THREE.Sprite(mat);
  const scale = opts.scale ?? 1;
  s.scale.set(scale, (scale * H) / W, 1);
  return s;
}

function roundRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/**
 * Particle bursts from one pooled point cloud (no allocations while playing). `burst()` throws
 * sparks from a point; `update()` moves them on.
 */
export class Sparks {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private next = 0;
  constructor(
    private max: number,
    size = 0.25,
  ) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3).fill(-9999);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.PointsMaterial({
      size,
      map: glowTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }
  burst(at: THREE.Vector3, color: THREE.Color | string, n: number, speed = 6, up = 2) {
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      this.pos.set([at.x, at.y, at.z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI - Math.PI / 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.vel.set(
        [
          Math.cos(a) * Math.cos(e) * v,
          Math.abs(Math.sin(e)) * v + up,
          Math.sin(a) * Math.cos(e) * v,
        ],
        i * 3,
      );
      this.col.set([c.r, c.g, c.b], i * 3);
      this.life[i] = 0.6 + Math.random() * 0.6;
    }
  }
  update(dt: number) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i]! <= 0) continue;
      any = true;
      const l = (this.life[i]! -= dt);
      const j = i * 3;
      if (l <= 0) {
        this.pos[j + 1] = -9999;
        continue;
      }
      this.vel[j + 1]! -= 9 * dt;
      this.pos[j]! += this.vel[j]! * dt;
      this.pos[j + 1]! += this.vel[j + 1]! * dt;
      this.pos[j + 2]! += this.vel[j + 2]! * dt;
      const f = Math.min(1, l * 2);
      this.col[j]! *= 0.985 + 0.015 * f;
      this.col[j + 1]! *= 0.985 + 0.015 * f;
      this.col[j + 2]! *= 0.985 + 0.015 * f;
    }
    if (any) {
      this.points.geometry.attributes.position!.needsUpdate = true;
      this.points.geometry.attributes.color!.needsUpdate = true;
    }
  }
}

/** A field of distant stars. */
export function starField(n: number, radius: number, color = '#ffffff'): THREE.Points {
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = Math.random() * Math.PI * 0.5;
    const r = radius * (0.7 + Math.random() * 0.3);
    pos.set(
      [Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r + 5, Math.sin(a) * Math.cos(e) * r],
      i * 3,
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(
    g,
    new THREE.PointsMaterial({
      size: 0.6,
      color,
      map: glowTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  return p;
}

/** Mouse/touch drag to turn a group (for looking around 3D puzzles). */
export function dragToTurn(
  el: HTMLElement,
  target: () => THREE.Object3D | null,
  opts: { pitch?: boolean } = {},
) {
  let down: { x: number; y: number; moved: boolean } | null = null;
  const onDown = (e: PointerEvent) => {
    down = { x: e.clientX, y: e.clientY, moved: false };
  };
  const onMove = (e: PointerEvent) => {
    if (!down) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) down.moved = true;
    const t = target();
    if (!t || !down.moved) return;
    t.rotation.y += dx * 0.01;
    if (opts.pitch !== false)
      t.rotation.x = Math.max(-0.9, Math.min(0.9, t.rotation.x + dy * 0.01));
    down.x = e.clientX;
    down.y = e.clientY;
  };
  const onUp = () => {
    window.setTimeout(() => (down = null), 0);
  };
  el.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  return {
    /** True while the pointer is being dragged (a drag isn't a tap). */
    dragging: () => !!down?.moved,
    dispose() {
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    },
  };
}

/** Which of `objects` (or their children) is under a pointer event. */
export function pick(
  e: { clientX: number; clientY: number },
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  objects: THREE.Object3D[],
): THREE.Object3D | null {
  const r = canvas.getBoundingClientRect();
  const p = new THREE.Vector2(
    ((e.clientX - r.left) / r.width) * 2 - 1,
    -((e.clientY - r.top) / r.height) * 2 + 1,
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(p, camera);
  const hit = ray.intersectObjects(objects, true)[0];
  if (!hit) return null;
  let o: THREE.Object3D | null = hit.object;
  while (o && !objects.includes(o)) o = o.parent;
  return o;
}

export const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Frame-rate independent smoothing toward a target. */
export const damp = (a: number, b: number, rate: number, dt: number) =>
  lerp(a, b, 1 - Math.exp(-rate * dt));

/** What a game screen gives the React wrapper. */
export interface GameView {
  /** The checked position changed (after a move or on open). */
  set(state: unknown): void;
  /** Keys this game uses (arrows, digits…): an action, or null to let the key through. */
  key(e: KeyboardEvent): unknown;
  dispose(): void;
}
export interface GameViewOptions {
  host: HTMLElement;
  /** Play time now (ms), the same clock the moves are stamped with. */
  now: () => number;
  /** A move by the player. */
  act: (action: unknown) => void;
  /** The run ended on this device's copy (crash, out of lives, time up). */
  ended: () => void;
  /** Numbers and words for the HTML overlay (throttled). */
  hud: (h: Record<string, unknown>) => void;
  onLost: () => void;
  /** True while moves aren't accepted (counting down, finishing). */
  locked: () => boolean;
}
