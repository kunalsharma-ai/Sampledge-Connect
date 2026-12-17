import {
  studioSize,
  type StudioBox,
  type StudioDesign,
  type StudioFill,
  type StudioLayer,
  type StudioShape,
} from '@sampledge/contracts';
import { colorAt, hexToRgba, hueRotate, mix, rgbaCss, type RGBA } from './color.js';
import { clearMeasureCache, layoutText, unitCount, unitIndex, type TextLayout } from './layout.js';
import { drawParticles, heart } from './particles.js';
import {
  layerTiming,
  layerUnit,
  REST,
  settledTime,
  unitState,
  type UnitState,
} from './timeline.js';

type Ctx = CanvasRenderingContext2D;

export interface DrawOptions {
  /** Time in ms on the design's timeline. */
  t: number;
  /** Draw the settled look with no motion (reduced motion, stills, thumbnails). */
  still?: boolean;
  /** Device pixels per logical pixel (for blur and shadow sizes). */
  px: number;
  /** Background pictures by imageId or imageUrl. */
  images?: Map<string, CanvasImageSource>;
  /** Layer ids not to draw (the editor hides the one being typed into). */
  skip?: ReadonlySet<string>;
}

// ─── measurement ──────────────────────────────────────────────────────────────

let measureCtx: Ctx | null = null;
function measurer(): Ctx {
  if (!measureCtx) {
    const c =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(4, 4)
        : Object.assign(document.createElement('canvas'), { width: 4, height: 4 });
    measureCtx = c.getContext('2d') as Ctx;
  }
  return measureCtx;
}

let layouts = new WeakMap<StudioLayer, TextLayout>();
export function layoutOf(layer: StudioLayer): TextLayout | null {
  if (layer.kind !== 'text') return null;
  let l = layouts.get(layer);
  if (!l) {
    l = layoutText(layer, measurer());
    layouts.set(layer, l);
  }
  return l;
}
/** After fonts load, widths change: measure again. */
export function invalidateLayouts() {
  clearMeasureCache();
  layouts = new WeakMap();
}

/** Unrotated size of a layer in logical px (before its own scale). */
export function layerSize(layer: StudioLayer): { w: number; h: number } {
  if (layer.kind !== 'text') return { w: layer.w, h: layer.kind === 'sticker' ? layer.w : layer.h };
  const l = layoutOf(layer)!;
  const pad = boxPad(layer);
  return { w: l.w + pad.x * 2, h: l.h + pad.y * 2 };
}

function boxPad(layer: StudioLayer) {
  const s = layer.style.size;
  return layer.style.box === 'none' ? { x: s * 0.08, y: s * 0.04 } : { x: s * 0.38, y: s * 0.22 };
}

const unitsOf = (l: StudioLayer) => unitCount(layoutOf(l), layerUnit(l));
export const designSettledTime = (d: StudioDesign) => settledTime(d, unitsOf);

// ─── paint ────────────────────────────────────────────────────────────────────

interface PaintArgs {
  hue: number;
  shift: number;
  shimmer: boolean;
}

/**
 * A canvas paint for a fill over a box (x0,y0,w,h in the current coordinates). Shifts move
 * the gradient seamlessly (gradient flow, holographic); shimmer adds a moving light band.
 */
function paint(
  ctx: Ctx,
  f: StudioFill,
  x0: number,
  y0: number,
  w: number,
  h: number,
  a: PaintArgs,
): string | CanvasGradient {
  if (f.k === 'none') return 'rgba(0,0,0,0)';
  const stops: RGBA[] = (f.k === 'solid' ? [f.c] : f.stops).map((c) =>
    hueRotate(hexToRgba(c), a.hue),
  );
  if (f.k === 'solid' && !a.shimmer) return rgbaCss(stops[0]!);
  const cx = x0 + w / 2;
  const cy = y0 + h / 2;
  let g: CanvasGradient;
  if (f.k === 'grad' && f.radial) {
    g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) / 2 || 1);
  } else {
    const ang = (((f.k === 'grad' ? f.angle : 0) * Math.PI) / 180) as number;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2 || 1;
    g = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
  }
  const moving = a.shift !== 0 || a.shimmer;
  if (!moving) {
    stops.forEach((c, i) =>
      g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), rgbaCss(c)),
    );
    return g;
  }
  const N = 18;
  const band = (a.shift % 1) * 1.6 - 0.3;
  for (let i = 0; i <= N; i++) {
    const p = i / N;
    let c = colorAt(stops, a.shimmer ? p : p + a.shift, !a.shimmer);
    if (a.shimmer) {
      const k = Math.max(0, 1 - Math.abs(p - band) / 0.14);
      c = mix(c, [255, 255, 255, c[3]], k * 0.75);
    }
    g.addColorStop(p, rgbaCss(c));
  }
  return g;
}

// ─── shapes and boxes ─────────────────────────────────────────────────────────

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function shapePath(ctx: Ctx, s: StudioShape, w: number, h: number) {
  const x = -w / 2;
  const y = -h / 2;
  ctx.beginPath();
  switch (s) {
    case 'circle':
      ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      break;
    case 'ring':
      ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.ellipse(0, 0, w / 2.6, h / 2.6, 0, 0, Math.PI * 2, true);
      break;
    case 'square':
      ctx.rect(x, y, w, h);
      break;
    case 'rounded':
      roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.22);
      break;
    case 'line':
      roundRect(ctx, x, y, w, h, h / 2);
      break;
    case 'triangle':
      ctx.moveTo(0, y);
      ctx.lineTo(w / 2, h / 2);
      ctx.lineTo(x, h / 2);
      ctx.closePath();
      break;
    case 'diamond':
      ctx.moveTo(0, y);
      ctx.lineTo(w / 2, 0);
      ctx.lineTo(0, h / 2);
      ctx.lineTo(x, 0);
      ctx.closePath();
      break;
    case 'star':
    case 'burst': {
      const n = s === 'star' ? 5 : 12;
      const inner = s === 'star' ? 0.42 : 0.72;
      for (let k = 0; k < n * 2; k++) {
        const a = (k * Math.PI) / n - Math.PI / 2;
        const r = k % 2 === 0 ? 1 : inner;
        ctx.lineTo((Math.cos(a) * r * w) / 2, (Math.sin(a) * r * h) / 2);
      }
      ctx.closePath();
      break;
    }
    case 'heart':
      ctx.save();
      ctx.scale(w / 200, h / 200);
      ctx.moveTo(0, 70);
      ctx.bezierCurveTo(-200, -30, -90, -160, 0, -70);
      ctx.bezierCurveTo(90, -160, 200, -30, 0, 70);
      ctx.restore();
      ctx.closePath();
      break;
    case 'arrow':
      ctx.moveTo(x, -h * 0.15);
      ctx.lineTo(w * 0.15, -h * 0.15);
      ctx.lineTo(w * 0.15, y);
      ctx.lineTo(w / 2, 0);
      ctx.lineTo(w * 0.15, h / 2);
      ctx.lineTo(w * 0.15, h * 0.15);
      ctx.lineTo(x, h * 0.15);
      ctx.closePath();
      break;
    case 'blob': {
      const pts = 8;
      for (let k = 0; k <= pts; k++) {
        const a = (k / pts) * Math.PI * 2;
        const r = 0.82 + 0.18 * Math.sin(k * 2.3);
        const px = (Math.cos(a) * r * w) / 2;
        const py = (Math.sin(a) * r * h) / 2;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.quadraticCurveTo((Math.cos(a - 0.4) * w) / 2, (Math.sin(a - 0.4) * h) / 2, px, py);
      }
      ctx.closePath();
      break;
    }
  }
}

function drawBox(ctx: Ctx, layer: StudioLayer, L: TextLayout, a: PaintArgs) {
  const box: StudioBox = layer.style.box;
  if (box === 'none') return;
  const s = layer.style.size;
  const pad = boxPad(layer);
  const w = L.w + pad.x * 2;
  const h = L.h + pad.y * 2;
  const x = -w / 2;
  const y = -h / 2;
  const fillPaint = paint(ctx, layer.style.boxFill, x, y, w, h, { ...a, shimmer: false });
  ctx.save();
  ctx.globalAlpha *= layer.style.boxOpacity;
  ctx.fillStyle = fillPaint;
  ctx.strokeStyle = fillPaint;
  const perLine = (box === 'highlight' || box === 'marker') && L.lines.length > 0;
  if (perLine) {
    for (const ln of L.lines) {
      const lx = ln.x0 - s * 0.18;
      const lw = ln.x1 - ln.x0 + s * 0.36;
      if (box === 'highlight')
        roundRect(ctx, lx, ln.y - L.lineH * 0.46, lw, L.lineH * 0.92, s * 0.12);
      else {
        ctx.beginPath();
        ctx.moveTo(lx + s * 0.1, ln.y - s * 0.42);
        ctx.lineTo(lx + lw, ln.y - s * 0.5);
        ctx.lineTo(lx + lw - s * 0.1, ln.y + s * 0.44);
        ctx.lineTo(lx, ln.y + s * 0.5);
        ctx.closePath();
      }
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  switch (box) {
    case 'solid':
    case 'highlight':
    case 'marker':
      ctx.fillRect(x, y, w, h);
      break;
    case 'rounded':
      roundRect(ctx, x, y, w, h, s * 0.3);
      ctx.fill();
      break;
    case 'pill':
    case 'badge':
      roundRect(ctx, x, y, w, h, h / 2);
      ctx.fill();
      if (box === 'badge') {
        ctx.globalAlpha = Math.min(1, ctx.globalAlpha * 2);
        ctx.lineWidth = s * 0.05;
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        roundRect(ctx, x + s * 0.08, y + s * 0.08, w - s * 0.16, h - s * 0.16, h / 2);
        ctx.stroke();
      }
      break;
    case 'glass':
      roundRect(ctx, x, y, w, h, s * 0.35);
      ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = Math.max(1, s * 0.025);
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      break;
    case 'outline':
      ctx.globalAlpha = Math.max(ctx.globalAlpha, 0.9);
      ctx.lineWidth = s * 0.06;
      roundRect(ctx, x, y, w, h, s * 0.18);
      ctx.stroke();
      break;
    case 'frame':
      ctx.globalAlpha = Math.max(ctx.globalAlpha, 0.9);
      ctx.lineWidth = s * 0.04;
      ctx.strokeRect(x, y, w, h);
      ctx.strokeRect(x + s * 0.12, y + s * 0.12, w - s * 0.24, h - s * 0.24);
      break;
    case 'bubble':
    case 'callout':
      roundRect(ctx, x, y, w, h, s * 0.4);
      ctx.fill();
      ctx.beginPath();
      if (box === 'bubble') {
        ctx.moveTo(x + w * 0.18, y + h - 2);
        ctx.lineTo(x + w * 0.1, y + h + s * 0.45);
        ctx.lineTo(x + w * 0.34, y + h - 2);
      } else {
        ctx.moveTo(-s * 0.3, y + h - 2);
        ctx.lineTo(0, y + h + s * 0.4);
        ctx.lineTo(s * 0.3, y + h - 2);
      }
      ctx.closePath();
      ctx.fill();
      break;
  }
  ctx.restore();
}

// ─── layers ───────────────────────────────────────────────────────────────────

const canFilter = (ctx: Ctx) => typeof (ctx as { filter?: string }).filter === 'string';

/** Apply a unit's motion around the current origin; returns false when invisible. */
function applyState(ctx: Ctx, st: UnitState, size: number, px: number): boolean {
  if (st.o <= 0.001) return false;
  ctx.translate(st.x * size, st.y * size);
  if (st.r) ctx.rotate((st.r * Math.PI) / 180);
  const sx = st.s * st.sx2 * Math.cos((st.ry * Math.PI) / 180);
  const sy = st.s * st.sy2 * Math.cos((st.rx * Math.PI) / 180);
  if (Math.abs(sx) < 0.001 || Math.abs(sy) < 0.001) return false;
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
  if (st.sk) ctx.transform(1, 0, Math.tan((st.sk * Math.PI) / 180), 1, 0, 0);
  ctx.globalAlpha *= Math.min(1, st.o);
  if (st.b > 0.2) {
    if (canFilter(ctx)) ctx.filter = `blur(${(st.b * px).toFixed(1)}px)`;
    else ctx.globalAlpha *= 1 / (1 + st.b / 6);
  }
  return true;
}

function drawGlyphText(
  ctx: Ctx,
  layer: StudioLayer,
  ch: string,
  font: string,
  fillStyle: string | CanvasGradient,
  st: UnitState,
  px: number,
  size: number,
  hasFill: boolean,
) {
  const s = layer.style;
  ctx.font = font;
  // 3D extrusion
  if (s.depth) {
    const steps = Math.min(14, Math.ceil(s.depth.d / 2));
    const base = hexToRgba(s.depth.c);
    for (let k = steps; k >= 1; k--) {
      const off = (s.depth.d * k) / steps;
      ctx.fillStyle = rgbaCss(mix(base, [0, 0, 0, base[3]], (k / steps) * 0.35));
      ctx.fillText(ch, off * 0.7, off);
    }
  }
  // Shadow (moving shadow adds its offset)
  if (s.shadow || st.shx || st.shy) {
    const sh = s.shadow ?? { c: '#00000080', blur: 10, x: 0, y: 0 };
    ctx.save();
    ctx.shadowColor = sh.c;
    ctx.shadowBlur = sh.blur * px;
    ctx.shadowOffsetX = (sh.x + st.shx * size) * px;
    ctx.shadowOffsetY = (sh.y + st.shy * size) * px;
    ctx.fillStyle = hasFill ? fillStyle : sh.c;
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }
  // Glow
  if (s.glow && st.glow > 0.02) {
    ctx.save();
    ctx.shadowColor = s.glow.c;
    ctx.shadowBlur = s.glow.size * st.glow * px;
    ctx.fillStyle = hasFill ? fillStyle : s.glow.c;
    ctx.globalAlpha *= Math.min(1, 0.6 + st.glow * 0.3);
    ctx.fillText(ch, 0, 0);
    if (st.glow > 1.2) ctx.fillText(ch, 0, 0);
    ctx.restore();
  }
  // Outline
  if (s.outline) {
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = s.outline.w * (hasFill ? 2 : 1);
    ctx.strokeStyle = s.outline.c;
    if (s.glow && !hasFill) {
      ctx.shadowColor = s.glow.c;
      ctx.shadowBlur = s.glow.size * st.glow * px * 0.6;
    }
    ctx.strokeText(ch, 0, 0);
    ctx.shadowBlur = 0;
  }
  if (hasFill) {
    ctx.fillStyle = fillStyle;
    ctx.fillText(ch, 0, 0);
  }
  // Glitch: red/cyan split
  if (st.fx > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= 0.55 * st.fx;
    ctx.fillStyle = '#FF0040';
    ctx.fillText(ch, size * 0.04 * st.fx, 0);
    ctx.fillStyle = '#00E5FF';
    ctx.fillText(ch, -size * 0.04 * st.fx, 0);
    ctx.restore();
  }
}

function drawText(ctx: Ctx, layer: StudioLayer, design: StudioDesign, o: DrawOptions) {
  const L = layoutOf(layer)!;
  const unit = layerUnit(layer);
  const n = unitCount(L, unit);
  const T = layerTiming(layer, design, n);
  const size = layer.style.size;
  const shimmerLoop = T.loopPreset?.fx === 'shimmer';
  const sweepIn = T.inPreset?.fx === 'sweep';
  const block = unitState(layer, T, 0, 1, o.t, o.still);
  const blockOnly = unit === 'block';
  ctx.save();
  if (blockOnly && !applyState(ctx, block, size, o.px)) {
    ctx.restore();
    return;
  }
  const bw = L.w;
  const bh = L.h;
  const x0 = -bw / 2;
  const y0 = -bh / 2;
  {
    // The box arrives with the first word or letter.
    const first = blockOnly ? block : unitState(layer, T, 0, n, o.t, o.still);
    ctx.save();
    ctx.globalAlpha *= blockOnly ? 1 : Math.min(1, first.o);
    drawBox(ctx, layer, L, { hue: block.hue, shift: 0, shimmer: false });
    ctx.restore();
  }
  if (blockOnly && block.clip < 1) {
    ctx.beginPath();
    ctx.rect(x0 - size, y0 - size, (bw + size * 2) * block.clip, bh + size * 2);
    ctx.clip();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const baseAlpha = ctx.globalAlpha;
  for (const g of L.glyphs) {
    if (g.space) continue;
    const st = blockOnly ? block : unitState(layer, T, unitIndex(g, unit), n, o.t, o.still);
    ctx.save();
    ctx.globalAlpha = baseAlpha;
    ctx.translate(g.x, g.y);
    if (g.rot) ctx.rotate(g.rot);
    if (!blockOnly && !applyState(ctx, st, size, o.px)) {
      ctx.restore();
      continue;
    }
    const f = g.fill ?? layer.style.fill;
    const hue = st.hue;
    const shift = (blockOnly ? block.shift : st.shift) % 1;
    const shimmer = shimmerLoop || (sweepIn && (blockOnly ? block.clip : st.clip) < 1);
    const fillStyle = paint(ctx, f, x0 - g.x, y0 - g.y, bw, bh, { hue, shift, shimmer });
    drawGlyphText(ctx, layer, g.ch, g.font, fillStyle, st, o.px, size, f.k !== 'none');
    if (g.underline || layer.style.strike) {
      ctx.fillStyle = f.k === 'none' ? (layer.style.outline?.c ?? '#FFFFFF') : fillStyle;
      const th = Math.max(2, size * 0.06);
      if (g.underline) ctx.fillRect(-g.w / 2, size * 0.45, g.w, th);
      if (layer.style.strike) ctx.fillRect(-g.w / 2, -th / 2, g.w, th);
    }
    ctx.restore();
  }
  // Animated underline under the whole text.
  if (block.ul > 0 || (!blockOnly && T.loopPreset?.id === 'underline')) {
    const ul = blockOnly ? block.ul : unitState(layer, T, 0, 1, o.t, o.still).ul;
    if (ul > 0) {
      ctx.fillStyle = paint(
        ctx,
        layer.style.fill.k === 'none'
          ? { k: 'solid', c: layer.style.outline?.c ?? '#FFFFFF' }
          : layer.style.fill,
        x0,
        y0,
        bw,
        bh,
        { hue: block.hue, shift: 0, shimmer: false },
      );
      const th = Math.max(3, size * 0.08);
      ctx.fillRect(x0, bh / 2 + size * 0.05, bw * ul, th);
    }
  }
  if (layer.anim.particles !== 'none')
    drawParticles(
      ctx,
      layer.anim.particles,
      { x: x0 - size * 0.6, y: y0 - size * 0.8, w: bw + size * 1.2, h: bh + size * 1.6 },
      o.t,
      size * 0.06,
    );
  ctx.restore();
}

const EMOJI_FONT =
  '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif';

function drawOther(ctx: Ctx, layer: StudioLayer, design: StudioDesign, o: DrawOptions) {
  const T = layerTiming(layer, design, 1);
  const st = unitState(layer, T, 0, 1, o.t, o.still);
  const size = layer.w;
  ctx.save();
  if (!applyState(ctx, st, size * 0.6, o.px)) {
    ctx.restore();
    return;
  }
  ctx.globalAlpha *= layer.style.opacity;
  if (layer.kind === 'sticker') {
    ctx.font = `${Math.round(size * 0.82)}px ${EMOJI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (layer.style.shadow) {
      ctx.shadowColor = layer.style.shadow.c;
      ctx.shadowBlur = layer.style.shadow.blur * o.px;
      ctx.shadowOffsetY = layer.style.shadow.y * o.px;
    }
    ctx.fillText(layer.text || '✨', 0, size * 0.04);
  } else if (layer.shape) {
    const h = layer.h;
    ctx.fillStyle = paint(ctx, layer.style.fill, -size / 2, -h / 2, size, h, {
      hue: st.hue,
      shift: st.shift % 1,
      shimmer: T.loopPreset?.fx === 'shimmer',
    });
    if (layer.style.glow) {
      ctx.shadowColor = layer.style.glow.c;
      ctx.shadowBlur = layer.style.glow.size * st.glow * o.px;
    }
    if (layer.shape === 'heart') {
      heart(ctx, 0, h * 0.05, Math.min(size, h) * 0.5);
    } else {
      shapePath(ctx, layer.shape, size, h);
      ctx.fill(layer.shape === 'ring' ? 'evenodd' : 'nonzero');
    }
    if (layer.style.outline) {
      ctx.shadowBlur = 0;
      ctx.lineWidth = layer.style.outline.w;
      ctx.strokeStyle = layer.style.outline.c;
      ctx.stroke();
    }
  }
  if (layer.anim.particles !== 'none')
    drawParticles(
      ctx,
      layer.anim.particles,
      { x: -size, y: -size, w: size * 2, h: size * 2 },
      o.t,
      size * 0.03,
    );
  ctx.restore();
}

// ─── background ───────────────────────────────────────────────────────────────

function drawPattern(ctx: Ctx, d: StudioDesign, w: number, h: number, t: number) {
  const b = d.background;
  if (b.pattern === 'none') return;
  const off = b.animated ? (t / 40) % 80 : 0;
  ctx.save();
  ctx.fillStyle = b.patternColor;
  ctx.strokeStyle = b.patternColor;
  ctx.globalAlpha = 0.14;
  switch (b.pattern) {
    case 'dots':
      for (let y = -80 + off; y < h + 80; y += 54)
        for (let x = -80 + off; x < w + 80; x += 54) {
          ctx.beginPath();
          ctx.arc(x, y, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      break;
    case 'grid':
      ctx.lineWidth = 2;
      for (let x = -80 + off; x < w + 80; x += 80) ctx.fillRect(x, 0, 2, h);
      for (let y = -80 + off; y < h + 80; y += 80) ctx.fillRect(0, y, w, 2);
      break;
    case 'stripes':
      ctx.lineWidth = 26;
      for (let x = -h + off; x < w + h; x += 90) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + h, h);
        ctx.stroke();
      }
      break;
    case 'waves':
      ctx.lineWidth = 5;
      for (let y = 0; y < h + 60; y += 70) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 20) ctx.lineTo(x, y + Math.sin(x / 60 + y + off / 12) * 16);
        ctx.stroke();
      }
      break;
    case 'rays': {
      const cx = w / 2;
      const cy = h / 2;
      const R = Math.hypot(w, h);
      ctx.globalAlpha = 0.1;
      const rot = b.animated ? t / 9000 : 0;
      for (let k = 0; k < 24; k += 2) {
        const a1 = (k / 24) * Math.PI * 2 + rot;
        const a2 = ((k + 1) / 24) * Math.PI * 2 + rot;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R);
        ctx.lineTo(cx + Math.cos(a2) * R, cy + Math.sin(a2) * R);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'bokeh':
      for (let k = 0; k < 18; k++) {
        const r = 40 + ((k * 37) % 90);
        const x = ((k * 211) % w) + Math.sin(t / 3000 + k) * (b.animated ? 30 : 0);
        const y = ((k * 397) % h) + Math.cos(t / 3500 + k) * (b.animated ? 30 : 0);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, b.patternColor);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      break;
    case 'noise':
      ctx.globalAlpha = 0.07;
      for (let k = 0; k < 1400; k++) {
        const x = (Math.sin(k * 91.7) * 0.5 + 0.5) * w;
        const y = (Math.sin(k * 47.3 + 1) * 0.5 + 0.5) * h;
        ctx.fillRect(x, y, 3, 3);
      }
      break;
  }
  ctx.restore();
}

function drawBackground(ctx: Ctx, d: StudioDesign, w: number, h: number, o: DrawOptions) {
  const b = d.background;
  const shift = b.animated && !o.still ? (o.t / 9000) % 1 : 0;
  ctx.fillStyle =
    b.fill.k === 'none'
      ? '#000000'
      : paint(ctx, b.fill, 0, 0, w, h, { hue: 0, shift, shimmer: false });
  ctx.fillRect(0, 0, w, h);
  const img = o.images?.get(b.imageId ?? '') ?? o.images?.get(b.imageUrl ?? '');
  if (img) {
    const iw = (img as { width: number }).width;
    const ih = (img as { height: number }).height;
    if (iw && ih) {
      const k = Math.max(w / iw, h / ih);
      ctx.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
      if (b.dim > 0) {
        ctx.fillStyle = `rgba(0,0,0,${b.dim})`;
        ctx.fillRect(0, 0, w, h);
      }
    }
  }
  drawPattern(ctx, d, w, h, o.still ? 0 : o.t);
  if (b.particles !== 'none')
    drawParticles(ctx, b.particles, { x: 0, y: 0, w, h }, o.still ? 1200 : o.t, w / 260);
}

/**
 * Draw a whole design. The context must already be scaled so one unit is one logical pixel
 * (see `fitContext`); `o.px` is how many device pixels that is.
 */
export function drawDesign(ctx: Ctx, d: StudioDesign, o: DrawOptions) {
  const { w, h } = studioSize(d);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  drawBackground(ctx, d, w, h, o);
  const t = o.still ? designSettledTime(d) : o.t;
  const opts = { ...o, t };
  for (const layer of d.layers) {
    if (layer.hidden || o.skip?.has(layer.id)) continue;
    ctx.save();
    ctx.translate(layer.x, layer.y);
    if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
    if (layer.scale !== 1) ctx.scale(layer.scale, layer.scale);
    if (layer.kind === 'text') {
      ctx.globalAlpha = layer.style.opacity;
      drawText(ctx, layer, d, opts);
    } else drawOther(ctx, layer, d, opts);
    ctx.restore();
  }
  ctx.restore();
}

/** Resting state, exported for tests. */
export { REST };
