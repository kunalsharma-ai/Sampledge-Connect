import type { StudioFill, StudioLayer } from '@sampledge/contracts';
import { fontCss } from './fonts.js';

export interface Glyph {
  ch: string;
  /** Centre of the glyph, layer-local (origin = layer centre), logical px. */
  x: number;
  y: number;
  w: number;
  /** Rotation in radians (curved text). */
  rot: number;
  line: number;
  word: number;
  letter: number;
  space: boolean;
  font: string;
  fill: StudioFill | null;
  underline: boolean;
}

export interface TextLayout {
  glyphs: Glyph[];
  lines: { y: number; x0: number; x1: number }[];
  w: number;
  h: number;
  words: number;
  letters: number;
  size: number;
  lineH: number;
}

type Measurer = { font: string; measureText(t: string): { width: number } };
const widthCache = new Map<string, number>();
function measure(ctx: Measurer, font: string, ch: string): number {
  const key = `${font}|${ch}`;
  const hit = widthCache.get(key);
  if (hit !== undefined) return hit;
  ctx.font = font;
  const w = ctx.measureText(ch).width;
  widthCache.set(key, w);
  return w;
}
/** Forget measured widths (after a web font finishes loading). */
export const clearMeasureCache = () => widthCache.clear();

function applyCase(text: string, c: StudioLayer['style']['case']): string[] {
  const chars = Array.from(text);
  if (c === 'upper') return chars.map((ch) => ch.toUpperCase());
  if (c === 'lower') return chars.map((ch) => ch.toLowerCase());
  if (c === 'title') {
    let start = true;
    return chars.map((ch) => {
      const o = start ? ch.toUpperCase() : ch.toLowerCase();
      start = /\s/.test(ch);
      return o;
    });
  }
  return chars;
}

/** Lay out a text layer: wrapping, spacing, alignment, curved and vertical text. */
export function layoutText(layer: StudioLayer, ctx: Measurer): TextLayout {
  const st = layer.style;
  const size = st.size;
  const ls = st.letterSpacing * size;
  const lineH = st.lineHeight * size;
  const chars = applyCase(layer.text || ' ', st.case);
  // Per-character style from runs (indexes are code points of the original text).
  const per = chars.map((ch, i) => {
    let fill: StudioFill | null = null;
    let weight = st.weight;
    let italic = st.italic;
    let underline = st.underline;
    for (const r of layer.runs)
      if (i >= r.from && i < r.to) {
        if (r.fill) fill = r.fill;
        if (r.weight !== undefined) weight = r.weight;
        if (r.italic !== undefined) italic = r.italic;
        if (r.underline !== undefined) underline = r.underline;
      }
    const font = fontCss(st.font, weight, italic, size);
    return { ch, fill, font, underline, w: measure(ctx, font, ch) + ls };
  });

  const glyphs: Glyph[] = [];
  let word = -1;
  let letter = 0;
  let inWord = false;
  const mk = (i: number, x: number, y: number, line: number, rot = 0): Glyph => {
    const p = per[i]!;
    const space = /\s/.test(p.ch);
    if (!space && !inWord) word++;
    inWord = !space;
    return {
      ch: p.ch,
      x,
      y,
      w: p.w,
      rot,
      line,
      word: Math.max(0, word),
      letter: space ? letter : letter++,
      space,
      font: p.font,
      fill: p.fill,
      underline: p.underline,
    };
  };

  // Curved: one line around an arc.
  if (st.curve !== 0 && !st.vertical) {
    const total = per.reduce((s, p) => s + p.w, 0);
    const R = total / ((Math.abs(st.curve) / 100) * 2 * Math.PI);
    const sign = st.curve > 0 ? 1 : -1;
    let cx = -total / 2;
    per.forEach((p, i) => {
      if (p.ch === '\n') return;
      const th = (cx + p.w / 2) / R;
      cx += p.w;
      const x = R * Math.sin(th);
      const y = sign * R * (1 - Math.cos(th));
      glyphs.push(mk(i, x, y, 0, sign * th));
    });
    const ys = glyphs.map((g) => g.y);
    const xs = glyphs.map((g) => g.x);
    const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
    for (const g of glyphs) g.y -= midY;
    const w = Math.max(...xs) - Math.min(...xs) + size;
    const h = Math.max(...ys) - Math.min(...ys) + lineH;
    return { glyphs, lines: [], w, h, words: word + 1, letters: letter, size, lineH };
  }

  // Vertical: each line is a column, letters stacked.
  if (st.vertical) {
    const cols: number[][] = [[]];
    per.forEach((p, i) => (p.ch === '\n' ? cols.push([]) : cols[cols.length - 1]!.push(i)));
    const colW = size * 1.15;
    const step = lineH * 0.95 + ls;
    const maxN = Math.max(...cols.map((c) => c.length));
    cols.forEach((c, ci) => {
      const x = (ci - (cols.length - 1) / 2) * colW;
      c.forEach((i, k) => glyphs.push(mk(i, x, (k - (maxN - 1) / 2) * step, ci)));
    });
    return {
      glyphs,
      lines: [],
      w: cols.length * colW,
      h: maxN * step,
      words: word + 1,
      letters: letter,
      size,
      lineH,
    };
  }

  // Straight: greedy word wrap inside the layer width.
  const maxW = Math.max(size, layer.w);
  const lines: number[][] = [];
  let cur: number[] = [];
  let curW = 0;
  let i = 0;
  while (i < per.length) {
    const p = per[i]!;
    if (p.ch === '\n') {
      lines.push(cur);
      cur = [];
      curW = 0;
      i++;
      continue;
    }
    // Take a whole word (or a run of spaces).
    const sp = /\s/.test(p.ch);
    let j = i;
    let ww = 0;
    while (j < per.length && per[j]!.ch !== '\n' && /\s/.test(per[j]!.ch) === sp) ww += per[j++]!.w;
    const idx = Array.from({ length: j - i }, (_, k) => i + k);
    if (!sp && curW + ww > maxW && cur.length) {
      // Drop trailing spaces before wrapping.
      while (cur.length && /\s/.test(per[cur[cur.length - 1]!]!.ch)) curW -= per[cur.pop()!]!.w;
      lines.push(cur);
      cur = [];
      curW = 0;
    }
    if (!sp && ww > maxW) {
      // A word longer than the box: break it by letters.
      for (const k of idx) {
        if (curW + per[k]!.w > maxW && cur.length) {
          lines.push(cur);
          cur = [];
          curW = 0;
        }
        cur.push(k);
        curW += per[k]!.w;
      }
    } else if (!(sp && cur.length === 0 && lines.length > 0)) {
      cur.push(...idx);
      curW += ww;
    }
    i = j;
  }
  lines.push(cur);
  const lineBoxes: TextLayout['lines'] = [];
  let widest = 0;
  const n = lines.length;
  lines.forEach((ln, li) => {
    const lw = ln.reduce((s, k) => s + per[k]!.w, 0) - (ln.length ? ls : 0);
    widest = Math.max(widest, lw);
    const y = (li - (n - 1) / 2) * lineH;
    const x0 = st.align === 'left' ? -maxW / 2 : st.align === 'right' ? maxW / 2 - lw : -lw / 2;
    let x = x0;
    for (const k of ln) {
      const p = per[k]!;
      glyphs.push(mk(k, x + (p.w - ls) / 2, y, li));
      x += p.w;
    }
    lineBoxes.push({ y, x0, x1: x0 + lw });
  });
  // Alignment is inside the wrap width; the box hugs the text for centre, else the full width.
  const w = st.align === 'center' ? widest : maxW;
  return {
    glyphs,
    lines: lineBoxes,
    w,
    h: n * lineH,
    words: word + 1,
    letters: letter,
    size,
    lineH,
  };
}

/** How many animation units a layout has for a split. */
export function unitCount(l: TextLayout | null, unit: 'block' | 'word' | 'letter'): number {
  if (!l || unit === 'block') return 1;
  return Math.max(1, unit === 'word' ? l.words : l.letters);
}
export const unitIndex = (g: Glyph, unit: 'block' | 'word' | 'letter') =>
  unit === 'block' ? 0 : unit === 'word' ? g.word : g.letter;
