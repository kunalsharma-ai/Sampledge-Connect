import { studioSize, type StudioDesign, type StudioLayer } from '@sampledge/contracts';
import { layerSize } from './draw.js';
import { createPlayer, type Player, type PlayerOptions } from './player.js';

export type LayerPatch = Partial<Pick<StudioLayer, 'x' | 'y' | 'scale' | 'rotation'>>;

export interface SurfaceOptions extends PlayerOptions {
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** During a drag (`done` false) and when it ends (`done` true: record for undo). */
  onTransform?: (id: string, patch: LayerPatch, done: boolean) => void;
  /** Double-click / double-tap on a text layer. */
  onEditText?: (id: string) => void;
}

export interface Surface {
  player: Player;
  setDesign(d: StudioDesign): void;
  select(id: string | null): void;
  setOptions(o: Partial<SurfaceOptions>): void;
  destroy(): void;
}

/** Layer under a logical point, top first. */
export function hitLayer(d: StudioDesign, x: number, y: number): StudioLayer | null {
  for (let i = d.layers.length - 1; i >= 0; i--) {
    const l = d.layers[i]!;
    if (l.hidden) continue;
    const { w, h } = layerSize(l);
    const a = (-l.rotation * Math.PI) / 180;
    const dx = x - l.x;
    const dy = y - l.y;
    const lx = (dx * Math.cos(a) - dy * Math.sin(a)) / l.scale;
    const ly = (dx * Math.sin(a) + dy * Math.cos(a)) / l.scale;
    const slop = 24 / l.scale;
    if (Math.abs(lx) <= w / 2 + slop && Math.abs(ly) <= h / 2 + slop) return l;
  }
  return null;
}

const HANDLE =
  'position:absolute;width:22px;height:22px;border-radius:999px;background:#fff;border:2px solid #7c3aed;box-shadow:0 1px 4px rgba(0,0,0,.35);touch-action:none;';

/**
 * The editing canvas: plays the design and lets people pick, drag, resize (corner handle or
 * pinch) and rotate (top handle or two fingers) layers, with centre snapping guides. Shared by
 * the web editor and the phone (inside its WebView), so both edit the same way.
 */
export function createSurface(
  host: HTMLElement,
  design: StudioDesign,
  options: SurfaceOptions = {},
): Surface {
  let d = design;
  let o = options;
  let selected = o.selectedId ?? null;
  host.style.position = 'relative';
  host.style.touchAction = 'none';
  host.style.userSelect = 'none';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:auto;';
  canvas.setAttribute('role', 'img');
  host.appendChild(canvas);
  const box = document.createElement('div');
  box.style.cssText =
    'position:absolute;left:0;top:0;pointer-events:none;border:2px dashed rgba(255,255,255,.95);outline:1px solid rgba(124,58,237,.9);border-radius:6px;display:none;transform-origin:center;';
  const scaleH = document.createElement('div');
  scaleH.style.cssText =
    HANDLE + 'right:-13px;bottom:-13px;cursor:nwse-resize;pointer-events:auto;';
  scaleH.setAttribute('aria-label', 'Resize');
  const rotH = document.createElement('div');
  rotH.style.cssText =
    HANDLE + 'left:50%;top:-44px;margin-left:-11px;cursor:grab;pointer-events:auto;';
  rotH.setAttribute('aria-label', 'Rotate');
  rotH.innerHTML =
    '<svg viewBox="0 0 24 24" width="14" height="14" style="margin:2px" fill="none" stroke="#7c3aed" stroke-width="3"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>';
  box.append(scaleH, rotH);
  host.appendChild(box);
  const guideV = document.createElement('div');
  guideV.style.cssText =
    'position:absolute;top:0;bottom:0;left:50%;width:1px;background:#f0abfc;display:none;pointer-events:none;';
  const guideH = document.createElement('div');
  guideH.style.cssText =
    'position:absolute;left:0;right:0;top:50%;height:1px;background:#f0abfc;display:none;pointer-events:none;';
  host.append(guideV, guideH);

  const player = createPlayer(canvas, d, o);
  const label = () =>
    canvas.setAttribute(
      'aria-label',
      d.layers
        .filter((l) => l.kind === 'text' && !l.hidden)
        .map((l) => l.text)
        .join('. ') || 'Design',
    );
  label();

  const layer = () => d.layers.find((l) => l.id === selected) ?? null;
  const place = () => {
    const l = layer();
    if (!l || l.hidden) {
      box.style.display = 'none';
      return;
    }
    const k = player.cssScale;
    const { w, h } = layerSize(l);
    const bw = w * l.scale * k + 12;
    const bh = h * l.scale * k + 12;
    box.style.display = 'block';
    box.style.width = `${bw}px`;
    box.style.height = `${bh}px`;
    box.style.transform = `translate(${l.x * k - bw / 2}px, ${l.y * k - bh / 2}px) rotate(${l.rotation}deg)`;
    scaleH.style.display = l.locked ? 'none' : 'block';
    rotH.style.display = l.locked ? 'none' : 'block';
  };

  const toLogical = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    const k = player.cssScale || 1;
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  };

  type Drag =
    | { mode: 'move'; id: string; sx: number; sy: number; lx: number; ly: number }
    | { mode: 'scale'; id: string; s0: number; d0: number }
    | { mode: 'rotate'; id: string; r0: number; a0: number }
    | { mode: 'pinch'; id: string; s0: number; r0: number; d0: number; a0: number };
  let drag: Drag | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let lastTap = 0;

  const patchLocal = (id: string, p: LayerPatch) => {
    d = { ...d, layers: d.layers.map((l) => (l.id === id ? { ...l, ...p } : l)) };
    player.setDesign(d);
    place();
  };
  const emit = (id: string, p: LayerPatch, done: boolean) => {
    patchLocal(id, p);
    o.onTransform?.(id, p, done);
  };
  const current = (id: string) => d.layers.find((l) => l.id === id)!;
  const two = () => {
    const [a, b] = [...pointers.values()];
    return {
      dist: Math.hypot(b!.x - a!.x, b!.y - a!.y),
      ang: Math.atan2(b!.y - a!.y, b!.x - a!.x),
    };
  };

  const down = (e: PointerEvent) => {
    const p = toLogical(e);
    pointers.set(e.pointerId, p);
    host.setPointerCapture?.(e.pointerId);
    if (pointers.size === 2 && selected) {
      const l = current(selected);
      if (l.locked) return;
      const t = two();
      drag = { mode: 'pinch', id: l.id, s0: l.scale, r0: l.rotation, d0: t.dist, a0: t.ang };
      return;
    }
    const l = layer();
    if (e.target === scaleH && l) {
      drag = { mode: 'scale', id: l.id, s0: l.scale, d0: Math.hypot(p.x - l.x, p.y - l.y) || 1 };
      return;
    }
    if (e.target === rotH && l) {
      drag = { mode: 'rotate', id: l.id, r0: l.rotation, a0: Math.atan2(p.y - l.y, p.x - l.x) };
      return;
    }
    const hit = hitLayer(d, p.x, p.y);
    if (hit?.id !== selected) {
      selected = hit?.id ?? null;
      o.onSelect?.(selected);
      place();
    }
    const now = Date.now();
    if (hit && now - lastTap < 320 && hit.kind === 'text') o.onEditText?.(hit.id);
    lastTap = now;
    if (hit && !hit.locked)
      drag = { mode: 'move', id: hit.id, sx: p.x, sy: p.y, lx: hit.x, ly: hit.y };
  };

  const move = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    const p = toLogical(e);
    pointers.set(e.pointerId, p);
    if (!drag) return;
    const l = current(drag.id);
    if (drag.mode === 'pinch' && pointers.size === 2) {
      const t = two();
      emit(
        drag.id,
        {
          scale: clampScale((drag.s0 * t.dist) / (drag.d0 || 1)),
          rotation: snapAngle(drag.r0 + ((t.ang - drag.a0) * 180) / Math.PI),
        },
        false,
      );
    } else if (drag.mode === 'move') {
      const { w, h } = studioSize(d);
      let x = drag.lx + p.x - drag.sx;
      let y = drag.ly + p.y - drag.sy;
      const snapX = Math.abs(x - w / 2) < 14 / (player.cssScale || 1);
      const snapY = Math.abs(y - h / 2) < 14 / (player.cssScale || 1);
      if (snapX) x = w / 2;
      if (snapY) y = h / 2;
      guideV.style.display = snapX ? 'block' : 'none';
      guideH.style.display = snapY ? 'block' : 'none';
      emit(drag.id, { x: Math.round(x), y: Math.round(y) }, false);
    } else if (drag.mode === 'scale') {
      emit(
        drag.id,
        { scale: clampScale((drag.s0 * Math.hypot(p.x - l.x, p.y - l.y)) / drag.d0) },
        false,
      );
    } else if (drag.mode === 'rotate') {
      const a = Math.atan2(p.y - l.y, p.x - l.x);
      emit(drag.id, { rotation: snapAngle(drag.r0 + ((a - drag.a0) * 180) / Math.PI) }, false);
    }
  };

  const up = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    guideV.style.display = 'none';
    guideH.style.display = 'none';
    if (drag && pointers.size === 0) {
      const l = current(drag.id);
      o.onTransform?.(drag.id, { x: l.x, y: l.y, scale: l.scale, rotation: l.rotation }, true);
      drag = null;
    }
  };

  host.addEventListener('pointerdown', down);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerup', up);
  host.addEventListener('pointercancel', up);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
  ro?.observe(host);
  place();

  return {
    player,
    setDesign(next) {
      d = next;
      player.setDesign(d);
      label();
      place();
    },
    select(id) {
      selected = id;
      place();
    },
    setOptions(next) {
      o = { ...o, ...next };
      if (next.selectedId !== undefined) selected = next.selectedId;
      player.setOptions(next);
      place();
    },
    destroy() {
      player.destroy();
      ro?.disconnect();
      host.removeEventListener('pointerdown', down);
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerup', up);
      host.removeEventListener('pointercancel', up);
      canvas.remove();
      box.remove();
      guideV.remove();
      guideH.remove();
    },
  };
}

const clampScale = (s: number) => Math.max(0.15, Math.min(6, s));
/** Snap to 0/90/180/270 within 4°. */
function snapAngle(a: number): number {
  let r = (((a % 360) + 540) % 360) - 180;
  for (const s of [-180, -90, 0, 90, 180]) if (Math.abs(r - s) < 4) r = s;
  return Math.round(r * 10) / 10;
}
