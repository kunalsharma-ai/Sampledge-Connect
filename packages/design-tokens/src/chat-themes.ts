import {
  contrastRatio,
  ensureContrast,
  mix,
  parseHex,
  pickForeground,
  withAlpha,
} from './color.js';
import {
  RICH_CHAT_VISUALS,
  emojiTile,
  richTone,
  type ArtLayer,
  type RichChatVisual,
} from './chat-theme-art.js';
import type { ThemeColors } from './themes.js';

/**
 * Visuals for the chat themes listed in @sampledge/contracts (`CHAT_THEMES`). Each one tints the
 * conversation background, recolors your own bubbles and may add line art: a repeating pattern
 * or an office scene along the bottom. All art is drawn in the app theme's text color at low
 * opacity, so it works in light and dark themes and never competes with messages.
 */
export interface ChatThemeVisual {
  /** Own-bubble color in light and dark app themes. null = the app theme's accent. */
  bubble: { light: string; dark: string } | null;
  /** Background tint mixed into the app background. null = untinted. */
  tint: string | null;
  /** Second tint for a soft glow (color themes). */
  glow?: string;
  art?:
    | { kind: 'tile'; size: [number, number]; svg: (c: string) => string }
    | { kind: 'scene'; svg: (c: string) => string };
}

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

/** Deterministic pseudo-random numbers, so scenes look the same everywhere. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function skyline(c: string, seed: number, h = 420) {
  const r = rng(seed);
  let x = 0;
  let out = '';
  while (x < 1440) {
    const w = 50 + Math.round(r() * 90);
    const bh = 120 + Math.round(r() * 260);
    out += `<rect x="${x}" y="${h - bh}" width="${w - 6}" height="${bh}" fill="${c}"/>`;
    for (let wy = h - bh + 14; wy < h - 16; wy += 22)
      for (let wx = x + 8; wx < x + w - 16; wx += 16)
        if (r() > 0.45)
          out += `<rect x="${wx}" y="${wy}" width="6" height="9" fill="${c}" opacity="0.9"/>`;
    x += w;
  }
  return out;
}

const SCENES = {
  skyline: (c: string) => svg(1440, 420, `<g opacity="0.9">${skyline(c, 7)}</g>`),
  corner: (c: string) =>
    svg(
      1440,
      480,
      `<g>${skyline(c, 31, 480)}</g>` +
        // Window mullions over the skyline.
        [0, 360, 720, 1080, 1440]
          .map((x) => `<rect x="${x - 6}" y="0" width="12" height="480" fill="${c}"/>`)
          .join('') +
        `<rect x="0" y="0" width="1440" height="10" fill="${c}"/>`,
    ),
  boardroom: (c: string) =>
    svg(
      1440,
      460,
      // Tall windows.
      [80, 300, 520, 740, 960, 1180]
        .map(
          (x) =>
            `<rect x="${x}" y="20" width="180" height="300" fill="none" stroke="${c}" stroke-width="6"/>` +
            `<line x1="${x + 90}" y1="20" x2="${x + 90}" y2="320" stroke="${c}" stroke-width="4"/>`,
        )
        .join('') +
        // Table and chairs.
        `<path d="M260 400 L1180 400 L1100 350 L340 350 Z" fill="${c}"/>` +
        [380, 500, 620, 740, 860, 980]
          .map(
            (x) =>
              `<rect x="${x}" y="300" width="56" height="48" rx="10" fill="${c}"/>` +
              `<rect x="${x + 6}" y="410" width="44" height="40" rx="8" fill="${c}"/>`,
          )
          .join(''),
    ),
  library: (c: string) => {
    const r = rng(11);
    let body = '';
    for (let shelf = 0; shelf < 4; shelf++) {
      const y = 40 + shelf * 110;
      body += `<rect x="0" y="${y + 96}" width="1440" height="8" fill="${c}"/>`;
      let x = 10;
      while (x < 1430) {
        const w = 14 + Math.round(r() * 18);
        const h = 60 + Math.round(r() * 34);
        if (r() > 0.08)
          body += `<rect x="${x}" y="${y + 96 - h}" width="${w}" height="${h}" rx="2" fill="${c}" opacity="${(0.55 + r() * 0.45).toFixed(2)}"/>`;
        x += w + 3;
      }
    }
    return svg(1440, 480, body);
  },
  studio: (c: string) =>
    svg(
      1440,
      360,
      [60, 420, 780, 1140]
        .map(
          (x) =>
            // Desk, monitor, lamp, plant.
            `<rect x="${x}" y="250" width="260" height="12" fill="${c}"/>` +
            `<rect x="${x + 16}" y="262" width="8" height="90" fill="${c}"/>` +
            `<rect x="${x + 236}" y="262" width="8" height="90" fill="${c}"/>` +
            `<rect x="${x + 70}" y="160" width="120" height="78" rx="6" fill="none" stroke="${c}" stroke-width="6"/>` +
            `<rect x="${x + 124}" y="238" width="12" height="12" fill="${c}"/>` +
            `<path d="M${x + 222} 250 L${x + 222} 170 L${x + 200} 150" stroke="${c}" stroke-width="5" fill="none"/>` +
            `<path d="M${x + 186} 140 h34 l-8 16 h-18 z" fill="${c}"/>` +
            `<circle cx="${x + 30}" cy="226" r="14" fill="${c}"/><circle cx="${x + 42}" cy="212" r="11" fill="${c}"/><rect x="${x + 24}" y="236" width="22" height="14" fill="${c}"/>`,
        )
        .join(''),
    ),
};

const TILES = {
  blueprint: (c: string) =>
    svg(
      48,
      48,
      `<path d="M48 0H0V48" fill="none" stroke="${c}" stroke-width="1.5"/>` +
        `<path d="M24 0V48M0 24H48" fill="none" stroke="${c}" stroke-width="0.75" opacity="0.6"/>`,
    ),
  linen: (c: string) =>
    svg(
      10,
      10,
      `<path d="M0 10L10 0M-2.5 2.5L2.5-2.5M7.5 12.5L12.5 7.5" stroke="${c}" stroke-width="0.8"/>` +
        `<path d="M0 0L10 10" stroke="${c}" stroke-width="0.5" opacity="0.6"/>`,
    ),
  ledger: (c: string) =>
    svg(120, 32, `<line x1="0" y1="31.5" x2="120" y2="31.5" stroke="${c}" stroke-width="1"/>`),
  hexagon: (c: string) =>
    svg(
      56,
      97,
      `<path d="M28 0L56 16V48L28 64L0 48V16Z M28 64V97 M0 97L0 80 M56 97V80" fill="none" stroke="${c}" stroke-width="1.2"/>`,
    ),
  dots: (c: string) => svg(22, 22, `<circle cx="11" cy="11" r="1.6" fill="${c}"/>`),
  atrium: (c: string) =>
    svg(
      160,
      200,
      `<rect x="2" y="2" width="156" height="196" fill="none" stroke="${c}" stroke-width="4"/>` +
        `<line x1="80" y1="2" x2="80" y2="198" stroke="${c}" stroke-width="2"/>` +
        `<line x1="2" y1="100" x2="158" y2="100" stroke="${c}" stroke-width="2"/>` +
        `<path d="M20 30L60 70" stroke="${c}" stroke-width="1.5" opacity="0.6"/>`,
    ),
};

export const CHAT_THEME_VISUALS: Record<string, ChatThemeVisual> = {
  default: { bubble: null, tint: null },
  'executive-navy': { bubble: { light: '#1E3A8A', dark: '#3B6FE0' }, tint: '#1E3A8A' },
  graphite: { bubble: { light: '#374151', dark: '#6B7280' }, tint: '#4B5563' },
  'slate-teal': { bubble: { light: '#0F766E', dark: '#14B8A6' }, tint: '#0F766E' },
  monochrome: { bubble: { light: '#111827', dark: '#E5E7EB' }, tint: '#6B7280' },
  'skyline-office': {
    bubble: { light: '#1D4ED8', dark: '#4F7BFF' },
    tint: '#1D4ED8',
    art: { kind: 'scene', svg: SCENES.skyline },
  },
  boardroom: {
    bubble: { light: '#7C2D12', dark: '#C2703D' },
    tint: '#92400E',
    art: { kind: 'scene', svg: SCENES.boardroom },
  },
  library: {
    bubble: { light: '#14532D', dark: '#3F9A64' },
    tint: '#78350F',
    art: { kind: 'scene', svg: SCENES.library },
  },
  'open-studio': {
    bubble: { light: '#0E7490', dark: '#22A6C3' },
    tint: '#0E7490',
    art: { kind: 'scene', svg: SCENES.studio },
  },
  'glass-atrium': {
    bubble: { light: '#0369A1', dark: '#38A1DB' },
    tint: '#0369A1',
    art: { kind: 'tile', size: [160, 200], svg: TILES.atrium },
  },
  'corner-office': {
    bubble: { light: '#9A3412', dark: '#E07B45' },
    tint: '#C2410C',
    glow: '#7C3AED',
    art: { kind: 'scene', svg: SCENES.corner },
  },
  blueprint: {
    bubble: { light: '#1E40AF', dark: '#5B8CFF' },
    tint: '#1E40AF',
    art: { kind: 'tile', size: [48, 48], svg: TILES.blueprint },
  },
  linen: {
    bubble: { light: '#57534E', dark: '#A8A29E' },
    tint: '#A8A29E',
    art: { kind: 'tile', size: [10, 10], svg: TILES.linen },
  },
  ledger: {
    bubble: { light: '#065F46', dark: '#34A77F' },
    tint: '#065F46',
    art: { kind: 'tile', size: [120, 32], svg: TILES.ledger },
  },
  hexagon: {
    bubble: { light: '#5B21B6', dark: '#9B7BF2' },
    tint: '#5B21B6',
    art: { kind: 'tile', size: [56, 97], svg: TILES.hexagon },
  },
  'dot-matrix': {
    bubble: { light: '#334155', dark: '#7C8BA1' },
    tint: '#334155',
    art: { kind: 'tile', size: [22, 22], svg: TILES.dots },
  },
  aurora: { bubble: { light: '#4338CA', dark: '#7C83F7' }, tint: '#4338CA', glow: '#0891B2' },
  sandstone: { bubble: { light: '#92400E', dark: '#D08B4C' }, tint: '#B45309', glow: '#A16207' },
  evergreen: { bubble: { light: '#166534', dark: '#3FA46A' }, tint: '#166534', glow: '#4D7C0F' },
  'burgundy-club': {
    bubble: { light: '#881337', dark: '#D0567A' },
    tint: '#881337',
    glow: '#A16207',
  },
};

/** One layer of a chat background, front to back (like CSS backgrounds). */
export type ChatLayer =
  | { kind: 'solid'; color: string }
  | { kind: 'linear'; stops: string[]; angle: number }
  | { kind: 'radial'; color: string; alpha: number; at: [number, number]; size: number }
  | { kind: 'art'; svg: string; fit: 'cover' | 'tile' | 'bottom'; size?: [number, number] };

export interface ChatThemeStyle {
  /** The flat colour under the art: what text in the timeline is read against. */
  base: string;
  /** CSS `background` value for the conversation area. */
  background: string;
  /** The same background as layers, front to back (the phone app draws these with SVG). */
  layers: ChatLayer[];
  bubbleOwn: string;
  bubbleOwnFg: string;
  bubbleOther: string;
  bubbleOtherFg: string;
  /** Links, ticks and highlights inside the chat. */
  accent: string;
  /**
   * The background has its own colours or art (gradients, scenes, emoji, solids): text outside
   * bubbles (names, times, dates) gets a soft halo in `halo` to stay readable.
   */
  rich: boolean;
  halo: string;
  /** Web: the background slowly animates (skipped under reduced motion). */
  animated?: 'shift' | 'drift';
}

const dataUri = (s: string) => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;

/** The CSS `background` for a list of layers. */
export function chatLayersToCss(layers: ChatLayer[]): string {
  return layers
    .map((l) => {
      switch (l.kind) {
        case 'solid':
          return l.color;
        case 'linear':
          return l.stops.length === 1
            ? `linear-gradient(${l.stops[0]}, ${l.stops[0]})`
            : `linear-gradient(${l.angle}deg, ${l.stops.join(', ')})`;
        case 'radial':
          return `radial-gradient(ellipse at ${l.at[0]}% ${l.at[1]}%, ${withAlpha(l.color, l.alpha)}, transparent ${l.size}%)`;
        case 'art':
          if (l.fit === 'cover') return `${dataUri(l.svg)} center bottom / cover no-repeat`;
          if (l.fit === 'bottom')
            return `${dataUri(l.svg)} center bottom / min(100%, 1440px) auto no-repeat`;
          return `${dataUri(l.svg)} 0 0 / ${l.size![0]}px ${l.size![1]}px repeat`;
      }
    })
    .join(', ');
}

const inner = (svg: string) => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const viewBoxOf = (svg: string): [number, number] => {
  const m = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(svg);
  return m ? [Number(m[1]), Number(m[2])] : [1440, 420];
};
/** rgba() form (react-native-svg doesn't read CSS `rgb(r g b / a%)`). */
const rgba = (hex: string, a: number) => {
  const { r, g, b } = parseHex(hex);
  return `rgba(${r},${g},${b},${a})`;
};
/** Ids inside an art SVG made unique, since many SVGs can share one document. */
const scopeIds = (svg: string, p: string) =>
  svg.replace(/id="([^"]+)"/g, `id="${p}$1"`).replace(/url\(#([^)]+)\)/g, `url(#${p}$1)`);

/**
 * Everything except bottom scenes as one full-size SVG (width and height 100%), for apps that
 * can't use CSS backgrounds. Bottom scenes are returned separately with their aspect ratio.
 */
export function chatLayersToSvg(
  layers: ChatLayer[],
  idPrefix: string,
): { fill: string | null; scene: { xml: string; aspect: number } | null } {
  const p = idPrefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const defs: string[] = [];
  const body: string[] = [];
  let scene: { xml: string; aspect: number } | null = null;
  // SVG paints back to front, CSS layers are listed front to back.
  [...layers].reverse().forEach((l, i) => {
    const id = `${p}-${i}`;
    if (l.kind === 'solid') body.push(`<rect width="100%" height="100%" fill="${l.color}"/>`);
    else if (l.kind === 'linear') {
      if (l.stops.length === 1) {
        body.push(`<rect width="100%" height="100%" fill="${l.stops[0]}"/>`);
        return;
      }
      // CSS angles: 0deg points up, 90deg right.
      const a = ((l.angle - 90) * Math.PI) / 180;
      const x = Math.cos(a) / 2;
      const y = Math.sin(a) / 2;
      defs.push(
        `<linearGradient id="${id}" x1="${0.5 - x}" y1="${0.5 - y}" x2="${0.5 + x}" y2="${0.5 + y}">${l.stops
          .map(
            (c, k) =>
              `<stop offset="${Math.round((k / (l.stops.length - 1)) * 1000) / 1000}" stop-color="${c}"/>`,
          )
          .join('')}</linearGradient>`,
      );
      body.push(`<rect width="100%" height="100%" fill="url(#${id})"/>`);
    } else if (l.kind === 'radial') {
      const c = rgba(l.color, l.alpha);
      defs.push(
        `<radialGradient id="${id}" cx="${l.at[0]}%" cy="${l.at[1]}%" rx="${l.size}%" ry="${l.size}%" fx="${l.at[0]}%" fy="${l.at[1]}%"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`,
      );
      body.push(`<rect width="100%" height="100%" fill="url(#${id})"/>`);
    } else if (l.fit === 'bottom') {
      const [w, h] = viewBoxOf(l.svg);
      scene = { xml: l.svg, aspect: w / h };
    } else if (l.fit === 'tile') {
      const [w, h] = l.size!;
      defs.push(
        `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${inner(scopeIds(l.svg, `${id}-`))}</pattern>`,
      );
      body.push(`<rect width="100%" height="100%" fill="url(#${id})"/>`);
    } else {
      const [w, h] = viewBoxOf(l.svg);
      body.push(
        `<svg width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMax slice">${inner(scopeIds(l.svg, `${id}-`))}</svg>`,
      );
    }
  });
  const fill = body.length
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><defs>${defs.join('')}</defs>${body.join('')}</svg>`
    : null;
  return { fill, scene };
}

/** Make own-bubble colours readable: returns [bubble, text]. */
function readableBubble(bg: string, text?: string): [string, string] {
  let fg = text && contrastRatio(text, bg) >= 4.5 ? text : pickForeground(bg, '#FFFFFF', '#0B1220');
  let b = bg;
  if (contrastRatio(fg, b) < 4.5) {
    b = ensureContrast(b, fg, 4.5, fg === '#FFFFFF' ? '#000000' : '#FFFFFF');
    fg = text && contrastRatio(text, b) >= 4.5 ? text : pickForeground(b, '#FFFFFF', '#0B1220');
  }
  return [b, fg];
}

/** Average of a few colours (the plain colour a rich background reads as). */
function average(colors: string[]): string {
  let out = colors[0]!;
  colors.slice(1).forEach((c, i) => (out = mix(out, c, 1 / (i + 2))));
  return out;
}

function richStyle(
  v: RichChatVisual,
  app: ThemeColors,
  mode: 'light' | 'dark',
  extraArt: ArtLayer[] = [],
): ChatThemeStyle {
  const dark = mode === 'dark';
  const t = richTone(dark, v.dark);
  const stops = v.stops.map(t);
  const art = [...(v.art?.(t, dark) ?? []), ...extraArt];
  const layers: ChatLayer[] = [
    ...art.reverse().map((a) => ({ kind: 'art' as const, svg: a.svg, fit: a.fit, size: a.size })),
    stops.length > 1
      ? { kind: 'linear' as const, stops, angle: v.angle ?? 160 }
      : { kind: 'solid' as const, color: stops[0]! },
  ];
  const base = average(stops);
  const [bubbleOwn, bubbleOwnFg] = readableBubble(dark ? v.bubble.dark : v.bubble.light);
  return {
    base,
    background: chatLayersToCss(layers),
    layers,
    bubbleOwn,
    bubbleOwnFg,
    bubbleOther: app.bubbleOther,
    bubbleOtherFg: app.text,
    accent: app.accent,
    rich: true,
    halo: app.bg,
    animated: v.animated,
  };
}

/**
 * Resolve a chat theme against the app theme in use. Text, meta and bubbles keep at least
 * WCAG AA contrast: tints are light, own bubbles are adjusted until their text reaches 4.5:1.
 */
export function chatThemeStyle(
  id: string,
  app: ThemeColors,
  mode: 'light' | 'dark',
): ChatThemeStyle {
  const rich = RICH_CHAT_VISUALS[id];
  if (rich) return richStyle(rich, app, mode);
  const v = CHAT_THEME_VISUALS[id] ?? CHAT_THEME_VISUALS.default!;
  const dark = mode === 'dark';
  let base = v.tint ? mix(app.bg, v.tint, dark ? 0.14 : 0.06) : app.bg;
  // Keep the timeline's muted text readable on the tinted base.
  for (let i = 0; i < 10 && contrastRatio(app.textSubtle, base) < 4.6; i++)
    base = mix(base, app.bg, 0.5);

  const [bubbleOwn, bubbleOwnFg] = v.bubble
    ? readableBubble(dark ? v.bubble.dark : v.bubble.light)
    : readableBubble(app.bubbleOwn, app.bubbleOwnFg);
  const bubbleOther = v.tint ? mix(app.bubbleOther, v.tint, dark ? 0.08 : 0.04) : app.bubbleOther;

  const ink = withAlpha(app.text, dark ? 0.07 : 0.075);
  const layers: ChatLayer[] = [];
  if (v.art?.kind === 'scene') layers.push({ kind: 'art', svg: v.art.svg(ink), fit: 'bottom' });
  if (v.art?.kind === 'tile')
    layers.push({ kind: 'art', svg: v.art.svg(ink), fit: 'tile', size: v.art.size });
  if (v.glow)
    layers.push(
      { kind: 'radial', color: v.glow, alpha: dark ? 0.16 : 0.08, at: [85, 0], size: 60 },
      {
        kind: 'radial',
        color: v.tint ?? v.glow,
        alpha: dark ? 0.14 : 0.07,
        at: [10, 100],
        size: 55,
      },
    );
  layers.push({ kind: 'solid', color: base });
  return {
    base,
    background: chatLayersToCss(layers),
    layers,
    bubbleOwn,
    bubbleOwnFg,
    bubbleOther,
    bubbleOtherFg: app.text,
    accent: app.accent,
    rich: false,
    halo: base,
  };
}

/** The design of one of your own themes (a subset of CustomChatTheme in contracts). */
export type CustomChatDesign = {
  background:
    | { kind: 'preset'; presetId: string }
    | { kind: 'solid'; color: string }
    | { kind: 'gradient'; colors: string[]; angle?: number }
    | {
        kind: 'emoji';
        emojis: string[];
        color: string;
        color2?: string;
        density?: 'sparse' | 'normal' | 'dense';
      }
    | { kind: 'image'; imageId: string };
  bubbles?: {
    own?: string;
    ownText?: string;
    other?: string;
    otherText?: string;
    accent?: string;
  };
};

/**
 * One of your own themes over the app theme. A picture's base is the app background (the
 * picture itself is drawn by the app, with its edits). Your bubble colours win; text colours
 * are corrected when they'd be hard to read.
 */
export function customChatThemeStyle(
  design: CustomChatDesign,
  app: ThemeColors,
  mode: 'light' | 'dark',
): ChatThemeStyle {
  const b = design.background;
  const dark = mode === 'dark';
  let s: ChatThemeStyle;
  if (b.kind === 'preset') s = chatThemeStyle(b.presetId, app, mode);
  else if (b.kind === 'image')
    s = { ...chatThemeStyle('default', app, mode), rich: true, halo: app.bg };
  else {
    const own = design.bubbles?.own ?? app.bubbleOwn;
    const v: RichChatVisual =
      b.kind === 'solid'
        ? { stops: [b.color], bubble: { light: own, dark: own } }
        : b.kind === 'gradient'
          ? { stops: b.colors, angle: b.angle ?? 160, bubble: { light: own, dark: own } }
          : {
              stops: b.color2 ? [b.color, b.color2] : [b.color],
              angle: 160,
              bubble: { light: own, dark: own },
            };
    const extra =
      b.kind === 'emoji' ? [emojiTile(b.emojis, b.density ?? 'normal', dark ? 0.42 : 0.6)] : [];
    s = richStyle(v, app, mode, extra);
  }
  const c = design.bubbles ?? {};
  if (c.own || c.ownText) {
    const [bubbleOwn, bubbleOwnFg] = readableBubble(c.own ?? s.bubbleOwn, c.ownText);
    s = { ...s, bubbleOwn, bubbleOwnFg };
  }
  if (c.other || c.otherText) {
    const other = c.other ?? s.bubbleOther;
    const fg =
      c.otherText && contrastRatio(c.otherText, other) >= 4.5
        ? c.otherText
        : contrastRatio(app.text, other) >= 4.5
          ? app.text
          : pickForeground(other, '#FFFFFF', '#0B1220');
    s = { ...s, bubbleOther: other, bubbleOtherFg: fg };
  }
  if (c.accent) s = { ...s, accent: c.accent };
  return s;
}

/** Swatch colours for a theme tile (background colours plus the own bubble). */
export function chatThemeSwatch(id: string, app: ThemeColors, mode: 'light' | 'dark') {
  const s = chatThemeStyle(id, app, mode);
  return { background: s.background, bubbleOwn: s.bubbleOwn, bubbleOther: s.bubbleOther };
}

export { RICH_CHAT_VISUALS, EMOJI_SETS } from './chat-theme-art.js';
