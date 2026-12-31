import type { LearnSpot, LearnWorld } from '@sampledge/contracts';
import type { SkyThemeId } from './globe-fx-themes';
import type { Inset } from './view-inset';
import type { LabelData, MapLayers, MapPaths, MapStyle, Pictures } from './map-paint';

/** Something to find on the map: an earthquake, a mountain, a famous building. */
export interface MapDot {
  id: string;
  at: [number, number];
  name: string;
  colour: string;
  /** Across, in pixels. */
  size: number;
  /** Rings spread from it: it happened just now. */
  beat?: boolean;
  /** Where it has been, oldest first. */
  path?: [number, number][];
}
/** What the globe and the flat map have in common, so the screen drives either the same way. */
export interface EngineOptions {
  style: MapStyle;
  layers: MapLayers;
  dark: boolean;
  selected: string | null;
  /** The chosen region of the selected country, and the one under the pointer. */
  region: string | null;
  hoverRegion: string | null;
  marker: { at: [number, number]; name: string } | null;
  pictures: Pictures;
  /** Colours of the chosen country and of the chosen region. */
  colours: [string, string];
  regionColours: [string, string];
  sky: SkyThemeId;
  /** Best known first: where they crowd, the first ones stay. */
  dots: MapDot[];
  dot: string | null;
  /** The moment the sun is drawn for; null = now. */
  when: number | null;
  /** Drifting clouds, on the maps that show the Earth itself. */
  clouds: boolean;
}
/** How much moves: everything, the light effects only, or nothing by itself. */
export type EffectLevel = 'rich' | 'light' | 'off';
export interface EngineInput {
  host: HTMLElement;
  paths: MapPaths;
  world: LearnWorld;
  /** Read on every frame: cities and natural features arrive later. */
  data: () => LabelData;
  options: EngineOptions;
  onHover: (
    spot: LearnSpot | null,
    x: number,
    y: number,
    at?: [number, number],
    dot?: MapDot | null,
  ) => void;
  onDot?: (id: string) => void;
  onPick: (spot: LearnSpot, at: [number, number]) => void;
  onLost?: () => void;
  /** The small globe on the first page: turns slowly, leaves scrolling to the page. */
  small?: boolean;
  /** Turn slowly until touched. */
  spin?: boolean;
  /** Move without animation. */
  still?: boolean;
  effects?: EffectLevel;
}
export interface MapEngine {
  set(o: Partial<EngineOptions>): void;
  /** Go to a place, `span` degrees wide on screen; null = the whole world again. */
  fly(to: { at: [number, number]; span: number } | null): void;
  zoom(factor: number): void;
  /** Pan by a part of the view (arrow keys). */
  nudge(dx: number, dy: number): void;
  centre(): [number, number];
  /** What floating panels cover: the middle of the map moves out of their way. */
  inset(i: Inset): void;
  redraw(): void;
  dispose(): void;
}

/** Drag, throw, pinch, wheel, tap and hover on one element, in its own pixels. */
export function gestures(
  el: HTMLElement,
  on: {
    down?: () => void;
    drag: (dx: number, dy: number) => void;
    throw: (vx: number, vy: number) => void;
    zoom: (factor: number, x: number, y: number) => void;
    tap: (x: number, y: number) => void;
    hover: (x: number, y: number) => void;
    leave: () => void;
  },
  opts: { wheel: boolean },
): () => void {
  const pts = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let speed = { x: 0, y: 0, t: 0 };
  let gap = 0;
  const at = (e: { clientX: number; clientY: number }) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const spread = () => {
    const [a, b] = [...pts.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const down = (e: PointerEvent) => {
    if (e.button > 0) return;
    pts.set(e.pointerId, at(e));
    el.setPointerCapture(e.pointerId);
    if (pts.size === 1) moved = 0;
    else moved = 99; // two fingers are never a tap
    gap = spread();
    speed = { x: 0, y: 0, t: e.timeStamp };
    on.down?.();
  };
  const move = (e: PointerEvent) => {
    const p = at(e);
    const was = pts.get(e.pointerId);
    if (!was) {
      if (e.pointerType === 'mouse') on.hover(p.x, p.y);
      return;
    }
    pts.set(e.pointerId, p);
    if (pts.size === 2) {
      const now = spread();
      const [a, b] = [...pts.values()] as [typeof p, typeof p];
      if (gap && now) on.zoom(now / gap, (a.x + b.x) / 2, (a.y + b.y) / 2);
      gap = now;
      return;
    }
    const dx = p.x - was.x;
    const dy = p.y - was.y;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved < 5) return;
    const dt = Math.max(1, e.timeStamp - speed.t) / 1000;
    speed = {
      x: speed.x * 0.6 + (dx / dt) * 0.4,
      y: speed.y * 0.6 + (dy / dt) * 0.4,
      t: e.timeStamp,
    };
    on.drag(dx, dy);
  };
  const up = (e: PointerEvent) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    pts.delete(e.pointerId);
    gap = 0;
    if (e.type === 'pointercancel') return;
    if (moved < 5) on.tap(p.x, p.y);
    else if (!pts.size && e.timeStamp - speed.t < 60) on.throw(speed.x, speed.y);
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = at(e);
    on.zoom(Math.exp(-Math.max(-80, Math.min(80, e.deltaY)) * 0.0035), p.x, p.y);
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', on.leave);
  if (opts.wheel) el.addEventListener('wheel', wheel, { passive: false });
  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    el.removeEventListener('pointerleave', on.leave);
    el.removeEventListener('wheel', wheel);
  };
}

/** A canvas that fills its host, sharp on dense screens. */
export function layerCanvas(host: HTMLElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  host.appendChild(c);
  return c;
}
export function fit(c: HTMLCanvasElement, host: HTMLElement, max = 2) {
  const ratio = Math.min(max, window.devicePixelRatio || 1);
  const w = Math.max(1, host.clientWidth);
  const h = Math.max(1, host.clientHeight);
  if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) {
    c.width = Math.round(w * ratio);
    c.height = Math.round(h * ratio);
  }
  return { w, h, ratio };
}
export const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
