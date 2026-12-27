import { contrastRatio, mix, parseHex, pickForeground, toHex, withAlpha } from './color.js';
import {
  ZONE_TONES,
  zoneThemeDef,
  type ZoneBackgroundKind,
  type ZoneThemeDef,
  type ZoneTone,
} from './zone-library.js';
import {
  buildColors,
  moreContrast,
  shadowVars,
  themeToCssVars,
  type Theme,
  type ThemeColors,
} from './themes.js';

/**
 * The zone theme engine (docs/trinity-themes.md): turns what a person chose for one panel into a
 * complete, readable theme. The result has the same shape as an app theme, so every component
 * that follows the app's colours follows its zone without changes.
 *
 * Reading comes first: text, quiet text, links, status colours and buttons always reach 4.5:1 on
 * every surface of the zone (icons 3:1). A colour that can't is moved towards black or white as
 * little as needed, and `adjusted` says which of the person's own colours were.
 */

/** `ZoneStyle` in @sampledge/contracts. */
export interface ZoneStyleInput {
  tone: string;
  source?: string | null;
  mode?: 'theme' | 'light' | 'dark' | 'system';
  background?: {
    style?: ZoneBackgroundKind;
    colors?: readonly string[];
    angle?: number;
    opacity?: number;
  };
  colors?: Partial<Record<ZoneColor, string>>;
}
export type ZoneColor =
  | 'background'
  | 'background2'
  | 'surface'
  | 'header'
  | 'sidebar'
  | 'navigation'
  | 'active'
  | 'hover'
  | 'selected'
  | 'accent'
  | 'accent2'
  | 'text'
  | 'textMuted'
  | 'icon'
  | 'border'
  | 'divider'
  | 'button'
  | 'buttonText'
  | 'input'
  | 'inputBorder'
  | 'scrollbar'
  | 'badge'
  | 'bubbleOwn'
  | 'bubbleOther';

/** Parts of a zone with a background of their own, so their text is worked out separately. */
export const ZONE_PARTS = [
  'header',
  'sidebar',
  'navigation',
  'active',
  'hover',
  'selected',
] as const;
export type ZonePart = (typeof ZONE_PARTS)[number];

export interface ZonePartColors {
  bg: string;
  text: string;
  textMuted: string;
  accent: string;
}

export interface ResolvedZone {
  theme: Theme;
  /** The background hardest to read on: what fits here fits in the whole zone. */
  hardest: string;
  background: {
    style: ZoneBackgroundKind;
    /** Solid colours as they end up on screen, in order (for native gradients). */
    stops: string[];
    angle: number;
    /** CSS `background-color` and `background-image`. */
    color: string;
    image: string;
    size: string;
    /** The moving layer of `animated` (drawn on its own element), else null. */
    motion: string | null;
  };
  parts: Record<ZonePart, ZonePartColors>;
  /** Every colour as used, for the studio's pickers. */
  colors: Record<ZoneColor, string>;
  buttonHover: string;
  badgeText: string;
  /** Colours the person picked that had to move to stay readable. */
  adjusted: { key: ZoneColor; from: string; to: string }[];
  /** Everything as CSS custom properties. */
  vars: Record<string, string>;
}

export interface ZoneContext {
  /** The device prefers dark (for mode `system`). */
  systemDark?: boolean;
  /** What a see-through panel lets through: the app's own background. */
  behind?: string;
  /** The person asked for higher contrast. */
  moreContrast?: boolean;
}

const LIGHT_INK = '#FFFFFF';
const DARK_INK = '#0B1020';

const alphaOf = (hex: string) => (hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1);
const opaque = (hex: string) => hex.slice(0, 7);
/** A colour (perhaps see-through) as it looks over another. */
export const over = (hex: string, bg: string): string => mix(bg, opaque(hex), alphaOf(hex));
const css = (hex: string) =>
  alphaOf(hex) < 1 ? withAlpha(opaque(hex), alphaOf(hex)) : opaque(hex);
const withOpacity = (hex: string, a: number) =>
  `${opaque(hex)}${Math.round(Math.min(1, Math.max(0, a)) * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase()}`;

const worst = (color: string, bgs: readonly string[]) =>
  Math.min(...bgs.map((b) => contrastRatio(color, b)));

/** Moves a colour towards `toward` in small steps until it passes. */
function fit(color: string, toward: string, ok: (c: string) => boolean): string {
  for (let i = 0; i < 25; i++) {
    const c = i ? mix(color, toward, i / 25) : color;
    if (ok(c)) return c;
  }
  return toward;
}
const readable = (color: string, bgs: readonly string[], ink: string, min: number) =>
  fit(color, ink, (c) => worst(c, bgs) >= min);

/** The colours a gradient passes through, so text is checked between the stops too. */
function samples(stops: readonly string[]): string[] {
  const out = [...stops];
  for (let i = 0; i < stops.length; i++)
    for (let j = i + 1; j < stops.length; j++)
      for (const t of [0.25, 0.5, 0.75]) out.push(mix(stops[i]!, stops[j]!, t));
  return out;
}

const isDarkBg = (bgs: readonly string[]) => worst(LIGHT_INK, bgs) >= worst(DARK_INK, bgs);

const saturation = (hex: string) => {
  const { r, g, b } = parseHex(hex);
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
};

/** The same tone in light or dark. */
export function toneInMode(tone: ZoneTone, mode: 'light' | 'dark'): ZoneTone {
  const dark = isDarkBg([tone.bg]);
  if (mode === 'light') {
    if (!dark && contrastRatio(DARK_INK, tone.bg) > 13) return tone;
    const strong = saturation(tone.bg) > 0.25 ? tone.bg : tone.accent;
    return {
      ...tone,
      bg: mix('#FFFFFF', strong, dark ? 0.09 : 0.18),
      accent: dark ? strong : tone.accent,
    };
  }
  if (dark && contrastRatio(LIGHT_INK, tone.bg) > 13) return tone;
  return {
    ...tone,
    bg: mix('#0B0F19', dark ? tone.bg : tone.accent, dark ? 0.45 : 0.22),
    accent: dark ? tone.accent : mix(tone.accent, '#FFFFFF', 0.45),
    accent2: dark ? tone.accent2 : mix(tone.accent2, '#FFFFFF', 0.45),
  };
}

export function zoneTone(id: string): ZoneTone {
  return (ZONE_TONES as Record<string, ZoneTone>)[id] ?? ZONE_TONES['arctic-white'];
}

/** Dots of ink so faint they read as paper, not as content. */
const dots = (ink: string, a: number) =>
  `radial-gradient(${withAlpha(ink, a)} 0.8px, transparent 1.2px)`;

export function resolveZone(style: ZoneStyleInput, ctx: ZoneContext = {}): ResolvedZone {
  const own = style.colors ?? {};
  const mode = style.mode ?? 'theme';
  const wanted = mode === 'system' ? (ctx.systemDark ? 'dark' : 'light') : mode;
  const kind = style.background?.style ?? 'solid';
  const baseTone = zoneTone(style.tone);
  const tone =
    wanted === 'theme'
      ? kind === 'premium' && !isDarkBg([baseTone.bg])
        ? toneInMode(baseTone, 'dark')
        : baseTone
      : toneInMode(baseTone, wanted);
  const angle = style.background?.angle ?? 160;
  const opacity = kind === 'transparent' ? 0.72 : 1;
  const alpha = Math.min(style.background?.opacity ?? 1, opacity);
  const adjusted: ResolvedZone['adjusted'] = [];

  // 1. The background's colours. A custom background keeps the zone's gradients around it.
  const base = own.background ?? tone.bg;
  const behind0 = ctx.behind && ctx.behind.length >= 7 ? opaque(ctx.behind) : base.slice(0, 7);
  const baseSolid = opaque(base);
  const baseDark = isDarkBg([baseSolid]);
  const mine = (style.background?.colors ?? []).filter(Boolean);
  const wash = baseDark ? 0.24 : 0.16;
  const second = own.background2 ? opaque(own.background2) : null;
  const auto = [
    baseSolid,
    second ?? mix(baseSolid, tone.accent, wash),
    mix(baseSolid, tone.accent2, wash),
  ];
  const count =
    kind === 'gradient2' || kind === 'glass' || kind === 'frosted'
      ? 2
      : kind === 'gradient3' || kind === 'mesh' || kind === 'animated'
        ? 3
        : 1;
  const raw = Array.from({ length: count }, (_, i) => mine[i] ?? auto[i]!);
  if (kind === 'premium') raw[1] = mix(opaque(raw[0]!), tone.accent, 0.14);
  // As seen: see-through colours over what is behind the panel.
  const seen = (c: string) => over(withOpacity(c, alphaOf(c) * alpha), behind0);
  const first = raw.map(seen);
  const dark = isDarkBg(samples(first));
  const ink = dark ? LIGHT_INK : DARK_INK;
  const away = dark ? '#000000' : '#FFFFFF';
  /** A surface text can be read on: moved away from the ink when it is too close to it. */
  const ground = (c: string, min = 5.8) => fit(c, away, (x) => contrastRatio(ink, x) >= min);
  const stops = first.map((c) => ground(c));
  stops.forEach((c, i) => {
    const key: ZoneColor = i === 0 ? 'background' : 'background2';
    const from = mine[i] ?? (i === 0 ? own.background : i === 1 ? own.background2 : undefined);
    if (from && c !== first[i] && !adjusted.some((a) => a.key === key))
      adjusted.push({ key, from: opaque(from), to: c });
  });
  const bg = stops[0]!;
  // Gradients can be darker or lighter between two safe colours than at either of them.
  const grounds = samples(stops);

  const note = (key: ZoneColor, to: string) => {
    const from = own[key];
    if (from && opaque(from) !== opaque(to)) adjusted.push({ key, from: opaque(from), to });
    return to;
  };
  const surfaceFor = (key: ZoneColor, fallback: string) => {
    const c = own[key];
    return c ? note(key, ground(over(c, bg))) : ground(fallback);
  };

  // 2. Surfaces.
  const surface = surfaceFor('surface', dark ? mix(bg, LIGHT_INK, 0.08) : mix(bg, '#FFFFFF', 0.6));
  const raised = ground(dark ? mix(surface, LIGHT_INK, 0.06) : mix(surface, '#FFFFFF', 0.6));
  const sunken = surfaceFor('background2', dark ? mix(bg, '#000000', 0.2) : mix(bg, ink, 0.045));
  const input = surfaceFor('input', dark ? mix(bg, LIGHT_INK, 0.1) : mix(bg, '#FFFFFF', 0.72));
  const bubbleOther = surfaceFor(
    'bubbleOther',
    dark ? mix(surface, LIGHT_INK, 0.07) : contrastRatio(raised, bg) > 1.12 ? raised : sunken,
  );
  const bgs = [...grounds, surface, raised, sunken, input, bubbleOther];

  // 3. Ink.
  const text = note('text', readable(opaque(own.text ?? mix(ink, bg, 0.04)), bgs, ink, 4.5));
  const textMuted = note(
    'textMuted',
    readable(opaque(own.textMuted ?? mix(text, bg, 0.24)), bgs, ink, 4.5),
  );
  const textSubtle = readable(mix(textMuted, bg, 0.16), bgs, ink, 4.5);

  // 4. Accents. Links and chosen tabs sit on the accent's own soft wash too.
  const softA = dark ? 0.16 : 0.1;
  const accentOk = (c: string) =>
    worst(c, bgs) >= 4.5 &&
    worst(
      c,
      [...grounds, surface].map((b) => mix(b, c, softA)),
    ) >= 4.5;
  const accentRaw = opaque(own.accent ?? tone.accent);
  const accent = note('accent', fit(accentRaw, ink, accentOk));
  const accent2 = note('accent2', readable(opaque(own.accent2 ?? tone.accent2), bgs, ink, 4.5));
  const on = (c: string) => pickForeground(c, LIGHT_INK, DARK_INK);
  /** Filled things (buttons, own bubble, badges) must stand out from the panel. */
  const filled = (key: ZoneColor, fallback: string, min = 1.6) => {
    const c = opaque(own[key] ?? fallback);
    return note(
      key,
      fit(c, ink, (x) => worst(x, [bg, surface]) >= min && contrastRatio(on(x), x) >= 4.5),
    );
  };
  const button = filled('button', accentRaw);
  const buttonText = note(
    'buttonText',
    own.buttonText ? readable(opaque(own.buttonText), [button], on(button), 4.5) : on(button),
  );
  const badge = filled('badge', accentRaw, 2);
  const bubbleOwn = filled('bubbleOwn', accentRaw, 1.4);

  // 5. Lines.
  const line = (key: ZoneColor, fallback: string, min: number) =>
    note(key, readable(opaque(own[key] ?? fallback), [bg, surface], ink, min));
  const border = line('border', mix(surface, ink, dark ? 0.16 : 0.13), 1.12);
  const divider = line('divider', border, 1.1);
  const inputBorder = line('inputBorder', mix(input, ink, dark ? 0.24 : 0.2), 1.2);
  const icon = note('icon', readable(opaque(own.icon ?? textMuted), bgs, ink, 3));
  const scrollbar = opaque(own.scrollbar ?? accent);

  // 6. Parts with their own background: their text follows that background, so a dark chosen
  // row in a light panel (or the other way round) stays readable.
  const part = (key: ZonePart, fallback: string): ZonePartColors => {
    const value = own[key] ?? fallback;
    const under = [...grounds, surface].map((b) => over(value, b));
    // A tint of the panel's own keeps the panel's ink; a colour the person picked gets the ink
    // that suits it.
    const inkHere = own[key] ? (isDarkBg(under) ? LIGHT_INK : DARK_INK) : ink;
    const solid = worst(inkHere, under) >= 4.6;
    // Too see-through to hold any text over this background: drawn solid instead.
    const flat = solid ? value : fitGround(over(value, bg), inkHere);
    if (!solid && own[key]) adjusted.push({ key, from: opaque(value), to: flat });
    const here = solid ? under : [flat];
    return {
      bg: flat,
      text: readable(text, here, inkHere, 4.5),
      textMuted: readable(textMuted, here, inkHere, 4.5),
      accent: readable(accent, here, inkHere, 4.5),
    };
  };
  const parts: Record<ZonePart, ZonePartColors> = {
    header: part('header', withOpacity(surface, dark ? 0.35 : 0.5)),
    sidebar: part('sidebar', withOpacity(surface, 0.5)),
    navigation: part('navigation', withOpacity(surface, 0)),
    active: part('active', withOpacity(accent, dark ? 0.2 : 0.14)),
    hover: part('hover', withOpacity(ink, dark ? 0.09 : 0.06)),
    selected: part('selected', withOpacity(accent, dark ? 0.2 : 0.14)),
  };

  // 7. The same shape as an app theme.
  const seed = buildColors({ bg, surface, accent, accent2, text }, dark ? 'dark' : 'light');
  const status = (c: string) => readable(c, bgs, ink, 4.5);
  const glassy = kind === 'glass' || kind === 'frosted' || kind === 'transparent';
  const colors: ThemeColors = {
    ...seed,
    bgGradientFrom: stops[1] ?? bg,
    bgGradientTo: stops[2] ?? stops[1] ?? bg,
    surfaceRaised: raised,
    surfaceSunken: sunken,
    surfaceGlass: withAlpha(surface, glassy ? 0.45 : dark ? 0.6 : 0.7),
    border,
    borderStrong: mix(border, ink, 0.18),
    textMuted,
    textSubtle,
    accentFg: on(accent),
    accentSoft: withAlpha(accent, softA),
    accent2Soft: withAlpha(accent2, softA),
    ring: withAlpha(accent, 0.55),
    success: status(seed.success),
    warning: status(seed.warning),
    danger: status(seed.danger),
    info: status(seed.info),
    bubbleOwn,
    bubbleOwnFg: on(bubbleOwn),
    bubbleOther,
  };
  const built: Theme = {
    id: 'custom-brand',
    name: 'Zone',
    description: 'One panel of the Trinity Theme Studio.',
    mode: dark ? 'dark' : 'light',
    colors,
  };
  const theme = ctx.moreContrast ? moreContrast(built) : built;
  const background = drawBackground(kind, stops, angle, dark, ink, accentRaw);

  const all: Record<ZoneColor, string> = {
    background: stops[0]!,
    background2: sunken,
    surface,
    header: parts.header.bg,
    sidebar: parts.sidebar.bg,
    navigation: parts.navigation.bg,
    active: parts.active.bg,
    hover: parts.hover.bg,
    selected: parts.selected.bg,
    accent,
    accent2,
    text: theme.colors.text,
    textMuted: theme.colors.textMuted,
    icon,
    border: theme.colors.border,
    divider,
    button,
    buttonText,
    input,
    inputBorder,
    scrollbar,
    badge,
    bubbleOwn,
    bubbleOther,
  };
  const vars: Record<string, string> = {
    'color-scheme': theme.mode,
    ...themeToCssVars(theme),
    ...shadowVars(theme),
    '--zone-bg': background.color,
    '--zone-bg-image': background.image,
    '--zone-bg-size': background.size,
    '--zone-divider': divider,
    // Only when an icon colour was picked; `initial` also stops an outer zone's from coming in.
    '--sc-zone-icon': own.icon ? icon : 'initial',
    '--sc-color-button': button,
    '--sc-color-button-fg': buttonText,
    '--sc-color-button-hover': mix(button, ink, 0.12),
    '--sc-color-input': input,
    '--sc-color-input-border': inputBorder,
    '--sc-color-badge': badge,
    '--sc-color-badge-fg': on(badge),
    '--sc-scrollbar-thumb': withAlpha(scrollbar, own.scrollbar ? 0.75 : 0.45),
    '--sc-scrollbar-thumb-hover': withAlpha(scrollbar, 0.9),
    '--sc-scrollbar-track': withAlpha(scrollbar, 0.08),
  };
  if (own.icon) {
    // Read by the 3D section tiles.
    vars['--sec-from'] = mix(icon, '#000000', 0.12);
    vars['--sec-via'] = icon;
    vars['--sec-to'] = mix(icon, '#FFFFFF', 0.25);
  }
  if (background.motion) vars['--zone-motion'] = background.motion;
  Object.assign(vars, partVars(parts));
  return {
    theme,
    hardest: bgs.reduce((a, b) => (contrastRatio(ink, b) < contrastRatio(ink, a) ? b : a)),
    background,
    parts,
    colors: all,
    buttonHover: mix(button, ink, 0.12),
    badgeText: on(badge),
    adjusted,
    vars,
  };
}

/**
 * The app's own look as a zone, for a panel that keeps it while the panel around it has a theme:
 * every token and part goes back to what the app theme says.
 */
export function plainZone(theme: Theme): ResolvedZone {
  const c = theme.colors;
  const part = (bg: string): ZonePartColors => ({
    bg,
    text: c.text,
    textMuted: c.textMuted,
    accent: c.accent,
  });
  const parts: Record<ZonePart, ZonePartColors> = {
    header: part(`${opaque(c.surface)}66`),
    sidebar: part(`${opaque(c.surface)}99`),
    navigation: part(`${opaque(c.surface)}00`),
    active: part(c.surfaceRaised),
    hover: part(c.surfaceRaised),
    selected: part(c.surfaceRaised),
  };
  const colors: Record<ZoneColor, string> = {
    background: c.bg,
    background2: c.surfaceSunken,
    surface: c.surface,
    header: c.surface,
    sidebar: c.surface,
    navigation: c.surface,
    active: c.surfaceRaised,
    hover: c.surfaceRaised,
    selected: c.surfaceRaised,
    accent: c.accent,
    accent2: c.accent2,
    text: c.text,
    textMuted: c.textMuted,
    icon: c.textMuted,
    border: c.border,
    divider: c.border,
    button: c.accent,
    buttonText: c.accentFg,
    input: c.surfaceSunken,
    inputBorder: c.border,
    scrollbar: c.accent,
    badge: c.accent,
    bubbleOwn: c.bubbleOwn,
    bubbleOther: c.bubbleOther,
  };
  const vars: Record<string, string> = {
    'color-scheme': theme.mode,
    ...themeToCssVars(theme),
    ...shadowVars(theme),
    '--zone-bg': c.bg,
    '--zone-bg-image': 'none',
    '--zone-bg-size': 'auto',
    '--zone-divider': c.border,
    '--sc-zone-icon': 'initial',
    '--sc-color-button': c.accent,
    '--sc-color-button-fg': c.accentFg,
    '--sc-color-button-hover': c.accentHover,
    '--sc-color-input': c.surfaceSunken,
    '--sc-color-input-border': c.border,
    '--sc-color-badge': c.accent,
    '--sc-color-badge-fg': c.accentFg,
    '--sc-scrollbar-thumb': withAlpha(c.accent, 0.45),
    '--sc-scrollbar-thumb-hover': withAlpha(c.accent, 0.9),
    '--sc-scrollbar-track': withAlpha(c.accent, 0.08),
    ...partVars(parts),
  };
  return {
    theme,
    hardest: c.surfaceRaised,
    background: {
      style: 'solid',
      stops: [c.bg],
      angle: 160,
      color: c.bg,
      image: 'none',
      size: 'auto',
      motion: null,
    },
    parts,
    colors,
    buttonHover: c.accentHover,
    badgeText: c.accentFg,
    adjusted: [],
    vars,
  };
}

const partVars = (parts: Record<ZonePart, ZonePartColors>) => {
  const vars: Record<string, string> = {};
  for (const k of ZONE_PARTS) {
    vars[`--zone-${k}`] = css(parts[k].bg);
    vars[`--zone-${k}-text`] = parts[k].text;
    vars[`--zone-${k}-muted`] = parts[k].textMuted;
    vars[`--zone-${k}-accent`] = parts[k].accent;
  }
  return vars;
};

const fitGround = (c: string, ink: string) =>
  fit(c, ink === LIGHT_INK ? '#000000' : '#FFFFFF', (x) => contrastRatio(ink, x) >= 4.6);

/** CSS for each background style. Overlays are at most 5% of ink, inside the contrast margin. */
function drawBackground(
  style: ZoneBackgroundKind,
  stops: string[],
  angle: number,
  dark: boolean,
  ink: string,
  accent: string,
): ResolvedZone['background'] {
  const [a, b = a!, c = b] = stops as [string, string?, string?];
  const out = {
    style,
    stops,
    angle,
    color: a,
    image: 'none',
    size: 'auto',
    motion: null as string | null,
  };
  const linear = (...s: string[]) => `linear-gradient(${angle}deg, ${s.join(', ')})`;
  switch (style) {
    case 'gradient2':
      out.image = linear(a, b);
      break;
    case 'gradient3':
      out.image = linear(a, b, c);
      break;
    case 'mesh':
      out.image = [
        `radial-gradient(80% 60% at 0% 0%, ${b}, ${withAlpha(b, 0)} 70%)`,
        `radial-gradient(70% 60% at 100% 100%, ${c}, ${withAlpha(c, 0)} 70%)`,
      ].join(', ');
      break;
    case 'glass':
      // Light falling across a sheet of glass, brightest at the top edge.
      out.image = [
        `linear-gradient(${angle}deg, ${withAlpha(a, 0.9)}, ${withAlpha(a, 0)} 45%)`,
        linear(a, b),
      ].join(', ');
      break;
    case 'frosted':
      out.image = `${dots(ink, dark ? 0.05 : 0.04)}, ${linear(a, b)}`;
      out.size = '5px 5px, auto';
      break;
    case 'texture':
      out.image = dots(ink, dark ? 0.05 : 0.05);
      out.size = '14px 14px';
      break;
    case 'premium':
      out.image = [
        `radial-gradient(90% 40% at 50% 0%, ${b}, ${withAlpha(b, 0)} 75%)`,
        `linear-gradient(180deg, ${withAlpha(accent, 0.05)}, transparent 1px)`,
      ].join(', ');
      break;
    case 'animated':
      // Without motion this is a still three-colour wash.
      out.image = linear(a, b, c);
      out.motion = [
        `radial-gradient(45% 40% at 25% 25%, ${b}, ${withAlpha(b, 0)} 72%)`,
        `radial-gradient(45% 40% at 75% 70%, ${c}, ${withAlpha(c, 0)} 72%)`,
      ].join(', ');
      break;
    default:
      break;
  }
  return out;
}

/** The three zones of a library theme or combination, ready to apply or edit. */
export function zonesOfTheme(t: ZoneThemeDef): Record<'nav' | 'list' | 'main', ZoneStyleOutput> {
  const one = (i: 0 | 1 | 2): ZoneStyleOutput => ({
    tone: t.tones[i],
    source: t.id,
    mode: 'theme',
    background: { style: t.backgrounds[i], angle: 160, opacity: 1 },
  });
  return { nav: one(0), list: one(1), main: one(2) };
}
export interface ZoneStyleOutput {
  tone: string;
  source: string;
  mode: 'theme';
  background: { style: ZoneBackgroundKind; angle: number; opacity: number };
}

/** Name of a library theme, for labels. */
export const zoneThemeName = (id: string) => zoneThemeDef(id)?.name ?? null;

/* ---------- Colour formats for the studio's pickers ---------- */

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r, g, b } = parseHex(opaque(hex));
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l: Math.round(l * 100) };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h =
    max === x
      ? ((y - z) / d + (y < z ? 6 : 0)) * 60
      : max === y
        ? ((z - x) / d + 2) * 60
        : ((x - y) / d + 4) * 60;
  return { h: Math.round(h) % 360, s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToHex(h: number, s: number, l: number): string {
  const S = s / 100;
  const L = l / 100;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return toHex({ r: f(0), g: f(8), b: f(4) });
}
