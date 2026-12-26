import type { PartMotion } from './icon-art.js';
import { contrastRatio, mix, parseHex, relativeLuminance } from './color.js';

/**
 * Draws one icon in one style (Iconverse Studio, docs/iconverse.md). An icon is a list of parts
 * with a role (body, line, detail); a style is a recipe that says how each role is painted. The
 * result is plain data: the web turns it into SVG whose colours are CSS variables, the phone into
 * react-native-svg with real colours, so both always look the same.
 */
export type DrawPart =
  | readonly [role: 'b' | 'l' | 'd', d: string, motion?: PartMotion]
  | readonly [role: 'b' | 'l' | 'd', tag: string, attrs: Readonly<Record<string, string>>];

/**
 * A colour in a recipe: p primary, s secondary, a accent, o readable on primary, w white, k black;
 * `p+w40` is primary with 40% white.
 */
export type Tone = string;
export type Paint = Tone | { grad: number } | 'none';
export interface DrawGradient {
  /** Direction in degrees added to the icon's own angle. */
  angle: number;
  stops: [offset: number, tone: Tone, opacity: number][];
}
export interface DrawNode {
  tag: string;
  attrs: Record<string, string>;
  fill: Paint;
  stroke: Paint;
  width: number;
  opacity: number;
  square: boolean;
  dash?: string;
  /** Extra transform of this layer (shadows, extrusion, frames). */
  transform?: string;
  motion?: PartMotion;
  /** Main outline: "Drawing lines" plays on it. */
  outline: boolean;
}
export interface IconDrawing {
  gradients: DrawGradient[];
  nodes: DrawNode[];
  /** Shapes cut out of everything in `nodes` (solid icons). */
  cut: DrawNode[];
}

const WHOLE = 'M0 0';
const shape = (p: DrawPart): { tag: string; attrs: Record<string, string>; motion?: PartMotion } =>
  typeof p[2] === 'object'
    ? { tag: p[1], attrs: Object.fromEntries(Object.entries(p[2]).filter(([k]) => k !== 'k')) }
    : { tag: 'path', attrs: { d: p[1] }, ...(p[2] ? { motion: p[2] as PartMotion } : {}) };

/** How much fitParts() enlarged this part: line widths are divided by it to stay as chosen. */
const scaleOf = (p: DrawPart) => (typeof p[2] === 'object' ? Number(p[2].k) || 1 : 1);

interface Opts {
  opacity?: number;
  transform?: string;
  square?: boolean;
  dash?: string;
  outline?: boolean;
}

export function drawIcon(parts: readonly DrawPart[], style: string, stroke = 2): IconDrawing {
  const out: IconDrawing = { gradients: [], nodes: [], cut: [] };
  const B = parts.filter((p) => p[0] === 'b');
  const L = parts.filter((p) => p[0] === 'l');
  const D = parts.filter((p) => p[0] === 'd');
  const grad = (angle: number, ...stops: (readonly [number, Tone, number?])[]): Paint => {
    out.gradients.push({ angle, stops: stops.map(([o, t, a]) => [o, t, a ?? 1]) });
    return { grad: out.gradients.length - 1 };
  };
  const node = (p: DrawPart, fill: Paint, line: Paint, width: number, o: Opts): DrawNode => ({
    ...shape(p),
    fill,
    stroke: line,
    width: width / scaleOf(p),
    opacity: o.opacity ?? 1,
    square: !!o.square,
    outline: !!o.outline,
    ...(o.transform ? { transform: o.transform } : {}),
    ...(o.dash ? { dash: o.dash } : {}),
  });
  const fill = (ps: readonly DrawPart[], paint: Paint, o: Opts = {}) => {
    for (const p of ps) out.nodes.push(node(p, paint, 'none', 0, o));
  };
  const line = (ps: readonly DrawPart[], paint: Paint, width = stroke, o: Opts = {}) => {
    for (const p of ps) out.nodes.push(node(p, 'none', paint, width, { outline: true, ...o }));
  };
  const soft: Opts = { outline: false };

  switch (style) {
    case 'thin':
      line(parts, 'p', stroke * 0.55);
      break;
    case 'rounded':
      line(parts, 'p', stroke * 1.28);
      break;
    case 'bold':
      line(parts, 'p', stroke * 1.55);
      break;
    case 'geometric':
      line(parts, 'p', stroke, { square: true });
      break;
    case 'solid':
      fill(B, 'p');
      line(B, 'p', stroke * 0.7, soft);
      line(L, 'p', stroke * 1.15);
      if (B.length)
        for (const p of D) out.cut.push(node(p, 'none', 'k', stroke * 0.85, { outline: true }));
      else line(D, 'p', stroke);
      break;
    case 'twotone':
      fill(B, 's', { opacity: 0.38 });
      line(parts, 'p');
      break;
    case 'multicolor':
      fill(B, 's');
      line([...B, ...L], 'p');
      line(D, 'a');
      break;
    case 'gradient': {
      const g = grad(0, [0, 'p'], [0.55, 's'], [1, 'a']);
      fill(B, g, { opacity: 0.22 });
      line(parts, g, stroke * 1.05);
      break;
    }
    case 'glass3d': {
      fill(B, 'k', { opacity: 0.16, transform: 'translate(0.5 1.1)' });
      fill(B, grad(20, [0, 'p+w45', 0.95], [0.5, 'p', 0.84], [1, 'p+k18', 0.92]));
      fill(B, grad(35, [0, 'w', 0.6], [0.45, 'w', 0.05], [1, 'w', 0]));
      line(B, 'w', stroke * 0.4, { opacity: 0.8, outline: false });
      line(L, grad(0, [0, 'p+w30'], [1, 'p+k10']), stroke * 1.1);
      line(D, B.length ? 'o' : 'p', stroke * 0.9);
      break;
    }
    case 'glossy': {
      const body = grad(45, [0, 'p+w30'], [0.5, 'p'], [1, 'p+k28']);
      fill(B, 'k', { opacity: 0.2, transform: 'translate(0.4 1)' });
      fill(B, body);
      line(B, body, stroke * 0.5, soft);
      fill(B, grad(45, [0, 'w', 0.7], [0.42, 'w', 0.12], [0.46, 'w', 0]));
      line(L, body, stroke * 1.25);
      line(D, B.length ? 'o' : 'p', stroke * 0.95);
      break;
    }
    case 'metallic': {
      const metal = grad(
        10,
        [0, 'p+w70'],
        [0.28, 'p+w15'],
        [0.5, 'p+k18'],
        [0.68, 'p+w45'],
        [1, 'p+k30'],
      );
      fill(B, metal);
      line(B, 'p+k45', stroke * 0.35, soft);
      line(L, metal, stroke * 1.25);
      line(D, B.length ? 'o' : 'p', stroke * 0.9);
      break;
    }
    case 'chrome': {
      const chrome = grad(
        45,
        [0, 'p+w92'],
        [0.38, 'p+w55'],
        [0.5, 'p+k45'],
        [0.53, 'p+w80'],
        [0.8, 'p+w20'],
        [1, 'p+w70'],
      );
      fill(B, chrome);
      line(B, 'p+k50', stroke * 0.35, soft);
      line(L, 'p+k40', stroke * 1.45, soft);
      line(L, chrome, stroke * 1.05);
      line(D, B.length ? 'p+k68' : 'p', stroke * 0.9);
      break;
    }
    case 'softshadow':
      fill(B, 'p', { opacity: 0.24, transform: 'translate(1.3 1.7)' });
      line(L, 'p', stroke, { opacity: 0.24, transform: 'translate(1.3 1.7)', outline: false });
      fill(B, grad(45, [0, 'p+w18'], [1, 'p']));
      line(L, 'p', stroke * 1.1);
      line(D, B.length ? 'o' : 'p', stroke * 0.9);
      break;
    case 'isometric': {
      const at = (i: number) =>
        `matrix(0.74 0.3 0 0.86 ${(4.6 - i * 0.62).toFixed(2)} ${(-1.7 + i * 0.36).toFixed(2)})`;
      for (let i = 4; i >= 1; i--) {
        fill(B, 'p+k42', { transform: at(i) });
        line([...B, ...L], 'p+k42', stroke, { transform: at(i), outline: false });
      }
      const top = grad(45, [0, 'p+w28'], [1, 'p']);
      fill(B, top, { transform: at(0) });
      line([...B, ...L], top, stroke, { transform: at(0) });
      line(D, B.length ? 'o' : 'p', stroke * 0.95, { transform: at(0) });
      break;
    }
    case 'neon':
      fill(B, 'p', { opacity: 0.12 });
      line(parts, 'p', stroke * 3, { opacity: 0.16, outline: false });
      line(parts, 'p', stroke * 1.9, { opacity: 0.34, outline: false });
      line(parts, 'p+w22', stroke * 0.85);
      break;
    case 'cyber':
      line(parts, 's', stroke * 0.9, {
        opacity: 0.8,
        transform: 'translate(-0.75 0.2)',
        square: true,
        outline: false,
      });
      line(parts, 'a', stroke * 0.9, {
        opacity: 0.8,
        transform: 'translate(0.75 -0.2)',
        square: true,
        outline: false,
      });
      line(parts, 'p', stroke * 0.9, { square: true });
      break;
    case 'hologram': {
      const g = grad(0, [0, 'p'], [0.33, 's'], [0.66, 'a'], [1, 'p']);
      fill(B, g, { opacity: 0.34 });
      fill(B, grad(60, [0, 'w', 0.55], [0.4, 'w', 0], [0.6, 'w', 0.35], [1, 'w', 0]));
      line(parts, g, stroke);
      break;
    }
    case 'electric': {
      const g = grad(0, [0, 'a'], [0.5, 'p'], [1, 's']);
      fill(B, g, { opacity: 0.24 });
      line(parts, g, stroke * 2.4, { opacity: 0.2, outline: false });
      line(parts, g, stroke * 1.15);
      break;
    }
    case 'hud': {
      const inner = 'translate(12 12) scale(0.7) translate(-12 -12)';
      fill(B, 'p', { opacity: 0.16, transform: inner });
      line(parts, 'p', stroke, { square: true, transform: inner });
      line(
        [['l', 'M1.500 6V1.500H6M18 1.500h4.500V6M22.500 18v4.500H18M6 22.500H1.500V18']],
        'a',
        stroke * 0.7,
        { square: true, outline: false },
      );
      break;
    }
    case 'digital':
      fill(B, 'p', { opacity: 0.14 });
      line(parts, 'p', stroke * 0.55, { opacity: 0.45, outline: false });
      line(parts, 'p', stroke * 1.05, { square: true, dash: '1.500 1.300' });
      break;
    case 'colorful': {
      const g = grad(0, [0, 'p'], [1, 'a']);
      fill(B, g);
      line(B, g, stroke * 0.5, soft);
      line(L, grad(0, [0, 's'], [1, 'p']), stroke * 1.2);
      line(D, B.length ? 'o' : 'p', stroke * 0.95);
      break;
    }
    case 'pastel':
      fill(B, 's+w55');
      line(parts, 'p+w12', stroke * 0.85);
      break;
    case 'vibrant':
      fill(B, 'p');
      line(B, 'p+k22', stroke * 0.45, soft);
      line(L, 's', stroke * 1.25);
      line(D, B.length ? 'o' : 's', stroke);
      break;
    case 'glassmorph':
      fill([['b', 'M10.500 8a6 6 0 1 0 12 0a6 6 0 1 0-12 0z']], grad(45, [0, 's'], [1, 'a']));
      fill(B, grad(45, [0, 'p+w70', 0.78], [1, 'p+w35', 0.62]));
      line(B, 'w', stroke * 0.4, { opacity: 0.7, outline: false });
      line([...L, ...D], 'p', stroke * 0.95);
      if (!L.length && !D.length) line(B, 'p', stroke * 0.7);
      break;
    case 'soft3d': {
      const puff = grad(50, [0, 'p+w42'], [0.5, 'p'], [1, 'p+k22']);
      fill(B, 'k', { opacity: 0.18, transform: 'translate(0.5 1.500)' });
      fill(B, puff);
      line(B, puff, stroke * 1.05, soft);
      line(L, 'k', stroke * 1.6, {
        opacity: 0.16,
        transform: 'translate(0.4 1.200)',
        outline: false,
      });
      line(L, puff, stroke * 1.65);
      line(D, B.length ? 'o' : 'p', stroke * 1.1);
      break;
    }
    case 'corporate':
      fill(B, 'p');
      line(B, 'p', stroke * 0.45, { square: true, outline: false });
      line(L, 'p', stroke, { square: true });
      line(D, B.length ? 'o' : 'p', stroke * 0.8, { square: true });
      break;
    case 'executive':
      fill(B, grad(45, [0, 'p'], [1, 'p+k22']));
      line(B, 'a', stroke * 0.5, soft);
      line(L, 'a', stroke);
      line(D, 'a+k25', stroke * 0.85);
      break;
    default:
      line(parts, 'p');
  }
  if (!out.nodes.length) line([['l', WHOLE]], 'p');
  return out;
}

// ── Colours ──

export interface IconPalette {
  p: string;
  s: string;
  a: string;
  /** Readable on `p` (details drawn on a filled body). */
  o: string;
  /** Container fill and its second tone; null = nothing behind the icon. */
  c: string | null;
  b: string | null;
  /** Border and glow. */
  bd: string;
  g: string;
}
/** The colours an icon falls back to where it stands: its section's, or the theme's. */
export interface IconBase {
  main: string;
  second: string;
  third: string;
  /** Readable on the page itself. */
  ink: string;
  /** Readable on `main`. */
  fg: string;
  surface: string;
  text: string;
  dark: boolean;
}
export interface LookColors {
  primary?: string | null;
  secondary?: string | null;
  accent?: string | null;
  container?: string | null;
  background?: string | null;
  border?: string | null;
  glow?: string | null;
}

/**
 * The colours of a tile's icon drawn without its tile (a small icon in a row of text): the
 * tile's own colour, or the drawing's when the tile is too close to the page (light on black).
 */
export function inlineIconColors(c: LookColors | null | undefined, surface: string): LookColors {
  const reads = (x: string | null | undefined) => !!x && contrastRatio(x, surface) >= 3;
  const swap = !!c?.container && !reads(c.container) && reads(c.primary);
  return swap
    ? { primary: c.primary, secondary: c.secondary, accent: c.accent }
    : { primary: c?.container ?? null, secondary: c?.background ?? null };
}

/** Containers painted in full colour: the icon on them is light. */
const FILLED = new Set([
  'circle',
  'rounded',
  'square',
  'gradient-circle',
  'raised',
  'soft',
  'animated-gradient',
]);
const safe = (hex: string | null | undefined, or: string) => {
  try {
    return hex ? (parseHex(hex), hex) : or;
  } catch {
    return or;
  }
};

/** Every colour of an icon: the ones chosen, the rest worked out so the icon stays readable. */
export function iconPalette(
  container: string,
  colors: LookColors | null | undefined,
  base: IconBase,
): IconPalette {
  const ch = colors ?? {};
  let c: string | null;
  let b: string | null;
  let p: string;
  let s: string;
  let a: string;
  if (FILLED.has(container)) {
    c = safe(ch.container, base.main);
    b = safe(ch.background, ch.container ? mix(c, '#000000', 0.22) : base.second);
    const light = ch.container ? relativeLuminance(c) > 0.3 : base.fg.toLowerCase() !== '#ffffff';
    p = safe(ch.primary, ch.container ? (light ? '#111827' : '#FFFFFF') : base.fg);
    s = safe(ch.secondary, mix(p, c, 0.3));
    a = safe(ch.accent, light ? mix(c, '#000000', 0.5) : mix('#FFFFFF', '#FDE68A', 0.8));
  } else if (container === 'neon') {
    c = safe(ch.container, mix(base.main, '#05070F', 0.88));
    b = safe(ch.background, mix(base.main, '#05070F', 0.74));
    p = safe(ch.primary, mix(base.main, '#FFFFFF', 0.45));
    s = safe(ch.secondary, mix(base.second, '#FFFFFF', 0.4));
    a = safe(ch.accent, mix(base.third, '#FFFFFF', 0.5));
  } else if (container === 'metallic') {
    c = safe(ch.container, mix(base.main, '#DDE2EA', 0.82));
    b = safe(ch.background, mix(base.main, '#8C95A4', 0.72));
    p = safe(ch.primary, mix(base.main, '#0B1220', 0.55));
    s = safe(ch.secondary, mix(p, '#FFFFFF', 0.3));
    a = safe(ch.accent, mix(base.second, '#0B1220', 0.4));
  } else {
    c = safe(ch.container, '') || (container === 'glass' ? base.main : null);
    b = safe(ch.background, '') || (container === 'glass' ? base.second : null);
    p = safe(ch.primary, base.ink);
    s = safe(ch.secondary, ch.primary ? mix(p, base.surface, 0.35) : base.second);
    a = safe(ch.accent, ch.primary ? mix(p, base.text, 0.3) : base.third);
  }
  // Details sit on the primary colour, so they take whatever reads best there.
  const against = c && FILLED.has(container) ? c : base.dark ? '#0B1220' : '#FFFFFF';
  const o = [against, '#FFFFFF', '#111827'].reduce((x, y) =>
    contrastRatio(x, p) >= 3 || contrastRatio(x, p) >= contrastRatio(y, p) ? x : y,
  );
  return {
    p,
    s,
    a,
    o,
    c,
    b,
    bd: safe(ch.border, container === 'neon' ? p : mix(c ?? p, '#FFFFFF', 0.45)),
    g: safe(ch.glow, container === 'neon' || !c ? p : c),
  };
}

/** A recipe's tone as a real colour. */
export function toneColor(tone: Tone, pal: IconPalette): string {
  const m = /^([psaowk])(?:\+([wk])(\d+))?$/.exec(tone);
  if (!m) return pal.p;
  const one = (k: string) => (k === 'w' ? '#FFFFFF' : k === 'k' ? '#000000' : pal[k as 'p']);
  return m[2] ? mix(one(m[1]!), one(m[2]), Number(m[3]) / 100) : one(m[1]!);
}

/** Start and end of a gradient across the 24 × 24 grid for an angle (0 = left-top to right-bottom). */
export function gradientLine(angle: number): { x1: number; y1: number; x2: number; y2: number } {
  const r = ((angle + 45) * Math.PI) / 180;
  const dx = Math.cos(r) * 14;
  const dy = Math.sin(r) * 14;
  const f = (n: number) => Math.round(n * 100) / 100;
  return { x1: f(12 - dx), y1: f(12 - dy), x2: f(12 + dx), y2: f(12 + dy) };
}

/**
 * The drawing as an SVG file with real colours: small symbols on the web are painted with it from
 * a style sheet, and screens that need a picture use it as one.
 */
export function iconSvg(
  drawing: IconDrawing,
  pal: IconPalette,
  opts: { angle?: number; size?: number; viewBox?: string } = {},
): string {
  const paint = (x: Paint) =>
    typeof x === 'object' ? `url(#g${x.grad})` : x === 'none' ? 'none' : toneColor(x, pal);
  const el = (n: DrawNode, cut = false) => {
    const at = Object.entries(n.attrs)
      .filter(([k]) => k !== 'transform')
      .map(([k, v]) => `${k}="${v}"`)
      .join(' ');
    const tr = [n.transform, n.attrs.transform].filter(Boolean).join(' ');
    return `<${n.tag} ${at}${tr ? ` transform="${tr}"` : ''} fill="${cut ? 'none' : paint(n.fill)}" stroke="${cut ? '#000' : paint(n.stroke)}" stroke-width="${+n.width.toFixed(2)}"${n.opacity < 1 ? ` opacity="${n.opacity}"` : ''}${n.dash ? ` stroke-dasharray="${n.dash}"` : ''}${n.square ? ' stroke-linecap="butt" stroke-linejoin="miter"' : ' stroke-linecap="round" stroke-linejoin="round"'}/>`;
  };
  const defs = drawing.gradients
    .map((g, i) => {
      const l = gradientLine(g.angle + (opts.angle ?? 0));
      return `<linearGradient id="g${i}" gradientUnits="userSpaceOnUse" x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}">${g.stops.map(([o, t, a]) => `<stop offset="${o}" stop-color="${toneColor(t, pal)}"${a < 1 ? ` stop-opacity="${a}"` : ''}/>`).join('')}</linearGradient>`;
    })
    .join('');
  const mask = drawing.cut.length
    ? `<mask id="m" maskUnits="userSpaceOnUse" x="-4" y="-4" width="32" height="32"><rect x="-4" y="-4" width="32" height="32" fill="#fff"/>${drawing.cut.map((n) => el(n, true)).join('')}</mask>`
    : '';
  const body = drawing.nodes.map((n) => el(n)).join('');
  const size = opts.size ? ` width="${opts.size}" height="${opts.size}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${opts.viewBox ?? '0 0 24 24'}"${size}>${defs || mask ? `<defs>${defs}${mask}</defs>` : ''}${mask ? `<g mask="url(#m)">${body}</g>` : body}</svg>`;
}

/** An uploaded drawing's parts moved onto the 24 × 24 grid the recipes work in. */
export function fitParts(
  parts: readonly DrawPart[],
  [x, y, w, h]: readonly [number, number, number, number],
): DrawPart[] {
  const k = 24 / Math.max(w, h);
  const f = (n: number) => +n.toFixed(4);
  const move = `translate(${f(12 - (x + w / 2) * k)} ${f(12 - (y + h / 2) * k)}) scale(${f(k)})`;
  if (x === 0 && y === 0 && w === 24 && h === 24) return [...parts];
  return parts.map((p) => {
    const s = shape(p);
    const transform = [move, s.attrs.transform].filter(Boolean).join(' ');
    return [p[0], s.tag, { ...s.attrs, transform, k: String(f(k)) }] as const;
  });
}
